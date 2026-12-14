# Database Design — Learntagus Social Studio

Target database: **Dedicated Supabase PostgreSQL** (PostgreSQL 15+) with **Row Level Security (RLS)** enabled on every user-accessible table. All migrations will be authored as versioned SQL files in `supabase/migrations/` and mirrored in Drizzle schema definitions (`lib/db/src/schema/`) for type-safe server queries.

---

## 1. Design Principles

1. **Multi-tenant workspace isolation:** Every domain table carries `workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE`, indexed and enforced by RLS policies via `workspace_members`.
2. **UUID primary keys:** `gen_random_uuid()` on all primary keys to prevent enumeration.
3. **Timestamps everywhere:** `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, plus `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` maintained via trigger on mutable tables.
4. **Immutable content versions:** Editing any post creates a new row in `content_versions` (`version_number` monotonically increasing per `content_post_id`) and sets `content_posts.approved_version_id = NULL` (invalidating prior approvals).
5. **Idempotency & duplicate prevention:** Unique constraints on `publishing_jobs.idempotency_key` and partial unique indexes preventing more than one active scheduled/running job per `(social_account_id, content_post_id)`.
6. **Secret isolation:** `social_credentials` stores AES-256-GCM encrypted token ciphertext + IV + key version and has **zero** client-side RLS `SELECT` policies (server-side service role only).

---

## 2. Entity Relationship Overview

```text
workspaces ──< workspace_members (user_id -> auth.users)
    ├──< social_accounts ──< social_credentials (server-only, encrypted)
    ├──< brand_profiles
    ├──< brand_templates
    ├──< research_runs ──< research_sources
    │         └──< content_topics ──< topic_evidence
    │                   └──< topic_feedback
    ├──< content_posts (current_version_id, approved_version_id)
    │         ├──< content_versions (immutable snapshots + content_hash)
    │         │         ├──< content_slides (for carousels / single-image)
    │         │         ├──< content_scenes (for reels)
    │         │         ├──< content_asset_links >── media_assets
    │         │         └──< content_approvals (audit trail)
    │         └──< publishing_jobs ──< publishing_attempts
    │                   └──< published_media ──< media_insights
    │                             └──< content_performance_scores
    ├──< account_insights
    ├──< analytics_reports
    └──< automation_runs ──< automation_events
```

---

## 3. Complete Table Specifications (27 Entities)

### A. Tenancy & Access Control

#### 1. `workspaces`
- `id UUID PK`
- `name TEXT NOT NULL`
- `slug TEXT NOT NULL UNIQUE`
- `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'`
- `created_by UUID NOT NULL` (references `auth.users(id)`)
- `created_at`, `updated_at`

#### 2. `workspace_members`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `user_id UUID NOT NULL` (references `auth.users(id)`)
- `role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer'))`
- `created_at`, `updated_at`
- **Constraints:** `UNIQUE (workspace_id, user_id)`
- **Indexes:** `(user_id, workspace_id)`

---

### B. Connected Social Accounts & Encrypted Credentials

#### 3. `social_accounts`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `platform TEXT NOT NULL CHECK (platform IN ('instagram'))`
- `external_account_id TEXT NOT NULL` (Instagram Business/Creator Account ID)
- `facebook_page_id TEXT` (Linked Meta Page ID required for Graph API)
- `username TEXT NOT NULL`
- `account_type TEXT CHECK (account_type IN ('BUSINESS', 'MEDIA_CREATOR'))`
- `profile_picture_url TEXT`
- `connection_status TEXT NOT NULL CHECK (connection_status IN ('connected', 'expiring_soon', 'expired', 'revoked', 'disconnected'))`
- `scopes TEXT[] NOT NULL DEFAULT '{}'`
- `token_expires_at TIMESTAMPTZ`
- `last_synced_at TIMESTAMPTZ`
- `created_at`, `updated_at`
- **Constraints:** `UNIQUE (workspace_id, platform, external_account_id)`

#### 4. `social_credentials` *(Server-side only — NO client RLS read policy)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID NOT NULL UNIQUE FK -> social_accounts(id) ON DELETE CASCADE`
- `access_token_ciphertext TEXT NOT NULL` (AES-256-GCM base64)
- `access_token_iv TEXT NOT NULL`
- `access_token_auth_tag TEXT NOT NULL`
- `encryption_key_version TEXT NOT NULL`
- `token_type TEXT NOT NULL DEFAULT 'bearer'`
- `expires_at TIMESTAMPTZ`
- `rotated_at TIMESTAMPTZ`
- `created_at`, `updated_at`

---

