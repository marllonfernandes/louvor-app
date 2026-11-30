# ==========================================
# Etapa 1: Build do Frontend (Vite + React)
# ==========================================
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend

# Argumentos opcionais para variáveis injetadas via --build-arg no Cloud Build / CI/CD
# IMPORTANTE: NÃO defina valores padrão vazios (="") aqui! 
# Se você usar ="", o Docker vai injetar strings vazias no ambiente (process.env),
# e o Vite (dotenv) não vai ler os valores do arquivo .env.production!
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_DATABASE_ID

COPY shared/ /app/shared/
COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./

RUN ./node_modules/.bin/tsc -p /app/shared/tsconfig.json && npm run build

# ==========================================
# Etapa 2: Build do Backend (TypeScript)
# ==========================================
FROM node:22-alpine AS backend-builder
WORKDIR /app/backend

COPY shared/ /app/shared/
COPY backend/package*.json ./
RUN npm ci

COPY backend/ ./
RUN npx tsc -p /app/shared/tsconfig.json && npm run build

# ==========================================
# Etapa 3: Imagem Final de Produção (Hardened Cloud Run)
# ==========================================
FROM node:22-alpine AS runner
WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=8080

# Copia pacote compartilhado compilado e instala apenas dependências de produção
COPY --from=backend-builder --chown=node:node /app/shared /app/shared
COPY backend/package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Copia build do backend com permissões de usuário node
COPY --from=backend-builder --chown=node:node /app/backend/dist ./dist

# Copia build do frontend para a pasta pública servida pelo backend
COPY --from=frontend-builder --chown=node:node /app/frontend/dist ./public

# Executa com usuário não-privilegiado (Princípio do Menor Privilégio)
USER node

# Porta padrão do Cloud Run
EXPOSE 8080

# Inicia o servidor Node.js
CMD ["node", "dist/server.js"]
