<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0f172a,50:1e293b,100:4f46e5&height=210&section=header&text=Louvor%20App&fontSize=44&fontColor=f8fafc&animation=fadeIn&fontAlignY=38&desc=Gest%C3%A3o%20de%20Minist%C3%A9rio%20de%20Louvor%20%E2%80%A2%20PWA%20%E2%80%A2%20MCP%20%2B%20OAuth%202.1&descAlignY=58&descSize=16" alt="Louvor App Banner" width="100%" />

  <p>
    <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=18&duration=3000&pause=1000&color=818CF8&center=true&vCenter=true&width=720&lines=Escalas%2C+Repert%C3%B3rio%2C+Cifras+e+M%C3%A9tricas+em+Tempo+Real;PWA+Mobile+Nativa+com+Web+Push+e+Fallback+Offline;Servidor+MCP+(41+tools)+integrado+ao+Gemini+via+OAuth+2.1;100%25+Serverless+no+Cloud+Run+%2B+Firestore+(Free+Tier+friendly)" alt="Typing SVG" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-18%20%2B%20Vite%20PWA-61DAFB?style=for-the-badge&logo=react&logoColor=0f172a" alt="React 18" />
    <img src="https://img.shields.io/badge/Node.js-22%20ESM-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22" />
    <img src="https://img.shields.io/badge/Google%20Cloud-Run%20%2B%20Firestore-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white" alt="Google Cloud" />
    <img src="https://img.shields.io/badge/MCP-OAuth%202.1%20%2B%20PKCE-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="MCP OAuth 2.1" />
  </p>
</div>

# 🎵 Louvor App — Ministério de Música (PWA + Cloud Run + MCP OAuth 2.1)

Aplicativo completo para **Gestão do Ministério de Louvor**, com experiência **Mobile Nativa (PWA)** em **React 18 + TypeScript**, sincronização em tempo real no **Cloud Firestore** (`app-unida`) com fallback offline, backend **Node.js 22 / Express** no **Google Cloud Run** e servidor **MCP (Model Context Protocol)** protegido por **OAuth 2.1 + PKCE** integrado ao **Gemini**.

---

## Arquitetura (Free Tier friendly)

### Arquitetura Cloud (`architecture-beta`)

```mermaid
architecture-beta
    group gcp(cloud)[Google Cloud Platform Serverless]
    group clients(internet)[Clientes e Integracoes]

    service run(server)[Cloud Run Service] in gcp
    service firestore(database)[Cloud Firestore] in gcp
    service auth(server)[Firebase Auth] in gcp
    service registry(disk)[Artifact Registry] in gcp

    service pwa(internet)[Navegador / PWA] in clients
    service gemini(cloud)[Gemini / MCP Client] in clients
    service yt(internet)[YouTube / Invidious] in clients
    service push(internet)[Web Push Services] in clients

    junction j_clients in clients

    pwa:R --> L:j_clients
    gemini:R --> L:j_clients
    j_clients:R --> L:run

    pwa:B --> T:auth
    pwa:T --> B:firestore

    run:R --> L:firestore
    run:T --> B:auth
    registry:B --> T:run

    run:L --> R:yt
    run:B --> T:push
```

### C4 Model — Nível 1: Contexto (`C4Context`)

