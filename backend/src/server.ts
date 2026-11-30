import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  getVapidPublicKey,
  isWebPushConfigured,
  sendWebPushNotification,
  PushSubscriptionData,
  PushNotificationPayload
} from './webPush.js';
import { createLouvorMcpServer, McpAuthContext } from './mcp/createServer.js';
import { louvorStore } from './mcp/store.js';
import { fetchYouTubePlaylist } from './mcp/domainUtils.js';
import { createOAuthRouter, getRequestBaseUrl } from './oauth/routes.js';
import { getOAuthClientConfig, safeEqual, verifyOAuthAccessToken } from './oauth/tokens.js';

// Carrega variáveis de ambiente (.env) se existirem
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -----------------------------------------------------------------------------
// 1. CONFIGURAÇÕES & TIPOS
// -----------------------------------------------------------------------------
const app = express();
app.set('trust proxy', 1);
const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = '0.0.0.0';

// -----------------------------------------------------------------------------
// 2. MIDDLEWARES DE SEGURANÇA & PADRÃO
// -----------------------------------------------------------------------------
// Gera nonce CSP exclusivo por requisição para remover 'unsafe-inline' de scriptSrc
app.use((_req, res, next) => {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
});

// Headers de segurança HTTP (HSTS, X-Content-Type-Options, etc.)
// NOTA: crossOriginOpenerPolicy deve ser 'same-origin-allow-popups' para permitir o popup de autenticação do Google/Firebase
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        (_req, res) => `'nonce-${(res as Response).locals.cspNonce}'`,
        'https://apis.google.com',
        'https://www.gstatic.com'
      ],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: [
        "'self'",
        'https://*.googleapis.com',
        'https://*.firebaseio.com',
        'wss://*.firebaseio.com',
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com'
      ],
      frameSrc: ["'self'", 'https://www.youtube.com', 'https://youtube.com', 'https://*.firebaseapp.com'],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"]
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// Configuração segura de CORS
const allowedOriginsEnv = process.env.ALLOWED_ORIGINS;
const allowedOrigins = allowedOriginsEnv
  ? allowedOriginsEnv.split(',').map(o => o.trim().toLowerCase())
  : [];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const lowerOrigin = origin.toLowerCase();
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    if (allowedOrigins.includes(lowerOrigin)) {
      return callback(null, true);
    }
    return callback(new Error('Bloqueado pela política de CORS da Louvor App API.'));
  },
  credentials: true,
  exposedHeaders: ['Mcp-Session-Id']
}));

// Rate Limiter Global para rotas de API (300 requisições / 15 min por IP)
const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas requisições originadas deste IP. Tente novamente mais tarde.' }
});
app.use('/api/', globalApiLimiter);

// Rate Limiter Específico para o Endpoint de Importação do YouTube (25 requisições / 5 min por IP)
const youtubeImportLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Limite de importação de playlists atingido. Aguarde alguns minutos.' }
});

// Rate Limiter para o endpoint MCP (120 requisições / 15 min por IP)
const mcpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    jsonrpc: '2.0',
    error: { code: -32029, message: 'Muitas requisições ao servidor MCP. Tente novamente mais tarde.' },
    id: null
  }
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Mascara tokens sensíveis na query string antes de registrar logs HTTP
morgan.token('url', (req) => {
  const rawUrl = (req as Request).originalUrl || req.url || '/';
  return rawUrl.replace(/([?&](?:token|api_key)=)[^&\s]+/gi, '$1[REDACTED]');
});
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Localização dos arquivos estáticos do frontend (public/)
const publicPath = path.resolve(__dirname, '../public');

// -----------------------------------------------------------------------------
// 4. ROTAS DE OBSERVABILIDADE & HEALTHCHECK
// -----------------------------------------------------------------------------
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'louvor-app-backend',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/info', (_req: Request, res: Response) => {
  res.status(200).json({
    app: 'Louvor App - Ministério de Louvor',
    version: '1.0.0',
    status: 'online',
    cloudRun: true,
    mcpEndpoint: '/mcp'
  });
});

