# Meta & Instagram Integration Architecture

Learntagus Social Studio integrates **exclusively with the official Meta Instagram Graph API**. No scraping, headless browser automation, unofficial mobile APIs, or Instagram password collection are permitted anywhere in this codebase.

> **Phase 0 Status:** Integration boundary and protocol documented only. No Meta App credentials exist in this workspace, and no Instagram account has been connected.

---

## 1. Prerequisites (Owner Action Required Before Phase 5)

1. **Instagram Professional Account:** Learntagus Instagram account must be a **Business** or **Creator** account linked to a **Facebook Page** where the owner holds full admin control.
2. **Meta Developer App:** Create a Business-type Meta App in Meta for Developers with the **Instagram Graph API** product added.
3. **OAuth Redirect URI:** Register the exact server-side callback URL:
   - Development: `https://<replit-dev-domain>/api/integrations/instagram/callback`
   - Production: `https://social.learntagus.com/api/integrations/instagram/callback`
4. **Required Permissions (Scopes):**
   - `instagram_basic` — read account profile & media metadata
   - `instagram_content_publish` — create containers and publish Reels, Carousels, and single-image posts
   - `instagram_manage_insights` — read media and account insights
   - `pages_show_list` & `pages_read_engagement` — discover the Facebook Page linked to the Instagram Professional account
5. **App Mode & Review:**
   - While in **Development Mode**, only App Admins/Testers (e.g., Learntagus owner account) can connect and publish — sufficient for Phase 5–6 testing.
   - Before general SaaS onboarding, complete **Meta App Review** (privacy policy URL, data deletion callback URL, screencast demonstrating human-in-the-loop publishing).

---

## 2. OAuth 2.0 Connection Flow (`lib/instagram-adapter`)

```text
User clicks "Connect Instagram"
  │
  ▼
GET /api/integrations/instagram/connect
  • Requires authenticated workspace owner/admin
  • Generates cryptographic CSRF `state` (stored server-side with 10m TTL + workspace_id + user_id)
  • Redirects browser to Meta OAuth Dialog (`https://www.facebook.com/v21.0/dialog/oauth`)
  │
  ▼
Meta redirects back to GET /api/integrations/instagram/callback?code=...&state=...
  • Validates & consumes one-time `state`
  • Exchanges `code` server-side for short-lived User Access Token
  • Exchanges short-lived token for 60-day Long-Lived User Access Token
  • Queries `/me/accounts` → resolves linked `instagram_business_account`
  • Encrypts token with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) → stores in `social_credentials`
  • Upserts non-sensitive metadata (`username`, `external_account_id`, `token_expires_at`) in `social_accounts`
  • Redirects browser to `/settings/accounts?connected=instagram` (NEVER passes token in URL/JSON)