```mermaid
%%{init: {'c4': {'diagramMarginX': 50, 'diagramMarginY': 30, 'c4ShapeMargin': 70, 'c4ShapePadding': 25}}}%%
C4Context
  title Diagrama de Contexto — Louvor App (PWA + MCP)

  Person(member, "Integrante / Musico", "Confirma escalas, vota em musicas, consulta cifras e recebe push.")
  Person(leader, "Lider / Admin", "Gerencia escalas, aprova musicas, administra equipes e usa o Gemini via MCP.")

  System(louvorApp, "Louvor App", "PWA React + Backend Express/MCP/OAuth 2.1 + Shared Kernel.")

  System_Ext(firebaseAuth, "Firebase Auth", "Autenticacao Google e E-mail/Senha (ID Tokens).")
  System_Ext(firestore, "Cloud Firestore", "Banco NoSQL em tempo real (database app-unida) com RBAC.")
  System_Ext(gemini, "Gemini App / IDE MCP", "Assistente AI conectado via Streamable HTTP (OAuth 2.1) ou stdio.")
  System_Ext(youtube, "YouTube / Invidious", "Extracao de faixas de playlists publicas.")
  System_Ext(webpush, "FCM / Mozilla / Apple Push", "Entrega de notificacoes Web Push em segundo plano.")

  Rel(member, louvorApp, "Usa escalas, cifras e avisos", "HTTPS / PWA")
  Rel(leader, louvorApp, "Administra ministerio", "HTTPS / PWA")
  Rel(leader, gemini, "Consulta e opera escalas por linguagem natural", "Gemini App")
  Rel(gemini, louvorApp, "Chama 41 tools e 9 resources", "MCP Streamable HTTP / OAuth 2.1")

  Rel(louvorApp, firebaseAuth, "Autentica usuarios e valida ID Tokens", "HTTPS")
  Rel(louvorApp, firestore, "Le e grava dados com RBAC", "WebSockets / gRPC")
  Rel(louvorApp, youtube, "Importa playlists publicas", "HTTPS")
  Rel(louvorApp, webpush, "Envia notificacoes assinadas com VAPID", "HTTPS / RFC 8291")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### C4 Model — Nível 2: Containers (`C4Container`)

```mermaid
%%{init: {'c4': {'diagramMarginX': 50, 'diagramMarginY': 30, 'c4ShapeMargin': 80, 'c4ShapePadding': 25}}}%%
C4Container
  title Diagrama de Containers — Louvor App (Free Tier Serverless)

  Person(user, "Integrante / Lider", "Acessa via PWA Mobile ou Gemini App.")

  System_Boundary(app, "Louvor App (Cloud Run Container)") {
    Container(frontend, "Frontend PWA", "React 18 + Vite + Tailwind + Workbox", "UI mobile, transposicao de cifras, modo palco e sync em tempo real.")
    Container(backend, "Backend API + MCP + OAuth", "Node.js 22 + Express + TypeScript", "SPA fallback, /api/*, /mcp (41 tools), /oauth/* e /.well-known/*.")
    Container(shared, "Shared Kernel (@louvor/shared)", "TypeScript ESM", "Tipos, transpositor de tons, gerador de agenda e metricas.")
  }

  System_Boundary(gcp, "Google Cloud / Firebase") {
    ContainerDb(firestore, "Cloud Firestore", "Native Mode (app-unida)", "events, songs, adoption_songs, users, teams, notices, settings, notifications.")
    Container(auth, "Firebase Authentication", "Identity Toolkit", "Google OAuth e E-mail/Senha + emissao de ID Tokens.")
  }

  System_Ext(gemini, "Gemini App / Cliente MCP", "Streamable HTTP + OAuth 2.1 PKCE")
  System_Ext(youtube, "YouTube / Invidious", "RSS XML / JSON")
  System_Ext(pushSvc, "Web Push Endpoints", "FCM / APNs / Mozilla")

  Rel(user, frontend, "Usa o app", "HTTPS / PWA")
  Rel(frontend, shared, "Importa dominio puro", "ESM")
  Rel(backend, shared, "Importa dominio puro", "ESM")
  Rel(frontend, auth, "Login Google / E-mail", "Firebase SDK")
  Rel(frontend, firestore, "Sync reativo (onSnapshot)", "WebSockets + firestore.rules")
  Rel(frontend, backend, "Importa playlists e dispara push", "HTTPS + Bearer ID Token")

  Rel(user, gemini, "Comandos no chat", "App")
  Rel(gemini, backend, "OAuth 2.1 + chamadas /mcp", "HTTPS + Bearer JWT")
  Rel(backend, auth, "Valida ID Token (OAuth e Push)", "Firebase Admin SDK")
  Rel(backend, firestore, "Le e grava via FirestoreRepository", "ADC / gRPC")
  Rel(backend, youtube, "Extrai playlists", "HTTPS")
  Rel(backend, pushSvc, "Envia Web Push (VAPID)", "HTTPS")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### Visão Geral de Componentes (Fluxo Detalhado)

