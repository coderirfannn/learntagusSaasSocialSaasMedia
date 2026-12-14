# Security Architecture — Learntagus Social Studio

Security is built into every layer from Phase 1 onward. No credentials, tokens, or secrets are ever committed to Git or exposed to client bundles.

---

## 1. Authentication & Authorization

- **Identity Provider:** Dedicated Supabase Auth (email/password or magic link; MFA supported).
- **Session Verification:** Every `/api/*` endpoint (except `/api/healthz` and verified webhook endpoints) validates the Supabase JWT server-side and resolves the caller's membership and role in `workspace_members`.
- **RBAC Matrix:**

| Action | `viewer` | `editor` | `admin` | `owner` |
|---|---|---|---|---|
| View dashboard, topics, drafts, analytics | Yes | Yes | Yes | Yes |
| Prioritize/reject topics, edit content drafts | No | Yes | Yes | Yes |
| Trigger topic research / content generation | No | Yes | Yes | Yes |
| Approve / reject content for publishing | No | No | Yes | Yes |
| Schedule / cancel publishing jobs | No | No | Yes | Yes |
| Connect / disconnect Instagram accounts | No | No | Yes | Yes |
| Manage workspace members & billing/settings | No | No | No | Yes |

- **Row Level Security (RLS):** Enabled on all 27 tables in Supabase PostgreSQL. Every user-accessible query is scoped by `workspace_id` via `public.is_workspace_member(...)`.

---

## 2. OAuth Token & Secret Protection

- **Server-side only:** `social_credentials` has RLS enabled with **zero** client policies; only the API server and publishing/analytics workers using the Supabase `service_role` key can read or write it.
- **Encryption at rest:** Access tokens are encrypted before database write using **AES-256-GCM** with:
  - A 32-byte server-side master key (`TOKEN_ENCRYPTION_KEY`) stored in Replit Secrets / production secret manager.
  - A unique 96-bit random IV per token write.
  - Stored authentication tag (`access_token_auth_tag`) verified on decryption.
  - Key version identifier (`encryption_key_version`) to enable zero-downtime key rotation.
- **Zero browser exposure:** No API endpoint ever returns `access_token`, ciphertext, or secret env vars. Error logs and `publishing_attempts.request_summary` explicitly redact `Authorization` headers and `access_token` query parameters.
- **Secret Storage Policy:**
  - Development & production secrets live strictly in **Replit Secrets** (never in `.env` committed to Git).
  - Separate Supabase projects (or strictly separated credentials), Meta apps/redirect URIs, and encryption keys for development vs. production.

---

## 3. Approval Immutability & Publishing Integrity

To guarantee that unapproved or silently modified AI output can never reach Instagram:
1. `content_versions` rows are immutable after creation (no `UPDATE` on content fields).
2. Editing any caption, script, slide, scene, or media link creates a new `content_versions` row (`version_number + 1`), recomputes `content_hash` (SHA-256), updates `content_posts.current_version_id`, and **immediately clears `content_posts.approved_version_id = NULL`** while appending an `invalidated_by_edit` event to `content_approvals`.
3. Scheduling a `publishing_job` copies `approved_version_id` and `approved_content_hash`.
4. Immediately before calling Meta's API, `workers/publishing` re-verifies that:
   - `content_posts.approved_version_id === publishing_jobs.approved_version_id`
   - `content_versions.content_hash === publishing_jobs.approved_content_hash`
   - Every linked `media_assets` row is `ready` and its `sha256_checksum` matches.
5. Every approval decision and publishing attempt is written to append-only audit tables (`content_approvals`, `publishing_attempts`).

---

## 4. API & Webhook Hardening

- **Input Validation:** Strict Zod schemas on all request bodies, query params, and path params; reject unknown fields on privileged endpoints.
- **Rate Limiting:**
  - Per-IP and per-user rate limits on auth, AI generation, and render-trigger endpoints to prevent accidental cost spikes or abuse.
  - Strict concurrency caps on render and AI jobs per workspace.
- **Webhook Authenticity:**
  - Meta webhooks verified via `X-Hub-Signature-256` HMAC-SHA256 using `META_APP_SECRET` with constant-time comparison (`crypto.timingSafeEqual`) over the raw request body.
  - Internal worker / n8n trigger endpoints authenticated via dedicated `INTERNAL_WORKER_SECRET` (HMAC signature + timestamp replay window <= 5 minutes).
- **HTTP Security Headers:** Helmet-equivalent security headers, strict CORS allowlist (only the app origin), and `SameSite=Lax` / `HttpOnly` / `Secure` cookies where used.

---

## 5. Private Media Storage

- All Supabase Storage buckets (`reels`, `carousels`, `single-posts`, `audio-assets`) are **private** (no public bucket listing or permanent public URLs).
- Browser previews receive **15-minute signed URLs** generated only after verifying workspace membership.
- Meta container creation receives **30-minute signed URLs** generated server-side inside `workers/publishing` immediately prior to calling `POST /{ig-user-id}/media`.
- No durable media is ever stored solely on Replit's ephemeral local filesystem.
