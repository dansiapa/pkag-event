# syntax=docker/dockerfile:1
#
# PKAG Event — satu image berisi API (Node/Express) + frontend (React/Vite).
# Target: AWS App Runner / ECS Fargate (linux/amd64), database PostgreSQL (RDS).
#
# Build:
#   docker build --platform linux/amd64 --build-arg BUILD_ID=$(git rev-parse --short HEAD) -t pkag-event .
# Jalankan lokal (lihat docker-compose.yml untuk versi lengkap dengan Postgres):
#   docker run -p 8080:8080 --env-file deploy/aws/app.env.example pkag-event

# ---------- 0) Basis build: npm dikunci ke versi mayor yang sama dengan laptop dev ----------
# Lock file (package-lock.json) dibuat oleh npm 11; npm 10 bawaan node:22 menolaknya.
# Ganti lewat --build-arg NPM_VERSION=... bila tim pindah versi npm.
FROM node:22-bookworm-slim AS build-base
ARG NPM_VERSION=11
RUN npm install -g npm@${NPM_VERSION} --no-audit --no-fund && npm -v

# ---------- 1) Build frontend ----------
FROM build-base AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- 2) Dependency API (production saja) ----------
FROM build-base AS api-deps
WORKDIR /app/api
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- 3) Image akhir ----------
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    DB_DRIVER=postgres \
    DATABASE_SSL=verify \
    DATABASE_SSL_CA=/etc/ssl/certs/rds-global-bundle.pem

# Bundle CA resmi AWS RDS → koneksi SSL ke RDS diverifikasi (DATABASE_SSL=verify)
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/certs/rds-global-bundle.pem
RUN chmod 644 /etc/ssl/certs/rds-global-bundle.pem

WORKDIR /app
COPY --from=api-deps --chown=node:node /app/api/node_modules ./api/node_modules
COPY --chown=node:node api/ ./api/
COPY --from=frontend --chown=node:node /app/frontend/dist ./frontend/dist

# BUILD_ID berubah tiap deploy → sesi login lama otomatis logout (fitur yang sudah ada)
ARG BUILD_ID=dev
ENV BUILD_ID=${BUILD_ID}

USER node
WORKDIR /app/api
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