### C. Brand Identity & Templates

#### 5. `brand_profiles`
- `id UUID PK`
- `workspace_id UUID NOT NULL UNIQUE FK -> workspaces(id) ON DELETE CASCADE`
- `brand_name TEXT NOT NULL DEFAULT 'Learntagus'`
- `voice_guidelines TEXT NOT NULL`
- `target_audience TEXT NOT NULL`
- `content_pillars JSONB NOT NULL` (array of pillar configs & weights)
- `format_rotation_policy JSONB NOT NULL` (e.g., daily cadence = 1, weekly day-to-format map)
- `visual_tokens JSONB NOT NULL` (`#FFFFFF`, `#101828`, `#E5484D`, `#16A36A`, fonts)
- `default_hashtags TEXT[] NOT NULL DEFAULT '{}'`
- `default_cta TEXT`
- `posting_window_ist JSONB NOT NULL` (e.g., `{"preferredHour": 19, "preferredMinute": 0}`)
- `created_at`, `updated_at`

#### 6. `brand_templates`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `name TEXT NOT NULL`
- `format TEXT NOT NULL CHECK (format IN ('reel', 'carousel', 'single_image'))`
- `template_key TEXT NOT NULL` (maps to `templates/<format>/<key>`)
- `version INT NOT NULL DEFAULT 1`
- `config JSONB NOT NULL` (dimensions, font scale, safe margins, scene/slide limits)
- `is_active BOOLEAN NOT NULL DEFAULT true`
- `created_at`, `updated_at`
- **Constraints:** `UNIQUE (workspace_id, template_key, version)`

---

### D. Topic Research

#### 7. `research_runs`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual', 'n8n'))`
- `status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed'))`
- `pillar_focus TEXT`
- `topics_discovered INT NOT NULL DEFAULT 0`
- `topics_accepted INT NOT NULL DEFAULT 0`
- `error_message TEXT`
- `started_at TIMESTAMPTZ`
- `completed_at TIMESTAMPTZ`
- `created_at`
- **Indexes:** `(workspace_id, created_at DESC)`

#### 8. `research_sources`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `name TEXT NOT NULL`
- `source_type TEXT NOT NULL CHECK (source_type IN ('rss', 'documentation', 'curriculum', 'trend_query', 'manual_seed'))`
- `url TEXT`
- `pillar TEXT NOT NULL`
- `reliability_weight NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (reliability_weight BETWEEN 0 AND 1)`
- `is_active BOOLEAN NOT NULL DEFAULT true`
- `created_at`, `updated_at`

#### 9. `content_topics`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `research_run_id UUID FK -> research_runs(id) ON DELETE SET NULL`
- `title TEXT NOT NULL`
- `normalized_slug TEXT NOT NULL` (for deduplication)
- `pillar TEXT NOT NULL`
- `summary TEXT NOT NULL`
- `recommended_format TEXT NOT NULL CHECK (recommended_format IN ('reel', 'carousel', 'single_image'))`
- `score_relevance NUMERIC(4,2) NOT NULL CHECK (score_relevance BETWEEN 0 AND 10)`
- `score_educational NUMERIC(4,2) NOT NULL CHECK (score_educational BETWEEN 0 AND 10)`
- `score_originality NUMERIC(4,2) NOT NULL CHECK (score_originality BETWEEN 0 AND 10)`
- `score_evidence NUMERIC(4,2) NOT NULL CHECK (score_evidence BETWEEN 0 AND 10)`
- `score_brand_fit NUMERIC(4,2) NOT NULL CHECK (score_brand_fit BETWEEN 0 AND 10)`
- `composite_score NUMERIC(4,2) NOT NULL`
- `status TEXT NOT NULL CHECK (status IN ('discovered', 'shortlisted', 'prioritized', 'used', 'rejected', 'duplicate'))`
- `priority_boost INT NOT NULL DEFAULT 0`
- `used_at TIMESTAMPTZ`
- `created_at`, `updated_at`
- **Constraints:** `UNIQUE (workspace_id, normalized_slug)`
- **Indexes:** `(workspace_id, status, composite_score DESC)`

#### 10. `topic_evidence`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `topic_id UUID NOT NULL FK -> content_topics(id) ON DELETE CASCADE`
- `research_source_id UUID FK -> research_sources(id) ON DELETE SET NULL`
- `source_title TEXT NOT NULL`
- `source_url TEXT`
- `excerpt TEXT NOT NULL`
- `captured_at TIMESTAMPTZ NOT NULL DEFAULT now()`

