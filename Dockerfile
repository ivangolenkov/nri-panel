FROM node:22-bookworm-slim AS base
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Stage 1: Install workspace dependencies and build frontend + backend
FROM base AS builder

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json

RUN npm ci

COPY backend/ ./backend/
COPY frontend/ ./frontend/

RUN npx --no-install prisma generate --schema=backend/prisma/schema.prisma \
  && npm run build

# Stage 2: Install production backend dependencies (includes prisma CLI for runtime migrations)
FROM base AS prod-deps

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY backend/prisma/ ./backend/prisma/

RUN npm ci --omit=dev --workspace=backend --include-workspace-root=false \
  && npx --no-install prisma generate --schema=backend/prisma/schema.prisma \
  && npm cache clean --force

# Stage 3: Minimal production runtime
FROM base AS runtime
ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/frontend/dist ./frontend/dist
COPY package.json ./package.json
COPY backend/package.json ./backend/package.json
COPY backend/prisma ./backend/prisma
COPY docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x /app/docker-entrypoint.sh \
  && mkdir -p /data/uploads

ENV PORT=3000 \
    DATABASE_URL="file:/data/db.sqlite" \
    UPLOAD_DIR="/data/uploads" \
    STATIC_DIR="/app/frontend/dist"

EXPOSE 3000
VOLUME ["/data"]

ENTRYPOINT ["/app/docker-entrypoint.sh"]
