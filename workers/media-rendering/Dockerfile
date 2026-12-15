FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY lib ./lib
COPY scripts/package.json ./scripts/package.json
COPY workers/media-rendering ./workers/media-rendering

RUN pnpm install --frozen-lockfile --filter @workspace/scripts --filter @workspace/db --filter @workspace/content-schemas --filter @workspace/media-renderer

EXPOSE 8080

CMD ["pnpm", "--filter", "@workspace/scripts", "exec", "tsx", "../workers/media-rendering/src/server.ts"]
