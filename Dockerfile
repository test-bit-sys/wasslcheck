FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps

RUN npm ci
RUN npm run build --workspace=@wasslcheck/core \
 && npm run build --workspace=@wasslcheck/checkout-widget \
 && npm run build --workspace=@wasslcheck/checkout-server

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV WASSLCHECK_HOST=0.0.0.0
ENV WASSLCHECK_PORT=4242
ENV WASSLCHECK_DEMO=false
ENV WASSLCHECK_DB_PATH=/data/wasslcheck-checkout.sqlite

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core/package.json ./packages/core/package.json
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/packages/checkout-widget/dist ./packages/checkout-widget/dist
COPY --from=builder /app/packages/checkout-server/package.json ./packages/checkout-server/package.json
COPY --from=builder /app/packages/checkout-server/dist ./packages/checkout-server/dist
COPY --from=builder /app/packages/checkout-server/demo ./packages/checkout-server/demo

RUN mkdir -p /data && chown -R node:node /data /app
USER node

EXPOSE 4242
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:4242/health || exit 1

CMD ["node", "packages/checkout-server/dist/cli.js"]
