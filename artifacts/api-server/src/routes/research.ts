import { Router, type IRouter } from "express";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  researchRunsTable,
  researchSourcesTable,
  contentTopicsTable,
  topicEvidenceTable,
  topicFeedbackTable,
  automationEventsTable,
  type ContentTopic,
  type ResearchRun,
  type ResearchSource,
} from "@workspace/db";
import {
  CreateResearchSourceBody,
  DeleteResearchSourceParams,
  ListResearchRunsQueryParams,
  TriggerResearchRunBody,
  ListTopicsQueryParams,
  GetTopicDetailParams,
  SubmitTopicFeedbackParams,
  SubmitTopicFeedbackBody,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import {
  ensureDefaultResearchSources,
  executeTopicResearchRun,
} from "../lib/research-service";

const router: IRouter = Router();

function serializeSource(row: ResearchSource) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    sourceType: row.sourceType,
    url: row.url ?? null,
    pillar: row.pillar,
    reliabilityWeight: Number(row.reliabilityWeight),
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeRun(row: ResearchRun) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    triggerType: row.triggerType,
    status: row.status,
    pillarFocus: row.pillarFocus ?? null,
    topicsDiscovered: row.topicsDiscovered,
    topicsAccepted: row.topicsAccepted,
    errorMessage: row.errorMessage ?? null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeTopic(row: ContentTopic, evidenceCount: number) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    researchRunId: row.researchRunId ?? null,
    title: row.title,
    normalizedSlug: row.normalizedSlug,
    pillar: row.pillar,
    summary: row.summary,
    recommendedFormat: row.recommendedFormat,
    scoreRelevance: Number(row.scoreRelevance),
    scoreEducational: Number(row.scoreEducational),
    scoreOriginality: Number(row.scoreOriginality),
    scoreEvidence: Number(row.scoreEvidence),
    scoreBrandFit: Number(row.scoreBrandFit),
    compositeScore: Number(row.compositeScore),
    status: row.status,
    priorityBoost: row.priorityBoost,
    evidenceCount,
    usedAt: row.usedAt ? row.usedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

router.get("/research/sources", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const sources = await ensureDefaultResearchSources(auth.workspace.id);
    res.json(sources.map(serializeSource));
  } catch (err) {
    req.log.error({ err }, "Failed to list research sources");
    res.status(500).json({
      error: "Failed to load research sources.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/research/sources",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    const parsed = CreateResearchSourceBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid research source payload.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    try {
      const auth = req.auth!;
      const [created] = await db
        .insert(researchSourcesTable)
        .values({
          workspaceId: auth.workspace.id,
          name: parsed.data.name.trim(),
          sourceType: parsed.data.sourceType,
          url: parsed.data.url?.trim() || null,
          pillar: parsed.data.pillar.trim(),
          reliabilityWeight: (parsed.data.reliabilityWeight ?? 0.9).toFixed(2),
          isActive: true,
        })
        .returning();

      res.status(201).json(serializeSource(created!));
    } catch (err) {
      req.log.error({ err }, "Failed to create research source");
      res.status(500).json({
        error: "Failed to create research source.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.delete(
  "/research/sources/:id",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    const parsed = DeleteResearchSourceParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid source id.", code: "VALIDATION_ERROR" });
      return;
    }

    try {
      const auth = req.auth!;
      const deleted = await db
        .delete(researchSourcesTable)
        .where(
          and(
            eq(researchSourcesTable.id, parsed.data.id),
            eq(researchSourcesTable.workspaceId, auth.workspace.id),
          ),
        )
        .returning();

      if (deleted.length === 0) {
        res.status(404).json({ error: "Research source not found.", code: "NOT_FOUND" });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      req.log.error({ err }, "Failed to delete research source");
      res.status(500).json({
        error: "Failed to delete research source.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/research/runs", requireAuth, async (req, res) => {
  const parsed = ListResearchRunsQueryParams.safeParse({
    limit: req.query["limit"] ? Number(req.query["limit"]) : undefined,
  });

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters.", code: "VALIDATION_ERROR" });
    return;
  }

  try {
    const auth = req.auth!;
    const limit = parsed.data.limit ?? 20;
    const runs = await db
      .select()
      .from(researchRunsTable)
      .where(eq(researchRunsTable.workspaceId, auth.workspace.id))
      .orderBy(desc(researchRunsTable.createdAt))
      .limit(limit);

    res.json(runs.map(serializeRun));
  } catch (err) {
    req.log.error({ err }, "Failed to list research runs");
    res.status(500).json({
      error: "Failed to load research runs.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/research/runs",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    const parsed = TriggerResearchRunBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid research run input.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    try {
      const auth = req.auth!;
      const result = await executeTopicResearchRun({
        workspaceId: auth.workspace.id,
        triggerType: "manual",
        pillarFocus: parsed.data.pillarFocus ?? null,
        maxTopics: parsed.data.maxTopics ?? 5,
      });

      res.status(201).json({
        run: serializeRun(result.run),
        acceptedTopics: result.acceptedTopics.map((t) =>
          serializeTopic(t, t.evidenceCount),
        ),
        providerUsed: result.providerUsed,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      req.log.error({ err }, "Manual topic research run failed");
      const message =
        err instanceof Error ? err.message : "Topic research run failed.";
      res.status(400).json({
        error: message,
        code: "RESEARCH_RUN_FAILED",
      });
    }
  },
);

router.get("/topics", requireAuth, async (req, res) => {
  const parsed = ListTopicsQueryParams.safeParse({
    status: req.query["status"] || undefined,
    pillar: req.query["pillar"] || undefined,
    format: req.query["format"] || undefined,
    search: req.query["search"] || undefined,
  });

  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid filter parameters.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  try {
    const auth = req.auth!;
    const conditions = [eq(contentTopicsTable.workspaceId, auth.workspace.id)];

    if (parsed.data.status) {
      conditions.push(eq(contentTopicsTable.status, parsed.data.status));
    }
    if (parsed.data.pillar) {
      conditions.push(eq(contentTopicsTable.pillar, parsed.data.pillar));
    }
    if (parsed.data.format) {
      conditions.push(eq(contentTopicsTable.recommendedFormat, parsed.data.format));
    }
    if (parsed.data.search && parsed.data.search.trim().length > 0) {
      const pattern = `%${parsed.data.search.trim()}%`;
      conditions.push(
        or(
          ilike(contentTopicsTable.title, pattern),
          ilike(contentTopicsTable.summary, pattern),
        )!,
      );
    }

    const rows = await db
      .select({
        topic: contentTopicsTable,
        evidenceCount: sql<number>`COALESCE((
          SELECT COUNT(*)::int
          FROM public.topic_evidence te
          WHERE te.topic_id = ${contentTopicsTable.id}
        ), 0)`,
      })
      .from(contentTopicsTable)
      .where(and(...conditions))
      .orderBy(
        desc(contentTopicsTable.priorityBoost),
        desc(contentTopicsTable.compositeScore),
        desc(contentTopicsTable.createdAt),
      )
      .limit(100);

    res.json(rows.map((r) => serializeTopic(r.topic, Number(r.evidenceCount))));
  } catch (err) {
    req.log.error({ err }, "Failed to list topics");
    res.status(500).json({
      error: "Failed to load topics.",
      code: "INTERNAL_ERROR",
    });
  }
});

async function loadTopicDetail(workspaceId: string, topicId: string) {
  const [topic] = await db
    .select()
    .from(contentTopicsTable)
    .where(
      and(
        eq(contentTopicsTable.id, topicId),
        eq(contentTopicsTable.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!topic) return null;

  const [evidence, feedback] = await Promise.all([
    db
      .select()
      .from(topicEvidenceTable)
      .where(
        and(
          eq(topicEvidenceTable.topicId, topic.id),
          eq(topicEvidenceTable.workspaceId, workspaceId),
        ),
      )
      .orderBy(desc(topicEvidenceTable.capturedAt)),
    db
      .select()
      .from(topicFeedbackTable)
      .where(
        and(
          eq(topicFeedbackTable.topicId, topic.id),
          eq(topicFeedbackTable.workspaceId, workspaceId),
        ),
      )
      .orderBy(desc(topicFeedbackTable.createdAt)),
  ]);

  return {
    topic: serializeTopic(topic, evidence.length),
    evidence: evidence.map((ev) => ({
      id: ev.id,
      topicId: ev.topicId,
      researchSourceId: ev.researchSourceId ?? null,
      sourceTitle: ev.sourceTitle,
      sourceUrl: ev.sourceUrl ?? null,
      excerpt: ev.excerpt,
      capturedAt: ev.capturedAt.toISOString(),
    })),
    feedback: feedback.map((fb) => ({
      id: fb.id,
      topicId: fb.topicId,
      userId: fb.userId,
      action: fb.action,
      reason: fb.reason ?? null,
      createdAt: fb.createdAt.toISOString(),
    })),
  };
}

router.get("/topics/:id", requireAuth, async (req, res) => {
  const parsed = GetTopicDetailParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid topic id.", code: "VALIDATION_ERROR" });
    return;
  }

  try {
    const detail = await loadTopicDetail(req.auth!.workspace.id, parsed.data.id);
    if (!detail) {
      res.status(404).json({ error: "Topic not found.", code: "NOT_FOUND" });
      return;
    }
    res.json(detail);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch topic detail");
    res.status(500).json({
      error: "Failed to load topic detail.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/topics/:id/feedback",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    const paramsParsed = SubmitTopicFeedbackParams.safeParse(req.params);
    const bodyParsed = SubmitTopicFeedbackBody.safeParse(req.body);

    if (!paramsParsed.success || !bodyParsed.success) {
      res.status(400).json({
        error:
          bodyParsed.error?.issues[0]?.message || "Invalid topic feedback payload.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    try {
      const auth = req.auth!;
      const topicId = paramsParsed.data.id;
      const { action, reason } = bodyParsed.data;

      const [existing] = await db
        .select()
        .from(contentTopicsTable)
        .where(
          and(
            eq(contentTopicsTable.id, topicId),
            eq(contentTopicsTable.workspaceId, auth.workspace.id),
          ),
        )
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: "Topic not found.", code: "NOT_FOUND" });
        return;
      }

      const updates: Partial<typeof contentTopicsTable.$inferInsert> = {};
      if (action === "prioritize") {
        updates.status = "prioritized";
        updates.priorityBoost = existing.priorityBoost + 10;
      } else if (action === "reject") {
        updates.status = "rejected";
        updates.priorityBoost = 0;
      } else if (action === "restore") {
        updates.status =
          Number(existing.compositeScore) >= 8.0 ? "shortlisted" : "discovered";
      }

      await db.transaction(async (tx) => {
        if (Object.keys(updates).length > 0) {
          await tx
            .update(contentTopicsTable)
            .set(updates)
            .where(eq(contentTopicsTable.id, topicId));
        }

        await tx.insert(topicFeedbackTable).values({
          workspaceId: auth.workspace.id,
          topicId,
          userId: auth.user.id,
          action,
          reason: reason?.trim() || null,
        });

        await tx.insert(automationEventsTable).values({
          workspaceId: auth.workspace.id,
          severity: "info",
          eventType: `topic.${action}`,
          entityType: "content_topic",
          entityId: topicId,
          message: `Topic "${existing.title}" marked as ${action} by ${auth.user.email}.`,
          metadata: { reason: reason?.trim() || null },
        });
      });

      const detail = await loadTopicDetail(auth.workspace.id, topicId);
      res.json(detail);
    } catch (err) {
      req.log.error({ err }, "Failed to submit topic feedback");
      res.status(500).json({
        error: "Failed to save topic feedback.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

export default router;
