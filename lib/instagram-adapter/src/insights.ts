const META_GRAPH_VERSION = "v21.0";
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const DEFAULT_TIMEOUT_MS = 20_000;

export interface MediaInsightsSnapshot {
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
  rawMetrics: Record<string, unknown>;
}

export interface AccountInsightsSnapshot {
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
  reachDay: number | null;
  profileViewsDay: number | null;
  rawMetrics: Record<string, unknown>;
}

/**
 * Documented engagement rate formula:
 * engagement_rate = (likes + comments + saves + shares) / reach
 * Returns null when reach is 0 or null (never NaN or fake 0%).
 */
export function computeEngagementRate(params: {
  likes: number | null | undefined;
  comments: number | null | undefined;
  saves: number | null | undefined;
  shares: number | null | undefined;
  reach: number | null | undefined;
}): number | null {
  const reach = params.reach;
  if (reach === null || reach === undefined || reach <= 0) {
    return null;
  }
  const totalEngagements =
    (params.likes ?? 0) +
    (params.comments ?? 0) +
    (params.saves ?? 0) +
    (params.shares ?? 0);
  const rate = totalEngagements / reach;
  return Number(rate.toFixed(4));
}

async function fetchMetaJson(url: URL): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = (json.error as Record<string, unknown> | undefined) ?? {};
      const message =
        typeof errObj.message === "string"
          ? errObj.message
          : `Meta Graph API returned HTTP ${res.status}`;
      throw new Error(message);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function extractInsightValues(
  payload: Record<string, unknown>,
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const data = Array.isArray(payload.data) ? payload.data : [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === "string" ? rec.name : null;
    if (!name) continue;
    const values = Array.isArray(rec.values) ? rec.values : [];
    const first = values[0] as Record<string, unknown> | undefined;
    const rawVal = first?.value;
    out[name] = typeof rawVal === "number" && Number.isFinite(rawVal) ? rawVal : null;
  }
  return out;
}

export async function fetchMediaInsights(params: {
  igMediaId: string;
  mediaType: "REELS" | "CAROUSEL_ALBUM" | "IMAGE";
  accessToken: string;
}): Promise<MediaInsightsSnapshot> {
  const baseFieldsUrl = new URL(`${META_GRAPH_BASE}/${params.igMediaId}`);
  baseFieldsUrl.searchParams.set("fields", "id,like_count,comments_count,media_type");
  baseFieldsUrl.searchParams.set("access_token", params.accessToken);
  const baseFields = await fetchMetaJson(baseFieldsUrl);

  const metrics =
    params.mediaType === "REELS"
      ? [
          "reach",
          "likes",
          "comments",
          "saved",
          "shares",
          "views",
          "ig_reels_avg_watch_time",
          "ig_reels_video_view_total_time",
        ]
      : ["reach", "likes", "comments", "saved", "shares", "views"];

  const insightsUrl = new URL(`${META_GRAPH_BASE}/${params.igMediaId}/insights`);
  insightsUrl.searchParams.set("metric", metrics.join(","));
  insightsUrl.searchParams.set("access_token", params.accessToken);

  let insightsPayload: Record<string, unknown> = {};
  let insightsMap: Record<string, number | null> = {};
  try {
    insightsPayload = await fetchMetaJson(insightsUrl);
    insightsMap = extractInsightValues(insightsPayload);
  } catch (err) {
    // Fallback to core universally-supported metrics if a version-specific metric fails
    const fallbackUrl = new URL(`${META_GRAPH_BASE}/${params.igMediaId}/insights`);
    fallbackUrl.searchParams.set("metric", "reach,saved");
    fallbackUrl.searchParams.set("access_token", params.accessToken);
    try {
      insightsPayload = await fetchMetaJson(fallbackUrl);
      insightsMap = extractInsightValues(insightsPayload);
    } catch {
      insightsPayload = {
        error: err instanceof Error ? err.message : "Failed to fetch insights",
      };
    }
  }

  const reach = insightsMap.reach ?? null;
  const likes =
    insightsMap.likes ??
    (typeof baseFields.like_count === "number" ? baseFields.like_count : null);
  const comments =
    insightsMap.comments ??
    (typeof baseFields.comments_count === "number"
      ? baseFields.comments_count
      : null);
  const saves = insightsMap.saved ?? null;
  const shares = insightsMap.shares ?? null;
  const views = insightsMap.views ?? null;
  const avgWatchTimeMs =
    params.mediaType === "REELS"
      ? (insightsMap.ig_reels_avg_watch_time ?? null)
      : null;
  const totalWatchTimeMs =
    params.mediaType === "REELS"
      ? (insightsMap.ig_reels_video_view_total_time ?? null)
      : null;

  return {
    reach,
    impressions: insightsMap.impressions ?? null,
    likes,
    comments,
    saves,
    shares,
    views,
    avgWatchTimeMs,
    totalWatchTimeMs,
    engagementRate: computeEngagementRate({ likes, comments, saves, shares, reach }),
    rawMetrics: {
      baseFields,
      insights: insightsPayload,
    },
  };
}

export async function fetchAccountInsights(params: {
  igUserId: string;
  accessToken: string;
}): Promise<AccountInsightsSnapshot> {
  const profileUrl = new URL(`${META_GRAPH_BASE}/${params.igUserId}`);
  profileUrl.searchParams.set("fields", "id,followers_count,follows_count,media_count");
  profileUrl.searchParams.set("access_token", params.accessToken);
  const profile = await fetchMetaJson(profileUrl);

  const insightsUrl = new URL(`${META_GRAPH_BASE}/${params.igUserId}/insights`);
  insightsUrl.searchParams.set("metric", "reach");
  insightsUrl.searchParams.set("period", "day");
  insightsUrl.searchParams.set("access_token", params.accessToken);

  let insightsPayload: Record<string, unknown> = {};
  let insightsMap: Record<string, number | null> = {};
  try {
    insightsPayload = await fetchMetaJson(insightsUrl);
    insightsMap = extractInsightValues(insightsPayload);
  } catch (err) {
    insightsPayload = {
      error: err instanceof Error ? err.message : "Failed to fetch account insights",
    };
  }

  let profileViewsDay: number | null = null;
  try {
    const pvUrl = new URL(`${META_GRAPH_BASE}/${params.igUserId}/insights`);
    pvUrl.searchParams.set("metric", "profile_views");
    pvUrl.searchParams.set("period", "day");
    pvUrl.searchParams.set("metric_type", "total_value");
    pvUrl.searchParams.set("access_token", params.accessToken);
    const pvPayload = await fetchMetaJson(pvUrl);
    const pvMap = extractInsightValues(pvPayload);
    const totalVal = (pvPayload.data as Array<{ total_value?: { value?: number } }> | undefined)?.[0]?.total_value?.value;
    profileViewsDay =
      pvMap.profile_views ?? (typeof totalVal === "number" ? totalVal : null);
  } catch {
    profileViewsDay = null;
  }

  return {
    followersCount:
      typeof profile.followers_count === "number" ? profile.followers_count : null,
    followsCount:
      typeof profile.follows_count === "number" ? profile.follows_count : null,
    mediaCount:
      typeof profile.media_count === "number" ? profile.media_count : null,
    reachDay: insightsMap.reach ?? null,
    profileViewsDay,
    rawMetrics: {
      profile,
      insights: insightsPayload,
    },
  };
}
