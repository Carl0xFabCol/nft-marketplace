# Indexer image. Build from the REPOSITORY ROOT:
#   docker build -f apps/indexer/Dockerfile -t marketplace-indexer .
#   docker run --env-file apps/indexer/.env marketplace-indexer
#
# The workspace packages (@marketplace/contracts, shared, database, seaport)
# ship TypeScript sources with no build step, and the indexer has no emit step
# (see apps/indexer/tsconfig.json), so the image runs the indexer with tsx,
# exactly as `pnpm dev:indexer` does. No .env is copied into the image
# (see .dockerignore); pass configuration at runtime.

FROM node:22-alpine AS deps
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

# Manifests first, for layer caching. Every workspace manifest is copied so
# the frozen lockfile matches; only the indexer and its workspace deps are
# installed.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY packages/seaport/package.json packages/seaport/
COPY apps/indexer/package.json apps/indexer/
COPY apps/web/package.json apps/web/
COPY scripts/rehearsal/package.json scripts/rehearsal/
RUN pnpm install --frozen-lockfile --filter "@marketplace/indexer..."

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -g 3001 -S app && adduser -u 3001 -S -G app -s /bin/sh app

COPY --from=deps --chown=app:app /app /app
COPY --chown=app:app packages/config packages/config
COPY --chown=app:app packages/contracts/src packages/contracts/src
COPY --chown=app:app packages/contracts/tsconfig.json packages/contracts/
COPY --chown=app:app packages/shared packages/shared
COPY --chown=app:app packages/database/src packages/database/src
COPY --chown=app:app packages/database/tsconfig.json packages/database/
COPY --chown=app:app packages/seaport packages/seaport
COPY --chown=app:app apps/indexer apps/indexer

USER app
WORKDIR /app/apps/indexer

# Background worker: no ports. Node is PID 1 so SIGTERM reaches it directly.
CMD ["node", "--import", "tsx", "src/index.ts"]
