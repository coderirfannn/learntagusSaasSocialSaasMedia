import { createRequire } from "node:module";
import path from "node:path";
import assert from "node:assert/strict";

const req = createRequire(path.join(process.cwd(), "lib/db/package.json"));
const pg = req("pg");

const pool = new pg.Pool({
  host: process.env.SUPABASE_POOLER_HOST,
  port: 5432,
  user: "postgres.akujutxkepvdgutedanv",
  password: decodeURIComponent(new URL(process.env.SUPABASE_POSTGRES_URI).password),
  database: "postgres",
  ssl: { rejectUnauthorized: false },
});

try {
  // 1. Verify RLS is enabled on all public tables
  const tablesRes = await pool.query(`
    SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY c.relname
  `);

  const tablesWithoutRls = tablesRes.rows
    .filter((r) => !r.rls_enabled)
    .map((r) => r.table_name);

  console.log(`Checked ${tablesRes.rows.length} public tables for RLS.`);
  assert.deepEqual(
    tablesWithoutRls,
    [],
    `Tables missing RLS: ${tablesWithoutRls.join(", ")}`,
  );

  // 2. Verify social_credentials has zero client SELECT/INSERT/UPDATE/DELETE policies
  const credPolicies = await pool.query(`
    SELECT policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'social_credentials'
  `);
  assert.equal(
    credPolicies.rows.length,
    0,
    `social_credentials must have 0 client RLS policies, found: ${JSON.stringify(credPolicies.rows)}`,
  );

  // 3. Verify partial unique index preventing duplicate active publishing jobs
  const idxRes = await pool.query(`
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'uq_active_publishing_job_per_post'
  `);
  assert.equal(
    idxRes.rows.length,
    1,
    "Missing uq_active_publishing_job_per_post partial unique index",
  );

  console.log("RLS_AUDIT_PASSED: All tables have RLS enabled, social_credentials is locked, and duplicate-job index is present.");
} finally {
  await pool.end();
}
