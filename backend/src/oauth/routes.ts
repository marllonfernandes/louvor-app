import { Router, Request, Response } from 'express';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { louvorStore } from '../mcp/store.js';
import { renderAuthorizePage } from './authorizePage.js';
import {
  consumeAuthorizationCodePersistent,
  createAuthorizationCode,
  getOAuthClientConfig,
  issueOAuthTokens,
  isValidRedirectUri,
  safeEqual,
  verifyOAuthRefreshToken,
  verifyPkceS256,
} from './tokens.js';

function ensureFirebaseAdminInitialized(): void {
  if (getApps().length > 0) return;
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    'lab-resources';
  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (saJson) {
    initializeApp({ credential: cert(JSON.parse(saJson)), projectId });
  } else {
    initializeApp({ credential: applicationDefault(), projectId });
  }
}

export function getRequestBaseUrl(req: Request): string {
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = protoHeader || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host');
  return `${proto}://${host}`;
}

function extractClientCredentials(req: Request): { clientId: string; clientSecret: string } {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx >= 0) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, idx)),
          clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
        };
      }
    } catch {
      // Fallback para body
    }
  }
  const body = (req.body || {}) as Record<string, unknown>;
  return {
    clientId: typeof body.client_id === 'string' ? body.client_id.trim() : '',
    clientSecret: typeof body.client_secret === 'string' ? body.client_secret.trim() : '',
  };
}

