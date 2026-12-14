import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import { isSupabaseAuthConfigured } from "../lib/supabase";

const router: IRouter = Router();

router.get("/healthz", async (_req, res) => {
  let dbStatus = "ok";
  try {
    await pool.query("SELECT 1");
  } catch {
    dbStatus = "unreachable";
  }

  const supabaseAuthStatus = isSupabaseAuthConfigured()
    ? "configured"
    : "missing_config";

  res.json({
    status: dbStatus === "ok" ? "ok" : "degraded",
    database: dbStatus,
    supabaseAuth: supabaseAuthStatus,
    timestamp: new Date().toISOString(),
  });
});

export default router;