```mermaid
flowchart TB
  User["👤 Integrante / Líder<br/>(PWA Mobile ou Gemini)"]

  subgraph Frontend["📱 Frontend React 18 PWA (frontend/)"]
    UI["Views & Modais<br/>(Home, Agenda, Repertório, Equipe, Métricas)"]
    Hooks["Hooks & Contexts<br/>(useMinistryData, AuthContext, authInviteService)"]
    Services["Services<br/>(firestoreService, notificationService)"]
    SW["Workbox Service Worker (sw.js)<br/>navigateFallbackDenylist: /oauth, /api, /.well-known, /mcp"]
  end

  subgraph Shared["📦 @louvor/shared (shared/)"]
    Domain["types, chordTransposer,<br/>agendaGenerator, metrics"]
  end

  subgraph Backend["⚙️ Cloud Run Service — Node.js 22 Express (backend/)"]
    OAuth["OAuth 2.1 + PKCE<br/>/.well-known/*, /oauth/authorize, /oauth/token"]
    MCP["MCP Server (41 tools, 9 resources)<br/>/mcp (Streamable HTTP) e stdio"]
    Store["LouvorStore (Ports & Adapters)<br/>FirestoreRepository | JsonFileRepository (/tmp) | InMemoryRepository"]
    API["REST APIs<br/>/api/health, /api/youtube/playlist, /api/push/*"]
  end

  subgraph GCP["☁️ Firebase / GCP (Free Tier)"]
    Auth["🔐 Firebase Auth"]
    FS[("🗄️ Cloud Firestore (app-unida)<br/>+ firestore.rules (RBAC)")]
  end

  User -->|Navega| SW
  SW -->|App SPA| UI
  SW -->|Bypass direto| OAuth
  UI --> Hooks --> Services
  Hooks --> Domain
  Services -->|onSnapshot| FS
  Services -->|Bearer ID Token| API

  User -->|Conecta MCP| OAuth
  OAuth -->|Login Firebase| Auth
  OAuth -->|Valida membro| Store
  User -->|Prompts Gemini| MCP
  MCP --> Domain
  MCP --> Store
  Store -->|Produção ADC| FS
```

### Sequence Diagram — Fluxo Completo (App PWA + MCP OAuth 2.1 no Gemini)

```mermaid
sequenceDiagram
  autonumber
  participant U as Líder / Integrante
  participant Gem as Gemini App (MCP Client)
  participant BE as Cloud Run (Express + OAuth + MCP)
  participant FA as Firebase Auth
  participant FS as Cloud Firestore (app-unida)
  participant PWA as App PWA (Celular)

  Note over U,PWA: 1. Conexão OAuth 2.1 + PKCE no Gemini
  Gem->>BE: POST /mcp (sem token)
  BE-->>Gem: 401 + WWW-Authenticate (resource_metadata)
  Gem->>BE: GET /.well-known/oauth-protected-resource e oauth-authorization-server
  Gem->>U: Abre GET /oauth/authorize (client_id, code_challenge S256, redirect_uri)
  U->>FA: Faz login com Google ou E-mail/Senha
  FA-->>U: Firebase ID Token
  U->>BE: POST /oauth/authorize/complete (idToken + parâmetros OAuth)
  BE->>FA: verifyIdToken(idToken)
  BE->>FS: Verifica usuário ativo na coleção users
  BE-->>U: Redirect para callback do Gemini com authorization code (5 min)
  Gem->>BE: POST /oauth/token (code + code_verifier PKCE + client_secret)
  BE-->>Gem: access_token (JWT 1h) + refresh_token (30d)

  Note over U,PWA: 2. Operação via Gemini MCP + Sincronização em Tempo Real no App
  U->>Gem: "Cria a escala de Santa Ceia para domingo às 08:30"
  Gem->>BE: POST /mcp (Authorization: Bearer access_token)
  BE->>FS: FirestoreRepository.saveDoc("events", ...)
  FS-->>Gem: Evento criado com sucesso
  FS-->>PWA: onSnapshot() atualiza a agenda em tempo real

  Note over U,PWA: 3. Disparo de Web Push Autenticado pelo App
  U->>PWA: Atualiza escala / presença
  PWA->>BE: POST /api/push/send (Authorization: Bearer Firebase ID Token)
  BE->>FA: verifyIdToken(idToken)
  BE->>BE: Valida allowlist Web Push (anti-SSRF) e assina VAPID
```

