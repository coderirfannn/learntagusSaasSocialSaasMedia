import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, automationRunsTable, automationEventsTable } from "@workspace/db";
import {
  ListAutomationRunsQueryParams,
  ListAutomationEventsQueryParams,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.get("/automation/runs", requireAuth, async (req, res) => {
  const parsed = ListAutomationRunsQueryParams.safeParse({
    limit: req.query["limit"] ? Number(req.query["limit"]) : undefined,
  });

  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid query parameters.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  try {
    const auth = req.auth!;
    const limit = parsed.data.limit ?? 25;

    const runs = await db
      .select()
      .from(automationRunsTable)
      .where(eq(automationRunsTable.workspaceId, auth.workspace.id))
      .orderBy(desc(automationRunsTable.createdAt))
      .limit(limit);

    res.json(
      runs.map((run) => ({
        id: run.id,
        workspaceId: run.workspaceId,
        workerName: run.workerName,
        triggerSource: run.triggerSource,
        status: run.status,
        startedAt: run.startedAt ? run.startedAt.toISOString() : null,
        finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
        errorMessage: run.errorMessage ?? null,
        createdAt: run.createdAt.toISOString(),
      })),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list automation runs");
    res.status(500).json({
      error: "Failed to load automation runs.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.get("/automation/events", requireAuth, async (req, res) => {
  const parsed = ListAutomationEventsQueryParams.safeParse({
    severity: req.query["severity"] || undefined,
    limit: req.query["limit"] ? Number(req.query["limit"]) : undefined,
  });

  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid query parameters.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  try {
    const auth = req.auth!;
    const limit = parsed.data.limit ?? 50;

    const conditions = [eq(automationEventsTable.workspaceId, auth.workspace.id)];
    if (parsed.data.severity) {
      conditions.push(eq(automationEventsTable.severity, parsed.data.severity));
    }

    const events = await db
      .select()
      .from(automationEventsTable)
      .where(and(...conditions))
      .orderBy(desc(automationEventsTable.createdAt))
      .limit(limit);

    res.json(
      events.map((ev) => ({
        id: ev.id,
        workspaceId: ev.workspaceId,
        automationRunId: ev.automationRunId ?? null,
        severity: ev.severity,
        eventType: ev.eventType,
        entityType: ev.entityType ?? null,
        message: ev.message,
        createdAt: ev.createdAt.toISOString(),
      })),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list automation events");
    res.status(500).json({
      error: "Failed to load automation events.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
