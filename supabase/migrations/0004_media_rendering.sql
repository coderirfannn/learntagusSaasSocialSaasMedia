-- Phase 4: Media Assets, Content Asset Links & Asynchronous Render Jobs
-- Tables: media_assets, content_asset_links, render_jobs
-- All durable media lives in private Supabase Storage buckets accessed via signed URLs.

-- 1. media_assets
CREATE TABLE IF NOT EXISTS public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  asset_type TEXT NOT NULL CHECK (
    asset_type IN (
      'reel_video',
      'reel_cover',
      'carousel_slide',
      'single_image',
      'voiceover_audio',
      'background_music'
    )
  ),
  storage_bucket TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  width INT,
  height INT,
  duration_ms INT,
  sha256_checksum TEXT NOT NULL,
  license_metadata JSONB,
  render_status TEXT NOT NULL DEFAULT 'ready' CHECK (
    render_status IN ('pending', 'rendering', 'ready', 'failed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_media_assets_bucket_path UNIQUE (storage_bucket, storage_path)
);

CREATE INDEX IF NOT EXISTS idx_media_assets_workspace_created
  ON public.media_assets (workspace_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_media_assets_updated_at ON public.media_assets;
CREATE TRIGGER trg_media_assets_updated_at
  BEFORE UPDATE ON public.media_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. content_asset_links
CREATE TABLE IF NOT EXISTS public.content_asset_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE CASCADE,
  media_asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (
    role IN ('primary_video', 'cover_image', 'carousel_slide', 'single_image', 'audio_track')
  ),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_asset_links_version_role_order UNIQUE (content_version_id, role, sort_order)
);

CREATE INDEX IF NOT EXISTS idx_content_asset_links_version
  ON public.content_asset_links (content_version_id, role, sort_order ASC);

-- 3. render_jobs (Asynchronous rendering queue for isolated worker execution)
CREATE TABLE IF NOT EXISTS public.render_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_post_id UUID NOT NULL REFERENCES public.content_posts(id) ON DELETE CASCADE,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('reel', 'carousel', 'single_image')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'rendering', 'completed', 'failed')
  ),
  assets_produced INT NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_render_jobs_workspace_post
  ON public.render_jobs (workspace_id, content_post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_render_jobs_status
  ON public.render_jobs (status, created_at ASC);

DROP TRIGGER IF EXISTS trg_render_jobs_updated_at ON public.render_jobs;
CREATE TRIGGER trg_render_jobs_updated_at
  BEFORE UPDATE ON public.render_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_asset_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.render_jobs ENABLE ROW LEVEL SECURITY;

-- media_assets policies
DROP POLICY IF EXISTS "media_assets_select_member" ON public.media_assets;
CREATE POLICY "media_assets_select_member"
  ON public.media_assets FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "media_assets_write_editor" ON public.media_assets;
CREATE POLICY "media_assets_write_editor"
  ON public.media_assets FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']))
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- content_asset_links policies
DROP POLICY IF EXISTS "content_asset_links_select_member" ON public.content_asset_links;
CREATE POLICY "content_asset_links_select_member"
  ON public.content_asset_links FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_asset_links_write_editor" ON public.content_asset_links;
CREATE POLICY "content_asset_links_write_editor"
  ON public.content_asset_links FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']))
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- render_jobs policies
DROP POLICY IF EXISTS "render_jobs_select_member" ON public.render_jobs;
CREATE POLICY "render_jobs_select_member"
  ON public.render_jobs FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "render_jobs_write_editor" ON public.render_jobs;
CREATE POLICY "render_jobs_write_editor"
  ON public.render_jobs FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']))
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));
