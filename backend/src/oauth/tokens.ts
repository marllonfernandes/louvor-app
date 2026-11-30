import crypto from 'node:crypto';
import { getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export interface OAuthTokenClaims {
  sub: string;
  email?: string;
  name?: string;
  systemRole: 'Admin' | 'Editor' | 'Viewer';
  clientId: string;
  scope: string;
  tokenType: 'access' | 'refresh';
  iat: number;
  exp: number;
}

export interface AuthorizationCodePayload {
  sub: string;
  email?: string;
  name?: string;
  systemRole: 'Admin' | 'Editor' | 'Viewer';
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scope: string;
  jti: string;
  exp: number;
}

const usedAuthCodes = new Set<string>();

function getSigningSecret(): string {
  const explicit = process.env.OAUTH_JWT_SECRET?.trim();
  if (explicit) return explicit;
  const fallbackSeed =
    process.env.MCP_API_KEY?.trim() ||
    process.env.OAUTH_CLIENT_SECRET?.trim() ||
    'louvor-dev-oauth-secret-change-me';
  return crypto.createHmac('sha256', 'louvor-oauth-key-derivation').update(fallbackSeed).digest('hex');
}

export function getOAuthClientConfig(): {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  allowedRedirectUris: string[];
} {
  const clientId = (process.env.OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (process.env.OAUTH_CLIENT_SECRET || '').trim();
  const allowedRedirectUris = (process.env.OAUTH_ALLOWED_REDIRECT_URIS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  return {
    enabled: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    allowedRedirectUris,
  };
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifySignedToken<T extends { exp: number }>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createAuthorizationCode(
  data: Omit<AuthorizationCodePayload, 'jti' | 'exp'>
): string {
  const payload: AuthorizationCodePayload = {
    ...data,
    jti: crypto.randomUUID(),
    exp: Math.floor(Date.now() / 1000) + 300, // 5 minutos
  };
  return signPayload(payload);
}

export function consumeAuthorizationCode(code: string): AuthorizationCodePayload | null {
  const payload = verifySignedToken<AuthorizationCodePayload>(code);
  if (!payload || !payload.jti) return null;
  if (usedAuthCodes.has(payload.jti)) return null;
  usedAuthCodes.add(payload.jti);

  // Limita crescimento do set em memória
  if (usedAuthCodes.size > 5000) {
    const first = usedAuthCodes.values().next().value;
    if (first) usedAuthCodes.delete(first);
  }
  return payload;
}

export async function consumeAuthorizationCodePersistent(
  code: string
): Promise<AuthorizationCodePayload | null> {
  const payload = consumeAuthorizationCode(code);
  if (!payload) return null;

  // Em produção com Firestore inicializado, garante uso único distribuído entre instâncias
  if (getApps().length > 0 && process.env.LOUVOR_DATA_MODE !== 'local') {
    try {
      const databaseId =
        process.env.FIREBASE_DATABASE_ID ||
        process.env.VITE_FIREBASE_DATABASE_ID ||
        'app-unida';
      const db = getFirestore(getApps()[0], databaseId);
      await db.collection('oauth_used_codes').doc(payload.jti).create({
        usedAt: Date.now(),
        exp: payload.exp,
      });
    } catch (err: unknown) {
      const codeNum = (err as { code?: number | string })?.code;
      const msg = err instanceof Error ? err.message : '';
      if (codeNum === 6 || msg.includes('ALREADY_EXISTS')) {
        return null;
      }
      // Se Firestore estiver indisponível, mantém proteção em memória
    }
  }

  return payload;
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || !codeChallenge) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return safeEqual(computed, codeChallenge);
}

export function issueOAuthTokens(params: {
  sub: string;
  email?: string;
  name?: string;
  systemRole: 'Admin' | 'Editor' | 'Viewer';
  clientId: string;
  scope: string;
}): {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
} {
  const now = Math.floor(Date.now() / 1000);
  const expiresIn = 3600; // 1 hora
  const refreshExpiresIn = 30 * 24 * 3600; // 30 dias

  const accessClaims: OAuthTokenClaims = {
    sub: params.sub,
    email: params.email,
    name: params.name,
    systemRole: params.systemRole,
    clientId: params.clientId,
    scope: params.scope,
    tokenType: 'access',
    iat: now,
    exp: now + expiresIn,
  };

  const refreshClaims: OAuthTokenClaims = {
    sub: params.sub,
    email: params.email,
    name: params.name,
    systemRole: params.systemRole,
    clientId: params.clientId,
    scope: params.scope,
    tokenType: 'refresh',
    iat: now,
    exp: now + refreshExpiresIn,
  };

  return {
    access_token: signPayload(accessClaims),
    refresh_token: signPayload(refreshClaims),
    token_type: 'Bearer',
    expires_in: expiresIn,
    scope: params.scope,
  };
}

export function verifyOAuthAccessToken(token: string): OAuthTokenClaims | null {
  const claims = verifySignedToken<OAuthTokenClaims>(token);
  if (!claims || claims.tokenType !== 'access') return null;
  return claims;
}

export function verifyOAuthRefreshToken(token: string): OAuthTokenClaims | null {
  const claims = verifySignedToken<OAuthTokenClaims>(token);
  if (!claims || claims.tokenType !== 'refresh') return null;
  return claims;
}

export function isValidRedirectUri(redirectUri: string, allowlist: string[]): boolean {
  try {
    const parsed = new URL(redirectUri);
    const isHttps = parsed.protocol === 'https:';
    const isLocalhost =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalhost) return false;
    if (parsed.username || parsed.password) return false;

    if (allowlist.length > 0) {
      return allowlist.some((allowed) => {
        try {
          const allowedUrl = new URL(allowed);
          return parsed.origin === allowedUrl.origin && parsed.pathname === allowedUrl.pathname;
        } catch {
          return false;
        }
      });
    }
    return process.env.NODE_ENV !== 'production';
  } catch {
    return false;
  }
}
