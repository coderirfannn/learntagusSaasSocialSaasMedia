# Learntagus Social Studio

Standalone social media automation SaaS for the **Learntagus** brand (`social.learntagus.com`).

Learntagus Social Studio researches educational topics in programming, DSA, web development, placement preparation, and computer science fundamentals; generates Instagram Reels, Carousels, and single-image posts; renders media assets; manages human-in-the-loop approvals; publishes approved versions via the official Meta Instagram API; and tracks post- and account-level analytics.

> **Standalone product:** This repository is completely independent from the Learntagus learning platform and does not share databases, sessions, or deployment units with it.

## Current Status

- **Active Phase:** Phase 0 — Project Foundation & Architecture (complete, awaiting review and approval before Phase 1).
- **Production Deployment:** Not deployed (per Phase 0 rules).
- **External Integrations:** Boundaries documented; no Instagram account connected, no OAuth credentials configured, no fake data seeded.

## Repository Structure

This repository builds on Replit's `pnpm` workspace monorepo. The table below maps the target architecture to the workspace layout:

| Directory | Role | Phase |
|---|---|---|
| `artifacts/web/` | React + TypeScript + Vite + Tailwind + shadcn/ui web app (`apps/web` equivalent; bootstrapped in Phase 1) | Phase 1 |
| `artifacts/api-server/` | Node.js + Express 5 + TypeScript REST API (`apps/api` equivalent) | Phase 1+ |
| `lib/db/` | Drizzle ORM + PostgreSQL client and schema definitions | Phase 1+ |
| `lib/api-spec/` | OpenAPI 3.1 contract + Orval codegen | Phase 1+ |
| `lib/api-client-react/` | Generated React Query hooks | Phase 1+ |
| `lib/api-zod/` | Generated Zod v4 request/response validators | Phase 1+ |
| `lib/ai-engine/` | Provider-independent AI service layer (research, drafting, captions, QA) | Phase 2–3 |
| `lib/brand-system/` | Learntagus brand tokens, typography, and voice rules | Phase 1 / 3 |
| `lib/content-schemas/` | Shared Zod schemas for Reels scripts, carousels, scenes, and posts | Phase 3 |
| `lib/instagram-adapter/` | Official Meta Graph / Instagram API client & OAuth boundary | Phase 5–6 |
| `lib/media-renderer/` | Remotion + FFmpeg Reel & Carousel rendering engine | Phase 4 |
| `workers/` | Dedicated worker entrypoints (`topic-discovery`, `content-generation`, `media-rendering`, `quality-validation`, `publishing`, `analytics`) | Phase 2–7 |
| `supabase/` | SQL migrations (`migrations/`), Edge Functions (`functions/`), and seed scripts (`seed/`) | Phase 1+ |
| `workflows/n8n/` | Exported n8n workflow blueprints for orchestration | Phase 2+ |
| `templates/` | Branded templates for `reels/`, `carousel/`, and `single-post/` | Phase 4 |
| `docs/` | Architecture, database, Meta integration, security, testing, and deployment docs | Phase 0 |

## Documentation Index

- [`docs/PROJECT_BRAIN.md`](docs/PROJECT_BRAIN.md) — Locked product decisions, operating rules, brand system, and phased roadmap.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System architecture, monorepo mapping, data flow, worker model, and technical risks.
- [`docs/DATABASE.md`](docs/DATABASE.md) — Normalized PostgreSQL / Supabase schema (27 tables), relationships, constraints, indexes, and RLS policies.
- [`docs/META_INTEGRATION.md`](docs/META_INTEGRATION.md) — Official Meta Instagram OAuth, container publishing flow, reconciliation, rate limits, and metric availability.
- [`docs/SECURITY.md`](docs/SECURITY.md) — Threat model, RLS, token encryption at rest, approval immutability, webhook verification, and secret management.
- [`docs/TESTING.md`](docs/TESTING.md) — Testing strategy per phase, test categories, and acceptance gates.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Replit hosting, Supabase setup, Scheduled Deployments, rendering worker infrastructure, and cost estimates.

## Local Development Commands

```bash
# Typecheck all workspace packages
pnpm run typecheck

# Regenerate API schemas & React Query hooks from OpenAPI
pnpm --filter @workspace/api-spec run codegen
```

> Do not run `pnpm dev` at the workspace root. Replit manages services through configured artifact workflows.
