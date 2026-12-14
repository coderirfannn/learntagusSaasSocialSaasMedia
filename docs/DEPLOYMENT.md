# Hosting, Worker & Deployment Architecture

> **Phase 0 Rule:** Do **not** deploy publicly during Phase 0 or early development phases. Production deployment happens only after Phase 8 sign-off.

---

## 1. Infrastructure Topology

| Component | Recommended Host | Why |
|---|---|---|
| **Web App + REST API** (`artifacts/web`, `artifacts/api-server`) | **Replit Autoscale Deployment** (custom domain: `social.learntagus.com`) | Handles web traffic and lightweight API calls cleanly; scales down when idle; zero always-on web VM waste. |
| **PostgreSQL, Auth & Media Storage** | **Dedicated Supabase Project** (Mumbai `ap-south-1` region for lowest latency to `Asia/Kolkata`) | Managed PostgreSQL with RLS, built-in Auth, and private S3-backed Storage with signed URLs. Keeps persistent data and media completely off Replit's ephemeral filesystem. |
| **Scheduled Tasks** (Topic Research, Daily Generation, Publishing Poller, Analytics Sync) | **Replit Scheduled Deployments** *(or n8n calling authenticated endpoints)* | Runs finite cron jobs reliably without an infinite `setInterval` loop inside Autoscale web instances. |
| **Video & Image Rendering Worker** (`workers/media-rendering`) | **Dedicated Worker** — Replit Reserved VM (2+ vCPU / 4 GB RAM) OR external render worker (Remotion Lambda / Fly.io / Railway) | Remotion + Chromium + FFmpeg require sustained CPU/RAM and cannot safely run inside web request handlers. |
| **Workflow Orchestration (Optional)** | **n8n** (self-hosted or n8n Cloud) | Optional visual orchestration layer for triggering research/generation pipelines and sending owner approval notifications (e.g., email/Slack/WhatsApp). Core scheduling & idempotency still live in PostgreSQL + Replit Scheduled Deployments so the app has zero single-point fragility. |

---

## 2. Replit Workspace & Publishing Requirements

### Development Environment (Replit Workspace)
- Web & API services bind to `0.0.0.0` on the workflow-injected `PORT` environment variable.
- Replit's shared reverse proxy routes `/` to `artifacts/web` and `/api` to `artifacts/api-server`.
- Local disk (`/tmp`) may only be used as temporary scratch space during active rendering; final outputs are immediately uploaded to Supabase Storage and temp files cleaned up.

### Required Environment Variables & Secrets (Configured per Phase in Replit Secrets)

| Secret / Env Var | Phase Needed | Scope | Purpose |
|---|---|---|---|
| `SUPABASE_URL` | Phase 1 | Server + Web (public URL) | Dedicated Supabase project URL |
| `SUPABASE_ANON_KEY` | Phase 1 | Web + Server (public anon key, RLS-enforced) | Supabase Auth client |
| `SUPABASE_SERVICE_ROLE_KEY` | Phase 1 | **Server & Workers ONLY** | Privileged server-side writes & signed URL generation |
| `DATABASE_URL` | Phase 1 | **Server & Workers ONLY** | Supabase PostgreSQL pooled connection string |
| `AI_PROVIDER` | Phase 2 | Server & Workers | Active provider (`openai`, `anthropic`, `gemini`, `openrouter`) |
| `AI_API_KEY` | Phase 2 | **Server & Workers ONLY** | Provider API key (or Replit AI Integrations if approved) |
| `TOKEN_ENCRYPTION_KEY` | Phase 5 | **Server & Workers ONLY** | 32-byte base64 key for AES-256-GCM OAuth token encryption |
| `TOKEN_ENCRYPTION_KEY_VERSION` | Phase 5 | Server & Workers | Active key version label (e.g., `v1`) |
| `META_APP_ID` | Phase 5 | Server | Official Meta Developer App ID |
| `META_APP_SECRET` | Phase 5 | **Server ONLY** | Meta OAuth token exchange & webhook HMAC verification |
| `META_WEBHOOK_VERIFY_TOKEN` | Phase 5 | **Server ONLY** | Meta webhook challenge verification |
| `INTERNAL_WORKER_SECRET` | Phase 2 | **Server & Workers ONLY** | HMAC auth between Scheduled Deployments / n8n and API |
| `APP_BASE_URL` | Phase 1 | Server | `https://social.learntagus.com` in prod; dev domain in dev |

---

## 3. Scheduled Job Cadence (Timezone: `Asia/Kolkata`)

| Job | Schedule (IST) | Execution Target |
|---|---|---|
| `workers/topic-discovery` | Daily at 06:00 IST (or 3×/week) | Replit Scheduled Deployment |
| `workers/content-generation` | Daily at 07:30 IST (1 primary item/day per rotation policy) | Replit Scheduled Deployment |
| `workers/media-rendering` | Triggered after content generation (poller every 5 min or queue worker) | Dedicated Render Worker |
| `workers/publishing` | Every 5 minutes (claims `scheduled_for <= now()`) | Replit Scheduled Deployment |
| `workers/analytics` | Every 6 hours (media insights) + Daily 02:00 IST (account insights) + Monday 08:00 IST (weekly report) | Replit Scheduled Deployment |

---

## 4. Estimated Monthly Operating Costs (Assumptions Stated)

**Assumptions:** 1 connected Instagram account (Learntagus), 1 primary content item/day (~30 posts/month: ~12–15 Reels, ~12 Carousels, ~3–6 Single-Image posts), 1–2 admin users, ~2–5 GB total media storage in year 1.

| Service | Tier / Usage Assumption | Estimated Monthly Cost (USD) |
|---|---|---|
| **Replit Hosting** | Autoscale Deployment (web + API) + Scheduled Deployments (lightweight cron runs) | ~$10 – $25 / mo *(included credits on Replit Core/Pro may cover most dev + low-traffic prod)* |
| **Supabase** | Free tier during Phase 1–7 development (500 MB DB, 1 GB Storage); **Pro tier** recommended for production (8 GB DB, 100 GB Storage, daily backups, no project pausing) | $0 (dev) → **$25 / mo** (prod) |
| **AI Provider (LLM)** | ~30 research + generation + caption + QA runs/month (~30k–60k tokens/day) | **$5 – $20 / mo** |
| **Media Rendering Worker** | Option A: Replit Reserved VM (2 vCPU / 4 GB RAM) OR Option B: On-demand Remotion Lambda / Fly.io machine (~15 Reels/month × 2–3 min render each) | **$2 – $10 / mo** (on-demand) OR **$20 – $40 / mo** (always-on Reserved VM) |
| **Voiceover / TTS (Optional)** | If AI voiceover is used for ~15 × 35s Reels (~8–10 mins audio/month) | **$0 – $11 / mo** |
| **n8n (Optional)** | Optional; skip if Replit Scheduled Deployments cover all scheduling | **$0** (if omitted) or **$20 – $24 / mo** (n8n Cloud Starter) |
| **Meta Instagram Graph API** | Official Meta API | **$0** (free) |
| **Custom Domain (`social.learntagus.com`)** | Subdomain CNAME on existing `learntagus.com` DNS | **$0** |

**Estimated Total:**
- **Development (Phases 1–7):** ~$5 – $25 / month (Supabase Free + minimal AI usage + Replit workspace).
- **Production (Lean — on-demand render, no n8n Cloud):** **~$42 – $80 / month**.
- **Production (Always-on Reserved VM render worker + n8n Cloud):** **~$80 – $130 / month**.

> Per Rule 15, no paid services or production deployments will be enabled without your explicit approval.