```

### Token Lifecycle & Refresh
- Long-lived tokens expire after ~60 days.
- A scheduled job inspects `social_accounts.token_expires_at`:
  - `<= 14 days` remaining: sets `connection_status = 'expiring_soon'` and logs a Dashboard warning.
  - Refreshes token where Meta supports refresh, or prompts owner re-authorization.
  - On `401` / OAuth error code `190` (revoked/expired): sets `connection_status = 'revoked'`, halts pending publishing jobs with status `blocked_auth`, and alerts Dashboard.

---

## 3. Publishing Architecture (Two-Step Container Flow)

Meta's Instagram Graph API publishes content via an asynchronous container workflow. Every step is executed inside `workers/publishing` and logged to `publishing_attempts`.

### Pre-Flight Verification (Mandatory Before Any API Call)
1. Acquire row lock on `publishing_jobs` (`FOR UPDATE SKIP LOCKED`).
2. Load `content_posts` and `content_versions` for `approved_version_id`.
3. Verify `content_posts.approved_version_id === publishing_jobs.approved_version_id`.
4. Recompute SHA-256 `content_hash` and verify it matches `publishing_jobs.approved_content_hash` and the latest `approved` row in `content_approvals`.
5. If any check fails → abort job as `failed` (`APPROVAL_MISMATCH`), never publish.
6. Generate short-lived signed HTTPS URLs (30-minute TTL) from private Supabase Storage buckets for the exact approved media assets.

### Format-Specific Container Flows

#### A. Single-Image Post (`IMAGE`)
1. `POST /{ig-user-id}/media` with `image_url=<signed_url>`, `caption=<approved_caption>`.
2. Persist `ig_container_id` immediately in `publishing_jobs`.
3. Poll `GET /{ig-container-id}?fields=status_code,status` until `FINISHED` (backoff up to 2 min).
4. `POST /{ig-user-id}/media_publish` with `creation_id={ig_container_id}`.

#### B. Carousel (`CAROUSEL_ALBUM`, 2–10 slides, default 6–8)
1. For each slide in `sort_order`: `POST /{ig-user-id}/media` with `image_url=<signed_url>`, `is_carousel_item=true`.
2. Persist ordered `ig_child_container_ids` in `publishing_jobs`.
3. Wait for all child containers to reach `FINISHED`.
4. Create parent container: `POST /{ig-user-id}/media` with `media_type=CAROUSEL`, `children=<comma_separated_child_ids>`, `caption=<approved_caption>`.
5. Persist parent `ig_container_id`, poll until `FINISHED`.
6. `POST /{ig-user-id}/media_publish` with `creation_id={parent_container_id}`.

#### C. Reel (`REELS`, `1080×1920`, 30–40s H.264/AAC MP4)
1. `POST /{ig-user-id}/media` with `media_type=REELS`, `video_url=<signed_video_url>`, `cover_url=<signed_cover_url>`, `caption=<approved_caption>`, `share_to_feed=true`.
2. Persist `ig_container_id` immediately.
3. Poll `GET /{ig-container-id}?fields=status_code,status` with exponential backoff (Reels transcoding takes 15–120s; cap at 5 min).
4. On `FINISHED`: `POST /{ig-user-id}/media_publish` with `creation_id={ig_container_id}`.

---

## 4. Timeout Reconciliation & Duplicate Prevention

A naive retry after a network timeout on `media_publish` can publish the same post twice. Our state machine prevents this:

1. Before calling `media_publish`, set `publishing_jobs.status = 'publishing'`.
2. If `media_publish` times out or returns a `5xx` with ambiguous delivery:
   - Record `publishing_attempts.outcome = 'timeout_ambiguous'`.
   - Transition job to `status = 'reconciling'`.
   - **Reconciliation step:** Query `GET /{ig-container-id}?fields=status_code` (if `PUBLISHED`, Meta accepted it) AND query `GET /{ig-user-id}/media?fields=id,caption,media_type,timestamp,permalink&limit=10` to check if a post matching the caption/timestamp window already exists.
   - If found → record `published_media`, mark job `published`, and **do not retry**.
   - If confirmed not published and container is still `FINISHED` → retry `media_publish` once; if container is `EXPIRED`/`ERROR` → fail cleanly or recreate only if confirmed absent.
3. A failed attempt **never** silently marks a post as published.

---

## 5. Rate Limits & Quotas

- **Content Publishing Limit:** Meta enforces a rolling 24-hour publishing limit (currently 50 API-published posts per 24h; verify via `GET /{ig-user-id}/content_publishing_limit`). With Learntagus's locked cadence of **1 primary post per day**, quota exhaustion will not occur under normal operation.
- **Graph API Call Budgets:** Respect `X-App-Usage` and `X-Business-Use-Case-Usage` response headers; back off automatically if usage exceeds 75%.

---

## 6. Insights & Metric Availability Rules

Never assume every Instagram metric exists for every format or Graph API version. Meta deprecated `impressions` and `plays` on newer API versions in favor of `views` for several media types:

| Metric | Single Image | Carousel | Reels | Storage Handling |
|---|---|---|---|---|
| `reach` | Supported | Supported | Supported | `media_insights.reach` |
| `views` | Supported (v22+) | Supported (v22+) | Supported | `media_insights.views` |
| `impressions` | Version-dependent | Version-dependent | Often unsupported | Store `NULL` if unsupported; never fabricate `0` |
| `likes`, `comments`, `saves`, `shares` | Supported | Supported | Supported | Dedicated integer columns |
| `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time` | N/A | N/A | Supported (Reels only) | `avg_watch_time_ms`, `total_watch_time_ms` (`NULL` for non-Reels) |

**Documented Engagement Rate Formula:**
```text
engagement_rate = (likes + comments + saves + shares) / reach
```
- When `reach` is `0` or `NULL`, store `engagement_rate = NULL` (displayed as `—` in UI, never `NaN` or fake `0%`).
- Always store the exact raw JSON response from Meta in `media_insights.raw_metrics` and `account_insights.raw_metrics` for auditability.
