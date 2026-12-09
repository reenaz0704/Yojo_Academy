# One image for the API (default command) and the BullMQ worker (command: node dist/worker.js).
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json ./
COPY prisma ./prisma
COPY src ./src
COPY scripts/bootstrap-admin.ts ./scripts/bootstrap-admin.ts
# dist: the app (no source maps). dist-ops: the one-off "create first admin invite" command.
RUN npx prisma generate && npm run build && npx tsc -p tsconfig.ops.json && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl tini && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage && chown node:node /data/storage
ENV NODE_ENV=production STORAGE_LOCAL_DIR=/data/storage
COPY --from=build --chown=root:root /app/node_modules ./node_modules
COPY --from=build --chown=root:root /app/dist ./dist
COPY --from=build --chown=root:root /app/dist-ops ./dist-ops
COPY --from=build --chown=root:root /app/prisma ./prisma
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
