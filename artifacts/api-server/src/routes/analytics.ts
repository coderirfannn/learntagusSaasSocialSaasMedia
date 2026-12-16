import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db, workspacesTable } from "@workspace/db";
import { requireAuth, requireRole } from "../middlewares/auth";
import {
  getAnalyticsOverview,
  syncWorkspaceAnalytics,
} from "../lib/analytics-service";

const router: IRouter = Router();

router.get("/analytics/overview", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const overview = await getAnalyticsOverview(auth.workspace.id);
    res.json(overview);
  } catch (err) {
    req.log.error({ err }, "Failed to load analytics overview");
    res.status(500).json({
      error: "Failed to load analytics overview.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/analytics/sync",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const result = await syncWorkspaceAnalytics(auth.workspace.id);
      res.json(result);
    } catch (err) {
      req.log.error({ err }, "Failed to sync analytics");
      res.status(500).json({
        error: "Failed to sync analytics from Meta.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/analytics/cron", async (req, res) => {
  const cronSecret = process.env["CRON_SECRET"]?.trim();
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!cronSecret || !token) {
    res.status(401).json({ error: "Unauthorized cron trigger.", code: "UNAUTHORIZED" });
    return;
  }

  const expected = Buffer.from(cronSecret, "utf8");
  const actual = Buffer.from(token, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    res.status(401).json({ error: "Unauthorized cron trigger.", code: "UNAUTHORIZED" });
    return;
  }

  try {
    const workspaces = await db
      .select({ id: workspacesTable.id })
      .from(workspacesTable);
    const results = [];
    for (const ws of workspaces) {
      const summary = await syncWorkspaceAnalytics(ws.id);
      results.push({ workspaceId: ws.id, ...summary });
    }
    res.json({ workspaceCount: results.length, results });
  } catch (err) {
    req.log.error({ err }, "Analytics cron sync failed");
    res.status(500).json({
      error: "Analytics cron sync failed.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
