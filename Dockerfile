# Zero-build Node 22+ self-hosted container for agy-family-control
FROM node:22-alpine

WORKDIR /app

# Install only the minimal schema validator (`zod`) into /app/node_modules;
# packages/server-node itself has zero external npm dependencies.
RUN npm install --no-save --omit=dev zod@^3.24.2

COPY packages/cf-hub/migrations ./packages/cf-hub/migrations
COPY packages/cf-hub/src ./packages/cf-hub/src
COPY packages/cf-hub/web ./packages/cf-hub/web
COPY packages/server-node/package.json ./packages/server-node/package.json
COPY packages/server-node/src ./packages/server-node/src
COPY packages/core/src/lan-http.ts ./packages/core/src/lan-http.ts
COPY packages/server-node/lan-http/package*.json packages/server-node/lan-http/crypto.mjs packages/server-node/lan-http/dashboard.mjs ./packages/server-node/lan-http/
ARG INSTALL_LAN_HTTP=false
RUN if [ "$INSTALL_LAN_HTTP" = true ]; then npm ci --prefix packages/server-node/lan-http --omit=dev --ignore-scripts; fi

RUN mkdir -p /data && chown -R node:node /app /data

USER node

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DB_PATH=/data/agy-family-control.db

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/health || exit 1

CMD ["node", "--experimental-strip-types", "packages/server-node/src/server.mjs"]
