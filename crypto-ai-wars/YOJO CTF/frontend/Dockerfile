# Crypto AI Wars — frontend (Next.js 14, standalone output)
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci 2>/dev/null || npm install

FROM node:20-alpine AS builder
WORKDIR /app
ARG NEXT_PUBLIC_API_BASE=""
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE
# Next resolves rewrites() at BUILD time into the standalone output, so the
# /api proxy target must be known here. Points at the backend service so the
# stack works without Traefik; under Traefik /api is routed before Next and
# this is unused.
ARG BACKEND_ORIGIN="http://backend:8000"
ENV BACKEND_ORIGIN=$BACKEND_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -g 10001 nodegrp && adduser -u 10001 -G nodegrp -S nodeusr
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nodeusr:nodegrp /app/.next/standalone ./
COPY --from=builder --chown=nodeusr:nodegrp /app/.next/static ./.next/static
USER nodeusr
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null 2>&1 || exit 1
CMD ["node", "server.js"]
