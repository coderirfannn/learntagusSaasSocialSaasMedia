# System Architecture — Learntagus Social Studio

## 1. Workspace Inspection Findings (Phase 0)

An inspection of the Replit workspace confirmed:
- **Project state:** Fresh, standalone `pnpm` workspace monorepo (no pre-existing Learntagus learning platform code or data).
- **Runtime:** Node.js `v24.24.0`, `pnpm 10.26.1`, TypeScript `5.9.3`, FFmpeg `6.1.6` pre-installed in the container PATH.
- **Pre-scaffolded packages:**
  - `artifacts/api-server` (`@workspace/api-server`) — Express 5 REST API with Pino structured logging, CORS, cookie parser, esbuild bundler, and `/api/healthz`.
  - `artifacts/mockup-sandbox` — Isolated UI preview server (unused in production).
  - `lib/db` (`@workspace/db`) — Drizzle ORM + `pg` client configured via `DATABASE_URL`.
  - `lib/api-spec`, `lib/api-client-react`, `lib/api-zod` — Contract-first OpenAPI 3.1 + Orval codegen pipeline for React Query hooks and Zod v4 validators.
  - `scripts` (`@workspace/scripts`) — Workspace utility scripts.
- **Missing (by design for Phase 1+):** Web frontend artifact (`artifacts/web`), Supabase project credentials, AI provider keys, Meta App credentials, and worker implementations.

---

## 2. Structure Mapping & Rationale

The Master Build Instructions proposed `apps/` and `packages/`. Because Replit's routing proxy, managed workflows, and TypeScript solution references are wired around `artifacts/` (deployable services) and `lib/` (shared composite libraries), we refine the structure as follows while preserving identical modularity:

| Spec Folder | Workspace Location | Reason for Refinement |
|---|---|---|
| `apps/web/` | `artifacts/web/` *(created in Phase 1)* | Replit serves web artifacts through `artifact.toml` path routing (`/`) and managed workflows. |
| `apps/api/` | `artifacts/api-server/` *(existing)* | Already routed at `/api` behind Replit's shared reverse proxy; avoids duplicate API servers. |
| `packages/*` | `lib/*` | Included in `pnpm-workspace.yaml` and root `tsconfig.json` composite references. |
| `workers/*` | `workers/*` | Standalone Node.js worker entrypoints runnable via Replit Scheduled Deployments or a dedicated background worker. |
| `supabase/*` | `supabase/*` | Standard Supabase CLI layout (`migrations/`, `functions/`, `seed/`). |
| `workflows/n8n/` | `workflows/n8n/` | Version-controlled n8n workflow JSON exports. |
| `templates/*` | `templates/*` | Remotion Reel compositions and HTML/SVG/React Carousel & Single-Image templates. |
| `docs/*` | `docs/*` | Architecture, DB, Meta, security, testing, and deployment documentation. |

---

## 3. High-Level System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                        Browser (social.learntagus.com)                  │
│          React + TypeScript + Vite + Tailwind + shadcn/ui               │
│          (Supabase Auth JWT session, React Query via OpenAPI)           │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTPS (Same-origin /api proxy)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     API Server (artifacts/api-server)                   │
│       Node.js 24 + Express 5 + Zod Validation + Rate Limiting           │
│  • Verifies Supabase Auth JWT & workspace membership                    │
│  • Enforces approval immutability & RBAC                                │
│  • Issues short-lived signed URLs for Supabase Storage                  │
│  • Enqueues async jobs (research, generation, rendering, publishing)    │
│  • Handles Meta OAuth callbacks & verified webhooks                     │
└──────────┬─────────────────────────┬─────────────────────────┬──────────┘
           │                         │                         │
           ▼                         ▼                         ▼
┌─────────────────────┐   ┌─────────────────────┐   ┌─────────────────────┐
│  Dedicated Supabase │   │   AI Service Layer  │   │  Async Workers &    │
│  • PostgreSQL + RLS │   │   (lib/ai-engine)   │   │  Orchestration      │
│  • Supabase Auth    │   │  • Provider-agnostic│   │  • Scheduled Deploys│
│  • Private Storage  │   │    adapter interface│   │  • n8n (optional)   │
│    Buckets          │   │  • Topic Research   │   │  • Dedicated Render │
│                     │   │  • Script / Copy    │   │    Worker (Remotion │
│                     │   │  • Caption & QA     │   │    + FFmpeg)        │
└─────────────────────┘   └─────────────────────┘   └──────────┬──────────┘
                                                               │
                                                               ▼
                                                    ┌─────────────────────┐
                                                    │ Official Meta       │
                                                    │ Instagram Graph API │
                                                    │ • OAuth 2.0         │
                                                    │ • Media Containers  │
                                                    │ • Insights API      │
                                                    └─────────────────────┘
