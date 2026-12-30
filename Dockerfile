# One image, three roles (web, api, worker) chosen by the compose "command".
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1 COREPACK_HOME=/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# pnpm is fetched once at build time into a shared folder, so the non-root runtime user can run it offline.
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate && chmod -R a+rX /corepack && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/providers/package.json packages/providers/
COPY packages/services/package.json packages/services/
COPY packages/queue/package.json packages/queue/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @photoasms/db generate && pnpm --filter @photoasms/web build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app /app
RUN useradd --system --create-home --uid 1001 photoasms && mkdir -p /app/storage /app/apps/web/.next/cache && chown -R photoasms /app/storage /app/apps/web/.next/cache
USER photoasms
EXPOSE 3000 4000 4100
CMD ["pnpm", "--filter", "@photoasms/api", "start"]
