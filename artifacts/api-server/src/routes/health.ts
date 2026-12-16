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

  const aiConfigured = Boolean(
    process.env["GEMINI_API_KEY"]?.trim() ||
      process.env["AI_API_KEY"]?.trim() ||
      process.env["OPENAI_API_KEY"]?.trim() ||
      process.env["ANTHROPIC_API_KEY"]?.trim() ||
      process.env["OPENROUTER_API_KEY"]?.trim(),
  );

  res.json({
    status: dbStatus === "ok" ? "ok" : "degraded",
    database: dbStatus,
    supabaseAuth: supabaseAuthStatus,
    aiConfigured,
    timestamp: new Date().toISOString(),
  });
});

export default router;
