import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _anonClient: SupabaseClient | null = null;
let _adminClient: SupabaseClient | null = null;

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required server environment variable: ${key}`);
  }
  return value;
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env["SUPABASE_URL"] &&
      process.env["SUPABASE_ANON_KEY"] &&
      process.env["SUPABASE_SERVICE_ROLE_KEY"],
  );
}

export function getSupabaseAnonClient(): SupabaseClient {
  if (!_anonClient) {
    _anonClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_ANON_KEY"),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return _anonClient;
}

export function getSupabaseAdminClient(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return _adminClient;
}
