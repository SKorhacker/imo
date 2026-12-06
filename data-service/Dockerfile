# Build context = repo root (the catalog lives in lib/catalog/season.json).
#   docker compose -f data-service/docker-compose.yml up -d --build
FROM node:22-bookworm-slim
WORKDIR /app/data-service
COPY data-service/package.json data-service/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm i --no-save tsx@4 && npm cache clean --force
COPY data-service/src ./src
COPY data-service/fixtures/stock-map.json ./fixtures/stock-map.json
COPY data-service/tsconfig.json ./
COPY lib/catalog/season.json /app/lib/catalog/season.json
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production DB_PATH=/data/imo.db CATALOG_PATH=/app/lib/catalog/season.json PORT=8787
EXPOSE 8787
USER node
CMD ["node_modules/.bin/tsx", "src/api/main.ts"]
