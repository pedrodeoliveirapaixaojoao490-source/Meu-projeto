# Site e servidor de partidas (Socket.IO) no mesmo processo.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_GAME_SERVER_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_GAME_SERVER_URL=$NEXT_PUBLIC_GAME_SERVER_URL NEXT_TELEMETRY_DISABLED=1
# o build não acessa o banco; só exige que a variável exista
RUN DATABASE_URL=postgresql://build@127.0.0.1/build npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
# para rodar só as partidas: npx tsx server/index.ts
CMD ["npm", "run", "start"]
