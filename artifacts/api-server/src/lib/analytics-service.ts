import { and, desc, eq, inArray } from "drizzle-orm";
import {
  db,
  socialAccountsTable,
  socialCredentialsTable,
  publishedMediaTable,
  contentPostsTable,
  contentVersionsTable,
  contentTopicsTable,
  mediaInsightsTable,
  accountInsightsTable,
  analyticsReportsTable,
  contentPerformanceScoresTable,
  automationRunsTable,
  automationEventsTable,
} from "@workspace/db";
import {
  decryptSecretToken,
  encryptSecretToken,
  fetchAccountInsights,
  fetchMediaInsights,
} from "@workspace/instagram-adapter";
import {
  fetchYouTubeChannelStats,
  fetchYouTubeVideoStats,
  getYouTubeOAuthReadiness,
  refreshYouTubeAccessToken,
} from "./youtube-adapter";

function getIstDateString(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getIstWeekBounds(now = new Date()): { start: string; end: string } {
  const end = getIstDateString(now);
  const startDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const start = getIstDateString(startDate);
  return { start, end };
}

function computePerformanceScore(params: {
  reach: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  engagementRate: number | null;
}): { overall: number; components: Record<string, number> } {
  const reachScore = Math.min(40, ((params.reach ?? 0) / 1000) * 15);
  const erScore = Math.min(35, ((params.engagementRate ?? 0) * 100) * 4);
  const depthScore = Math.min(
    25,
    (params.saves ?? 0) * 1.5 + (params.shares ?? 0) * 2 + (params.comments ?? 0),
  );
  const overall = Number((reachScore + erScore + depthScore).toFixed(2));
  return {
    overall: Math.min(100, overall),
    components: {
      reachScore: Number(reachScore.toFixed(2)),
      engagementScore: Number(erScore.toFixed(2)),
      depthScore: Number(depthScore.toFixed(2)),
    },
  };
}

export interface AnalyticsOverviewDto {
  connectedAccount: {
    id: string;
    platform?: string;
    username: string;
    connectionStatus: string;
  } | null;
  connectedAccounts: Array<{
    id: string;
    platform: string;
    username: string;
    connectionStatus: string;
  }>;
  accountSnapshots: Array<{
    socialAccountId: string;
    platform: string;
    username: string;
    metricDate: string;
    followersCount: number | null;
    mediaCount: number | null;
    reachDay: number | null;
  }>;
  latestAccountInsight: {
    metricDate: string;
    followersCount: number | null;
    followsCount: number | null;
    mediaCount: number | null;
    reachDay: number | null;
    profileViewsDay: number | null;
  } | null;
  accountHistory: Array<{
    metricDate: string;
    followersCount: number | null;
    reachDay: number | null;
    profileViewsDay: number | null;
  }>;
  totals: {
    publishedCount: number;
    totalReach: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalSaves: number;
    totalShares: number;
    avgEngagementRate: number | null;
  };
  mediaPerformance: Array<{
    publishedMediaId: string;
    platform: string;
    accountUsername: string;
    igMediaId: string;
    igPermalink: string | null;
    mediaType: string;
    publishedAt: string;
    postTitle: string;
    format: string;
    pillar: string;
    reach: number | null;
    impressions: number | null;
    likes: number | null;
    comments: number | null;
    saves: number | null;
    shares: number | null;
    views: number | null;
    avgWatchTimeMs: number | null;
    totalWatchTimeMs: number | null;
    engagementRate: number | null;
    scoreOverall: number | null;
    capturedAt: string | null;
  }>;
  weeklyReports: Array<{
    id: string;
    periodStart: string;
    periodEnd: string;
    summaryMetrics: Record<string, unknown>;
    narrativeSummary: string | null;
    createdAt: string;
  }>;
}

export async function syncWorkspaceAnalytics(workspaceId: string): Promise<{
  syncedAccounts: number;
  syncedMedia: number;
  errors: string[];
}> {
  const [automationRun] = await db
    .insert(automationRunsTable)
    .values({
      workspaceId,
      workerName: "analytics",
      triggerSource: "manual_api",
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  const accounts = await db
    .select()
    .from(socialAccountsTable)
    .where(
      and(
        eq(socialAccountsTable.workspaceId, workspaceId),
        eq(socialAccountsTable.connectionStatus, "connected"),
      ),
    );

  let syncedAccounts = 0;
  let syncedMedia = 0;
  const errors: string[] = [];
  const metricDate = getIstDateString();

  for (const account of accounts) {
    const [cred] = await db
      .select()
      .from(socialCredentialsTable)
      .where(eq(socialCredentialsTable.socialAccountId, account.id))
      .limit(1);

    if (!cred) {
      errors.push(`Missing credentials for @${account.username}`);
      continue;
    }

    let accessToken: string;
    try {
      accessToken = decryptSecretToken({
        ciphertext: cred.accessTokenCiphertext,
        iv: cred.accessTokenIv,
        authTag: cred.accessTokenAuthTag,
      });
    } catch (err) {
      errors.push(
        `Token decryption failed for @${account.username}: ${err instanceof Error ? err.message : "unknown"}`,
      );
      continue;
    }

    try {
      if (account.platform === "youtube") {
        let ytRefreshToken: string | null = null;
        try {
          const parsedCred = JSON.parse(accessToken) as {
            accessToken?: string;
            refreshToken?: string | null;
          };
          if (parsedCred.accessToken) accessToken = parsedCred.accessToken;
          if (parsedCred.refreshToken) ytRefreshToken = parsedCred.refreshToken;
        } catch {
          // plain token fallback
        }

        const needsRefresh =
          !account.tokenExpiresAt ||
          account.tokenExpiresAt.getTime() <= Date.now() + 5 * 60_000;
        if (needsRefresh && ytRefreshToken) {
          const readiness = getYouTubeOAuthReadiness();
          if (readiness.configured) {
            const refreshed = await refreshYouTubeAccessToken({
              refreshToken: ytRefreshToken,
              clientId: readiness.clientId,
              clientSecret: readiness.clientSecret,
            });
            accessToken = refreshed.accessToken;
            const enc = encryptSecretToken(
              JSON.stringify({ accessToken, refreshToken: ytRefreshToken }),
            );
            const newExpiry = new Date(Date.now() + refreshed.expiresInSeconds * 1000);
            await db
              .update(socialCredentialsTable)
              .set({
                accessTokenCiphertext: enc.ciphertext,
                accessTokenIv: enc.iv,
                accessTokenAuthTag: enc.authTag,
                expiresAt: newExpiry,
                rotatedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(socialCredentialsTable.id, cred.id));
            await db
              .update(socialAccountsTable)
              .set({ tokenExpiresAt: newExpiry, updatedAt: new Date() })
              .where(eq(socialAccountsTable.id, account.id));
          }
        }

        const ytAcctSnap = await fetchYouTubeChannelStats(accessToken);
        await db
          .insert(accountInsightsTable)
          .values({
            workspaceId,
            socialAccountId: account.id,
            metricDate,
            followersCount: ytAcctSnap.subscriberCount,
            followsCount: null,
            mediaCount: ytAcctSnap.videoCount,
            reachDay: ytAcctSnap.viewCount,
            profileViewsDay: null,
            rawMetrics: ytAcctSnap.rawMetrics,
          })
          .onConflictDoUpdate({
            target: [
              accountInsightsTable.socialAccountId,
              accountInsightsTable.metricDate,
            ],
            set: {
              followersCount: ytAcctSnap.subscriberCount,
              mediaCount: ytAcctSnap.videoCount,
              reachDay: ytAcctSnap.viewCount,
              rawMetrics: ytAcctSnap.rawMetrics,
            },
          });
      } else {
        const acctSnap = await fetchAccountInsights({
          igUserId: account.externalAccountId,
          accessToken,
        });

        await db
          .insert(accountInsightsTable)
          .values({
            workspaceId,
            socialAccountId: account.id,
            metricDate,
            followersCount: acctSnap.followersCount,
            followsCount: acctSnap.followsCount,
            mediaCount: acctSnap.mediaCount,
            reachDay: acctSnap.reachDay,
            profileViewsDay: acctSnap.profileViewsDay,
            rawMetrics: acctSnap.rawMetrics,
          })
          .onConflictDoUpdate({
            target: [
              accountInsightsTable.socialAccountId,
              accountInsightsTable.metricDate,
            ],
            set: {
              followersCount: acctSnap.followersCount,
              followsCount: acctSnap.followsCount,
              mediaCount: acctSnap.mediaCount,
              reachDay: acctSnap.reachDay,
              profileViewsDay: acctSnap.profileViewsDay,
              rawMetrics: acctSnap.rawMetrics,
            },
          });
      }
      syncedAccounts += 1;
    } catch (err) {
      errors.push(
        `Account insights failed for @${account.username}: ${err instanceof Error ? err.message : "unknown"}`,
      );
    }

    const mediaRows = await db
      .select({
        media: publishedMediaTable,
        post: contentPostsTable,
        topicPillar: contentTopicsTable.pillar,
      })
      .from(publishedMediaTable)
      .innerJoin(
        contentPostsTable,
        eq(publishedMediaTable.contentPostId, contentPostsTable.id),
      )
      .leftJoin(
        contentTopicsTable,
        eq(contentPostsTable.topicId, contentTopicsTable.id),
      )
      .where(
        and(
          eq(publishedMediaTable.workspaceId, workspaceId),
          eq(publishedMediaTable.socialAccountId, account.id),
        ),
      )
      .orderBy(desc(publishedMediaTable.publishedAt))
      .limit(25);

    const syncedSnapshots: Array<{
      publishedMediaId: string;
      reach: number | null;
      likes: number | null;
      comments: number | null;
      saves: number | null;
      shares: number | null;
      engagementRate: number | null;
    }> = [];

    for (const row of mediaRows) {
      try {
        const snap =
          account.platform === "youtube"
            ? await (async () => {
                const ytStats = await fetchYouTubeVideoStats({
                  videoId: row.media.igMediaId,
                  accessToken,
                });
                const eng =
                  ytStats.views && ytStats.views > 0
                    ? ((ytStats.likes ?? 0) + (ytStats.comments ?? 0)) / ytStats.views
                    : null;
                return {
                  reach: ytStats.views,
                  impressions: ytStats.views,
                  likes: ytStats.likes,
                  comments: ytStats.comments,
                  saves: null as number | null,
                  shares: null as number | null,
                  views: ytStats.views,
                  avgWatchTimeMs: null as number | null,
                  totalWatchTimeMs: null as number | null,
                  engagementRate: eng,
                  rawMetrics: ytStats.rawMetrics,
                };
              })()
            : await fetchMediaInsights({
                igMediaId: row.media.igMediaId,
                mediaType: row.media.mediaType,
                accessToken,
              });

        await db.insert(mediaInsightsTable).values({
          workspaceId,
          publishedMediaId: row.media.id,
          reach: snap.reach,
          impressions: snap.impressions,
          likes: snap.likes,
          comments: snap.comments,
          saves: snap.saves,
          shares: snap.shares,
          views: snap.views,
          avgWatchTimeMs: snap.avgWatchTimeMs,
          totalWatchTimeMs: snap.totalWatchTimeMs,
          engagementRate:
            snap.engagementRate !== null ? snap.engagementRate.toFixed(4) : null,
          rawMetrics: snap.rawMetrics,
        });

        const score = computePerformanceScore({
          reach: snap.reach,
          likes: snap.likes,
          comments: snap.comments,
          saves: snap.saves,
          shares: snap.shares,
          engagementRate: snap.engagementRate,
        });

        await db
          .insert(contentPerformanceScoresTable)
          .values({
            workspaceId,
            publishedMediaId: row.media.id,
            format: row.post.format,
            pillar: row.topicPillar ?? "programming",
            scoreOverall: score.overall.toFixed(2),
            scoreComponents: score.components,
            computedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: contentPerformanceScoresTable.publishedMediaId,
            set: {
              scoreOverall: score.overall.toFixed(2),
              scoreComponents: score.components,
              computedAt: new Date(),
            },
          });

        syncedSnapshots.push({
          publishedMediaId: row.media.id,
          reach: snap.reach,
          likes: snap.likes,
          comments: snap.comments,
          saves: snap.saves,
          shares: snap.shares,
          engagementRate: snap.engagementRate,
        });
        syncedMedia += 1;
      } catch (err) {
        errors.push(
          `Media insights failed for ${row.media.igMediaId}: ${err instanceof Error ? err.message : "unknown"}`,
        );
      }
    }

    const { start, end } = getIstWeekBounds();
    const totalReach = syncedSnapshots.reduce((s, m) => s + (m.reach ?? 0), 0);
    const totalLikes = syncedSnapshots.reduce((s, m) => s + (m.likes ?? 0), 0);
    const totalComments = syncedSnapshots.reduce(
      (s, m) => s + (m.comments ?? 0),
      0,
    );
    const totalSaves = syncedSnapshots.reduce((s, m) => s + (m.saves ?? 0), 0);
    const totalShares = syncedSnapshots.reduce((s, m) => s + (m.shares ?? 0), 0);
    const topIds = [...syncedSnapshots]
      .sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0))
      .slice(0, 5)
      .map((m) => m.publishedMediaId);

    await db
      .insert(analyticsReportsTable)
      .values({
        workspaceId,
        socialAccountId: account.id,
        reportType: "weekly",
        periodStart: start,
        periodEnd: end,
        summaryMetrics: {
          postsSynced: syncedSnapshots.length,
          totalReach,
          totalLikes,
          totalComments,
          totalSaves,
          totalShares,
        },
        topPerformingMediaIds: topIds,
        narrativeSummary: `Synced ${syncedSnapshots.length} published post(s) for @${account.username} with ${totalReach.toLocaleString()} total reach.`,
      })
      .onConflictDoUpdate({
        target: [
          analyticsReportsTable.socialAccountId,
          analyticsReportsTable.reportType,
          analyticsReportsTable.periodStart,
          analyticsReportsTable.periodEnd,
        ],
        set: {
          summaryMetrics: {
            postsSynced: syncedSnapshots.length,
            totalReach,
            totalLikes,
            totalComments,
            totalSaves,
            totalShares,
          },
          topPerformingMediaIds: topIds,
          narrativeSummary: `Synced ${syncedSnapshots.length} published post(s) for @${account.username} with ${totalReach.toLocaleString()} total reach.`,
        },
      });
  }

  if (automationRun) {
    await db
      .update(automationRunsTable)
      .set({
        status: errors.length > 0 ? "partial" : "succeeded",
        finishedAt: new Date(),
        summary: { syncedAccounts, syncedMedia, errorCount: errors.length },
      })
      .where(eq(automationRunsTable.id, automationRun.id));
  }

  await db.insert(automationEventsTable).values({
    workspaceId,
    automationRunId: automationRun?.id ?? null,
    severity: errors.length > 0 ? "warning" : "info",
    eventType: "analytics_sync_completed",
    entityType: "workspace",
    entityId: workspaceId,
    message: `Analytics sync finished (${syncedAccounts} account(s), ${syncedMedia} media item(s), ${errors.length} error(s)).`,
  });

  return { syncedAccounts, syncedMedia, errors };
}

export async function getAnalyticsOverview(
  workspaceId: string,
): Promise<AnalyticsOverviewDto> {
  const accounts = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.workspaceId, workspaceId))
    .orderBy(desc(socialAccountsTable.createdAt));

  const account = accounts[0];
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const accountHistoryRows = await db
    .select()
    .from(accountInsightsTable)
    .where(eq(accountInsightsTable.workspaceId, workspaceId))
    .orderBy(desc(accountInsightsTable.metricDate))
    .limit(30);

  const latestSnapshotByAccount = new Map<string, (typeof accountHistoryRows)[number]>();
  for (const r of accountHistoryRows) {
    if (!latestSnapshotByAccount.has(r.socialAccountId)) {
      latestSnapshotByAccount.set(r.socialAccountId, r);
    }
  }

  const publishedRows = await db
    .select({
      media: publishedMediaTable,
      post: contentPostsTable,
      version: contentVersionsTable,
      topicPillar: contentTopicsTable.pillar,
    })
    .from(publishedMediaTable)
    .innerJoin(
      contentPostsTable,
      eq(publishedMediaTable.contentPostId, contentPostsTable.id),
    )
    .innerJoin(
      contentVersionsTable,
      eq(publishedMediaTable.contentVersionId, contentVersionsTable.id),
    )
    .leftJoin(
      contentTopicsTable,
      eq(contentPostsTable.topicId, contentTopicsTable.id),
    )
    .where(eq(publishedMediaTable.workspaceId, workspaceId))
    .orderBy(desc(publishedMediaTable.publishedAt))
    .limit(50);

  const publishedMediaIds = publishedRows.map((r) => r.media.id);
  const allInsights = publishedMediaIds.length
    ? await db
        .select()
        .from(mediaInsightsTable)
        .where(
          and(
            eq(mediaInsightsTable.workspaceId, workspaceId),
            inArray(mediaInsightsTable.publishedMediaId, publishedMediaIds),
          ),
        )
        .orderBy(desc(mediaInsightsTable.capturedAt))
    : [];

  const latestInsightByMedia = new Map<string, (typeof allInsights)[number]>();
  for (const row of allInsights) {
    if (!latestInsightByMedia.has(row.publishedMediaId)) {
      latestInsightByMedia.set(row.publishedMediaId, row);
    }
  }

  const scoreRows = await db
    .select()
    .from(contentPerformanceScoresTable)
    .where(eq(contentPerformanceScoresTable.workspaceId, workspaceId));
  const scoreByMedia = new Map(
    scoreRows.map((s) => [s.publishedMediaId, Number(s.scoreOverall)]),
  );

  const mediaPerformance = publishedRows.map((row) => {
    const ins = latestInsightByMedia.get(row.media.id);
    const acct = accountById.get(row.media.socialAccountId);
    const inferredPlatform =
      acct?.platform ??
      (row.media.igPermalink?.includes("youtube.com") || row.media.igPermalink?.includes("youtu.be")
        ? "youtube"
        : "instagram");
    return {
      publishedMediaId: row.media.id,
      platform: inferredPlatform,
      accountUsername: acct?.username ?? "",
      igMediaId: row.media.igMediaId,
      igPermalink: row.media.igPermalink ?? null,
      mediaType: row.media.mediaType,
      publishedAt: row.media.publishedAt.toISOString(),
      postTitle: row.version.title,
      format: row.post.format,
      pillar: row.topicPillar ?? "programming",
      reach: ins?.reach ?? null,
      impressions: ins?.impressions ?? null,
      likes: ins?.likes ?? null,
      comments: ins?.comments ?? null,
      saves: ins?.saves ?? null,
      shares: ins?.shares ?? null,
      views: ins?.views ?? null,
      avgWatchTimeMs: ins?.avgWatchTimeMs ?? null,
      totalWatchTimeMs: ins?.totalWatchTimeMs ?? null,
      engagementRate:
        ins?.engagementRate !== null && ins?.engagementRate !== undefined
          ? Number(ins.engagementRate)
          : null,
      scoreOverall: scoreByMedia.get(row.media.id) ?? null,
      capturedAt: ins ? ins.capturedAt.toISOString() : null,
    };
  });

  const validRates = mediaPerformance
    .map((m) => m.engagementRate)
    .filter((v): v is number => v !== null);

  const totals = {
    publishedCount: mediaPerformance.length,
    totalReach: mediaPerformance.reduce((s, m) => s + (m.reach ?? 0), 0),
    totalViews: mediaPerformance.reduce((s, m) => s + (m.views ?? 0), 0),
    totalLikes: mediaPerformance.reduce((s, m) => s + (m.likes ?? 0), 0),
    totalComments: mediaPerformance.reduce((s, m) => s + (m.comments ?? 0), 0),
    totalSaves: mediaPerformance.reduce((s, m) => s + (m.saves ?? 0), 0),
    totalShares: mediaPerformance.reduce((s, m) => s + (m.shares ?? 0), 0),
    avgEngagementRate:
      validRates.length > 0
        ? Number(
            (
              validRates.reduce((s, r) => s + r, 0) / validRates.length
            ).toFixed(4),
          )
        : null,
  };

  const reports = await db
    .select()
    .from(analyticsReportsTable)
    .where(eq(analyticsReportsTable.workspaceId, workspaceId))
    .orderBy(desc(analyticsReportsTable.periodEnd))
    .limit(6);

  const latest = accountHistoryRows[0];

  return {
    connectedAccount: account
      ? {
          id: account.id,
          platform: account.platform,
          username: account.username,
          connectionStatus: account.connectionStatus,
        }
      : null,
    connectedAccounts: accounts.map((a) => ({
      id: a.id,
      platform: a.platform,
      username: a.username,
      connectionStatus: a.connectionStatus,
    })),
    accountSnapshots: accounts.map((a) => {
      const snap = latestSnapshotByAccount.get(a.id);
      return {
        socialAccountId: a.id,
        platform: a.platform,
        username: a.username,
        metricDate: snap?.metricDate ?? "",
        followersCount: snap?.followersCount ?? null,
        mediaCount: snap?.mediaCount ?? null,
        reachDay: snap?.reachDay ?? null,
      };
    }),
    latestAccountInsight: latest
      ? {
          metricDate: latest.metricDate,
          followersCount: latest.followersCount ?? null,
          followsCount: latest.followsCount ?? null,
          mediaCount: latest.mediaCount ?? null,
          reachDay: latest.reachDay ?? null,
          profileViewsDay: latest.profileViewsDay ?? null,
        }
      : null,
    accountHistory: [...accountHistoryRows].reverse().map((r) => ({
      metricDate: r.metricDate,
      followersCount: r.followersCount ?? null,
      reachDay: r.reachDay ?? null,
      profileViewsDay: r.profileViewsDay ?? null,
    })),
    totals,
    mediaPerformance,
    weeklyReports: reports.map((r) => ({
      id: r.id,
      periodStart: r.periodStart,
      periodEnd: r.periodEnd,
      summaryMetrics: r.summaryMetrics,
      narrativeSummary: r.narrativeSummary ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