#### 11. `topic_feedback`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `topic_id UUID NOT NULL FK -> content_topics(id) ON DELETE CASCADE`
- `user_id UUID NOT NULL`
- `action TEXT NOT NULL CHECK (action IN ('prioritize', 'reject', 'restore', 'note'))`
- `reason TEXT`
- `created_at`

---

### E. Content Studio, Versioning & Media Assets

#### 12. `content_posts`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID FK -> social_accounts(id) ON DELETE SET NULL`
- `topic_id UUID FK -> content_topics(id) ON DELETE SET NULL`
- `format TEXT NOT NULL CHECK (format IN ('reel', 'carousel', 'single_image'))`
- `target_date DATE` (in `Asia/Kolkata`, enforces 1 primary item/day planning)
- `status TEXT NOT NULL CHECK (status IN ('draft', 'rendering', 'pending_approval', 'changes_requested', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'archived'))`
- `current_version_id UUID` (FK -> `content_versions(id)` added via deferrable/alter constraint)
- `approved_version_id UUID` (FK -> `content_versions(id)`; MUST be cleared on any edit)
- `created_by UUID`
- `created_at`, `updated_at`
- **Indexes:** `(workspace_id, status, target_date DESC)`

#### 13. `content_versions` *(Immutable once created)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `content_post_id UUID NOT NULL FK -> content_posts(id) ON DELETE CASCADE`
- `version_number INT NOT NULL CHECK (version_number >= 1)`
- `title TEXT NOT NULL`
- `hook TEXT`
- `caption TEXT NOT NULL`
- `hashtags TEXT[] NOT NULL DEFAULT '{}'`
- `cta TEXT`
- `structured_payload JSONB NOT NULL` (full validated script/slides/post JSON)
- `content_hash TEXT NOT NULL` (SHA-256 of canonical content + asset refs for exact-version verification)
- `ai_provider TEXT`
- `ai_model TEXT`
- `qa_report JSONB` (output of `QualityValidatorService`)
- `created_by UUID` (NULL if system-generated)
- `created_at`
- **Constraints:** `UNIQUE (content_post_id, version_number)`

#### 14. `content_slides` *(Carousels & Single-Image Posts)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `content_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE CASCADE`
- `slide_index INT NOT NULL CHECK (slide_index >= 1)`
- `slide_role TEXT NOT NULL CHECK (slide_role IN ('cover', 'explanation', 'example', 'summary', 'cta', 'single'))`
- `headline TEXT NOT NULL`
- `body_text TEXT`
- `code_snippet TEXT`
- `visual_notes TEXT`
- `created_at`
- **Constraints:** `UNIQUE (content_version_id, slide_index)`

#### 15. `content_scenes` *(Reels: 5–7 scenes, 30–40s total)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `content_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE CASCADE`
- `scene_index INT NOT NULL CHECK (scene_index >= 1)`
- `start_ms INT NOT NULL CHECK (start_ms >= 0)`
- `duration_ms INT NOT NULL CHECK (duration_ms > 0)`
- `narration_text TEXT NOT NULL`
- `subtitle_text TEXT NOT NULL`
- `on_screen_text TEXT`
- `visual_cue TEXT`
- `created_at`
- **Constraints:** `UNIQUE (content_version_id, scene_index)`

#### 16. `media_assets`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `asset_type TEXT NOT NULL CHECK (asset_type IN ('reel_video', 'reel_cover', 'carousel_slide', 'single_image', 'voiceover_audio', 'background_music'))`
- `storage_bucket TEXT NOT NULL`
- `storage_path TEXT NOT NULL`
- `mime_type TEXT NOT NULL`
- `file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0)`
- `width INT`
- `height INT`
- `duration_ms INT`
- `sha256_checksum TEXT NOT NULL`
- `license_metadata JSONB` (required for audio/voice assets)
- `render_status TEXT NOT NULL CHECK (render_status IN ('pending', 'rendering', 'ready', 'failed'))`
- `created_at`, `updated_at`
- **Constraints:** `UNIQUE (storage_bucket, storage_path)`

#### 17. `content_asset_links`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `content_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE CASCADE`
- `media_asset_id UUID NOT NULL FK -> media_assets(id) ON DELETE CASCADE`
- `role TEXT NOT NULL CHECK (role IN ('primary_video', 'cover_image', 'carousel_slide', 'single_image', 'audio_track'))`
- `sort_order INT NOT NULL DEFAULT 0`
- `created_at`
- **Constraints:** `UNIQUE (content_version_id, role, sort_order)`

---

### F. Approvals & Audit Trail

