FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json next.config.mjs ./
COPY app/ app/
COPY edge/ edge/
COPY postgres/ postgres/
COPY proxy.ts ./
COPY service/ service/
COPY prototype/signatures.mjs prototype/
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 CREW_BIND=0.0.0.0
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/service ./service
COPY --from=build /app/edge ./edge
COPY --from=build /app/postgres ./postgres
COPY --from=build /app/prototype ./prototype
COPY package.json next.config.mjs ./
COPY scripts/pilot.mjs scripts/reconcile.mjs scripts/snapshot.mjs scripts/
RUN install -d -m 0700 -o node -g node /app/local
USER node
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=5s --start-period=30s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/api/health',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","scripts/pilot.mjs"]
