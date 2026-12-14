# Learntagus Social Studio

Standalone social media automation SaaS for the Learntagus brand (`social.learntagus.com`) that researches educational topics, generates Instagram Reels/Carousels/single-image posts, renders media, manages human-in-the-loop approvals, publishes via the official Meta Instagram API, and tracks performance analytics.

## Current Phase

- **Phase 6 — Scheduling & Instagram Publishing** (complete & verified; awaiting Meta App credentials for live Instagram publish test and user approval before Phase 7).

## Gotchas

- Supabase direct DB hosts (`db.<ref>.supabase.co`) are IPv6-only; `lib/db/src/index.ts` automatically routes them through `SUPABASE_POOLER_HOST` (`aws-1-ap-southeast-1.pooler.supabase.com`) over IPv4 Session pooler using `postgres.<ref>`.
- Run `pnpm --filter @workspace/scripts run migrate <relative-sql-path>` to apply versioned SQL migrations from `supabase/migrations/` transactionally.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env (Phase 1+): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend (Phase 1): React + TypeScript + Vite + Tailwind CSS + shadcn/ui + Lucide icons (`artifacts/web`)
- API: Express 5 (`artifacts/api-server`)
- DB & Auth: Dedicated Supabase PostgreSQL + Supabase Auth + Supabase Storage + RLS + Drizzle ORM (`lib/db`)
- Validation: Zod (`zod/v4`), OpenAPI 3.1 + Orval codegen (`lib/api-spec`, `lib/api-zod`, `lib/api-client-react`)
- Media Rendering (Phase 4): Remotion + FFmpeg (`lib/media-renderer`, `workers/media-rendering`)
- Instagram (Phase 5–6): Official Meta Instagram Graph API (`lib/instagram-adapter`)

## Where things live

- `docs/` — Architecture (`ARCHITECTURE.md`), Project Brain (`PROJECT_BRAIN.md`), DB Schema (`DATABASE.md`), Meta Integration (`META_INTEGRATION.md`), Security (`SECURITY.md`), Testing (`TESTING.md`), Deployment (`DEPLOYMENT.md`)
- `artifacts/api-server/` — Express 5 REST API (`/api`)
- `lib/db/` — Drizzle ORM PostgreSQL client & schema
- `lib/api-spec/`, `lib/api-zod/`, `lib/api-client-react/` — OpenAPI contract and generated code
- `lib/ai-engine/`, `lib/brand-system/`, `lib/content-schemas/`, `lib/instagram-adapter/`, `lib/media-renderer/` — Shared domain packages (implemented in Phases 1–6)
- `workers/` — Isolated workers (`topic-discovery`, `content-generation`, `media-rendering`, `quality-validation`, `publishing`, `analytics`)
- `supabase/` — SQL migrations, Edge Functions, and seed scripts
- `workflows/n8n/` — n8n workflow blueprints
- `templates/` — Branded templates (`reels`, `carousel`, `single-post`)

## Architecture decisions

- Standalone product completely isolated from the existing Learntagus learning platform.
- Replit pnpm monorepo layout (`artifacts/` + `lib/` + `workers/` + `supabase/` + `templates/` + `docs/`) preserves Replit proxy routing and managed workflows while maintaining clean modular boundaries.
- Human-in-the-loop approval immutability: every content edit creates a new `content_versions` row and invalidates prior approvals; publishing verifies the exact approved version ID and SHA-256 content hash.
- OAuth tokens are encrypted at rest (AES-256-GCM) in `social_credentials` (zero client RLS policies); durable media lives exclusively in private Supabase Storage buckets with short-lived signed URLs.
- Heavy rendering and scheduled automation run outside request-based web handlers via dedicated workers and Replit Scheduled Deployments.

## User preferences

- Build strictly phase by phase (Phase 0 → Phase 8); never start a phase until the previous phase report is reviewed and approved.
- Never create fake integrations, fake API responses, fake analytics, or hardcoded credentials.
- Brand palette: `#FFFFFF` background, `#101828` primary text, `#E5484D` red accent, `#16A36A` green accent (light theme initially).
- Timezone: `Asia/Kolkata`. Daily cadence: 1 primary content item per day with intelligent format rotation.

## Pointers

- See `docs/PROJECT_BRAIN.md` for all locked product decisions and the full 8-phase roadmap.
- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
