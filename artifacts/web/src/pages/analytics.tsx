import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, RefreshCw, Loader2, ExternalLink, TrendingUp, Users, Eye, Heart, Bookmark, Share2, Link2Off, Cpu, Mic } from "lucide-react";
import { Link } from "wouter";
import { getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { PageHeader, Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst } from "@/lib/format";
import { cn } from "@/lib/utils";

interface AnalyticsOverview {
  connectedAccount: {
    id: string;
    platform?: string;
    username: string;
    connectionStatus: string;
  } | null;
  connectedAccounts?: Array<{
    id: string;
    platform: string;
    username: string;
    connectionStatus: string;
  }>;
  accountSnapshots?: Array<{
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
    totalViews?: number;
    totalLikes: number;
    totalComments: number;
    totalSaves: number;
    totalShares: number;
    avgEngagementRate: number | null;
  };
  mediaPerformance: Array<{
    publishedMediaId: string;
    platform?: string;
    accountUsername?: string;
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

interface AiUsageSummary {
  activeModels: {
    draftsAndResearch: string;
    reelDiagrams: string;
    voiceover: string;
  };
  elevenLabs: {
    configured: boolean;
    tier?: string;
    characterCount?: number;
    characterLimit?: number;
    nextResetAt?: string | null;
  };
  totals: {
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    totalCharactersUsed: number;
    loggedCalls: number;
  };
  byModel: Array<{
    provider: string;
    model: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    charactersUsed: number;
  }>;
  logs: Array<{
    id: string;
    contentPostId: string | null;
    postTitle: string;
    operation: string;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    charactersUsed: number;
    createdAt: string;
  }>;
  recentVersions: Array<{
    postId: string;
    format: string;
    title: string;
    aiProvider: string | null;
    aiModel: string | null;
    versionNumber: number;
    createdAt: string;
  }>;
}

const OVERVIEW_KEY = ["/api/analytics/overview"] as const;
const AI_USAGE_KEY = ["/api/analytics/ai-usage"] as const;

async function fetchAiUsage(): Promise<AiUsageSummary> {
  const res = await fetch("/api/analytics/ai-usage", { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load AI usage (${res.status})`);
  }
  return res.json();
}

async function fetchOverview(): Promise<AnalyticsOverview> {
  const res = await fetch("/api/analytics/overview", { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load analytics (${res.status})`);
  }
  return res.json();
}

async function syncAnalytics(): Promise<{ syncedAccounts: number; syncedMedia: number; errors: string[] }> {
  const res = await fetch("/api/analytics/sync", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Sync failed (${res.status})`);
  }
  return res.json();
}

function fmtNum(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return val.toLocaleString();
}

function fmtRate(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `${(val * 100).toFixed(2)}%`;
}

function MetricCard({ label, value, hint, icon }: { label: string; value: string; hint: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-card-border bg-card px-4 py-3.5">
      <div className="flex items-center justify-between text-muted-foreground">
        <span className="eyebrow">{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-[22px] font-semibold tracking-tight tnum">{value}</div>
      <div className="mt-1 font-mono text-[11px] text-muted-foreground truncate">{hint}</div>
    </div>
  );
}

export default function AnalyticsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [platformFilter, setPlatformFilter] = useState<"all" | "instagram" | "youtube" | "ai_usage">("all");
  const overview = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: fetchOverview,
  });
  const aiUsage = useQuery({
    queryKey: AI_USAGE_KEY,
    queryFn: fetchAiUsage,
    enabled: platformFilter === "ai_usage",
  });

  const sync = useMutation({
    mutationFn: syncAnalytics,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: OVERVIEW_KEY });
      qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      toast({
        title: "Analytics synced",
        description: `${res.syncedAccounts} account(s), ${res.syncedMedia} media item(s) updated${res.errors.length ? ` (${res.errors.length} warning)` : ""}.`,
      });
    },
    onError: (err) => {
      toast({
        title: "Analytics sync failed",
        description: apiErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const d = overview.data;
  const connectedList = d?.connectedAccounts ?? (d?.connectedAccount ? [{ ...d.connectedAccount, platform: d.connectedAccount.platform ?? "instagram" }] : []);
  const hasAnyConnected = connectedList.some((a) => a.connectionStatus === "connected");
  const filteredAccounts = connectedList.filter((a) => platformFilter === "all" || a.platform === platformFilter);
  const filteredSnapshots = (d?.accountSnapshots ?? []).filter((s) => platformFilter === "all" || s.platform === platformFilter);
  const filteredMedia = (d?.mediaPerformance ?? []).filter((m) => platformFilter === "all" || (m.platform ?? "instagram") === platformFilter);

  const audienceCount = filteredSnapshots.length
    ? filteredSnapshots.reduce((s, a) => s + (a.followersCount ?? 0), 0)
    : d?.latestAccountInsight?.followersCount ?? null;
  const audienceHint = filteredSnapshots.length
    ? filteredSnapshots
        .map((a) => `${a.platform === "youtube" ? "YT" : "IG"} @${a.username}: ${fmtNum(a.followersCount)}`)
        .join(" · ")
    : filteredAccounts.length
      ? filteredAccounts.map((a) => `${a.platform === "youtube" ? "YT" : "IG"} @${a.username}`).join(" · ")
      : "No account";

  const ytSnapshot = filteredSnapshots.find((s) => s.platform === "youtube");
  const filteredReach = filteredMedia.reduce((s, m) => s + (m.reach ?? 0), 0);
  const filteredViews = filteredMedia.reduce((s, m) => s + (m.views ?? m.reach ?? 0), 0);
  const filteredLikes = filteredMedia.reduce((s, m) => s + (m.likes ?? 0), 0);
  const filteredComments = filteredMedia.reduce((s, m) => s + (m.comments ?? 0), 0);
  const filteredSaves = filteredMedia.reduce((s, m) => s + (m.saves ?? 0), 0);
  const filteredShares = filteredMedia.reduce((s, m) => s + (m.shares ?? 0), 0);
  const syncedReachDenom = filteredMedia.reduce(
    (s, m) => s + (m.capturedAt ? (m.reach ?? m.views ?? 0) : 0),
    0,
  );
  const totalInteractions = filteredLikes + filteredComments + filteredSaves + filteredShares;
  const filteredAvgRate =
    syncedReachDenom > 0
      ? totalInteractions / syncedReachDenom
      : null;
  const unsyncedCount = filteredMedia.filter((m) => !m.capturedAt).length;

  return (
    <div>
      <PageHeader
        eyebrow="Phase 7 · Performance & insights"
        title="Analytics"
        description="Real Meta Instagram Graph API & YouTube Data API insights. Unsupported fields are preserved as — rather than fabricated."
        right={
          <button
            data-testid="button-sync-analytics"
            onClick={() => sync.mutate()}
            disabled={sync.isPending || !hasAnyConnected}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-semibold hover:opacity-90 disabled:opacity-45 transition"
          >
            {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Sync Insights
          </button>
        }
      />

      {overview.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => <Bone key={i} className="h-28" />)}
          </div>
          <Bone className="h-64" />
        </div>
      ) : overview.isError || !d ? (
        <ErrorBlock
          message={apiErrorMessage(overview.error, "Could not load analytics overview.")}
          onRetry={() => overview.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {!hasAnyConnected ? (
            <div className="rounded-xl border border-brand-amber/35 bg-brand-amber/6 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px]">
                <Link2Off className="h-4 w-4 text-brand-amber shrink-0" />
                <span>Connect an Instagram or YouTube account in Settings to sync live insights.</span>
              </div>
              <Link href="/settings" className="text-[12.5px] font-semibold underline hover:opacity-80">
                Open Settings
              </Link>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: "All Platforms" },
                { id: "instagram", label: "Instagram" },
                { id: "youtube", label: "YouTube Shorts" },
                { id: "ai_usage", label: "AI & ElevenLabs Usage" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPlatformFilter(tab.id)}
                className={cn(
                  "h-8 rounded-lg px-3 text-[12.5px] font-medium border transition",
                  platformFilter === tab.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {platformFilter === "ai_usage" ? (
            <div className="space-y-6">
              {aiUsage.isLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((i) => <Bone key={i} className="h-28" />)}
                </div>
              ) : aiUsage.isError || !aiUsage.data ? (
                <ErrorBlock
                  message={apiErrorMessage(aiUsage.error, "Could not load AI & ElevenLabs usage.")}
                  onRetry={() => aiUsage.refetch()}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <MetricCard
                      label="Active AI Model"
                      value={aiUsage.data.activeModels.draftsAndResearch.split(" ")[0] || "gemini"}
                      hint={`Diagrams: ${aiUsage.data.activeModels.reelDiagrams}`}
                      icon={<Cpu className="h-4 w-4" />}
                    />
                    <MetricCard
                      label="Logged AI Tokens"
                      value={fmtNum(aiUsage.data.totals.totalTokens)}
                      hint={`In: ${fmtNum(aiUsage.data.totals.totalInputTokens)} · Out: ${fmtNum(aiUsage.data.totals.totalOutputTokens)}`}
                      icon={<TrendingUp className="h-4 w-4" />}
                    />
                    <MetricCard
                      label="ElevenLabs Quota"
                      value={
                        aiUsage.data.elevenLabs.characterCount != null && aiUsage.data.elevenLabs.characterLimit != null
                          ? `${fmtNum(aiUsage.data.elevenLabs.characterCount)} / ${fmtNum(aiUsage.data.elevenLabs.characterLimit)}`
                          : aiUsage.data.elevenLabs.configured
                            ? "Connected"
                            : "Not set"
                      }
                      hint={
                        aiUsage.data.elevenLabs.tier
                          ? `Tier: ${aiUsage.data.elevenLabs.tier}${aiUsage.data.elevenLabs.nextResetAt ? ` · resets ${fmtIst(aiUsage.data.elevenLabs.nextResetAt, { day: "2-digit", month: "short" })}` : ""}`
                          : aiUsage.data.activeModels.voiceover
                      }
                      icon={<Mic className="h-4 w-4" />}
                    />
                    <MetricCard
                      label="TTS Chars (Logged)"
                      value={fmtNum(aiUsage.data.totals.totalCharactersUsed)}
                      hint={`${aiUsage.data.totals.loggedCalls} tracked operation(s)`}
                      icon={<BarChart3 className="h-4 w-4" />}
                    />
                  </div>

                  {aiUsage.data.byModel.length > 0 && (
                    <Panel title="Usage by Model & Provider" eyebrow="Token & character breakdown">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[12.5px]">
                          <thead>
                            <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                              <th className="py-2 pr-4">Provider</th>
                              <th className="py-2 px-3">Model</th>
                              <th className="py-2 px-3 text-right">Calls</th>
                              <th className="py-2 px-3 text-right">Input Tokens</th>
                              <th className="py-2 px-3 text-right">Output Tokens</th>
                              <th className="py-2 px-3 text-right">Total Tokens</th>
                              <th className="py-2 pl-3 text-right">TTS Chars</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/70">
                            {aiUsage.data.byModel.map((m) => (
                              <tr key={`${m.provider}:${m.model}`}>
                                <td className="py-2.5 pr-4 font-mono uppercase text-[11px]">{m.provider}</td>
                                <td className="py-2.5 px-3 font-mono text-[12px] font-medium">{m.model}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum">{m.calls}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum">{fmtNum(m.inputTokens)}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum">{fmtNum(m.outputTokens)}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum font-semibold">{fmtNum(m.totalTokens)}</td>
                                <td className="py-2.5 pl-3 text-right font-mono tnum">{fmtNum(m.charactersUsed)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Panel>
                  )}

                  <Panel title="Video & Post-wise AI / ElevenLabs History" eyebrow="Per-generation log">
                    {!aiUsage.data.logs.length ? (
                      <EmptyNote title="No token logs recorded yet">
                        New drafts, Reel diagrams, and ElevenLabs voiceovers generated from now on will appear here with exact token and character counts.
                      </EmptyNote>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[12.5px]">
                          <thead>
                            <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                              <th className="py-2.5 pr-4">Video / Post</th>
                              <th className="py-2.5 px-3">Operation</th>
                              <th className="py-2.5 px-3">Model</th>
                              <th className="py-2.5 px-3 text-right">Tokens</th>
                              <th className="py-2.5 px-3 text-right">TTS Chars</th>
                              <th className="py-2.5 pl-3 text-right">Time (IST)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/70">
                            {aiUsage.data.logs.map((l) => (
                              <tr key={l.id} className="hover:bg-muted/40">
                                <td className="py-2.5 pr-4 max-w-[260px] truncate font-medium">{l.postTitle}</td>
                                <td className="py-2.5 px-3 font-mono text-[11px]">{l.operation}</td>
                                <td className="py-2.5 px-3 font-mono text-[11px]">{l.provider}/{l.model}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum">{l.totalTokens > 0 ? fmtNum(l.totalTokens) : "—"}</td>
                                <td className="py-2.5 px-3 text-right font-mono tnum">{l.charactersUsed > 0 ? fmtNum(l.charactersUsed) : "—"}</td>
                                <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-muted-foreground">
                                  {fmtIst(l.createdAt, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Panel>

                  <Panel title="Recent Content Model History" eyebrow="Existing generated versions">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[12.5px]">
                        <thead>
                          <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                            <th className="py-2 pr-4">Post Title</th>
                            <th className="py-2 px-3">Format</th>
                            <th className="py-2 px-3">Version</th>
                            <th className="py-2 px-3">AI Model</th>
                            <th className="py-2 pl-3 text-right">Created (IST)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {aiUsage.data.recentVersions.map((rv, idx) => (
                            <tr key={`${rv.postId}-${rv.versionNumber}-${idx}`}>
                              <td className="py-2.5 pr-4 max-w-[260px] truncate font-medium">{rv.title}</td>
                              <td className="py-2.5 px-3 font-mono text-[11px]">{formatLabel(rv.format)}</td>
                              <td className="py-2.5 px-3 font-mono text-[11px]">v{rv.versionNumber}</td>
                              <td className="py-2.5 px-3 font-mono text-[11px]">{rv.aiProvider ? `${rv.aiProvider}/${rv.aiModel ?? "unknown"}` : "manual"}</td>
                              <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-muted-foreground">
                                {fmtIst(rv.createdAt, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                </>
              )}
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label={platformFilter === "youtube" ? "Subscribers" : platformFilter === "instagram" ? "Followers" : "Followers & Subscribers"}
              value={fmtNum(audienceCount)}
              hint={audienceHint}
              icon={<Users className="h-4 w-4" />}
            />
            <MetricCard
              label={platformFilter === "youtube" ? "Channel Views" : platformFilter === "instagram" ? "Post Reach / Views" : "Post Views (IG + YT)"}
              value={
                platformFilter === "youtube"
                  ? fmtNum(ytSnapshot?.reachDay ?? filteredViews)
                  : filteredMedia.length > 0
                    ? fmtNum(platformFilter === "instagram" ? filteredReach : filteredViews)
                    : "—"
              }
              hint={
                platformFilter === "youtube"
                  ? `${fmtNum(ytSnapshot?.mediaCount)} videos · ${fmtNum(filteredViews)} from ${filteredMedia.length} synced Short(s)`
                  : platformFilter === "instagram"
                    ? `${fmtNum(filteredViews)} total views · ${filteredMedia.length} post(s)`
                    : `${fmtNum(filteredReach)} reach · ${filteredMedia.length} published post(s)`
              }
              icon={<Eye className="h-4 w-4" />}
            />
            <MetricCard
              label="Engagement Rate"
              value={fmtRate(filteredAvgRate)}
              hint={
                syncedReachDenom > 0
                  ? `${fmtNum(totalInteractions)} interactions / ${fmtNum(syncedReachDenom)} reach`
                  : "Sync insights to compute"
              }
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <MetricCard
              label={platformFilter === "youtube" ? "Likes & Comments" : "Saves & Shares"}
              value={
                filteredMedia.length > 0
                  ? platformFilter === "youtube"
                    ? `${fmtNum(filteredLikes)} / ${fmtNum(filteredComments)}`
                    : `${fmtNum(filteredSaves)} / ${fmtNum(filteredShares)}`
                  : "—"
              }
              hint={`${fmtNum(filteredLikes)} likes · ${fmtNum(filteredComments)} comments`}
              icon={<Bookmark className="h-4 w-4" />}
            />
          </div>

          <Panel
            title="Published Media Performance"
            eyebrow="Per-post insights"
            action={
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-foreground">
                {unsyncedCount > 0 && (
                  <span className="text-brand-amber">
                    {unsyncedCount} new post(s) pending sync
                  </span>
                )}
                {d.latestAccountInsight && (
                  <span>
                    Snapshot: {fmtIst(d.latestAccountInsight.metricDate, { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                )}
              </div>
            }
          >
            {!filteredMedia.length ? (
              <EmptyNote icon={<BarChart3 className="h-4 w-4" />} title="No published media yet">
                Once posts are published to Instagram or YouTube Shorts and synced, reach, views, likes, and engagement rate will appear here.
              </EmptyNote>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                      <th className="py-2.5 pr-4">Post</th>
                      <th className="py-2.5 px-3">Platform</th>
                      <th className="py-2.5 px-3">Format</th>
                      <th className="py-2.5 px-3 text-right">Reach</th>
                      <th className="py-2.5 px-3 text-right">Views</th>
                      <th className="py-2.5 px-3 text-right"><Heart className="h-3.5 w-3.5 inline" /></th>
                      <th className="py-2.5 px-3 text-right"><Bookmark className="h-3.5 w-3.5 inline" /></th>
                      <th className="py-2.5 px-3 text-right"><Share2 className="h-3.5 w-3.5 inline" /></th>
                      <th className="py-2.5 px-3 text-right">Eng. Rate</th>
                      <th className="py-2.5 pl-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredMedia.map((m) => (
                      <tr key={m.publishedMediaId} className="hover:bg-muted/40">
                        <td className="py-3 pr-4 max-w-[260px]">
                          <div className="font-medium truncate">{m.postTitle}</div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                            <span>{fmtIst(m.publishedAt, { month: "short", day: "2-digit" })}</span>
                            {m.igPermalink && (
                              <a href={m.igPermalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-green hover:underline">
                                {m.platform === "youtube" ? "YouTube" : "IG"} <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold",
                              m.platform === "youtube"
                                ? "bg-red-500/15 text-[#E5484D]"
                                : "bg-secondary text-foreground",
                            )}
                          >
                            {m.platform === "youtube" ? "YT Shorts" : "Instagram"}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px]">{formatLabel(m.format)}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtNum(m.reach)}</td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtNum(m.views)}</td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtNum(m.likes)}</td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtNum(m.saves)}</td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtNum(m.shares)}</td>
                        <td className="py-3 px-3 text-right font-mono tnum">{fmtRate(m.engagementRate)}</td>
                        <td className="py-3 pl-3 text-right">
                          {m.scoreOverall !== null ? (
                            <StatusPill status="succeeded" label={`${m.scoreOverall.toFixed(0)}/100`} />
                          ) : (
                            <span className="font-mono text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Weekly Summary Reports" eyebrow="Automated rollups">
            {!d.weeklyReports.length ? (
              <EmptyNote title="No weekly reports yet">
                Run Sync Meta Insights after publishing posts to generate your first weekly rollup.
              </EmptyNote>
            ) : (
              <ul className="divide-y divide-border/70">
                {d.weeklyReports.map((r) => (
                  <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-mono text-[12px] font-semibold">
                        {r.periodStart} → {r.periodEnd}
                      </div>
                      <div className="text-[13px] text-muted-foreground mt-0.5">
                        {r.narrativeSummary || "Weekly performance summary generated."}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {fmtIst(r.createdAt, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
            </>
          )}
        </div>
      )}
    </div>
  );
}
