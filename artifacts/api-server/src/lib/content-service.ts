import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  brandProfilesTable,
  contentTopicsTable,
  topicEvidenceTable,
  contentPostsTable,
  contentVersionsTable,
  contentSlidesTable,
  contentScenesTable,
  contentApprovalsTable,
  publishingJobsTable,
  automationRunsTable,
  automationEventsTable,
  aiUsageLogsTable,
  type ContentPost,
  type ContentVersion,
} from "@workspace/db";
import {
  type ContentFormat,
  type ContentVersionContent,
  type QaReport,
  ContentVersionContentSchema,
  computeContentHash,
  evaluateContentQuality,
  getTodayIstDate,
  normalizeHashtags,
  selectNextDailyFormat,
} from "@workspace/content-schemas";
import {
  createAIProviderFromEnv,
  ContentGenerationService,
} from "@workspace/ai-engine";

export interface ContentPostSummaryDto {
  id: string;
  workspaceId: string;
  topicId: string | null;
  topicTitle: string | null;
  topicPillar: string | null;
  format: ContentFormat;
  targetDate: string | null;
  status: string;
  currentVersionId: string | null;
  approvedVersionId: string | null;
  currentVersionNumber: number;
  versionCount: number;
  title: string | null;
  hook: string | null;
  qaScore: number | null;
  qaPassed: boolean | null;
  aiProvider: string | null;
  aiModel: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentPostDetailDto {
  post: ContentPostSummaryDto;
  currentVersion: {
    id: string;
    contentPostId: string;
    versionNumber: number;
    title: string;
    hook: string | null;
    caption: string;
    hashtags: string[];
    cta: string | null;
    structuredPayload: ContentVersionContent["structuredPayload"];
    contentHash: string;
    aiProvider: string | null;
    aiModel: string | null;
    qaReport: QaReport | null;
    createdBy: string | null;
    createdAt: string;
  };
  versions: Array<{
    id: string;
    versionNumber: number;
    title: string;
    contentHash: string;
    aiProvider: string | null;
    aiModel: string | null;
    qaScore: number | null;
    qaPassed: boolean | null;
    createdBy: string | null;
    createdAt: string;
  }>;
}

function extractQaMetrics(qaReport: Record<string, unknown> | null): {
  qaScore: number | null;
  qaPassed: boolean | null;
} {
  if (!qaReport || typeof qaReport !== "object") {
    return { qaScore: null, qaPassed: null };
  }
  const score =
    typeof qaReport["overallScore"] === "number"
      ? qaReport["overallScore"]
      : null;
  const passed =
    typeof qaReport["passed"] === "boolean" ? qaReport["passed"] : null;
  return { qaScore: score, qaPassed: passed };
}

export async function getFormatRotationRecommendation(workspaceId: string) {
  const todayIst = getTodayIstDate();

  const recentPosts = await db
    .select({
      id: contentPostsTable.id,
      format: contentPostsTable.format,
      targetDate: contentPostsTable.targetDate,
    })
    .from(contentPostsTable)
    .where(eq(contentPostsTable.workspaceId, workspaceId))
    .orderBy(desc(contentPostsTable.createdAt))
    .limit(10);

  const recentFormats = recentPosts.map((p) => p.format as ContentFormat);
  const { recommendedFormat, reason } = selectNextDailyFormat(recentFormats);
  const todayPost = recentPosts.find((p) => p.targetDate === todayIst) ?? null;

  return {
    todayIst,
    recommendedFormat,
    reason,
    hasPostForToday: Boolean(todayPost),
    todayPostId: todayPost?.id ?? null,
    recentFormats: recentFormats.slice(0, 5),
  };
}

export async function listContentPosts(
  workspaceId: string,
  filters: {
    status?: string;
    format?: string;
    targetDate?: string;
    search?: string;
  } = {},
): Promise<ContentPostSummaryDto[]> {
  const conditions = [eq(contentPostsTable.workspaceId, workspaceId)];
  if (filters.status) {
    conditions.push(eq(contentPostsTable.status, filters.status));
  }
  if (filters.format) {
    conditions.push(eq(contentPostsTable.format, filters.format));
  }
  if (filters.targetDate) {
    conditions.push(eq(contentPostsTable.targetDate, filters.targetDate));
  }

  const posts = await db
    .select()
    .from(contentPostsTable)
    .where(and(...conditions))
    .orderBy(desc(contentPostsTable.createdAt))
    .limit(100);

  if (posts.length === 0) return [];

  const postIds = posts.map((p) => p.id);
  const topicIds = posts
    .map((p) => p.topicId)
    .filter((id): id is string => Boolean(id));

  const [versions, topics] = await Promise.all([
    db
      .select()
      .from(contentVersionsTable)
      .where(
        and(
          eq(contentVersionsTable.workspaceId, workspaceId),
          inArray(contentVersionsTable.contentPostId, postIds),
        ),
      )
      .orderBy(desc(contentVersionsTable.versionNumber)),
    topicIds.length > 0
      ? db
          .select({
            id: contentTopicsTable.id,
            title: contentTopicsTable.title,
            pillar: contentTopicsTable.pillar,
          })
          .from(contentTopicsTable)
          .where(inArray(contentTopicsTable.id, topicIds))
      : Promise.resolve([]),
  ]);

  const versionsByPost = new Map<string, ContentVersion[]>();
  for (const v of versions) {
    const arr = versionsByPost.get(v.contentPostId) ?? [];
    arr.push(v);
    versionsByPost.set(v.contentPostId, arr);
  }

  const topicMap = new Map(topics.map((t) => [t.id, t]));

  const summaries: ContentPostSummaryDto[] = posts.map((post) => {
    const postVersions = versionsByPost.get(post.id) ?? [];
    const current =
      postVersions.find((v) => v.id === post.currentVersionId) ??
      postVersions[0] ??
      null;
    const topic = post.topicId ? topicMap.get(post.topicId) ?? null : null;
    const { qaScore, qaPassed } = extractQaMetrics(current?.qaReport ?? null);

    return {
      id: post.id,
      workspaceId: post.workspaceId,
      topicId: post.topicId ?? null,
      topicTitle: topic?.title ?? null,
      topicPillar: topic?.pillar ?? null,
      format: post.format as ContentFormat,
      targetDate: post.targetDate ?? null,
      status: post.status,
      currentVersionId: post.currentVersionId ?? null,
      approvedVersionId: post.approvedVersionId ?? null,
      currentVersionNumber: current?.versionNumber ?? 0,
      versionCount: postVersions.length,
      title: current?.title ?? topic?.title ?? null,
      hook: current?.hook ?? null,
      qaScore,
      qaPassed,
      aiProvider: current?.aiProvider ?? null,
      aiModel: current?.aiModel ?? null,
      createdAt: post.createdAt.toISOString(),
      updatedAt: post.updatedAt.toISOString(),
    };
  });

  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    return summaries.filter(
      (s) =>
        (s.title ?? "").toLowerCase().includes(q) ||
        (s.topicTitle ?? "").toLowerCase().includes(q) ||
        (s.hook ?? "").toLowerCase().includes(q),
    );
  }