// -----------------------------------------------------------------------------
// 4.1 ENDPOINT DE IMPORTAÇÃO DE PLAYLIST DO YOUTUBE
// -----------------------------------------------------------------------------
app.get('/api/youtube/playlist', youtubeImportLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const memberAuth = await verifyActiveMemberAuth(req);
    if (!memberAuth.ok) {
      res.status(memberAuth.status).json({ error: memberAuth.error });
      return;
    }

    const rawInput = (req.query.url as string || req.query.id as string || '').trim();
    if (!rawInput) {
      res.status(400).json({ error: 'Parâmetro "url" ou "id" da playlist é obrigatório.' });
      return;
    }

    const result = await fetchYouTubePlaylist(rawInput);
    res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno ao processar a playlist do YouTube.';
    if (message.includes('inválido') || message.includes('limite') || message.includes('obrigatório')) {
      res.status(400).json({ error: message });
      return;
    }
    if (message.includes('não encontrada')) {
      res.status(404).json({ error: message });
      return;
    }
    console.error('Erro ao processar playlist do YouTube:', error);
    res.status(500).json({ error: 'Erro interno ao processar a playlist do YouTube.' });
  }
});

// -----------------------------------------------------------------------------
// 4.2 ENDPOINTS DE NOTIFICAÇÕES WEB PUSH (FUNCIONA COM APP FECHADO)
// -----------------------------------------------------------------------------
interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}

async function verifyFirebaseAuthHeader(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  try {
    if (getApps().length === 0) {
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
    const decoded = await getAuth().verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
    };
  } catch {
    return null;
  }
}

async function verifyActiveMemberAuth(
  req: Request
): Promise<{ ok: true; user: VerifiedFirebaseUser } | { ok: false; status: number; error: string }> {
  const user = await verifyFirebaseAuthHeader(req);
  if (!user) {
    return { ok: false, status: 401, error: 'Não autorizado. Envie um Firebase ID Token válido.' };
  }

  const members = await louvorStore.listMembers();
  const matchedMember = members.find(
    (m) =>
      m.id === user.uid ||
      m.uid === user.uid ||
      (user.email && m.email?.toLowerCase() === user.email.toLowerCase())
  );

  if (!matchedMember || matchedMember.active === false) {
    return { ok: false, status: 403, error: 'Acesso restrito a integrantes ativos do ministério.' };
  }

  return { ok: true, user };
}

function normalizeNameForMatch(name: string | undefined | null): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Vinculação segura de convite/membro no backend (evita leitura global da coleção users pelo cliente)
app.post('/api/auth/link-member', async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await verifyFirebaseAuthHeader(req);
    if (!user) {
      res.status(401).json({ error: 'Não autorizado. Envie um Firebase ID Token válido.' });
      return;
    }

    const { inviteToken, phoneOrCode } = (req.body || {}) as {
      inviteToken?: string;
      phoneOrCode?: string;
    };

    const members = await louvorStore.listMembers();
    const existingByUid = members.find((m) => m.id === user.uid || m.uid === user.uid);
    if (existingByUid) {
      res.status(200).json({ linked: true, profile: existingByUid });
      return;
    }

    const cleanInvite = (inviteToken || '').trim().toLowerCase();
    const cleanPhoneOrCode = (phoneOrCode || '').trim();
    const cleanDigits = cleanPhoneOrCode.replace(/\D/g, '');

    let matched = cleanInvite
      ? members.find((m) => (m.inviteToken || '').trim().toLowerCase() === cleanInvite)
      : undefined;

    if (!matched && cleanPhoneOrCode) {
      matched = members.find((m) => {
        if (m.uid && m.uid !== user.uid) return false;
        if (m.inviteToken && m.inviteToken.trim().toLowerCase() === cleanPhoneOrCode.toLowerCase()) {
          return true;
        }
        if (cleanDigits.length >= 8 && m.phone) {
          const memberDigits = m.phone.replace(/\D/g, '');
          return Boolean(
            memberDigits &&
              (memberDigits === cleanDigits ||
                memberDigits.endsWith(cleanDigits) ||
                cleanDigits.endsWith(memberDigits))
          );
        }
        return false;
      });
    }

    if (!matched && !cleanPhoneOrCode && user.email) {
      const targetEmail = user.email.toLowerCase();
      matched = members.find((m) => (m.email || '').trim().toLowerCase() === targetEmail);
    }

    if (!matched && !cleanPhoneOrCode && user.name) {
      const targetName = normalizeNameForMatch(user.name);
      const candidates = members.filter((m) => {
        const isUnlinked = !m.uid || m.id !== user.uid;
        const hasNoEmail = !m.email || m.email.trim() === '';
        return isUnlinked && hasNoEmail && normalizeNameForMatch(m.name) === targetName;
      });
      if (candidates.length === 1) {
        matched = candidates[0];
      }
    }

    if (!matched) {
      res.status(404).json({
        linked: false,
        error: 'Nenhum cadastro pendente encontrado para este usuário.',
      });
      return;
    }

    const rawSystemRole = (matched as { systemRole?: string }).systemRole;
    const resolvedSystemRole: 'Admin' | 'Editor' | 'Viewer' =
      rawSystemRole === 'Admin' || rawSystemRole === 'Editor' ? rawSystemRole : 'Viewer';

    const newProfile = {
      ...matched,
      id: user.uid,
      uid: user.uid,
      name: matched.name || user.name || 'Sem Nome',
      email: user.email || matched.email || '',
      phone: matched.phone || cleanPhoneOrCode || '',
      role: matched.role || 'Membro',
      roles: matched.roles || (matched.role ? [matched.role] : ['Vocal']),
      systemRole: resolvedSystemRole,
      active: matched.active !== false,
      avatar: user.picture || matched.avatar,
      inviteToken: undefined,
    };

    const saved = await louvorStore.saveDoc('users', newProfile);
    if (matched.id && matched.id !== user.uid) {
      await louvorStore.deleteDoc('users', matched.id).catch(() => false);
    }

    res.status(200).json({ linked: true, profile: saved });
  } catch (err) {
    console.error('[AuthLink] Erro ao vincular integrante:', err);
    res.status(500).json({ error: 'Erro interno ao vincular integrante.' });
  }
});

