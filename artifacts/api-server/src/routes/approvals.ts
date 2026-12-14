import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  db,
  contentPostsTable,
  contentVersionsTable,
  contentAssetLinksTable,
  contentApprovalsTable,
  automationEventsTable,
} from "@workspace/db";
import {
  ApproveContentPostBody,
  RejectContentPostBody,
} from "@workspace/api-zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import { listContentPosts } from "../lib/content-service";

const router: IRouter = Router();

router.get("/approvals/queue", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const statusFilter =
      typeof req.query["status"] === "string" && req.query["status"] !== "all"
        ? req.query["status"]
        : undefined;

    const posts = await listContentPosts(auth.workspace.id, {
      status: statusFilter,
    });

    if (posts.length === 0) {
      res.json([]);
      return;
    }

    const postIds = posts.map((p) => p.id);
    const currentVersionIds = posts
      .map((p) => p.currentVersionId)
      .filter((id): id is string => Boolean(id));

    const [links, versions, approvals] = await Promise.all([
      currentVersionIds.length > 0
        ? db
            .select({
              contentVersionId: contentAssetLinksTable.contentVersionId,
            })
            .from(contentAssetLinksTable)
            .where(
              and(
                eq(contentAssetLinksTable.workspaceId, auth.workspace.id),
                inArray(
                  contentAssetLinksTable.contentVersionId,
                  currentVersionIds,
                ),
              ),
            )
        : Promise.resolve([]),
      currentVersionIds.length > 0
        ? db
            .select({
              id: contentVersionsTable.id,
              contentHash: contentVersionsTable.contentHash,
            })
            .from(contentVersionsTable)
            .where(inArray(contentVersionsTable.id, currentVersionIds))
        : Promise.resolve([]),
      db
        .select()
        .from(contentApprovalsTable)
        .where(
          and(
            eq(contentApprovalsTable.workspaceId, auth.workspace.id),
            inArray(contentApprovalsTable.contentPostId, postIds),
          ),
        )
        .orderBy(desc(contentApprovalsTable.createdAt)),
    ]);

    const assetCountByVersion = new Map<string, number>();
    for (const l of links) {
      assetCountByVersion.set(
        l.contentVersionId,
        (assetCountByVersion.get(l.contentVersionId) ?? 0) + 1,
      );
    }

    const hashByVersion = new Map(versions.map((v) => [v.id, v.contentHash]));
    const latestApprovalByPost = new Map<
      string,
      (typeof approvals)[number]
    >();
    for (const a of approvals) {
      if (!latestApprovalByPost.has(a.contentPostId)) {
        latestApprovalByPost.set(a.contentPostId, a);
      }
    }

    const items = posts.map((post) => {
      const latest = latestApprovalByPost.get(post.id);
      return {
        post,
        renderedAssetCount: post.currentVersionId
          ? (assetCountByVersion.get(post.currentVersionId) ?? 0)
          : 0,
        currentContentHash: post.currentVersionId
          ? (hashByVersion.get(post.currentVersionId) ?? null)
          : null,
        latestDecision: latest?.decision ?? null,
        latestDecisionAt: latest ? latest.createdAt.toISOString() : null,
      };
    });

    // Prioritize pending_approval items at top
    const order: Record<string, number> = {
      pending_approval: 0,
      changes_requested: 1,
      draft: 2,
      approved: 3,
      scheduled: 4,
      published: 5,
    };
    items.sort(
      (a, b) => (order[a.post.status] ?? 9) - (order[b.post.status] ?? 9),
    );

    res.json(items);
  } catch (err) {
    req.log.error({ err }, "Failed to load approval queue");
    res.status(500).json({
      error: "Failed to load approval queue.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.get("/content/posts/:id/approvals", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const postId = String(req.params["id"] ?? "");

    const [post] = await db
      .select({ id: contentPostsTable.id })
      .from(contentPostsTable)
      .where(
        and(
          eq(contentPostsTable.workspaceId, auth.workspace.id),
          eq(contentPostsTable.id, postId),
        ),
      )
      .limit(1);

    if (!post) {
      res.status(404).json({ error: "Content post not found.", code: "NOT_FOUND" });
      return;
    }

    const rows = await db
      .select({
        approval: contentApprovalsTable,
        versionNumber: contentVersionsTable.versionNumber,
      })
      .from(contentApprovalsTable)
      .innerJoin(
        contentVersionsTable,
        eq(contentApprovalsTable.contentVersionId, contentVersionsTable.id),
      )
      .where(
        and(
          eq(contentApprovalsTable.workspaceId, auth.workspace.id),
          eq(contentApprovalsTable.contentPostId, postId),
        ),
      )
      .orderBy(desc(contentApprovalsTable.createdAt));

    res.json(
      rows.map(({ approval, versionNumber }) => ({
        id: approval.id,
        contentPostId: approval.contentPostId,
        contentVersionId: approval.contentVersionId,
        versionNumber,
        decision: approval.decision,
        decidedBy: approval.decidedBy,
        notes: approval.notes ?? null,
        versionContentHash: approval.versionContentHash,
        createdAt: approval.createdAt.toISOString(),
      })),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list content approvals");
    res.status(500).json({
      error: "Failed to load approval history.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/content/posts/:id/approve",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const postId = String(req.params["id"] ?? "");
      const parsed = ApproveContentPostBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? "Invalid approval request.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const [post] = await db
        .select()
        .from(contentPostsTable)
        .where(
          and(
            eq(contentPostsTable.workspaceId, auth.workspace.id),
            eq(contentPostsTable.id, postId),
          ),
        )
        .limit(1);

      if (!post) {
        res.status(404).json({ error: "Content post not found.", code: "NOT_FOUND" });
        return;
      }

      if (post.currentVersionId !== parsed.data.contentVersionId) {
        res.status(400).json({
          error:
            "Version mismatch: the post was edited since you opened it. Reload to review the latest version before approving.",
          code: "VERSION_MISMATCH",
        });
        return;
      }

      const [version] = await db
        .select()
        .from(contentVersionsTable)
        .where(
          and(
            eq(contentVersionsTable.id, parsed.data.contentVersionId),
            eq(contentVersionsTable.contentPostId, post.id),
          ),
        )
        .limit(1);

      if (!version) {
        res.status(404).json({ error: "Content version not found.", code: "NOT_FOUND" });
        return;
      }

      const [record] = await db
        .insert(contentApprovalsTable)
        .values({
          workspaceId: auth.workspace.id,
          contentPostId: post.id,
          contentVersionId: version.id,
          decision: "approved",
          decidedBy: auth.user.id,
          notes: parsed.data.notes ?? null,
          versionContentHash: version.contentHash,
        })
        .returning();

      await db
        .update(contentPostsTable)
        .set({
          approvedVersionId: version.id,
          status: "approved",
          updatedAt: new Date(),
        })
        .where(eq(contentPostsTable.id, post.id));

      await db.insert(automationEventsTable).values({
        workspaceId: auth.workspace.id,
        severity: "info",
        eventType: "content_approved",
        entityType: "content_post",
        entityId: post.id,
        message: `Approved v${version.versionNumber} "${version.title}" (SHA-256 ${version.contentHash.slice(0, 12)}).`,
      });

      res.json({
        id: record!.id,
        contentPostId: record!.contentPostId,
        contentVersionId: record!.contentVersionId,
        versionNumber: version.versionNumber,
        decision: record!.decision,
        decidedBy: record!.decidedBy,
        notes: record!.notes ?? null,
        versionContentHash: record!.versionContentHash,
        createdAt: record!.createdAt.toISOString(),
      });
    } catch (err) {
      req.log.error({ err }, "Failed to approve content post");
      res.status(500).json({
        error: "Failed to record approval.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.post(
  "/content/posts/:id/reject",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const postId = String(req.params["id"] ?? "");
      const parsed = RejectContentPostBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? "Invalid rejection request.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const [post] = await db
        .select()
        .from(contentPostsTable)
        .where(
          and(
            eq(contentPostsTable.workspaceId, auth.workspace.id),
            eq(contentPostsTable.id, postId),
          ),
        )
        .limit(1);

      if (!post || !post.currentVersionId) {
        res.status(404).json({ error: "Content post not found.", code: "NOT_FOUND" });
        return;
      }

      const [version] = await db
        .select()
        .from(contentVersionsTable)
        .where(eq(contentVersionsTable.id, post.currentVersionId))
        .limit(1);

      if (!version) {
        res.status(404).json({ error: "Current version not found.", code: "NOT_FOUND" });
        return;
      }

      const [record] = await db
        .insert(contentApprovalsTable)
        .values({
          workspaceId: auth.workspace.id,
          contentPostId: post.id,
          contentVersionId: version.id,
          decision: parsed.data.decision,
          decidedBy: auth.user.id,
          notes: parsed.data.notes ?? null,
          versionContentHash: version.contentHash,
        })
        .returning();

      await db
        .update(contentPostsTable)
        .set({
          approvedVersionId: null,
          status: "changes_requested",
          updatedAt: new Date(),
        })
        .where(eq(contentPostsTable.id, post.id));

      await db.insert(automationEventsTable).values({
        workspaceId: auth.workspace.id,
        severity: "warning",
        eventType: "content_changes_requested",
        entityType: "content_post",
        entityId: post.id,
        message: `Marked v${version.versionNumber} "${version.title}" as ${parsed.data.decision.replace("_", " ")}.`,
      });

      res.json({
        id: record!.id,
        contentPostId: record!.contentPostId,
        contentVersionId: record!.contentVersionId,
        versionNumber: version.versionNumber,
        decision: record!.decision,
        decidedBy: record!.decidedBy,
        notes: record!.notes ?? null,
        versionContentHash: record!.versionContentHash,
        createdAt: record!.createdAt.toISOString(),
      });
    } catch (err) {
      req.log.error({ err }, "Failed to reject content post");
      res.status(500).json({
        error: "Failed to record decision.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

export default router;
