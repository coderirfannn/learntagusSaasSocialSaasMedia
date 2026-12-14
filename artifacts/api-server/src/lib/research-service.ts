import { and, desc, eq } from "drizzle-orm";
import {
  db,
  brandProfilesTable,
  researchRunsTable,
  researchSourcesTable,
  contentTopicsTable,
  topicEvidenceTable,
  automationRunsTable,
  automationEventsTable,
  type ContentTopic,
  type ResearchRun,
  type ResearchSource,
} from "@workspace/db";
import {
  createAIProviderFromEnv,
  fetchEvidenceFromSources,
  TopicResearchService,
} from "@workspace/ai-engine";
import { DEFAULT_CONTENT_PILLARS } from "./workspace-provisioning";

const DEFAULT_RESEARCH_SOURCES = [
  {
    name: "MDN Web Docs Blog",
    sourceType: "rss" as const,
    url: "https://developer.mozilla.org/en-US/blog/rss.xml",
    pillar: "web_dev",
    reliabilityWeight: "0.95",
  },
  {
    name: "web.dev Engineering Articles",
    sourceType: "rss" as const,
    url: "https://web.dev/static/blog/feed.xml",
    pillar: "web_dev",
    reliabilityWeight: "0.95",
  },
  {
    name: "React Official Blog",
    sourceType: "rss" as const,
    url: "https://react.dev/rss.xml",
    pillar: "programming",
    reliabilityWeight: "0.95",
  },
  {
    name: "Learntagus DSA & Algorithm Curriculum",
    sourceType: "curriculum" as const,
    url: "https://cp-algorithms.com/",
    pillar: "dsa",
    reliabilityWeight: "0.92",
  },
  {
    name: "CS Fundamentals & Operating Systems Reference",
    sourceType: "documentation" as const,
    url: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
    pillar: "cs_fundamentals",
    reliabilityWeight: "0.94",
  },
  {
    name: "Placement Prep & Technical Interview Playbook",
    sourceType: "curriculum" as const,
    url: "https://roadmap.sh/computer-science",
    pillar: "placement_prep",
    reliabilityWeight: "0.90",
  },
];

export async function ensureDefaultResearchSources(
  workspaceId: string,
): Promise<ResearchSource[]> {
  const existing = await db
    .select()
    .from(researchSourcesTable)
    .where(eq(researchSourcesTable.workspaceId, workspaceId))
    .orderBy(desc(researchSourcesTable.createdAt));

  if (existing.length > 0) {
    return existing;
  }

  return db
    .insert(researchSourcesTable)
    .values(
      DEFAULT_RESEARCH_SOURCES.map((src) => ({
        workspaceId,
        ...src,
        isActive: true,
      })),
    )
    .returning();
}

export interface ExecuteResearchRunParams {
  workspaceId: string;
  triggerType: "scheduled" | "manual" | "n8n";
  pillarFocus?: string | null;
  maxTopics?: number;
}

export interface ExecuteResearchRunResult {
  run: ResearchRun;
  acceptedTopics: Array<ContentTopic & { evidenceCount: number }>;
  providerUsed: string;
  modelUsed: string;
}

