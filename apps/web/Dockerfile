# Образ сайта для своего сервера (deploy/README.md). Vercel его не использует.
# Собирать из корня репозитория: docker build -f apps/web/Dockerfile .
FROM node:22-slim AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/chess-core/package.json packages/chess-core/
COPY packages/contract/package.json packages/contract/
RUN pnpm install --frozen-lockfile --filter @chess/web...
COPY packages packages
COPY apps/web apps/web
# NEXT_PUBLIC_* вшиваются при сборке: другой адрес сайта — другой образ.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID=
ARG NEXT_PUBLIC_ALBUM_PLAY=
ARG NEXT_PUBLIC_EXP_COMPACT_QUESTS=
ARG NEXT_PUBLIC_EXP_RESUME_PRIMARY=
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# Без адресов сайт соберётся с localhost и сломается только у игроков.
RUN test -n "$NEXT_PUBLIC_SITE_URL" && test -n "$NEXT_PUBLIC_API_URL"
RUN pnpm --filter @chess/web build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /src/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /src/apps/web/.next/static apps/web/.next/static
COPY --from=build /src/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