#### 18. `content_approvals` *(Append-only audit log)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `content_post_id UUID NOT NULL FK -> content_posts(id) ON DELETE CASCADE`
- `content_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE CASCADE`
- `decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'regeneration_requested', 'invalidated_by_edit'))`
- `decided_by UUID NOT NULL`
- `notes TEXT`
- `version_content_hash TEXT NOT NULL`
- `created_at`
- **Indexes:** `(content_post_id, created_at DESC)`

---

### G. Publishing Queue & Execution

#### 19. `publishing_jobs`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID NOT NULL FK -> social_accounts(id) ON DELETE RESTRICT`
- `content_post_id UUID NOT NULL FK -> content_posts(id) ON DELETE RESTRICT`
- `approved_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE RESTRICT`
- `approved_content_hash TEXT NOT NULL`
- `idempotency_key TEXT NOT NULL UNIQUE`
- `scheduled_for TIMESTAMPTZ NOT NULL`
- `status TEXT NOT NULL CHECK (status IN ('scheduled', 'queued', 'creating_containers', 'waiting_container_ready', 'publishing', 'reconciling', 'published', 'failed', 'cancelled', 'blocked_auth'))`
- `ig_container_id TEXT` (persisted immediately after Meta container creation)
- `ig_child_container_ids JSONB` (for carousels)
- `attempt_count INT NOT NULL DEFAULT 0`
- `max_attempts INT NOT NULL DEFAULT 3`
- `next_retry_at TIMESTAMPTZ`
- `last_error_code TEXT`
- `last_error_message TEXT`
- `locked_at TIMESTAMPTZ`
- `locked_by TEXT`
- `created_at`, `updated_at`
- **Partial Unique Index (Duplicate Prevention):**
  `CREATE UNIQUE INDEX uq_active_publishing_job_per_post ON publishing_jobs (social_account_id, content_post_id) WHERE status IN ('scheduled', 'queued', 'creating_containers', 'waiting_container_ready', 'publishing', 'reconciling');`
- **Indexes:** `(status, scheduled_for ASC)`

#### 20. `publishing_attempts` *(Append-only execution log)*
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `publishing_job_id UUID NOT NULL FK -> publishing_jobs(id) ON DELETE CASCADE`
- `attempt_number INT NOT NULL`
- `phase TEXT NOT NULL CHECK (phase IN ('verify_approval', 'create_container', 'poll_container', 'publish_media', 'reconcile'))`
- `http_status INT`
- `meta_error_code TEXT`
- `meta_error_subcode TEXT`
- `request_summary JSONB` (sanitized — never contains tokens)
- `response_summary JSONB`
- `outcome TEXT NOT NULL CHECK (outcome IN ('success', 'retryable_error', 'fatal_error', 'timeout_ambiguous'))`
- `started_at TIMESTAMPTZ NOT NULL`
- `finished_at TIMESTAMPTZ`

#### 21. `published_media`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID NOT NULL FK -> social_accounts(id) ON DELETE RESTRICT`
- `content_post_id UUID NOT NULL FK -> content_posts(id) ON DELETE RESTRICT`
- `content_version_id UUID NOT NULL FK -> content_versions(id) ON DELETE RESTRICT`
- `publishing_job_id UUID NOT NULL UNIQUE FK -> publishing_jobs(id) ON DELETE RESTRICT`
- `ig_media_id TEXT NOT NULL UNIQUE`
- `ig_permalink TEXT`
- `media_type TEXT NOT NULL CHECK (media_type IN ('REELS', 'CAROUSEL_ALBUM', 'IMAGE'))`
- `published_at TIMESTAMPTZ NOT NULL`
- `created_at`

---

### H. Analytics & Reporting

#### 22. `media_insights`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `published_media_id UUID NOT NULL FK -> published_media(id) ON DELETE CASCADE`
- `captured_at TIMESTAMPTZ NOT NULL`
- `reach INT`
- `impressions INT` (NULL where unsupported by Meta API for format/version)
- `likes INT`
- `comments INT`
- `saves INT`
- `shares INT`
- `views INT` (unified video/reel views per current Meta Insights API)
- `avg_watch_time_ms INT` (NULL where unsupported)
- `total_watch_time_ms BIGINT` (NULL where unsupported)
- `engagement_rate NUMERIC(6,4)` *(formula: `(likes + comments + saves + shares) / NULLIF(reach, 0)`)*
- `raw_metrics JSONB NOT NULL` (exact Meta API response for auditability)
- `created_at`
- **Indexes:** `(published_media_id, captured_at DESC)`

