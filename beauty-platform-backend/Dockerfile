FROM node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68 AS base
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS dependencies
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS test
RUN npm ci --no-audit --no-fund
COPY src/ ./src/
COPY test/ ./test/
COPY scripts/setup-database.js ./scripts/
USER node
CMD ["npm", "test"]

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY src/ ./src/
USER node
EXPOSE 5000
STOPSIGNAL SIGTERM
CMD ["node", "src/server.js"]