  return summaries;
}

export async function getContentPostDetail(
  workspaceId: string,
  postId: string,
): Promise<ContentPostDetailDto | null> {
  const [post] = await db
    .select()
    .from(contentPostsTable)
    .where(
      and(
        eq(contentPostsTable.workspaceId, workspaceId),
        eq(contentPostsTable.id, postId),
      ),
    )
    .limit(1);

  if (!post) return null;

  const versions = await db
    .select()
    .from(contentVersionsTable)
    .where(
      and(
        eq(contentVersionsTable.workspaceId, workspaceId),
        eq(contentVersionsTable.contentPostId, post.id),
      ),
    )
    .orderBy(desc(contentVersionsTable.versionNumber));

  const current =
    versions.find((v) => v.id === post.currentVersionId) ?? versions[0];
  if (!current) return null;

  const [slides, scenes, topicRows] = await Promise.all([
    db
      .select()
      .from(contentSlidesTable)
      .where(eq(contentSlidesTable.contentVersionId, current.id))
      .orderBy(contentSlidesTable.slideIndex),
    db
      .select()
      .from(contentScenesTable)
      .where(eq(contentScenesTable.contentVersionId, current.id))
      .orderBy(contentScenesTable.sceneIndex),
    post.topicId
      ? db
          .select({
            id: contentTopicsTable.id,
            title: contentTopicsTable.title,
            pillar: contentTopicsTable.pillar,
          })
          .from(contentTopicsTable)
          .where(eq(contentTopicsTable.id, post.topicId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const topic = topicRows[0] ?? null;
  const rawPayload = current.structuredPayload as Record<string, unknown>;
  const structuredPayload: ContentVersionContent["structuredPayload"] = {
    format: post.format as ContentFormat,
    coverHeadline: String(rawPayload["coverHeadline"] ?? current.title),
    learningObjective: String(rawPayload["learningObjective"] ?? ""),
    targetTakeaway: String(rawPayload["targetTakeaway"] ?? ""),
    scenes: scenes.map((s) => ({
      sceneIndex: s.sceneIndex,
      startMs: s.startMs,
      durationMs: s.durationMs,
      narrationText: s.narrationText,
      subtitleText: s.subtitleText,
      onScreenText: s.onScreenText ?? null,
      visualCue: s.visualCue ?? null,
    })),
    slides: slides.map((sl) => ({
      slideIndex: sl.slideIndex,
      slideRole: sl.slideRole as ContentVersionContent["structuredPayload"]["slides"][number]["slideRole"],
      headline: sl.headline,
      bodyText: sl.bodyText ?? null,
      codeSnippet: sl.codeSnippet ?? null,
      visualNotes: sl.visualNotes ?? null,
    })),
  };

  const { qaScore, qaPassed } = extractQaMetrics(current.qaReport ?? null);

  return {
    post: {
      id: post.id,
      workspaceId: post.workspaceId,
      topicId: post.topicId ?? null,
      topicTitle: topic?.title ?? null,
      topicPillar: topic?.pillar ?? null,
      format: post.format as ContentFormat,
      targetDate: post.targetDate ?? null,
      status: post.status,
      currentVersionId: post.currentVersionId ?? null,
      approvedVersionId: post.approvedVersionId ?? null,
      currentVersionNumber: current.versionNumber,
      versionCount: versions.length,
      title: current.title,
      hook: current.hook ?? null,
      qaScore,
      qaPassed,
      aiProvider: current.aiProvider ?? null,
      aiModel: current.aiModel ?? null,
      createdAt: post.createdAt.toISOString(),
      updatedAt: post.updatedAt.toISOString(),
    },
    currentVersion: {
      id: current.id,
      contentPostId: current.contentPostId,
      versionNumber: current.versionNumber,
      title: current.title,
      hook: current.hook ?? null,
      caption: current.caption,
      hashtags: current.hashtags,
      cta: current.cta ?? null,
      structuredPayload,
      contentHash: current.contentHash,
      aiProvider: current.aiProvider ?? null,
      aiModel: current.aiModel ?? null,
      qaReport: (current.qaReport as QaReport | null) ?? null,
      createdBy: current.createdBy ?? null,
      createdAt: current.createdAt.toISOString(),
    },
    versions: versions.map((v) => {
      const m = extractQaMetrics(v.qaReport ?? null);
      return {
        id: v.id,
        versionNumber: v.versionNumber,
        title: v.title,
        contentHash: v.contentHash,
        aiProvider: v.aiProvider ?? null,
        aiModel: v.aiModel ?? null,
        qaScore: m.qaScore,
        qaPassed: m.qaPassed,
        createdBy: v.createdBy ?? null,
        createdAt: v.createdAt.toISOString(),
      };
    }),
  };
}

async function persistImmutableVersion(params: {
  workspaceId: string;
  post: ContentPost;
  versionNumber: number;
  content: ContentVersionContent;
  contentHash: string;
  qaReport: QaReport;
  aiProvider: string | null;
  aiModel: string | null;
  createdBy: string | null;
  targetDate?: string | null;
}): Promise<ContentVersion> {
  const [version] = await db
    .insert(contentVersionsTable)
    .values({
      workspaceId: params.workspaceId,
      contentPostId: params.post.id,
      versionNumber: params.versionNumber,
      title: params.content.title,
      hook: params.content.hook ?? null,
      caption: params.content.caption,
      hashtags: normalizeHashtags(params.content.hashtags),
      cta: params.content.cta ?? null,
      structuredPayload: params.content.structuredPayload as unknown as Record<
        string,
        unknown
      >,
      contentHash: params.contentHash,
      aiProvider: params.aiProvider,
      aiModel: params.aiModel,
      qaReport: params.qaReport as unknown as Record<string, unknown>,
      createdBy: params.createdBy,
    })
    .returning();

  if (!version) {
    throw new Error("Failed to insert content version.");
  }

  if (params.content.structuredPayload.slides.length > 0) {
    await db.insert(contentSlidesTable).values(
      params.content.structuredPayload.slides.map((sl, idx) => ({
        workspaceId: params.workspaceId,
        contentVersionId: version.id,
        slideIndex: sl.slideIndex || idx + 1,
        slideRole: sl.slideRole,
        headline: sl.headline,
        bodyText: sl.bodyText ?? null,
        codeSnippet: sl.codeSnippet ?? null,
        visualNotes: sl.visualNotes ?? null,
      })),
    );
  }

  if (params.content.structuredPayload.scenes.length > 0) {
    let cursor = 0;
    await db.insert(contentScenesTable).values(
      params.content.structuredPayload.scenes.map((sc, idx) => {
        const startMs = Number.isFinite(sc.startMs) ? sc.startMs : cursor;
        cursor = startMs + sc.durationMs;
        return {
          workspaceId: params.workspaceId,
          contentVersionId: version.id,
          sceneIndex: sc.sceneIndex || idx + 1,
          startMs,
          durationMs: sc.durationMs,
          narrationText: sc.narrationText,
          subtitleText: sc.subtitleText,
          onScreenText: sc.onScreenText ?? null,
          visualCue: sc.visualCue ?? null,
        };
      }),
    );
  }

  // Enforce approval immutability: any new version clears approvedVersionId,
  // appends an immutable 'invalidated_by_edit' audit row if previously approved,
  // and reverts an 'approved' post back to 'draft'.
  if (params.post.approvedVersionId) {
    const [prevApproved] = await db
      .select({ contentHash: contentVersionsTable.contentHash })
      .from(contentVersionsTable)
      .where(eq(contentVersionsTable.id, params.post.approvedVersionId))
      .limit(1);

    await db.insert(contentApprovalsTable).values({
      workspaceId: params.workspaceId,
      contentPostId: params.post.id,
      contentVersionId: params.post.approvedVersionId,
      decision: "invalidated_by_edit",
      decidedBy: params.createdBy ?? "00000000-0000-0000-0000-000000000000",
      notes: `Automatically invalidated when v${params.versionNumber} was created.`,
      versionContentHash: prevApproved?.contentHash ?? params.contentHash,
    });
    await db
      .update(publishingJobsTable)
      .set({
        status: "cancelled",
        lastErrorCode: "INVALIDATED_BY_EDIT",
        lastErrorMessage: `Cancelled automatically when v${params.versionNumber} was created.`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(publishingJobsTable.contentPostId, params.post.id),
          inArray(publishingJobsTable.status, ["scheduled", "queued"]),
        ),
      );
  }

  const nextStatus =
    params.post.status === "approved" || params.post.status === "scheduled"
      ? "draft"
      : params.post.status;

  await db
    .update(contentPostsTable)
    .set({
      currentVersionId: version.id,
      approvedVersionId: null,
      status: nextStatus,
      ...(params.targetDate !== undefined
        ? { targetDate: params.targetDate }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(contentPostsTable.id, params.post.id));

  return version;
}

export async function generateContentPost(params: {
  workspaceId: string;
  userId: string | null;
  topicId?: string | null;
  format?: ContentFormat | null;
  targetDate?: string | null;
  editorInstructions?: string | null;
  triggerSource?: "manual_api" | "scheduled_deployment" | "n8n" | "retry";
}): Promise<ContentPostDetailDto> {
  const triggerSource = params.triggerSource ?? "manual_api";
  const [automationRun] = await db
    .insert(automationRunsTable)
    .values({
      workspaceId: params.workspaceId,
      workerName: "content-generation",
      triggerSource,
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  try {
    const [brandProfile] = await db
      .select()
      .from(brandProfilesTable)
      .where(eq(brandProfilesTable.workspaceId, params.workspaceId))
      .limit(1);

    // 1. Resolve topic: explicit topicId or highest-ranked unused topic
    let topic = null;
    if (params.topicId) {
      const [found] = await db
        .select()
        .from(contentTopicsTable)
        .where(
          and(
            eq(contentTopicsTable.workspaceId, params.workspaceId),
            eq(contentTopicsTable.id, params.topicId),
          ),
        )
        .limit(1);
      if (!found) {
        throw new Error("Selected topic was not found in this workspace.");
      }
      topic = found;
    } else {
      const [best] = await db
        .select()
        .from(contentTopicsTable)
        .where(
          and(
            eq(contentTopicsTable.workspaceId, params.workspaceId),
            inArray(contentTopicsTable.status, [
              "prioritized",
              "shortlisted",
              "discovered",
            ]),
          ),
        )
        .orderBy(
          desc(contentTopicsTable.priorityBoost),
          desc(contentTopicsTable.compositeScore),
          desc(contentTopicsTable.createdAt),
        )
        .limit(1);
      if (!best) {
        throw new Error(
          "No unused topics available in Topic Research. Run Topic Research first to discover topics.",
        );
      }
      topic = best;
    }

    const evidenceRows = await db
      .select()
      .from(topicEvidenceTable)
      .where(eq(topicEvidenceTable.topicId, topic.id))
      .limit(6);

    // 2. Determine format via explicit override or intelligent daily rotation
    const rotation = await getFormatRotationRecommendation(params.workspaceId);
    const format: ContentFormat = params.format ?? rotation.recommendedFormat;
    const targetDate = params.targetDate ?? rotation.todayIst;

    // 3. Call provider-independent AI content generator
    const provider = createAIProviderFromEnv();
    const generator = new ContentGenerationService(provider);
    const generated = await generator.generate({
      brandName: brandProfile?.brandName ?? "Learntagus",
      targetAudience:
        brandProfile?.targetAudience ??
        "Computer science students, bootcamp learners, and early-career developers preparing for placements",
      tone:
        brandProfile?.voiceGuidelines ??
        "clear, technically accurate, structured, practical, and encouraging",
      format,
      topic: {
        title: topic.title,
        pillar: topic.pillar,
        summary: topic.summary,
      },
      evidence: evidenceRows.map((ev) => ({
        sourceTitle: ev.sourceTitle,
        sourceUrl: ev.sourceUrl ?? null,
        excerpt: ev.excerpt,
      })),
      editorInstructions: params.editorInstructions ?? null,
    });

    // 4. Create content_posts row + immutable version 1 + slides/scenes
    const [post] = await db
      .insert(contentPostsTable)
      .values({
        workspaceId: params.workspaceId,
        topicId: topic.id,
        format,
        targetDate,
        status: "draft",
        createdBy: params.userId,
      })
      .returning();

    if (!post) {
      throw new Error("Failed to create content post record.");
    }

    await persistImmutableVersion({
      workspaceId: params.workspaceId,
      post,
      versionNumber: 1,
      content: generated.content,
      contentHash: generated.contentHash,
      qaReport: generated.qaReport,
      aiProvider: generated.providerUsed,
      aiModel: generated.modelUsed,
      createdBy: params.userId,
    });

    await db.insert(aiUsageLogsTable).values({
      workspaceId: params.workspaceId,
      contentPostId: post.id,
      postTitle: generated.content.title,
      operation: "content_generation",
      provider: generated.providerUsed,
      model: generated.modelUsed,
      inputTokens: generated.usage?.inputTokens ?? 0,
      outputTokens: generated.usage?.outputTokens ?? 0,
      totalTokens: generated.usage?.totalTokens ?? 0,
    });

    // Mark topic as used
    await db
      .update(contentTopicsTable)
      .set({
        status: "used",
        usedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(contentTopicsTable.id, topic.id));

    if (automationRun) {
      await db
        .update(automationRunsTable)
        .set({
          status: "succeeded",
          finishedAt: new Date(),
        })
        .where(eq(automationRunsTable.id, automationRun.id));

      await db.insert(automationEventsTable).values({
        workspaceId: params.workspaceId,
        automationRunId: automationRun.id,
        severity: "info",
        eventType: "content_generated",
        entityType: "content_post",
        entityId: post.id,
        message: `Generated ${format} draft "${generated.content.title}" (QA ${generated.qaReport.overallScore}/100) via ${generated.providerUsed}/${generated.modelUsed}.`,
      });
    }

    const detail = await getContentPostDetail(params.workspaceId, post.id);
    if (!detail) {
      throw new Error("Generated post could not be loaded.");
    }
    return detail;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Content generation failed.";
    if (automationRun) {
      await db
        .update(automationRunsTable)
        .set({
          status: "failed",
          finishedAt: new Date(),
          errorMessage: message,
        })
        .where(eq(automationRunsTable.id, automationRun.id));

      await db.insert(automationEventsTable).values({
        workspaceId: params.workspaceId,
        automationRunId: automationRun.id,
        severity: "error",
        eventType: "content_generation_failed",
        entityType: "content_post",
        message,
      });
    }
    throw err;
  }
}

export async function createManualContentVersion(params: {
  workspaceId: string;
  userId: string;
  postId: string;
  input: {
    title: string;
    hook?: string | null;
    caption: string;
    hashtags: string[];
    cta?: string | null;
    targetDate?: string | null;
    structuredPayload: ContentVersionContent["structuredPayload"];
  };
}): Promise<ContentPostDetailDto | null> {
  const [post] = await db
    .select()
    .from(contentPostsTable)
    .where(
      and(
        eq(contentPostsTable.workspaceId, params.workspaceId),
        eq(contentPostsTable.id, params.postId),
      ),
    )
    .limit(1);

  if (!post) return null;

  const [maxRow] = await db
    .select({
      maxVer: sql<number>`COALESCE(MAX(${contentVersionsTable.versionNumber}), 0)`,
    })
    .from(contentVersionsTable)
    .where(eq(contentVersionsTable.contentPostId, post.id));

  const nextVersionNumber = Number(maxRow?.maxVer ?? 0) + 1;

  const validated = ContentVersionContentSchema.parse({
    format: post.format as ContentFormat,
    title: params.input.title,
    hook: params.input.hook ?? null,
    caption: params.input.caption,
    hashtags: normalizeHashtags(params.input.hashtags),
    cta: params.input.cta ?? null,
    structuredPayload: {
      ...params.input.structuredPayload,
      format: post.format as ContentFormat,
    },
  });

  const contentHash = computeContentHash(validated);
  const qaReport = evaluateContentQuality(validated);

  await persistImmutableVersion({
    workspaceId: params.workspaceId,
    post,
    versionNumber: nextVersionNumber,
    content: validated,
    contentHash,
    qaReport,
    aiProvider: null,
    aiModel: null,
    createdBy: params.userId,
    targetDate: params.input.targetDate,
  });

  return getContentPostDetail(params.workspaceId, post.id);
}

export async function regenerateContentPost(params: {
  workspaceId: string;
  userId: string;
  postId: string;
  editorInstructions?: string | null;
}): Promise<ContentPostDetailDto | null> {
  const existing = await getContentPostDetail(
    params.workspaceId,
    params.postId,
  );
  if (!existing) return null;

  const [post] = await db
    .select()
    .from(contentPostsTable)
    .where(
      and(
        eq(contentPostsTable.workspaceId, params.workspaceId),
        eq(contentPostsTable.id, params.postId),
      ),
    )
    .limit(1);

  if (!post) return null;

  const [brandProfile, topicRows, evidenceRows] = await Promise.all([
    db
      .select()
      .from(brandProfilesTable)
      .where(eq(brandProfilesTable.workspaceId, params.workspaceId))
      .limit(1),
    post.topicId
      ? db
          .select()
          .from(contentTopicsTable)
          .where(eq(contentTopicsTable.id, post.topicId))
          .limit(1)
      : Promise.resolve([]),
    post.topicId
      ? db
          .select()
          .from(topicEvidenceTable)
          .where(eq(topicEvidenceTable.topicId, post.topicId))
          .limit(6)
      : Promise.resolve([]),
  ]);

  const brand = brandProfile[0];
  const topic = topicRows[0];

  const provider = createAIProviderFromEnv();
  const generator = new ContentGenerationService(provider);
  const generated = await generator.generate({
    brandName: brand?.brandName ?? "Learntagus",
    targetAudience:
      brand?.targetAudience ??
      "Computer science students, bootcamp learners, and early-career developers preparing for placements",
    tone:
      brand?.voiceGuidelines ??
      "clear, technically accurate, structured, practical, and encouraging",
    format: post.format as ContentFormat,
    topic: {
      title: topic?.title ?? existing.currentVersion.title,
      pillar: topic?.pillar ?? "programming",
      summary:
        topic?.summary ??
        existing.currentVersion.structuredPayload.learningObjective ??
        existing.currentVersion.caption,
    },
    evidence: evidenceRows.map((ev) => ({
      sourceTitle: ev.sourceTitle,
      sourceUrl: ev.sourceUrl ?? null,
      excerpt: ev.excerpt,
    })),
    editorInstructions: params.editorInstructions ?? null,
    previousVersionSummary: {
      title: existing.currentVersion.title,
      hook: existing.currentVersion.hook,
      caption: existing.currentVersion.caption,
    },
  });

  const nextVersionNumber = existing.currentVersion.versionNumber + 1;

  await persistImmutableVersion({
    workspaceId: params.workspaceId,
    post,
    versionNumber: nextVersionNumber,
    content: generated.content,
    contentHash: generated.contentHash,
    qaReport: generated.qaReport,
    aiProvider: generated.providerUsed,
    aiModel: generated.modelUsed,
    createdBy: params.userId,
  });

  await db.insert(aiUsageLogsTable).values({
    workspaceId: params.workspaceId,
    contentPostId: post.id,
    postTitle: generated.content.title,
    operation: "content_regeneration",
    provider: generated.providerUsed,
    model: generated.modelUsed,
    inputTokens: generated.usage?.inputTokens ?? 0,
    outputTokens: generated.usage?.outputTokens ?? 0,
    totalTokens: generated.usage?.totalTokens ?? 0,
  });

  return getContentPostDetail(params.workspaceId, post.id);
}
