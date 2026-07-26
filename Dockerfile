# syntax=docker/dockerfile:1

# Node 24 is the floor: the server uses the built-in `node:sqlite` module, which
# is stable from 24 onwards. Using it instead of better-sqlite3 keeps the image
# free of a native build toolchain.
ARG NODE_VERSION=24-alpine

# ---- Build stage -------------------------------------------------------------
# Compiles the React bundle. Everything it emits is plain JavaScript, so this
# stage is deliberately not pinned to $BUILDPLATFORM: that variable only exists
# under BuildKit, and a plain `docker build` on a classic-builder install fails
# outright with "invalid OS component". Building from a checkout has to work
# everywhere; the emulation cost lands only on CI.
FROM node:${NODE_VERSION} AS build
WORKDIR /app

ENV npm_config_update_notifier=false

# Manifests first, so the dependency layer stays cached until they change.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig*.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- Runtime dependencies ----------------------------------------------------
# A second npm pass keeps devDependencies (Vite, TypeScript, React) out of the
# final image. The server needs only Express and Multer — SQLite comes from
# Node's built-in node:sqlite, so there is no native module to compile.
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- Runtime stage -----------------------------------------------------------
FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Standard OCI annotations. `image.source` is what links the published package
# back to this repository on GitHub; the CI workflow overwrites these with
# commit-accurate values, and they keep local builds labelled too.
LABEL org.opencontainers.image.source="https://github.com/authorTom/beetlejuice" \
      org.opencontainers.image.title="Beetlejuice" \
      org.opencontainers.image.description="A friendly bug reporting and feature request board for your projects." \
      org.opencontainers.image.licenses="MIT"

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server ./server
COPY package.json ./

# The SQLite database and uploaded screenshots live here. Created before
# dropping privileges so a named volume mounted at this path inherits the right
# owner; bind mounts must be writable by uid 1000.
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node

ENV PORT=8080 \
    HOST=0.0.0.0 \
    BEETLEJUICE_DATA_DIR=/data
VOLUME ["/data"]

EXPOSE 8080

# busybox wget ships in the node-alpine image; a slim image would have neither
# curl nor wget. Exec (list) form keeps the "://" out of YAML's way.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8080/api/health || exit 1

# --init in compose (or docker run --init) reaps zombies; the server installs
# its own SIGTERM handler for a clean shutdown.
CMD ["node", "server/index.mjs"]