export async function executeTopicResearchRun(
  params: ExecuteResearchRunParams,
): Promise<ExecuteResearchRunResult> {
  const maxTopics = Math.max(1, Math.min(8, params.maxTopics ?? 5));
  const startedAt = new Date();

  const [researchRun] = await db
    .insert(researchRunsTable)
    .values({
      workspaceId: params.workspaceId,
      triggerType: params.triggerType,
      status: "running",
      pillarFocus: params.pillarFocus ?? null,
      topicsDiscovered: 0,
      topicsAccepted: 0,
      startedAt,
    })
    .returning();

  const [automationRun] = await db
    .insert(automationRunsTable)
    .values({
      workspaceId: params.workspaceId,
      workerName: "topic-discovery",
      triggerSource:
        params.triggerType === "scheduled"
          ? "scheduled_deployment"
          : params.triggerType === "n8n"
            ? "n8n"
            : "manual_api",
      status: "running",
      startedAt,
    })
    .returning();

  try {
    const [brandProfile] = await db
      .select()
      .from(brandProfilesTable)
      .where(eq(brandProfilesTable.workspaceId, params.workspaceId))
      .limit(1);

    const allSources = await ensureDefaultResearchSources(params.workspaceId);
    const activeSources = allSources.filter(
      (s) =>
        s.isActive &&
        (!params.pillarFocus || s.pillar === params.pillarFocus),
    );
    const sourcesToFetch =
      activeSources.length > 0
        ? activeSources
        : allSources.filter((s) => s.isActive);

    const fetchedItems = await fetchEvidenceFromSources(
      sourcesToFetch.map((s) => ({
        id: s.id,
        name: s.name,
        sourceType: s.sourceType,
        url: s.url,
        pillar: s.pillar,
        reliabilityWeight: Number(s.reliabilityWeight),
      })),
    );

    const existingTopics = await db
      .select({
        title: contentTopicsTable.title,
        normalizedSlug: contentTopicsTable.normalizedSlug,
      })
      .from(contentTopicsTable)
      .where(eq(contentTopicsTable.workspaceId, params.workspaceId))
      .orderBy(desc(contentTopicsTable.createdAt))
      .limit(120);

    const aiProvider = createAIProviderFromEnv();
    const researchService = new TopicResearchService(aiProvider);

    const discovery = await researchService.discoverTopics({
      brandName: brandProfile?.brandName ?? "Learntagus",
      voiceGuidelines:
        brandProfile?.voiceGuidelines ??
        "Clear, practical engineering education for CS students and developers.",
      targetAudience:
        brandProfile?.targetAudience ??
        "Indian college CS students, placement aspirants, and early-career developers.",
      allowedPillars: (
        brandProfile?.contentPillars ?? DEFAULT_CONTENT_PILLARS
      ).map((p) => ({ key: p.key, label: p.label })),
      pillarFocus: params.pillarFocus ?? null,
      maxTopics,
      existingTopics,
      sourceItems: fetchedItems,
    });

    const acceptedTopics: Array<ContentTopic & { evidenceCount: number }> = [];
    let duplicateCount = 0;

    for (const candidate of discovery.candidates) {
      if (candidate.isDuplicate) {
        duplicateCount += 1;
        continue;
      }

      const initialStatus =
        candidate.compositeScore >= 8.0 ? "shortlisted" : "discovered";

      const inserted = await db
        .insert(contentTopicsTable)
        .values({
          workspaceId: params.workspaceId,
          researchRunId: researchRun.id,
          title: candidate.title,
          normalizedSlug: candidate.normalizedSlug,
          pillar: candidate.pillar,
          summary: candidate.summary,
          recommendedFormat: candidate.recommendedFormat,
          scoreRelevance: candidate.scores.relevance.toFixed(2),
          scoreEducational: candidate.scores.educational.toFixed(2),
          scoreOriginality: candidate.scores.originality.toFixed(2),
          scoreEvidence: candidate.scores.evidence.toFixed(2),
          scoreBrandFit: candidate.scores.brandFit.toFixed(2),
          compositeScore: candidate.compositeScore.toFixed(2),
          status: initialStatus,
          priorityBoost: 0,
        })
        .onConflictDoNothing({
          target: [
            contentTopicsTable.workspaceId,
            contentTopicsTable.normalizedSlug,
          ],
        })
        .returning();

      if (inserted.length === 0) {
        duplicateCount += 1;
        continue;
      }

      const topicRow = inserted[0]!;

      if (candidate.evidence.length > 0) {
        await db.insert(topicEvidenceTable).values(
          candidate.evidence.map((ev) => ({
            workspaceId: params.workspaceId,
            topicId: topicRow.id,
            researchSourceId: ev.sourceId,
            sourceTitle: ev.sourceTitle,
            sourceUrl: ev.sourceUrl,
            excerpt: ev.excerpt,
          })),
        );
      }

      acceptedTopics.push({
        ...topicRow,
        evidenceCount: candidate.evidence.length,
      });
    }

    const completedAt = new Date();

    const [updatedRun] = await db
      .update(researchRunsTable)
      .set({
        status: "completed",
        topicsDiscovered: discovery.candidates.length,
        topicsAccepted: acceptedTopics.length,
        completedAt,
      })
      .where(
        and(
          eq(researchRunsTable.id, researchRun.id),
          eq(researchRunsTable.workspaceId, params.workspaceId),
        ),
      )
      .returning();

    await db
      .update(automationRunsTable)
      .set({
        status: "succeeded",
        finishedAt: completedAt,
        summary: {
          researchRunId: researchRun.id,
          provider: discovery.providerUsed,
          model: discovery.modelUsed,
          sourcesFetched: fetchedItems.length,
          discovered: discovery.candidates.length,
          accepted: acceptedTopics.length,
          duplicatesSkipped: duplicateCount,
        },
      })
      .where(eq(automationRunsTable.id, automationRun.id));

    await db.insert(automationEventsTable).values({
      workspaceId: params.workspaceId,
      automationRunId: automationRun.id,
      severity: "info",
      eventType: "topic_research.completed",
      entityType: "research_run",
      entityId: researchRun.id,
      message: `Topic research discovered ${discovery.candidates.length} candidates and accepted ${acceptedTopics.length} unique topics (${duplicateCount} duplicates skipped) via ${discovery.providerUsed}/${discovery.modelUsed}.`,
      metadata: {
        pillarFocus: params.pillarFocus ?? "all",
        accepted: acceptedTopics.length,
        duplicatesSkipped: duplicateCount,
      },
    });

    return {
      run: updatedRun!,
      acceptedTopics,
      providerUsed: discovery.providerUsed,
      modelUsed: discovery.modelUsed,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Unknown topic research error";
    const failedAt = new Date();

    await db
      .update(researchRunsTable)
      .set({
        status: "failed",
        errorMessage,
        completedAt: failedAt,
      })
      .where(eq(researchRunsTable.id, researchRun.id));

    await db
      .update(automationRunsTable)
      .set({
        status: "failed",
        finishedAt: failedAt,
        errorMessage,
      })
      .where(eq(automationRunsTable.id, automationRun.id));

    await db.insert(automationEventsTable).values({
      workspaceId: params.workspaceId,
      automationRunId: automationRun.id,
      severity: "error",
      eventType: "topic_research.failed",
      entityType: "research_run",
      entityId: researchRun.id,
      message: `Topic research run failed: ${errorMessage}`,
    });

    throw err;
  }
}
