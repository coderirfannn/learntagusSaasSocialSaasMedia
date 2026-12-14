# `workers/` — Isolated Background & Scheduled Workers

Each subdirectory contains an isolated Node.js worker entrypoint runnable via Replit Scheduled Deployments, an n8n webhook trigger, or a dedicated render worker (never inside request-based web handlers):

- `topic-discovery/` (Phase 2) — Discovers, deduplicates, and scores educational topics.
- `content-generation/` (Phase 3) — Generates daily content drafts (1 item/day per rotation policy).
- `quality-validation/` (Phase 3) — Validates drafts for factual clarity, brand voice, and duration/length constraints.
- `media-rendering/` (Phase 4) — Runs Remotion + FFmpeg rendering and uploads assets to private Supabase Storage.
- `publishing/` (Phase 6) — Claims due `publishing_jobs`, verifies exact approved version + hash, runs Meta container publish & timeout reconciliation.
- `analytics/` (Phase 7) — Syncs post/account insights from Meta Graph API and computes weekly summaries.
