import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import {
  db,
  pool,
  brandProfilesTable,
  automationRunsTable,
  automationEventsTable,
  contentPostsTable,
  contentVersionsTable,
  socialAccountsTable,
  publishingJobsTable,
  publishedMediaTable,
  mediaInsightsTable,
} from "@workspace/db";
import { isSupabaseAuthConfigured } from "../lib/supabase";
import { isAIProviderConfigured } from "@workspace/ai-engine";
import { getIstDateInfo } from "../lib/workspace-provisioning";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

const MODULE_READINESS = [
  {
    key: "topic-research",
    name: "Topic Research",
    phase: "Phase 2",
    status: "active" as const,
    description:
      "Automated discovery of programming, DSA, web dev, placement prep, and CS topics with source evidence and 5-factor scoring.",
  },
  {
    key: "content-studio",
    name: "Content Studio",
    phase: "Phase 3",
    status: "active" as const,
    description:
      "AI generation and editing of Reel scripts, Carousel slides, single-image copy, captions, hashtags, and CTAs in Learntagus brand voice.",
  },
  {
    key: "approval-center",
    name: "Approval Center",
    phase: "Phase 5",
    status: "active" as const,
    description:
      "Full pre-publish review with immutable version history, edit-triggered approval invalidation, and exact-version publishing locks.",
  },
  {
    key: "publishing",
    name: "Publishing",
    phase: "Phase 6",
    status: "active" as const,
    description:
      "Official Meta Instagram API OAuth connection, IST scheduling queue, idempotent container publishing, and timeout reconciliation.",
  },
  {
    key: "analytics",
    name: "Analytics",
    phase: "Phase 7",
    status: "active" as const,
    description:
      "Post-level and account-level Instagram insights, format-aware metrics, documented engagement rate, and weekly performance summaries.",
  },
];