---

## 🔒 Garantias de Segurança e Boas Práticas

- **OAuth 2.1 + PKCE (`S256`)**: descoberta automática via RFC 9728 (`/.well-known/oauth-protected-resource`) e RFC 8414 (`/.well-known/oauth-authorization-server`), `code` de uso único com TTL de 5 minutos, validação de `client_secret` em tempo constante (`crypto.timingSafeEqual`) e verificação de usuário ativo na coleção `users` do Firestore.
- **Proteção contra SSRF e abuso em Web Push**: `POST /api/push/send` exige Firebase ID Token válido (`verifyIdToken`), restringe endpoints a provedores oficiais (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `notify.windows.com`) com `redirect: 'error'`, e exige chaves `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` via variáveis de ambiente.
- **RBAC no Cloud Firestore** ([firestore.rules](firestore.rules)): `Admin`, `Editor` (`Líder`) e `Viewer` com travas de auto-promoção de `systemRole` (inclusive na vinculação por `inviteToken`), votação isolada em `votes` (`adoption_songs`) e marcação de leitura isolada em `readBy` (`notifications`).
- **Hardening Express & Docker**: `helmet` com CSP configurada, `ALLOWED_ORIGINS` restritivo em produção, rate limiting separado para `/api/` (`300 req / 15 min`), `/api/youtube/playlist` (`25 req / 5 min`) e `/mcp` (`120 req / 15 min`), mascaramento de `?token=`/`?api_key=` nos logs do `morgan`, e container executando como usuário não-privilegiado (`USER node`).

---

## 📱 Funcionalidades Principais

1. **Agenda & Escalas**: criação/edição de cultos, geração mensal automática por regras da igreja, presença individual (`accepted` / `declined` / `pending` com justificativa) e compartilhamento formatado no WhatsApp.
2. **Repertório Oficial & Palco**: importação em lote de playlists públicas do YouTube, transposição de tons/cifras (`+/-` semitons), metrônomo, afinador, Harpa Cristã e filtros por momento litúrgico.
3. **Adoção de Músicas**: sugestão de canções pela equipe, votação em tempo real e homologação exclusiva pelo líder direto para o repertório oficial.
4. **Equipe, Times & Mural de Avisos**: múltiplas funções por integrante, convite via link mágico (`inviteToken`), times fixos, mural de avisos fixados e notificações Web Push.
5. **Métricas do Ministério**: top músicas mais tocadas, ranking de participação e distribuição de tonalidades.
6. **Servidor MCP (41 tools e 9 resources)**: todas as funcionalidades acima expostas via `stdio` (`.mcp.json`) e Streamable HTTP (`/mcp`) com arquitetura **Ports & Adapters** (`FirestoreRepository`, `JsonFileRepository`, `InMemoryRepository`).

---

## 📁 Estrutura do Projeto

