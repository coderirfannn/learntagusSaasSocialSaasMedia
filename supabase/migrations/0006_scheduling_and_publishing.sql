-- Phase 6: Scheduling & Official Meta Instagram Publishing
-- Tables: publishing_jobs, publishing_attempts (append-only), published_media
-- Strictly workspace-isolated with Row Level Security (RLS).

BEGIN;

CREATE TABLE IF NOT EXISTS public.publishing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID NOT NULL REFERENCES public.social_accounts(id) ON DELETE RESTRICT,
  content_post_id UUID NOT NULL REFERENCES public.content_posts(id) ON DELETE RESTRICT,
  approved_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE RESTRICT,
  approved_content_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    status IN (
      'scheduled',
      'queued',
      'creating_containers',
      'waiting_container_ready',
      'publishing',
      'reconciling',
      'published',
      'failed',
      'cancelled',
      'blocked_auth'
    )
  ),
  ig_container_id TEXT,
  ig_child_container_ids JSONB,
  attempt_count INT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts INT NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  next_retry_at TIMESTAMPTZ,
  last_error_code TEXT,
  last_error_message TEXT,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Duplicate prevention: at most one active publishing job per (social_account, content_post)
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_publishing_job_per_post
  ON public.publishing_jobs (social_account_id, content_post_id)
  WHERE status IN (
    'scheduled',
    'queued',
    'creating_containers',
    'waiting_container_ready',
    'publishing',
    'reconciling'
  );

CREATE INDEX IF NOT EXISTS idx_publishing_jobs_status_scheduled
  ON public.publishing_jobs (status, scheduled_for ASC);

CREATE INDEX IF NOT EXISTS idx_publishing_jobs_workspace_scheduled
  ON public.publishing_jobs (workspace_id, scheduled_for DESC);

-- Append-only execution log for every publishing phase & Meta Graph API call
CREATE TABLE IF NOT EXISTS public.publishing_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  publishing_job_id UUID NOT NULL REFERENCES public.publishing_jobs(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL CHECK (attempt_number >= 1),
  phase TEXT NOT NULL CHECK (
    phase IN (
      'verify_approval',
      'create_container',
      'poll_container',
      'publish_media',
      'reconcile'
    )
  ),
  http_status INT,
  meta_error_code TEXT,
  meta_error_subcode TEXT,
  request_summary JSONB,
  response_summary JSONB,
  outcome TEXT NOT NULL CHECK (
    outcome IN (
      'success',
      'retryable_error',
      'fatal_error',
      'timeout_ambiguous'
    )
  ),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_publishing_attempts_job_started
  ON public.publishing_attempts (publishing_job_id, started_at DESC);

-- Confirmed Instagram published media records
CREATE TABLE IF NOT EXISTS public.published_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID NOT NULL REFERENCES public.social_accounts(id) ON DELETE RESTRICT,
  content_post_id UUID NOT NULL REFERENCES public.content_posts(id) ON DELETE RESTRICT,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE RESTRICT,
  publishing_job_id UUID NOT NULL UNIQUE REFERENCES public.publishing_jobs(id) ON DELETE RESTRICT,
  ig_media_id TEXT NOT NULL UNIQUE,
  ig_permalink TEXT,
  media_type TEXT NOT NULL CHECK (media_type IN ('REELS', 'CAROUSEL_ALBUM', 'IMAGE')),
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_published_media_workspace_published
  ON public.published_media (workspace_id, published_at DESC);

-- Enable Row Level Security
ALTER TABLE public.publishing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publishing_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.published_media ENABLE ROW LEVEL SECURITY;

-- RLS Policies: publishing_jobs
DROP POLICY IF EXISTS "publishing_jobs_select_member" ON public.publishing_jobs;
CREATE POLICY "publishing_jobs_select_member" ON public.publishing_jobs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_jobs.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "publishing_jobs_insert_admin" ON public.publishing_jobs;
CREATE POLICY "publishing_jobs_insert_admin" ON public.publishing_jobs
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_jobs.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

DROP POLICY IF EXISTS "publishing_jobs_update_admin" ON public.publishing_jobs;
CREATE POLICY "publishing_jobs_update_admin" ON public.publishing_jobs
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_jobs.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

DROP POLICY IF EXISTS "publishing_jobs_delete_owner" ON public.publishing_jobs;
CREATE POLICY "publishing_jobs_delete_owner" ON public.publishing_jobs
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_jobs.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role = 'owner'
    )
  );

-- RLS Policies: publishing_attempts (append-only: SELECT + INSERT only)
DROP POLICY IF EXISTS "publishing_attempts_select_member" ON public.publishing_attempts;
CREATE POLICY "publishing_attempts_select_member" ON public.publishing_attempts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_attempts.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "publishing_attempts_insert_admin" ON public.publishing_attempts;
CREATE POLICY "publishing_attempts_insert_admin" ON public.publishing_attempts
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = publishing_attempts.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- RLS Policies: published_media (immutable record: SELECT + INSERT only)
DROP POLICY IF EXISTS "published_media_select_member" ON public.published_media;
CREATE POLICY "published_media_select_member" ON public.published_media
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = published_media.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "published_media_insert_admin" ON public.published_media;
CREATE POLICY "published_media_insert_admin" ON public.published_media
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = published_media.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

COMMIT;