export function createOAuthRouter(): Router {
  const router = Router();

  // RFC 9728 — Protected Resource Metadata
  const handleProtectedResourceMetadata = (req: Request, res: Response) => {
    const baseUrl = getRequestBaseUrl(req);
    res.status(200).json({
      resource: `${baseUrl}/mcp`,
      authorization_servers: [baseUrl],
      bearer_methods_supported: ['header'],
      scopes_supported: ['louvor:read', 'louvor:write'],
    });
  };

  router.get('/.well-known/oauth-protected-resource', handleProtectedResourceMetadata);
  router.get('/.well-known/oauth-protected-resource/mcp', handleProtectedResourceMetadata);

  // RFC 8414 — Authorization Server Metadata
  router.get('/.well-known/oauth-authorization-server', (req: Request, res: Response) => {
    const baseUrl = getRequestBaseUrl(req);
    res.status(200).json({
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      scopes_supported: ['louvor:read', 'louvor:write'],
    });
  });

  // Tela de autorização (login via Firebase Auth)
  router.get('/oauth/authorize', (req: Request, res: Response) => {
    const cfg = getOAuthClientConfig();
    if (!cfg.enabled) {
      res.status(503).send('OAuth 2.1 não configurado no servidor (OAUTH_CLIENT_ID / OAUTH_CLIENT_SECRET).');
      return;
    }

    const responseType = String(req.query.response_type || '');
    const clientId = String(req.query.client_id || '').trim();
    const redirectUri = String(req.query.redirect_uri || '').trim();
    const state = String(req.query.state || '');
    const codeChallenge = String(req.query.code_challenge || '').trim();
    const codeChallengeMethod = String(req.query.code_challenge_method || 'S256').trim();
    const scope = String(req.query.scope || 'louvor:read louvor:write').trim();

    if (responseType !== 'code') {
      res.status(400).send('Parâmetro response_type inválido (esperado "code").');
      return;
    }
    if (!safeEqual(clientId, cfg.clientId)) {
      res.status(400).send('client_id inválido.');
      return;
    }
    if (!isValidRedirectUri(redirectUri, cfg.allowedRedirectUris)) {
      res.status(400).send('redirect_uri inválido ou não autorizado.');
      return;
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      res.status(400).send('PKCE obrigatório: code_challenge e code_challenge_method=S256 são exigidos.');
      return;
    }

    const firebaseApiKey =
      process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
    const firebaseProjectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'lab-resources';

    if (!firebaseApiKey) {
      res.status(503).send('FIREBASE_WEB_API_KEY não configurada no servidor.');
      return;
    }

    res
      .status(200)
      .type('html')
      .send(
        renderAuthorizePage({
          firebaseApiKey,
          firebaseProjectId,
          clientId,
          redirectUri,
          state,
          codeChallenge,
          codeChallengeMethod: 'S256',
          scope,
          cspNonce: typeof res.locals.cspNonce === 'string' ? res.locals.cspNonce : undefined,
        })
      );
  });

  // Valida Firebase ID Token, confere membro no ministério e emite authorization code
  router.post('/oauth/authorize/complete', async (req: Request, res: Response) => {
    try {
      const cfg = getOAuthClientConfig();
      if (!cfg.enabled) {
        res.status(503).json({ error: 'OAuth 2.1 não configurado.' });
        return;
      }

      const {
        idToken,
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        scope,
      } = (req.body || {}) as Record<string, string>;

      if (!idToken || !clientId || !redirectUri || !codeChallenge) {
        res.status(400).json({ error: 'Parâmetros obrigatórios ausentes (idToken, client_id, redirect_uri, code_challenge).' });
        return;
      }
      if (!safeEqual(clientId, cfg.clientId)) {
        res.status(400).json({ error: 'client_id inválido.' });
        return;
      }
      if (!isValidRedirectUri(redirectUri, cfg.allowedRedirectUris)) {
        res.status(400).json({ error: 'redirect_uri não autorizado.' });
        return;
      }

      ensureFirebaseAdminInitialized();
      const decoded = await getAuth().verifyIdToken(idToken);

      const members = await louvorStore.listMembers();
      const matchedMember = members.find(
        (m) =>
          m.id === decoded.uid ||
          m.uid === decoded.uid ||
          (decoded.email && m.email?.toLowerCase() === decoded.email.toLowerCase())
      );

      if (!matchedMember || matchedMember.active === false) {
        res.status(403).json({
          error: 'Usuário autenticado não está cadastrado ou ativo no Ministério de Louvor.',
        });
        return;
      }

      const code = createAuthorizationCode({
        sub: decoded.uid,
        email: decoded.email || matchedMember.email,
        name: matchedMember.name || decoded.name,
        systemRole: matchedMember.systemRole || 'Viewer',
        clientId,
        redirectUri,
        codeChallenge: codeChallenge || '',
        codeChallengeMethod: 'S256',
        scope: scope || 'louvor:read louvor:write',
      });

      const redirectTarget = new URL(redirectUri);
      redirectTarget.searchParams.set('code', code);
      if (state) redirectTarget.searchParams.set('state', state);

      res.status(200).json({ redirectTo: redirectTarget.toString() });
    } catch (err) {
      console.error('[OAuth] Erro ao concluir autorização:', err);
      res.status(401).json({ error: 'Token Firebase inválido ou expirado.' });
    }
  });

  // Troca code/refresh_token por access_token JWT
  router.post('/oauth/token', async (req: Request, res: Response) => {
    const cfg = getOAuthClientConfig();
    if (!cfg.enabled) {
      res.status(503).json({ error: 'server_error', error_description: 'OAuth 2.1 não configurado.' });
      return;
    }

    const { clientId, clientSecret } = extractClientCredentials(req);
    if (!safeEqual(clientId, cfg.clientId) || !safeEqual(clientSecret, cfg.clientSecret)) {
      res.status(401).json({ error: 'invalid_client', error_description: 'Credenciais do cliente inválidas.' });
      return;
    }

    const body = (req.body || {}) as Record<string, string>;
    const grantType = String(body.grant_type || '');

    if (grantType === 'authorization_code') {
      const code = String(body.code || '');
      const redirectUri = String(body.redirect_uri || '');
      const codeVerifier = String(body.code_verifier || '');

      const authPayload = await consumeAuthorizationCodePersistent(code);
      if (!authPayload) {
        res.status(400).json({ error: 'invalid_grant', error_description: 'Código inválido, expirado ou já utilizado.' });
        return;
      }
      if (!safeEqual(authPayload.clientId, clientId) || !safeEqual(authPayload.redirectUri, redirectUri)) {
        res.status(400).json({ error: 'invalid_grant', error_description: 'client_id ou redirect_uri não corresponde.' });
        return;
      }
      if (!authPayload.codeChallenge || !verifyPkceS256(codeVerifier, authPayload.codeChallenge)) {
        res.status(400).json({ error: 'invalid_grant', error_description: 'Validação PKCE S256 falhou.' });
        return;
      }

      const tokens = issueOAuthTokens({
        sub: authPayload.sub,
        email: authPayload.email,
        name: authPayload.name,
        systemRole: authPayload.systemRole,
        clientId,
        scope: authPayload.scope,
      });
      res.status(200).json(tokens);
      return;
    }

    if (grantType === 'refresh_token') {
      const refreshToken = String(body.refresh_token || '');
      const claims = verifyOAuthRefreshToken(refreshToken);
      if (!claims || !safeEqual(claims.clientId, clientId)) {
        res.status(400).json({ error: 'invalid_grant', error_description: 'refresh_token inválido ou expirado.' });
        return;
      }
      const tokens = issueOAuthTokens({
        sub: claims.sub,
        email: claims.email,
        name: claims.name,
        systemRole: claims.systemRole,
        clientId,
        scope: claims.scope,
      });
      res.status(200).json(tokens);
      return;
    }

    res.status(400).json({ error: 'unsupported_grant_type' });
  });

  return router;
}
