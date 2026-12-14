-- =============================================================================
-- Migration: 0002_topic_research.sql
-- Phase 2 — Automatic topic research, source registry, evidence,
--           5-factor scoring, deduplication, user feedback, and RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. research_runs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual', 'n8n')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  pillar_focus TEXT,
  topics_discovered INT NOT NULL DEFAULT 0,
  topics_accepted INT NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_research_runs_workspace_created
  ON public.research_runs (workspace_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 2. research_sources
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.research_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (
    source_type IN ('rss', 'documentation', 'curriculum', 'trend_query', 'manual_seed')
  ),
  url TEXT,
  pillar TEXT NOT NULL,
  reliability_weight NUMERIC(3,2) NOT NULL DEFAULT 1.00
    CHECK (reliability_weight >= 0 AND reliability_weight <= 1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_research_sources_workspace_active
  ON public.research_sources (workspace_id, is_active, pillar);

DROP TRIGGER IF EXISTS trg_research_sources_updated_at ON public.research_sources;
CREATE TRIGGER trg_research_sources_updated_at
  BEFORE UPDATE ON public.research_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. content_topics
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  research_run_id UUID REFERENCES public.research_runs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  normalized_slug TEXT NOT NULL,
  pillar TEXT NOT NULL,
  summary TEXT NOT NULL,
  recommended_format TEXT NOT NULL CHECK (
    recommended_format IN ('reel', 'carousel', 'single_image')
  ),
  score_relevance NUMERIC(4,2) NOT NULL CHECK (score_relevance >= 0 AND score_relevance <= 10),
  score_educational NUMERIC(4,2) NOT NULL CHECK (score_educational >= 0 AND score_educational <= 10),
  score_originality NUMERIC(4,2) NOT NULL CHECK (score_originality >= 0 AND score_originality <= 10),
  score_evidence NUMERIC(4,2) NOT NULL CHECK (score_evidence >= 0 AND score_evidence <= 10),
  score_brand_fit NUMERIC(4,2) NOT NULL CHECK (score_brand_fit >= 0 AND score_brand_fit <= 10),
  composite_score NUMERIC(4,2) NOT NULL CHECK (composite_score >= 0 AND composite_score <= 10),
  status TEXT NOT NULL CHECK (
    status IN ('discovered', 'shortlisted', 'prioritized', 'used', 'rejected', 'duplicate')
  ),
  priority_boost INT NOT NULL DEFAULT 0,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_topics_workspace_slug UNIQUE (workspace_id, normalized_slug)
);

CREATE INDEX IF NOT EXISTS idx_content_topics_workspace_status_score
  ON public.content_topics (workspace_id, status, priority_boost DESC, composite_score DESC);

DROP TRIGGER IF EXISTS trg_content_topics_updated_at ON public.content_topics;
CREATE TRIGGER trg_content_topics_updated_at
  BEFORE UPDATE ON public.content_topics
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. topic_evidence
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  topic_id UUID NOT NULL REFERENCES public.content_topics(id) ON DELETE CASCADE,
  research_source_id UUID REFERENCES public.research_sources(id) ON DELETE SET NULL,
  source_title TEXT NOT NULL,
  source_url TEXT,
  excerpt TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_topic_evidence_topic
  ON public.topic_evidence (topic_id, captured_at DESC);

-- -----------------------------------------------------------------------------
-- 5. topic_feedback
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  topic_id UUID NOT NULL REFERENCES public.content_topics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('prioritize', 'reject', 'restore', 'note')),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_topic_feedback_topic
  ON public.topic_feedback (topic_id, created_at DESC);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

ALTER TABLE public.research_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_feedback ENABLE ROW LEVEL SECURITY;

-- research_runs
DROP POLICY IF EXISTS research_runs_select_member ON public.research_runs;
CREATE POLICY research_runs_select_member ON public.research_runs
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS research_runs_insert_editor ON public.research_runs;
CREATE POLICY research_runs_insert_editor ON public.research_runs
  FOR INSERT WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- research_sources
DROP POLICY IF EXISTS research_sources_select_member ON public.research_sources;
CREATE POLICY research_sources_select_member ON public.research_sources
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS research_sources_manage_editor ON public.research_sources;
CREATE POLICY research_sources_manage_editor ON public.research_sources
  FOR ALL USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- content_topics
DROP POLICY IF EXISTS content_topics_select_member ON public.content_topics;
CREATE POLICY content_topics_select_member ON public.content_topics
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS content_topics_manage_editor ON public.content_topics;
CREATE POLICY content_topics_manage_editor ON public.content_topics
  FOR ALL USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));

-- topic_evidence
DROP POLICY IF EXISTS topic_evidence_select_member ON public.topic_evidence;
CREATE POLICY topic_evidence_select_member ON public.topic_evidence
  FOR SELECT USING (public.is_workspace_member(workspace_id));

-- topic_feedback
DROP POLICY IF EXISTS topic_feedback_select_member ON public.topic_feedback;
CREATE POLICY topic_feedback_select_member ON public.topic_feedback
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS topic_feedback_insert_editor ON public.topic_feedback;
CREATE POLICY topic_feedback_insert_editor ON public.topic_feedback
  FOR INSERT WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));
