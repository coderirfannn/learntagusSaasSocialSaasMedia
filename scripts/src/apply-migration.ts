import fs from "node:fs/promises";
import path from "node:path";
import { pool } from "@workspace/db";

async function main() {
  const migrationArg =
    process.argv[2] || "../supabase/migrations/0001_core_tenancy_and_brand.sql";
  const sqlPath = path.resolve(process.cwd(), migrationArg);
  const sql = await fs.readFile(sqlPath, "utf-8");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");

    const rlsCheck = await client.query<{
      tablename: string;
      rowsecurity: boolean;
    }>(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN (
          'workspaces',
          'workspace_members',
          'brand_profiles',
          'brand_templates',
          'automation_runs',
          'automation_events'
        )
      ORDER BY tablename;
    `);

    const policyCheck = await client.query<{
      tablename: string;
      policyname: string;
    }>(`
      SELECT tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname;
    `);

    console.log("Migration applied successfully:", migrationArg);
    console.log("Tables & RLS status:", JSON.stringify(rlsCheck.rows, null, 2));
    console.log("Active RLS policies:", policyCheck.rows.length);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