```text
app-louvor/
├── .mcp.json                        # Configuração MCP local (stdio)
├── Dockerfile                       # Multi-stage build (@louvor/shared + frontend + backend, USER node)
├── Makefile                         # Build, testes, deploy-rules e deploy-gcp
├── firestore.rules                  # Regras de segurança e RBAC do Cloud Firestore
├── shared/                          # Pacote @louvor/shared (Single Source of Truth)
│   └── src/
│       ├── types.ts                 # Interfaces TypeScript compartilhadas
│       ├── chordTransposer.ts       # Transposição de tons, acordes e cifras
│       ├── agendaGenerator.ts       # Geração automática de agenda mensal
│       └── metrics.ts               # Cálculo de métricas do ministério
├── frontend/                        # React 18 + Vite PWA + Tailwind CSS
│   ├── vite.config.ts               # Workbox PWA (navigateFallbackDenylist para /oauth, /mcp, /api)
│   └── src/
│       ├── hooks/useMinistryData.ts # Assinaturas reativas do Firestore
│       ├── services/
│       │   ├── authInviteService.ts # Fluxo de convite por inviteToken
│       │   ├── firestoreService.ts  # Sync Firestore + fallback localStorage
│       │   └── notificationService.ts
│       └── components/              # agenda, playlist, team, metrics, stage, home, ui
└── backend/                         # Node.js 22 + Express + TypeScript
    └── src/
        ├── server.ts                # SPA fallback, /api/*, /mcp, /oauth/*, Helmet CSP, Rate Limit
        ├── webPush.ts               # Criptografia RFC 8291 + VAPID + allowlist anti-SSRF
        ├── oauth/                   # OAuth 2.1 + PKCE + JWT + tela Firebase (/oauth/authorize)
        │   ├── tokens.ts
        │   ├── authorizePage.ts
        │   ├── routes.ts
        │   └── __tests__/oauth.test.ts
        └── mcp/                     # Servidor MCP (Ports & Adapters)
            ├── repository.ts        # Port (LouvorRepository)
            ├── store.ts             # Orquestrador híbrido (Firestore -> /tmp JSON)
            ├── adapters/            # FirestoreRepository, JsonFileRepository, InMemoryRepository
            ├── tools/               # events, songs, adoption, team, notices, systemAndMetrics
            ├── resources.ts         # 9 resources louvor://
            ├── createServer.ts      # Composição do McpServer
            ├── stdio.ts             # Transport stdio
            └── __tests__/mcp.test.ts
```

---

## 🚀 Como Executar Localmente e Testar

### 1. Instalação e Build Completo
```bash
npm --prefix frontend install && npm --prefix backend install
make build
```

### 2. Executar Testes Unitários (Domínio, MCP e OAuth 2.1)
```bash
npm --prefix backend test
```

### 3. Modo Desenvolvimento
```bash
# Terminal 1 — Frontend (http://localhost:5173)
make dev-front

# Terminal 2 — Backend + MCP HTTP (http://localhost:8080/mcp)
make dev-back

# Opcional — MCP via stdio local
npm --prefix backend run mcp:stdio
```

---

## ☁️ Deploy na GCP (Cloud Run + Firestore)

```bash
# 1. Publicar regras de segurança do Firestore
make deploy-rules

# 2. Deploy completo no Cloud Run (injeta variáveis de build, CORS, MCP/OAuth e VAPID)
make deploy-gcp \
  MCP_API_KEY="sua_chave_mcp" \
  VAPID_PUBLIC_KEY="sua_chave_publica_vapid" \
  VAPID_PRIVATE_KEY="sua_chave_privada_vapid" \
  OAUTH_CLIENT_ID="louvor-gemini-mcp" \
  OAUTH_CLIENT_SECRET="seu_client_secret" \
  OAUTH_JWT_SECRET="seu_jwt_secret"
```

> [!TIP]
> Para conectar no **Gemini App** via OAuth 2.1, informe a URL `https://<seu-servico>.run.app/mcp` e preencha **ID do cliente** e **Chave secreta do cliente** em *Configurações avançadas*.

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:4f46e5,50:1e293b,100:0f172a&height=110&section=footer" alt="Footer wave" width="100%" />