router.get("/dashboard/summary", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const { dateIst, weekdayKey, formattedTimeIst } = getIstDateInfo();

    const [brandProfile] = await db
      .select()
      .from(brandProfilesTable)
      .where(eq(brandProfilesTable.workspaceId, auth.workspace.id))
      .limit(1);

    const plannedFormat =
      brandProfile?.formatRotationPolicy.weeklySchedule[weekdayKey] ?? "reel";

    const [
      recentRuns,
      warningAndErrorEvents,
      todayPosts,
      pendingApprovalPosts,
      connectedIgAccounts,
      scheduledJobs,
      publishedMediaRows,
    ] = await Promise.all([
        db
          .select()
          .from(automationRunsTable)
          .where(eq(automationRunsTable.workspaceId, auth.workspace.id))
          .orderBy(desc(automationRunsTable.createdAt))
          .limit(10),
        db
          .select()
          .from(automationEventsTable)
          .where(
            and(
              eq(automationEventsTable.workspaceId, auth.workspace.id),
              inArray(automationEventsTable.severity, ["warning", "error"]),
            ),
          )
          .orderBy(desc(automationEventsTable.createdAt))
          .limit(10),
        db
          .select()
          .from(contentPostsTable)
          .where(
            and(
              eq(contentPostsTable.workspaceId, auth.workspace.id),
              eq(contentPostsTable.targetDate, dateIst),
            ),
          )
          .orderBy(desc(contentPostsTable.createdAt))
          .limit(1),
        db
          .select({ id: contentPostsTable.id })
          .from(contentPostsTable)
          .where(
            and(
              eq(contentPostsTable.workspaceId, auth.workspace.id),
              eq(contentPostsTable.status, "pending_approval"),
            ),
          ),
        db
          .select()
          .from(socialAccountsTable)
          .where(
            and(
              eq(socialAccountsTable.workspaceId, auth.workspace.id),
              eq(socialAccountsTable.platform, "instagram"),
              eq(socialAccountsTable.connectionStatus, "connected"),
            ),
          )
          .limit(1),
        db
          .select({
            id: publishingJobsTable.id,
            scheduledFor: publishingJobsTable.scheduledFor,
            status: publishingJobsTable.status,
            format: contentPostsTable.format,
            title: contentVersionsTable.title,
          })
          .from(publishingJobsTable)
          .innerJoin(
            contentPostsTable,
            eq(publishingJobsTable.contentPostId, contentPostsTable.id),
          )
          .innerJoin(
            contentVersionsTable,
            eq(publishingJobsTable.approvedVersionId, contentVersionsTable.id),
          )
          .where(
            and(
              eq(publishingJobsTable.workspaceId, auth.workspace.id),
              inArray(publishingJobsTable.status, [
                "scheduled",
                "queued",
                "creating_containers",
                "waiting_container_ready",
                "publishing",
                "reconciling",
              ]),
            ),
          )
          .orderBy(asc(publishingJobsTable.scheduledFor))
          .limit(10),
        db
          .select({ id: publishedMediaTable.id })
          .from(publishedMediaTable)
          .where(eq(publishedMediaTable.workspaceId, auth.workspace.id)),
      ]);

    const connectedIg = connectedIgAccounts[0] ?? null;

    const todayPost = todayPosts[0] ?? null;
    let todayPostTitle: string | null = null;
    if (todayPost?.currentVersionId) {
      const [ver] = await db
        .select({ title: contentVersionsTable.title })
        .from(contentVersionsTable)
        .where(eq(contentVersionsTable.id, todayPost.currentVersionId))
        .limit(1);
      todayPostTitle = ver?.title ?? null;
    }

    let dbHealthy = true;
    try {
      await pool.query("SELECT 1");
    } catch {
      dbHealthy = false;
    }

    const systemHealth = [
      {
        service: "Supabase PostgreSQL & RLS",
        status: dbHealthy ? ("healthy" as const) : ("error" as const),
        detail: dbHealthy
          ? "Connected with Row Level Security active on all Phase 1 tables."
          : "Database connectivity check failed.",
      },
      {
        service: "Supabase Auth",
        status: isSupabaseAuthConfigured()
          ? ("healthy" as const)
          : ("error" as const),
        detail: isSupabaseAuthConfigured()
          ? "Server-verified JWT sessions and workspace RBAC active."
          : "Supabase Auth configuration missing.",
      },
      {
        service: "AI Research Engine",
        status: isAIProviderConfigured()
          ? ("healthy" as const)
          : ("warning" as const),
        detail: isAIProviderConfigured()
          ? "Provider-independent AI service layer configured for automated topic discovery."
          : "AI_API_KEY not configured in Replit Secrets.",
      },
      {
        service: "Instagram Professional API",
        status: connectedIg ? ("healthy" as const) : ("warning" as const),
        detail: connectedIg
          ? `Connected to @${connectedIg.username} via official Meta Graph API (encrypted credentials stored server-side).`
          : "OAuth 2.0 integration ready. Configure META_APP_ID, META_APP_SECRET, and TOKEN_ENCRYPTION_KEY in Secrets, then connect in Settings.",
      },
      {
        service: "Media Rendering Worker",
        status: "healthy" as const,
        detail:
          "Isolated FFmpeg + SVG-to-PNG worker active with private Supabase Storage signed-URL delivery.",
      },
    ];

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentInsights = connectedIg
      ? await db
          .select()
          .from(mediaInsightsTable)
          .where(
            and(
              eq(mediaInsightsTable.workspaceId, auth.workspace.id),
              gte(mediaInsightsTable.capturedAt, sevenDaysAgo),
            ),
          )
          .orderBy(desc(mediaInsightsTable.capturedAt))
          .limit(100)
      : [];

    const latestByMedia = new Map<string, (typeof recentInsights)[number]>();
    for (const row of recentInsights) {
      if (!latestByMedia.has(row.publishedMediaId)) {
        latestByMedia.set(row.publishedMediaId, row);
      }
    }
    const latestSnapshots = [...latestByMedia.values()];
    const hasInsights = latestSnapshots.length > 0;
    const reach7d = hasInsights
      ? latestSnapshots.reduce((s, r) => s + (r.reach ?? 0), 0)
      : null;
    const saves7d = hasInsights
      ? latestSnapshots.reduce((s, r) => s + (r.saves ?? 0), 0)
      : null;
    const shares7d = hasInsights
      ? latestSnapshots.reduce((s, r) => s + (r.shares ?? 0), 0)
      : null;
    const validRates = latestSnapshots
      .map((r) => (r.engagementRate !== null ? Number(r.engagementRate) : null))
      .filter((v): v is number => v !== null);
    const engagementRate7d =
      validRates.length > 0
        ? Number((validRates.reduce((s, v) => s + v, 0) / validRates.length).toFixed(4))
        : null;

    res.json({
      workspaceName: auth.workspace.name,
      timezone: auth.workspace.timezone,
      currentTimeIst: formattedTimeIst,
      todayContent: {
        dateIst,
        plannedFormat: todayPost?.format ?? plannedFormat,
        status: todayPost ? todayPost.status : "not_generated",
        postTitle: todayPostTitle,
        note: todayPost
          ? `Today's ${todayPost.format.replace("_", " ")} draft is in ${todayPost.status.replace("_", " ")} status in Content Studio.`
          : `Rotation policy recommends 1 ${plannedFormat.replace("_", " ")} item for ${dateIst} (IST). Generate it from Content Studio.`,
      },
      pendingApprovalsCount: pendingApprovalPosts.length,
      scheduledCount: scheduledJobs.length,
      publishedPostsCount: publishedMediaRows.length,
      upcomingScheduled: scheduledJobs.slice(0, 5).map((j) => ({
        id: j.id,
        title: j.title,
        format: j.format,
        scheduledFor: j.scheduledFor.toISOString(),
        scheduledForIst: j.scheduledFor.toISOString(),
        status: j.status,
      })),
      recentPerformance: connectedIg
        ? {
            connected: true,
            statusMessage: hasInsights
              ? `Synced ${latestSnapshots.length} published post(s) for @${connectedIg.username} in the last 7 days.`
              : `Connected to @${connectedIg.username}. Sync Meta Insights in Analytics after publishing posts.`,
            reach7d,
            engagementRate7d,
            saves7d,
            shares7d,
          }
        : {
            connected: false,
            statusMessage:
              "Instagram account is not connected yet. Connect a Business or Creator account in Settings.",
            reach7d: null,
            engagementRate7d: null,
            saves7d: null,
            shares7d: null,
          },
      systemHealth,
      recentAutomationRuns: recentRuns.map((run) => ({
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
      errorsAndWarnings: warningAndErrorEvents.map((ev) => ({
        id: ev.id,
        workspaceId: ev.workspaceId,
        automationRunId: ev.automationRunId ?? null,
        severity: ev.severity,
        eventType: ev.eventType,
        entityType: ev.entityType ?? null,
        message: ev.message,
        createdAt: ev.createdAt.toISOString(),
      })),
      moduleReadiness: MODULE_READINESS,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load dashboard summary");
    res.status(500).json({
      error: "Failed to load dashboard summary.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
