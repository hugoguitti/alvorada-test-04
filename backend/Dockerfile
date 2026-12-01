ARG NODE_VERSION=26.13.1
ARG NPM_VERSION=11.20.0

FROM node:${NODE_VERSION}-bookworm-slim AS dependencies

WORKDIR /app

ARG NPM_VERSION
RUN npm install --global npm@${NPM_VERSION}

COPY package.json package-lock.json ./
COPY .env.example .env
RUN npm ci

FROM dependencies AS build

COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src

RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime

WORKDIR /app

ARG NPM_VERSION
RUN npm install --global npm@${NPM_VERSION}

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    FRONTEND_ORIGIN=http://localhost:3001

COPY package.json package-lock.json ./
COPY .env.example .env
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/ledger').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node

CMD ["node", "dist/main.js"]

FROM dependencies AS test

RUN apt-get update \
  && apt-get install -y --no-install-recommends procps \
  && rm -rf /var/lib/apt/lists/*

COPY nest-cli.json tsconfig.json tsconfig.build.json vitest.config*.ts stryker.config.json ./
COPY src ./src
COPY test ./test

CMD ["sleep", "infinity"]
