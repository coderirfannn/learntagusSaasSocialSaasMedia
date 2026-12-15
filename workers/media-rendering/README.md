# `workers/media-rendering` (Phase 4 — FFmpeg + Resvg Worker)

Isolated media rendering worker that generates `1080×1920` Reel MP4s (via FFmpeg + Resvg) and `1080×1350` Carousel / Single-Image PNGs, uploading all artifacts to private Supabase Storage.

## Hosting on Railway / Render / Fly.io (for Reel MP4s)

1. Deploy using [Dockerfile](Dockerfile) from the repository root context (`docker build -f workers/media-rendering/Dockerfile .`).
2. Set these environment variables on the container:
   - `SUPABASE_POSTGRES_URI`
   - `SUPABASE_POOLER_HOST` (`aws-1-ap-southeast-1.pooler.supabase.com`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `RENDER_WORKER_SECRET` (random 32+ char secret)
   - `PORT=8080`
3. In Vercel Production environment variables, set:
   - `RENDER_WORKER_URL=https://<your-worker-domain>`
   - `RENDER_WORKER_SECRET=<same-secret>`

## Local CLI Execution

```bash
pnpm --filter @workspace/scripts exec tsx ../workers/media-rendering/src/index.ts
```
