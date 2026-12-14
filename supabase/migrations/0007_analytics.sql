-- Phase 7: Analytics & Reporting
-- Tables: media_insights, account_insights, analytics_reports, content_performance_scores
-- Strictly workspace-isolated with Row Level Security (RLS).

BEGIN;

CREATE TABLE IF NOT EXISTS public.media_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  published_media_id UUID NOT NULL REFERENCES public.published_media(id) ON DELETE CASCADE,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reach INT,
  impressions INT,
  likes INT,
  comments INT,
  saves INT,
  shares INT,
  views INT,
  avg_watch_time_ms INT,
  total_watch_time_ms BIGINT,
  engagement_rate NUMERIC(6,4),
  raw_metrics JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_insights_media_captured
  ON public.media_insights (published_media_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_insights_workspace_captured
  ON public.media_insights (workspace_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS public.account_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID NOT NULL REFERENCES public.social_accounts(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL,
  followers_count INT,
  follows_count INT,
  media_count INT,
  reach_day INT,
  profile_views_day INT,
  raw_metrics JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (social_account_id, metric_date)
);

CREATE INDEX IF NOT EXISTS idx_account_insights_workspace_date
  ON public.account_insights (workspace_id, metric_date DESC);

CREATE TABLE IF NOT EXISTS public.analytics_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID NOT NULL REFERENCES public.social_accounts(id) ON DELETE CASCADE,
  report_type TEXT NOT NULL CHECK (report_type IN ('weekly', 'monthly', 'custom')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  summary_metrics JSONB NOT NULL,
  top_performing_media_ids UUID[] NOT NULL DEFAULT '{}',
  narrative_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (social_account_id, report_type, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS public.content_performance_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  published_media_id UUID NOT NULL UNIQUE REFERENCES public.published_media(id) ON DELETE CASCADE,
  format TEXT NOT NULL,
  pillar TEXT NOT NULL,
  score_overall NUMERIC(5,2) NOT NULL,
  score_components JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.media_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_performance_scores ENABLE ROW LEVEL SECURITY;

-- RLS Policies: media_insights
DROP POLICY IF EXISTS "media_insights_select_member" ON public.media_insights;
CREATE POLICY "media_insights_select_member" ON public.media_insights
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = media_insights.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "media_insights_insert_admin" ON public.media_insights;
CREATE POLICY "media_insights_insert_admin" ON public.media_insights
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = media_insights.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- RLS Policies: account_insights
DROP POLICY IF EXISTS "account_insights_select_member" ON public.account_insights;
CREATE POLICY "account_insights_select_member" ON public.account_insights
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = account_insights.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "account_insights_insert_admin" ON public.account_insights;
CREATE POLICY "account_insights_insert_admin" ON public.account_insights
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = account_insights.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- RLS Policies: analytics_reports
DROP POLICY IF EXISTS "analytics_reports_select_member" ON public.analytics_reports;
CREATE POLICY "analytics_reports_select_member" ON public.analytics_reports
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = analytics_reports.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "analytics_reports_insert_admin" ON public.analytics_reports;
CREATE POLICY "analytics_reports_insert_admin" ON public.analytics_reports
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = analytics_reports.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- RLS Policies: content_performance_scores
DROP POLICY IF EXISTS "content_performance_scores_select_member" ON public.content_performance_scores;
CREATE POLICY "content_performance_scores_select_member" ON public.content_performance_scores
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = content_performance_scores.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "content_performance_scores_insert_admin" ON public.content_performance_scores;
CREATE POLICY "content_performance_scores_insert_admin" ON public.content_performance_scores
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = content_performance_scores.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

COMMIT;