#### 23. `account_insights`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID NOT NULL FK -> social_accounts(id) ON DELETE CASCADE`
- `metric_date DATE NOT NULL` (in `Asia/Kolkata`)
- `followers_count INT`
- `follows_count INT`
- `media_count INT`
- `reach_day INT`
- `profile_views_day INT`
- `raw_metrics JSONB NOT NULL`
- `created_at`
- **Constraints:** `UNIQUE (social_account_id, metric_date)`

#### 24. `analytics_reports`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `social_account_id UUID NOT NULL FK -> social_accounts(id) ON DELETE CASCADE`
- `report_type TEXT NOT NULL CHECK (report_type IN ('weekly', 'monthly', 'custom'))`
- `period_start DATE NOT NULL`
- `period_end DATE NOT NULL`
- `summary_metrics JSONB NOT NULL`
- `top_performing_media_ids UUID[] NOT NULL DEFAULT '{}'`
- `narrative_summary TEXT`
- `created_at`
- **Constraints:** `UNIQUE (social_account_id, report_type, period_start, period_end)`

#### 25. `content_performance_scores`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `published_media_id UUID NOT NULL UNIQUE FK -> published_media(id) ON DELETE CASCADE`
- `format TEXT NOT NULL`
- `pillar TEXT NOT NULL`
- `score_overall NUMERIC(5,2) NOT NULL`
- `score_components JSONB NOT NULL`
- `computed_at TIMESTAMPTZ NOT NULL`

---

### I. Automation & Observability

#### 26. `automation_runs`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `worker_name TEXT NOT NULL CHECK (worker_name IN ('topic-discovery', 'content-generation', 'media-rendering', 'quality-validation', 'publishing', 'analytics'))`
- `trigger_source TEXT NOT NULL CHECK (trigger_source IN ('scheduled_deployment', 'n8n', 'manual_api', 'retry'))`
- `status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'partial'))`
- `idempotency_key TEXT UNIQUE`
- `started_at TIMESTAMPTZ`
- `finished_at TIMESTAMPTZ`
- `summary JSONB`
- `error_message TEXT`
- `created_at`
- **Indexes:** `(workspace_id, worker_name, created_at DESC)`

#### 27. `automation_events`
- `id UUID PK`
- `workspace_id UUID NOT NULL FK -> workspaces(id) ON DELETE CASCADE`
- `automation_run_id UUID FK -> automation_runs(id) ON DELETE CASCADE`
- `severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error'))`
- `event_type TEXT NOT NULL`
- `entity_type TEXT`
- `entity_id UUID`
- `message TEXT NOT NULL`
- `metadata JSONB`
- `created_at`
- **Indexes:** `(workspace_id, severity, created_at DESC)`

---

## 4. Row Level Security (RLS) Policy Pattern

Every user-accessible table enables RLS (`ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;`) and uses a helper function:

```sql
CREATE OR REPLACE FUNCTION public.is_workspace_member(target_workspace_id UUID, allowed_roles TEXT[] DEFAULT ARRAY['owner','admin','editor','viewer'])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = target_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = ANY(allowed_roles)
  );
$$;
```

- **Read access (`SELECT`):** Allowed when `is_workspace_member(workspace_id)` is true (except `social_credentials`, which denies all client access).
- **Write access (`INSERT`/`UPDATE`/`DELETE`):** Scoped to `ARRAY['owner','admin','editor']` for content/topics, and `ARRAY['owner','admin']` for workspace settings, social accounts, and approvals.
- **Privileged worker/API writes:** Executed server-side with the Supabase `service_role` key after explicit application-level authorization checks.

---

## 5. Phased Migration Rollout

Migrations will **not** be applied all at once in Phase 0:
- **Phase 1:** `0001_core_tenancy_and_brand.sql` (`workspaces`, `workspace_members`, `brand_profiles`, `brand_templates`, `automation_runs`, `automation_events`, RLS helpers)
- **Phase 2:** `0002_topic_research.sql` (`research_runs`, `research_sources`, `content_topics`, `topic_evidence`, `topic_feedback`)
- **Phase 3:** `0003_content_studio.sql` (`content_posts`, `content_versions`, `content_slides`, `content_scenes`)
- **Phase 4:** `0004_media_assets.sql` (`media_assets`, `content_asset_links`)
- **Phase 5:** `0005_approvals_and_social_accounts.sql` (`content_approvals`, `social_accounts`, `social_credentials`)
- **Phase 6:** `0006_publishing_queue.sql` (`publishing_jobs`, `publishing_attempts`, `published_media`)
- **Phase 7:** `0007_analytics.sql` (`media_insights`, `account_insights`, `analytics_reports`, `content_performance_scores`)
