ARG NODE_VERSION=26.13.1
ARG NPM_VERSION=11.20.0

FROM node:${NODE_VERSION}-bookworm-slim AS dependencies

WORKDIR /app

ARG NPM_VERSION
RUN npm install --global npm@${NPM_VERSION}

COPY package.json package-lock.json ./
COPY .env.example .env
RUN npm ci

FROM dependencies AS builder

ENV NEXT_TELEMETRY_DISABLED=1

COPY next.config.ts tsconfig.json ./
COPY .env .env
COPY scripts ./scripts
COPY src ./src

# Next allows an absent public directory, but the standalone image expects it
# to exist when it is copied into the runtime stage.
RUN mkdir -p public && npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime

WORKDIR /app

ARG NPM_VERSION
RUN npm install --global npm@${NPM_VERSION}

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    HOSTNAME=0.0.0.0 \
    PORT=3001 \
    NEXT_TELEMETRY_DISABLED=1

COPY .env.example .env
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3001

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3001/').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node

CMD ["node", "server.js"]

FROM dependencies AS test

RUN apt-get update \
  && apt-get install -y --no-install-recommends procps \
  && rm -rf /var/lib/apt/lists/*

COPY next.config.ts tsconfig.json tsconfig.tests.json vitest.config.mts stryker.config.json ./
COPY scripts ./scripts
COPY src ./src
COPY tests ./tests

CMD ["sleep", "infinity"]

FROM dependencies AS playwright

RUN npx playwright install --with-deps chromium

COPY playwright.config.ts playwright.headed.config.ts tsconfig.json ./
COPY src ./src
COPY tests ./tests

CMD ["sleep", "infinity"]