app.get('/api/push/public-key', (_req: Request, res: Response) => {
  const publicKey = getVapidPublicKey();
  if (!isWebPushConfigured() || !publicKey) {
    res.status(503).json({
      configured: false,
      error: 'Web Push não configurado no servidor.'
    });
    return;
  }
  res.status(200).json({
    configured: true,
    publicKey
  });
});

app.post('/api/push/send', async (req: Request, res: Response): Promise<void> => {
  try {
    const memberAuth = await verifyActiveMemberAuth(req);
    if (!memberAuth.ok) {
      res.status(memberAuth.status).json({ error: memberAuth.error });
      return;
    }

    if (!isWebPushConfigured()) {
      res.status(503).json({ error: 'Web Push não configurado no servidor.' });
      return;
    }

    const { subscriptions, notification } = req.body as {
      subscriptions?: PushSubscriptionData[];
      notification?: PushNotificationPayload;
    };

    if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
      res.status(200).json({ sentCount: 0, failedCount: 0, expiredEndpoints: [] });
      return;
    }

    if (!notification || !notification.title || !notification.body) {
      res.status(400).json({ error: 'Título e mensagem da notificação são obrigatórios.' });
      return;
    }

    // Deduplica assinaturas pelo endpoint para não enviar duplicado ao mesmo aparelho
    const uniqueSubs = Array.from(
      new Map(
        subscriptions
          .filter(s => s && typeof s.endpoint === 'string' && s.keys?.p256dh && s.keys?.auth)
          .map(s => [s.endpoint, s])
      ).values()
    ).slice(0, 100);

    const payload: PushNotificationPayload = {
      title: String(notification.title).slice(0, 120),
      body: String(notification.body).slice(0, 300),
      icon: notification.icon || '/pwa-192x192.png',
      badge: notification.badge || '/badge-96x96.png',
      tag: notification.tag || `louvor-event-${notification.eventId || Date.now()}`,
      url: notification.url || '/',
      eventId: notification.eventId,
      timestamp: notification.timestamp || Date.now()
    };

    const results = await Promise.all(
      uniqueSubs.map(async (sub) => {
        const result = await sendWebPushNotification(sub, payload);
        return { endpoint: sub.endpoint, ...result };
      })
    );

    const sentCount = results.filter(r => r.ok).length;
    const failedCount = results.filter(r => !r.ok).length;
    const expiredEndpoints = results.filter(r => r.expired).map(r => r.endpoint);

    res.status(200).json({
      sentCount,
      failedCount,
      expiredEndpoints
    });
  } catch (err) {
    console.error('[WebPush] Erro ao disparar notificações:', err);
    res.status(500).json({ error: 'Falha ao enviar notificações push.' });
  }
});

