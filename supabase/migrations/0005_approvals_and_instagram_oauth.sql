-- Phase 5: Immutable Approval Audit Trail, Connected Social Accounts & Encrypted OAuth Credentials
-- Tables: content_approvals, social_accounts, social_credentials, oauth_states
-- Security: social_credentials and oauth_states have RLS enabled with ZERO client policies (server-side only).

-- 1. social_accounts
CREATE TABLE IF NOT EXISTS public.social_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('instagram')),
  external_account_id TEXT NOT NULL,
  facebook_page_id TEXT,
  username TEXT NOT NULL,
  account_type TEXT CHECK (account_type IN ('BUSINESS', 'MEDIA_CREATOR')),
  profile_picture_url TEXT,
  connection_status TEXT NOT NULL DEFAULT 'connected' CHECK (
    connection_status IN ('connected', 'expiring_soon', 'expired', 'revoked', 'disconnected')
  ),
  scopes TEXT[] NOT NULL DEFAULT '{}',
  token_expires_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_social_accounts_workspace_platform_ext UNIQUE (workspace_id, platform, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_social_accounts_workspace
  ON public.social_accounts (workspace_id, platform);

DROP TRIGGER IF EXISTS trg_social_accounts_updated_at ON public.social_accounts;
CREATE TRIGGER trg_social_accounts_updated_at
  BEFORE UPDATE ON public.social_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Attach FK from content_posts.social_account_id -> social_accounts(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_content_posts_social_account'
  ) THEN
    ALTER TABLE public.content_posts
      ADD CONSTRAINT fk_content_posts_social_account
      FOREIGN KEY (social_account_id) REFERENCES public.social_accounts(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- 2. social_credentials (Server-side ONLY — ZERO client RLS policies)
CREATE TABLE IF NOT EXISTS public.social_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  social_account_id UUID NOT NULL UNIQUE REFERENCES public.social_accounts(id) ON DELETE CASCADE,
  access_token_ciphertext TEXT NOT NULL,
  access_token_iv TEXT NOT NULL,
  access_token_auth_tag TEXT NOT NULL,
  encryption_key_version TEXT NOT NULL DEFAULT 'v1',
  token_type TEXT NOT NULL DEFAULT 'bearer',
  expires_at TIMESTAMPTZ,
  rotated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_social_credentials_updated_at ON public.social_credentials;
CREATE TRIGGER trg_social_credentials_updated_at
  BEFORE UPDATE ON public.social_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. oauth_states (Server-side ONLY CSRF state — ZERO client RLS policies)
CREATE TABLE IF NOT EXISTS public.oauth_states (
  state TEXT PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('instagram')),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires
  ON public.oauth_states (expires_at);

-- 4. content_approvals (Append-only immutable audit log)
CREATE TABLE IF NOT EXISTS public.content_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  content_post_id UUID NOT NULL REFERENCES public.content_posts(id) ON DELETE CASCADE,
  content_version_id UUID NOT NULL REFERENCES public.content_versions(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (
    decision IN ('approved', 'rejected', 'regeneration_requested', 'invalidated_by_edit')
  ),
  decided_by UUID NOT NULL,
  notes TEXT,
  version_content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_approvals_post_created
  ON public.content_approvals (content_post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_approvals_workspace
  ON public.content_approvals (workspace_id, created_at DESC);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_approvals ENABLE ROW LEVEL SECURITY;

-- social_accounts policies
DROP POLICY IF EXISTS "social_accounts_select_member" ON public.social_accounts;
CREATE POLICY "social_accounts_select_member"
  ON public.social_accounts FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "social_accounts_manage_admin" ON public.social_accounts;
CREATE POLICY "social_accounts_manage_admin"
  ON public.social_accounts FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));

-- social_credentials & oauth_states: INTENTIONALLY ZERO POLICIES for authenticated/anon!
-- Default-deny guarantees no browser/client JWT can ever read encrypted OAuth tokens or CSRF states.

-- content_approvals policies (append-only: SELECT + INSERT only, no UPDATE or DELETE)
DROP POLICY IF EXISTS "content_approvals_select_member" ON public.content_approvals;
CREATE POLICY "content_approvals_select_member"
  ON public.content_approvals FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "content_approvals_insert_editor" ON public.content_approvals;
CREATE POLICY "content_approvals_insert_editor"
  ON public.content_approvals FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, ARRAY['owner', 'admin', 'editor']));
