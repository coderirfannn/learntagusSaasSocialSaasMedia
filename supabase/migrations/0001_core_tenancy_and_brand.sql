-- =============================================================================
-- Migration: 0001_core_tenancy_and_brand.sql
-- Phase 1 — Core tenancy, workspace RBAC, Learntagus brand profile,
--           brand templates, automation runs/events, and Row Level Security.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Utility trigger: keep updated_at current on every UPDATE
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. workspaces
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. workspace_members
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_workspace_members_workspace_user UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_workspace
  ON public.workspace_members (user_id, workspace_id);

DROP TRIGGER IF EXISTS trg_workspace_members_updated_at ON public.workspace_members;
CREATE TRIGGER trg_workspace_members_updated_at
  BEFORE UPDATE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- RLS Helper: check membership + role for auth.uid()
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_workspace_member(
  target_workspace_id UUID,
  allowed_roles TEXT[] DEFAULT ARRAY['owner', 'admin', 'editor', 'viewer']
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = target_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = ANY(allowed_roles)
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. brand_profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brand_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES public.workspaces(id) ON DELETE CASCADE,
  brand_name TEXT NOT NULL DEFAULT 'Learntagus',
  voice_guidelines TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  content_pillars JSONB NOT NULL,
  format_rotation_policy JSONB NOT NULL,
  visual_tokens JSONB NOT NULL,
  default_hashtags TEXT[] NOT NULL DEFAULT '{}',
  default_cta TEXT,
  posting_window_ist JSONB NOT NULL DEFAULT '{"preferredHour": 19, "preferredMinute": 0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_brand_profiles_updated_at ON public.brand_profiles;
CREATE TRIGGER trg_brand_profiles_updated_at
  BEFORE UPDATE ON public.brand_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. brand_templates
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brand_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('reel', 'carousel', 'single_image')),
  template_key TEXT NOT NULL,
  version INT NOT NULL DEFAULT 1 CHECK (version >= 1),
  config JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_brand_templates_workspace_key_version UNIQUE (workspace_id, template_key, version)
);

CREATE INDEX IF NOT EXISTS idx_brand_templates_workspace_format
  ON public.brand_templates (workspace_id, format, is_active);

DROP TRIGGER IF EXISTS trg_brand_templates_updated_at ON public.brand_templates;
CREATE TRIGGER trg_brand_templates_updated_at
  BEFORE UPDATE ON public.brand_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. automation_runs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.automation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  worker_name TEXT NOT NULL CHECK (
    worker_name IN (
      'topic-discovery',
      'content-generation',
      'media-rendering',
      'quality-validation',
      'publishing',
      'analytics'
    )
  ),
  trigger_source TEXT NOT NULL CHECK (
    trigger_source IN ('scheduled_deployment', 'n8n', 'manual_api', 'retry')
  ),
  status TEXT NOT NULL CHECK (
    status IN ('queued', 'running', 'succeeded', 'failed', 'partial')
  ),
  idempotency_key TEXT UNIQUE,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  summary JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_workspace_worker_created
  ON public.automation_runs (workspace_id, worker_name, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. automation_events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.automation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  automation_run_id UUID REFERENCES public.automation_runs(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
  event_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  message TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_events_workspace_severity_created
  ON public.automation_events (workspace_id, severity, created_at DESC);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_events ENABLE ROW LEVEL SECURITY;

-- workspaces
DROP POLICY IF EXISTS workspaces_select_member ON public.workspaces;
CREATE POLICY workspaces_select_member ON public.workspaces
  FOR SELECT USING (public.is_workspace_member(id));

DROP POLICY IF EXISTS workspaces_update_owner_admin ON public.workspaces;
CREATE POLICY workspaces_update_owner_admin ON public.workspaces
  FOR UPDATE USING (public.is_workspace_member(id, ARRAY['owner', 'admin']));

-- workspace_members
DROP POLICY IF EXISTS workspace_members_select_member ON public.workspace_members;
CREATE POLICY workspace_members_select_member ON public.workspace_members
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS workspace_members_manage_owner ON public.workspace_members;
CREATE POLICY workspace_members_manage_owner ON public.workspace_members
  FOR ALL USING (public.is_workspace_member(workspace_id, ARRAY['owner']));

-- brand_profiles
DROP POLICY IF EXISTS brand_profiles_select_member ON public.brand_profiles;
CREATE POLICY brand_profiles_select_member ON public.brand_profiles
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS brand_profiles_update_owner_admin ON public.brand_profiles;
CREATE POLICY brand_profiles_update_owner_admin ON public.brand_profiles
  FOR UPDATE USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));

-- brand_templates
DROP POLICY IF EXISTS brand_templates_select_member ON public.brand_templates;
CREATE POLICY brand_templates_select_member ON public.brand_templates
  FOR SELECT USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS brand_templates_manage_owner_admin ON public.brand_templates;
CREATE POLICY brand_templates_manage_owner_admin ON public.brand_templates
  FOR ALL USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));

-- automation_runs (read-only for workspace members; written by server/workers)
DROP POLICY IF EXISTS automation_runs_select_member ON public.automation_runs;
CREATE POLICY automation_runs_select_member ON public.automation_runs
  FOR SELECT USING (public.is_workspace_member(workspace_id));

-- automation_events (read-only for workspace members; written by server/workers)
DROP POLICY IF EXISTS automation_events_select_member ON public.automation_events;
CREATE POLICY automation_events_select_member ON public.automation_events
  FOR SELECT USING (public.is_workspace_member(workspace_id));
