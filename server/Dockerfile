# Personal TV own server (docs/KURULUM-IPHONE-SUNUCU.md). Build context: the repository root.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:gateway

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 APP_DIR=/app/dist-gateway
COPY package.json ./
COPY --from=build /src/dist-gateway ./dist-gateway
COPY relay/src/worker.js ./relay/src/worker.js
COPY server/server.mjs ./server/server.mjs
USER node
EXPOSE 8080
CMD ["node", "server/server.mjs"]
