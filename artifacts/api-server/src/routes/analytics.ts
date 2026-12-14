import { Router, type IRouter } from "express";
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

export default router;