```

---

## 4. Service Boundaries

### 4.1 Frontend (`artifacts/web`, Phase 1)
- Communicates exclusively with `artifacts/api-server` over `/api/*` and with Supabase Auth for login/session refresh.
- Never receives raw OAuth tokens, Supabase `service_role` keys, or AI provider API keys.
- Displays media via short-lived signed URLs (e.g., 15-minute expiry) generated by the API server.

### 4.2 API Server (`artifacts/api-server`)
- Validates every request payload and response with Zod schemas generated from `lib/api-spec/openapi.yaml`.
- Authenticates requests by validating the Supabase JWT (`Authorization: Bearer <token>` or HttpOnly cookie) and resolving the caller's `workspace_members` role.
- Never executes FFmpeg, Remotion rendering, or long LLM pipelines synchronously inside HTTP handlers; instead writes job records to PostgreSQL and triggers/exposes them for workers.

### 4.3 Provider-Independent AI Engine (`lib/ai-engine`)
Exposes four focused, typed interfaces backed by a pluggable `AIProvider` abstraction (OpenAI, Anthropic, Gemini, or OpenRouter configured via server-side env vars):
1. `TopicResearchService` — discovers educational topics, extracts source URLs/evidence, deduplicates against prior `content_topics` via semantic/lexical similarity, and computes the 5-factor score.
2. `ContentGeneratorService` — produces structured JSON conforming to `lib/content-schemas` for Reels (5–7 scenes, 30–40s pacing), Carousels (6–8 slides), or Single-Image posts.
3. `CaptionGeneratorService` — generates Learntagus-voiced captions, hooks, hashtags, and CTAs.
4. `QualityValidatorService` — checks factual clarity, brand-voice compliance, duration/word-count budgets, and policy safety before surfacing a draft for human approval.

### 4.4 Media Rendering Engine (`lib/media-renderer` + `workers/media-rendering`)
- Runs in a dedicated worker process (never inside the web API).
- **Reels:** Remotion renders React-based branded templates (`1080×1920`, 30fps, 30–40s) with timed subtitle tracks and licensed/royalty-free audio/voiceover, muxed/transcoded via FFmpeg to Instagram-compliant H.264/AAC MP4, plus a separate JPEG cover image.
- **Carousels & Single-Image Posts:** Deterministic HTML/React-to-PNG/JPEG rendering (`1080×1350`) using branded templates in `templates/carousel/` and `templates/single-post/`.
- Uploads final outputs directly to private Supabase Storage buckets and records checksums and metadata in `media_assets`.

### 4.5 Automation & Scheduling
- **Finite scheduled tasks** (daily topic discovery, daily content generation, publishing queue poller, hourly/daily analytics sync) run via **Replit Scheduled Deployments** (or external cron/n8n calling authenticated internal job endpoints with HMAC/bearer verification).
- **Never** run an unbounded `setInterval` loop inside a request-based Autoscale web deployment.
- **Daily format rotation policy:** Configurable per workspace in `brand_profiles` (default weekly rotation, e.g., Mon/Wed/Fri Reels, Tue/Thu/Sat Carousels, Sun Single-Image) ensuring **1 primary item per day**.

---

## 5. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Meta App Review & Permissions Delay** | Cannot publish to live Instagram until `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, and `pages_show_list` are approved (or app is used in Development mode by App Admins/Testers). | Build full OAuth + publishing boundary in Phase 5–6; test with the Learntagus Professional account as an App Tester during Meta review; document exact review artifacts (screencast, privacy policy). |
| **Remotion CPU/RAM Pressure on Replit** | Rendering 1080×1920 video with Chromium + FFmpeg can spike memory (>2 GB) and time out web requests. | Isolate rendering in `workers/media-rendering` on a Reserved VM or dedicated external render worker (e.g., Remotion Lambda / Fly.io / Railway worker); enforce job queue with concurrency = 1 initially. |
| **Ambiguous Instagram Publish Timeouts** | Network timeout after Meta accepts `media_publish` could cause duplicate posts on naive retry. | Use idempotency keys on `publishing_jobs`, store `ig_container_id` before publishing, and query Meta's recent media / container status before any retry. |
| **LLM Hallucination in Educational Content** | Inaccurate DSA/CS facts damage Learntagus brand trust. | Require source evidence in `topic_evidence`, run `QualityValidatorService` checks, and enforce mandatory human approval in the Approval Center before anything can be scheduled. |
| **Token Expiration / Revocation** | Long-lived Instagram/Meta tokens expire (~60 days) or can be revoked by password/permission changes. | Store `token_expires_at`, run proactive token refresh checks, surface warnings on Dashboard, and mark jobs as `blocked_auth` instead of blind retries. |
| **Media Hosting Requirement for Meta API** | Meta's `POST /{ig-user-id}/media` requires a publicly fetchable HTTPS URL for images/videos during container ingestion. | Generate short-lived signed Supabase Storage URLs (e.g., 30-minute TTL) solely at container-creation time, keeping the underlying bucket private. |
