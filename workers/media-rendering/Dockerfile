FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@10.28.0

WORKDIR /app

COPY . .

RUN pnpm install --frozen-lockfile --filter @workspace/scripts...

EXPOSE 8080

CMD ["pnpm", "--filter", "@workspace/scripts", "exec", "tsx", "../workers/media-rendering/src/server.ts"]
