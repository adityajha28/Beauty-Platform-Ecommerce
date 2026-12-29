FROM node:26.13.0-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 AS base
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
