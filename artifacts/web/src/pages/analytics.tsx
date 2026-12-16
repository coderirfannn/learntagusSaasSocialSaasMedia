import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, RefreshCw, Loader2, ExternalLink, TrendingUp, Users, Eye, Heart, Bookmark, Share2, Link2Off } from "lucide-react";
import { Link } from "wouter";
import { getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { PageHeader, Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst } from "@/lib/format";

interface AnalyticsOverview {
  connectedAccount: {
    id: string;
    username: string;
    connectionStatus: string;
  } | null;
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
    totalLikes: number;
    totalComments: number;
    totalSaves: number;
    totalShares: number;
    avgEngagementRate: number | null;
  };
  mediaPerformance: Array<{
    publishedMediaId: string;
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

const OVERVIEW_KEY = ["/api/analytics/overview"] as const;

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
  const overview = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: fetchOverview,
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

  return (
    <div>
      <PageHeader
        eyebrow="Phase 7 · Performance & insights"
        title="Analytics"
        description="Real Meta Instagram Graph API insights. Unsupported fields are preserved as — rather than fabricated."
        right={
          <button
            data-testid="button-sync-analytics"
            onClick={() => sync.mutate()}
            disabled={sync.isPending || !d?.connectedAccount || d.connectedAccount.connectionStatus !== "connected"}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-semibold hover:opacity-90 disabled:opacity-45 transition"
          >
            {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Sync Meta Insights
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
          {!d.connectedAccount || d.connectedAccount.connectionStatus !== "connected" ? (
            <div className="rounded-xl border border-brand-amber/35 bg-brand-amber/6 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px]">
                <Link2Off className="h-4 w-4 text-brand-amber shrink-0" />
                <span>Connect an Instagram Professional account in Settings to sync live Meta insights.</span>
              </div>
              <Link href="/settings" className="text-[12.5px] font-semibold underline hover:opacity-80">
                Open Settings
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Followers"
              value={fmtNum(d.latestAccountInsight?.followersCount)}
              hint={d.connectedAccount ? `@${d.connectedAccount.username}` : "No account"}
              icon={<Users className="h-4 w-4" />}
            />
            <MetricCard
              label="Total Post Reach"
              value={d.totals.publishedCount > 0 ? fmtNum(d.totals.totalReach) : "—"}
              hint={`${d.totals.publishedCount} published post(s)`}
              icon={<Eye className="h-4 w-4" />}
            />
            <MetricCard
              label="Avg Engagement Rate"
              value={fmtRate(d.totals.avgEngagementRate)}
              hint="(likes + comments + saves + shares) / reach"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <MetricCard
              label="Saves & Shares"
              value={d.totals.publishedCount > 0 ? `${fmtNum(d.totals.totalSaves)} / ${fmtNum(d.totals.totalShares)}` : "—"}
              hint={`${fmtNum(d.totals.totalLikes)} likes · ${fmtNum(d.totals.totalComments)} comments`}
              icon={<Bookmark className="h-4 w-4" />}
            />
          </div>

          <Panel
            title="Published Media Performance"
            eyebrow="Per-post insights"
            action={
              d.latestAccountInsight && (
                <span className="font-mono text-[11px] text-muted-foreground">
                  Account snapshot: {d.latestAccountInsight.metricDate}
                </span>
              )
            }
          >
            {!d.mediaPerformance.length ? (
              <EmptyNote icon={<BarChart3 className="h-4 w-4" />} title="No published media yet">
                Once posts are published to Instagram and synced, reach, saves, shares, views, and engagement rate will appear here.
              </EmptyNote>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                      <th className="py-2.5 pr-4">Post</th>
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
                    {d.mediaPerformance.map((m) => (
                      <tr key={m.publishedMediaId} className="hover:bg-muted/40">
                        <td className="py-3 pr-4 max-w-[260px]">
                          <div className="font-medium truncate">{m.postTitle}</div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                            <span>{fmtIst(m.publishedAt, { month: "short", day: "2-digit" })}</span>
                            {m.igPermalink && (
                              <a href={m.igPermalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-green hover:underline">
                                IG <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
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
        </div>
      )}
    </div>
  );
}
