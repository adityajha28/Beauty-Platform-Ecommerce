FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS base
# Apply Alpine security updates before splitting test and runtime stages.
RUN apk upgrade --no-cache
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
