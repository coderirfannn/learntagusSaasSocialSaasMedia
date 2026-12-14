-- Phase 3: AI Content Generation, Immutable Versioning & Content Studio
-- Tables: content_posts, content_versions, content_slides, content_scenes
-- Strictly isolated to the dedicated Learntagus Social Studio Supabase project.

-- 1. content_posts
CREATE TABLE IF NOT EXISTS public.content_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID,
  topic_id UUID REFERENCES public.content_topics(id) ON DELETE SET NULL,
  format TEXT NOT NULL CHECK (format IN ('reel', 'carousel', 'single_image')),
  target_date DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN (
      'draft',
      'rendering',
      'pending_approval',
      'changes_requested',
      'approved',
      'scheduled',
      'publishing',
      'published',
      'failed',
      'archived'
    )
  ),
  current_version_id UUID,
  approved_version_id UUID,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_posts_workspace_status_date
  ON public.content_posts (workspace_id, status, target_date DESC);

CREATE INDEX IF NOT EXISTS idx_content_posts_workspace_created
  ON public.content_posts (workspace_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_content_posts_updated_at ON public.content_posts;
CREATE TRIGGER trg_content_posts_updated_at
  BEFORE UPDATE ON public.content_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. content_versions (Immutable once created)
CREATE TABLE IF NOT EXISTS public.content_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_post_id UUID NOT NULL REFERENCES public.content_posts(id) ON DELETE CASCADE,
  version_number INT NOT NULL CHECK (version_number >= 1),
  title TEXT NOT NULL,
  hook TEXT,
  caption TEXT NOT NULL,
  hashtags TEXT[] NOT NULL DEFAULT '{}',
  cta TEXT,
  structured_payload JSONB NOT NULL,
  content_hash TEXT NOT NULL,
  ai_provider TEXT,
  ai_model TEXT,
  qa_report JSONB,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_versions_post_number UNIQUE (content_post_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_content_versions_workspace_post
  ON public.content_versions (workspace_id, content_post_id, version_number DESC);

-- Deferrable FKs from content_posts -> content_versions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_content_posts_current_version'
  ) THEN
    ALTER TABLE public.content_posts
      ADD CONSTRAINT fk_content_posts_current_version
      FOREIGN KEY (current_version_id) REFERENCES public.content_versions(id)
      ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_content_posts_approved_version'
  ) THEN
    ALTER TABLE public.content_posts
      ADD CONSTRAINT fk_content_posts_approved_version
      FOREIGN KEY (approved_version_id) REFERENCES public.content_versions(id)
      ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

-- 3. content_slides (Carousels 6-8 slides & Single-Image 1 slide)
CREATE TABLE IF NOT EXISTS public.content_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE CASCADE,
  slide_index INT NOT NULL CHECK (slide_index >= 1),
  slide_role TEXT NOT NULL CHECK (
    slide_role IN ('cover', 'explanation', 'example', 'summary', 'cta', 'single')
  ),
  headline TEXT NOT NULL,
  body_text TEXT,
  code_snippet TEXT,
  visual_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_slides_version_index UNIQUE (content_version_id, slide_index)
);

CREATE INDEX IF NOT EXISTS idx_content_slides_version
  ON public.content_slides (content_version_id, slide_index ASC);

-- 4. content_scenes (Reels: 5-7 scenes, 30-40s total)
CREATE TABLE IF NOT EXISTS public.content_scenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE CASCADE,
  scene_index INT NOT NULL CHECK (scene_index >= 1),
  start_ms INT NOT NULL CHECK (start_ms >= 0),
  duration_ms INT NOT NULL CHECK (duration_ms > 0),
  narration_text TEXT NOT NULL,
  subtitle_text TEXT NOT NULL,
  on_screen_text TEXT,
  visual_cue TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_scenes_version_index UNIQUE (content_version_id, scene_index)
);

CREATE INDEX IF NOT EXISTS idx_content_scenes_version
  ON public.content_scenes (content_version_id, scene_index ASC);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
ALTER TABLE public.content_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_slides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_scenes ENABLE ROW LEVEL SECURITY;

-- content_posts policies
DROP POLICY IF EXISTS "content_posts_select_member" ON public.content_posts;
CREATE POLICY "content_posts_select_member"
  ON public.content_posts FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_posts_write_editor" ON public.content_posts;
CREATE POLICY "content_posts_write_editor"
  ON public.content_posts FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']))
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- content_versions policies (insert/select only for immutability)
DROP POLICY IF EXISTS "content_versions_select_member" ON public.content_versions;
CREATE POLICY "content_versions_select_member"
  ON public.content_versions FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_versions_insert_editor" ON public.content_versions;
CREATE POLICY "content_versions_insert_editor"
  ON public.content_versions FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- content_slides policies
DROP POLICY IF EXISTS "content_slides_select_member" ON public.content_slides;
CREATE POLICY "content_slides_select_member"
  ON public.content_slides FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_slides_insert_editor" ON public.content_slides;
CREATE POLICY "content_slides_insert_editor"
  ON public.content_slides FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- content_scenes policies
DROP POLICY IF EXISTS "content_scenes_select_member" ON public.content_scenes;
CREATE POLICY "content_scenes_select_member"
  ON public.content_scenes FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_scenes_insert_editor" ON public.content_scenes;
CREATE POLICY "content_scenes_insert_editor"
  ON public.content_scenes FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));
