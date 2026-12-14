# Testing Strategy — Learntagus Social Studio

No feature may be marked complete until it works and has been verified by real tests appropriate to its phase.

---

## 1. Test Layers

| Layer | Tooling | Scope |
|---|---|---|
| **Static Type & Contract Checks** | `pnpm run typecheck` (`tsc --build` + `tsc --noEmit`), OpenAPI + Orval codegen | Zero TypeScript errors across all libraries and artifacts; API client and Zod schemas stay in sync with `openapi.yaml`. |
| **Unit Tests** | Vitest | Topic deduplication & 5-factor scoring, daily format rotation logic, `content_hash` determinism, AES-256-GCM encryption/decryption roundtrip, engagement rate formula (including `reach = 0` / `NULL`), Zod schema validation. |
| **Database & RLS Tests** | SQL test suite against Supabase dev DB | Workspace isolation (User A cannot read/write User B's rows), `social_credentials` zero client read access, partial unique index blocking duplicate active `publishing_jobs`, approval invalidation on edit. |
| **API Integration Tests** | Supertest / HTTP tests against Express app | Auth JWT verification, RBAC role enforcement, input validation errors (400/401/403), rate limiting, webhook HMAC signature verification (valid, invalid, expired timestamp). |
| **Mocked Boundary Tests (External APIs)** | Deterministic HTTP fixtures (MSW / nock) | Meta OAuth callback handling, container polling (`IN_PROGRESS → FINISHED`, `ERROR`), ambiguous timeout → reconciliation flow (prevents duplicate publish), AI provider failover & schema repair. |
| **Media Render Verification** | Headless worker smoke test + `ffprobe` | Rendered Reel is `1080×1920`, H.264/AAC MP4, 30–40s duration, valid audio stream, separate cover JPEG; Carousel slides are `1080×1350` PNG/JPEG. |
| **End-to-End UI Verification** | Browser verification against running Replit preview | Login, Dashboard states, Topic prioritize/reject, Content Studio edit → approval invalidation, Approval Center preview & approve, Publishing Queue status display. |

---

## 2. Phase-by-Phase Acceptance Gates

- **Phase 0:** `pnpm run typecheck` passes; all 8 docs + initial structure exist; no fake data/credentials; owner approves architecture.
- **Phase 1:** Auth login/logout works with Supabase Auth; RLS isolates workspaces; Dashboard loads live DB state with zero console errors.
- **Phase 2:** Real topic research run stores `research_runs`, `content_topics`, and `topic_evidence`; duplicate topics rejected; prioritize/reject persists.
- **Phase 3:** AI generates valid Reel script, Carousel, and Single-Image drafts conforming to Zod schemas; daily format rotation enforces 1 item/day; Content Studio edits create new `content_versions`.
- **Phase 4:** Worker renders a real `1080×1920` Reel MP4 + cover and `1080×1350` Carousel slides, uploads to private Supabase Storage, and previews via signed URLs.
- **Phase 5:** Editing a post invalidates approval; approving locks exact `content_version_id` and `content_hash`; Meta OAuth flow connects a test Professional account and stores encrypted tokens without exposing them to browser.
- **Phase 6:** Scheduled job verifies exact approved version, runs container flow + reconciliation test, prevents duplicate jobs, and logs every attempt.
- **Phase 7:** Analytics sync stores real Meta metrics (preserving `NULL` for unsupported fields), computes documented engagement rate, and generates weekly summary.
- **Phase 8:** Full security checklist, RLS penetration tests, failure/retry drills, and production readiness sign-off.
