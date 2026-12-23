import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { SchedulePublishingJobBody } from "@workspace/api-zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import {
  listPublishingJobs,
  getPublishingJobDetail,
  scheduleApprovedPost,
  cancelPublishingJob,
  executePublishingJob,
  processDuePublishingJobs,
} from "../lib/publishing-service";

const router: IRouter = Router();

router.get("/publishing/jobs", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const jobs = await listPublishingJobs(auth.workspace.id, status);
    res.json(jobs);
  } catch (err) {
    req.log.error({ err }, "Failed to list publishing jobs");
    res.status(500).json({
      error: "Failed to load publishing jobs.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.get("/publishing/jobs/:id", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!;
    const detail = await getPublishingJobDetail(auth.workspace.id, id);
    if (!detail) {
      res.status(404).json({
        error: "Publishing job not found.",
        code: "NOT_FOUND",
      });
      return;
    }
    res.json(detail);
  } catch (err) {
    req.log.error({ err }, "Failed to load publishing job detail");
    res.status(500).json({
      error: "Failed to load publishing job detail.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/publishing/schedule",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const parsed = SchedulePublishingJobBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid schedule payload.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const primaryJob = await scheduleApprovedPost({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        contentPostId: parsed.data.contentPostId,
        socialAccountId: parsed.data.socialAccountId,
        scheduledForIso: parsed.data.scheduledFor,
      });

      const rawCrossId = (req.body as { crossPostAccountId?: unknown } | undefined)?.crossPostAccountId;
      let crossPostedJob = null;
      if (
        typeof rawCrossId === "string" &&
        rawCrossId.trim() &&
        rawCrossId.trim() !== parsed.data.socialAccountId
      ) {
        crossPostedJob = await scheduleApprovedPost({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          contentPostId: parsed.data.contentPostId,
          socialAccountId: rawCrossId.trim(),
          scheduledForIso: parsed.data.scheduledFor,
          allowAlreadyScheduled: true,
        });
      }

      res.status(201).json({ ...primaryJob, crossPostedJob });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to schedule publishing job.";
      const isUniqueViolation =
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: string }).code === "23505";
      res.status(400).json({
        error: isUniqueViolation
          ? "An active publishing job already exists for this post and Instagram account."
          : msg,
        code: isUniqueViolation ? "DUPLICATE_JOB" : "SCHEDULE_ERROR",
      });
    }
  },
);

router.post(
  "/publishing/jobs/:id/cancel",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!;
      const updated = await cancelPublishingJob({
        workspaceId: auth.workspace.id,
        jobId: id,
      });
      if (!updated) {
        res.status(404).json({
          error: "Publishing job not found.",
          code: "NOT_FOUND",
        });
        return;
      }
      res.json(updated);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to cancel publishing job.";
      res.status(400).json({
        error: msg,
        code: "CANCEL_ERROR",
      });
    }
  },
);

router.post(
  "/publishing/jobs/:id/retry",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!;
      const existing = await getPublishingJobDetail(auth.workspace.id, id);
      if (!existing) {
        res.status(404).json({
          error: "Publishing job not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      await executePublishingJob(id, `api-manual-${auth.user.id.slice(0, 8)}`);
      const updated = await getPublishingJobDetail(auth.workspace.id, id);
      res.json(updated);
    } catch (err) {
      req.log.error({ err }, "Failed to execute/retry publishing job");
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to execute publishing job.",
        code: "EXECUTION_ERROR",
      });
    }
  },
);

router.post(
  "/publishing/process-due",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const summary = await processDuePublishingJobs({
        workspaceId: auth.workspace.id,
        workerId: `api-due-${auth.user.id.slice(0, 8)}`,
      });
      res.json(summary);
    } catch (err) {
      req.log.error({ err }, "Failed to process due publishing jobs");
      res.status(500).json({
        error: "Failed to process due publishing jobs.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/publishing/cron", async (req, res) => {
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
    const summary = await processDuePublishingJobs({
      workerId: `vercel-cron-${Date.now()}`,
    });
    res.json(summary);
  } catch (err) {
    req.log.error({ err }, "Cron publishing sweep failed");
    res.status(500).json({
      error: "Cron publishing sweep failed.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