// Rate Limiter para rotas OAuth 2.1 (40 requisições / 15 min por IP)
const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de autenticação OAuth. Tente novamente mais tarde.' }
});

// -----------------------------------------------------------------------------
// 4.3 ENDPOINTS OAUTH 2.1 (DISCOVERY, AUTHORIZE, TOKEN)
// -----------------------------------------------------------------------------
app.use('/oauth', oauthLimiter);
app.use(createOAuthRouter());

// -----------------------------------------------------------------------------
// 4.4 ENDPOINT MCP (STREAMABLE HTTP / SSE)
// -----------------------------------------------------------------------------
function authorizeMcpRequest(req: Request): McpAuthContext | null {
  const oauthCfg = getOAuthClientConfig();
  const expectedKey = process.env.MCP_API_KEY?.trim() || '';

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (bearerToken) {
    const claims = verifyOAuthAccessToken(bearerToken);
    if (claims) {
      return {
        systemRole: claims.systemRole,
        scope: claims.scope,
        sub: claims.sub,
        email: claims.email,
      };
    }
  }

  if (expectedKey) {
    const apiKeyHeader = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
    const provided = bearerToken || apiKeyHeader;
    if (provided && safeEqual(provided, expectedKey)) {
      return {
        systemRole: 'Admin',
        scope: 'louvor:read louvor:write',
        sub: 'mcp-api-key',
      };
    }
    return null;
  }

  // Sem MCP_API_KEY nem OAuth configurado: Fail-Closed em produção; aberto apenas em dev local
  if (!oauthCfg.enabled && process.env.NODE_ENV !== 'production') {
    return {
      systemRole: 'Admin',
      scope: 'louvor:read louvor:write',
      sub: 'local-dev',
    };
  }

  return null;
}

app.all('/mcp', mcpLimiter, async (req: Request, res: Response) => {
  const authContext = authorizeMcpRequest(req);
  if (!authContext) {
    const oauthCfg = getOAuthClientConfig();
    if (oauthCfg.enabled) {
      const baseUrl = getRequestBaseUrl(req);
      res.setHeader(
        'WWW-Authenticate',
        `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`
      );
    }
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized: Bearer OAuth token ou chave MCP inválida.' },
      id: null
    });
    return;
  }

  const mcpServer = createLouvorMcpServer(louvorStore, authContext);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  res.on('close', () => {
    void transport.close();
    void mcpServer.close();
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[LouvorMCP] Erro na requisição HTTP /mcp:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null
      });
    }
  }
});

// -----------------------------------------------------------------------------
// 5. SERVINDO ARQUIVOS ESTÁTICOS DO FRONTEND (SPA)
// -----------------------------------------------------------------------------
if (fs.existsSync(publicPath)) {
  console.log(`📁 Servindo frontend estático a partir de: ${publicPath}`);
  app.use(express.static(publicPath));

  // Roteamento SPA: Qualquer rota não reconhecida pela API/MCP/OAuth entrega index.html
  app.get('*', (req: Request, res: Response, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/mcp') ||
      req.path.startsWith('/oauth') ||
      req.path.startsWith('/.well-known')
    ) {
      return next();
    }
    const indexPath = path.join(publicPath, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      res.status(404).send('Frontend build not found');
    }
  });
} else {
  console.log(`ℹ️ Diretório public/ não encontrado em ${publicPath}. Operando em modo API pura.`);
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      message: 'Louvor App Backend API está online.',
      endpoints: ['/api/health', '/api/info', '/api/youtube/playlist']
    });
  });
}

// -----------------------------------------------------------------------------
// 6. INICIALIZAÇÃO DO SERVIDOR (Cloud Run / Local)
// -----------------------------------------------------------------------------
const server = app.listen(PORT, HOST, () => {
  console.log(`🚀 Servidor Louvor App rodando em http://${HOST}:${PORT}`);
  console.log(`📡 Ambiente: ${process.env.NODE_ENV || 'development'}`);
});

// Tratamento de Encerramento Gracioso (Graceful Shutdown para Cloud Run)
function handleShutdown(signal: string) {
  console.log(`\n🛑 Sinal ${signal} recebido. Encerrando servidor graciosamente...`);
  server.close(() => {
    console.log('✅ Servidor HTTP encerrado.');
    process.exit(0);
  });

  // Força encerramento se travar por mais de 10s
  setTimeout(() => {
    console.error('⚠️ Encerramento forçado após timeout.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export default app;
