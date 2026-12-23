import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Loader2, Lock, Hash, Radio, ExternalLink, XCircle, RotateCw, PlayCircle, CalendarClock, AlertTriangle, History, Inbox, Link2Off } from "lucide-react";
import {
  useListPublishingJobs, getListPublishingJobsQueryKey,
  useGetPublishingJob, getGetPublishingJobQueryKey,
  useSchedulePublishingJob, useCancelPublishingJob, useRetryPublishingJob, useProcessDuePublishingJobs,
  useListApprovalQueue, getListApprovalQueueQueryKey,
  useGetInstagramIntegrationStatus, getGetInstagramIntegrationStatusQueryKey,
  getGetDashboardSummaryQueryKey,
  type ListPublishingJobsParams, type ListPublishingJobsStatus, type PublishingAttemptRecordOutcome,
} from "@workspace/api-client-react";
import { PageHeader, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst, humanize, pad2 } from "@/lib/format";
import { cn } from "@/lib/utils";

const FILTERS: ListPublishingJobsStatus[] = ["all", "scheduled", "published", "failed", "blocked_auth", "cancelled"];
const CANCELLABLE = ["scheduled", "queued", "failed", "blocked_auth"];
const RETRYABLE = ["scheduled", "failed", "blocked_auth"];
const jobTone = (s: string) => s === "published" ? "published" : s === "failed" ? "failed" : s === "blocked_auth" ? "warning" : s === "cancelled" ? "pending" : "running";

const OUTCOME: Record<PublishingAttemptRecordOutcome, { label: string; cls: string; dot: string }> = {
  success: { label: "Success", cls: "bg-brand-green/10 text-brand-green border-brand-green/25", dot: "bg-brand-green" },
  retryable_error: { label: "Retryable error", cls: "bg-brand-amber/10 text-brand-amber border-brand-amber/25", dot: "bg-brand-amber" },
  fatal_error: { label: "Fatal error", cls: "bg-brand-red/8 text-brand-red border-brand-red/25", dot: "bg-brand-red" },
  timeout_ambiguous: { label: "Timeout / ambiguous", cls: "bg-secondary text-foreground border-border", dot: "bg-foreground" },
};

function defaultIstSlot(): { date: string; time: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const target = hour >= 19 ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : now;
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(target);
  return { date, time: `${pad2(19)}:${pad2(0)}` };
}

function useRefresh() {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: getListPublishingJobsQueryKey() });
    qc.invalidateQueries({ queryKey: getListApprovalQueueQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    if (id) qc.invalidateQueries({ queryKey: getGetPublishingJobQueryKey(id) });
  };
}

export default function PublishingPage() {
  const [filter, setFilter] = useState<ListPublishingJobsStatus>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const params = useMemo<ListPublishingJobsParams>(() => (filter === "all" ? {} : { status: filter }), [filter]);
  const jobs = useListPublishingJobs(params, { query: { queryKey: getListPublishingJobsQueryKey(params), placeholderData: (p) => p } });
  const processDue = useProcessDuePublishingJobs();
  const refresh = useRefresh();
  const { toast } = useToast();
  const items = jobs.data ?? [];
  const activeId = selected ?? items[0]?.id ?? null;
  const dueCount = useMemo(() => {
    const now = Date.now();
    return items.filter((j) => (j.status === "scheduled" || j.status === "queued") && new Date(j.scheduledFor).getTime() <= now).length;
  }, [items]);

  const runDue = () => processDue.mutate(undefined, {
    onSuccess: (r) => { refresh(activeId ?? undefined); toast({ title: `${r.processedCount} due job${r.processedCount === 1 ? "" : "s"} processed`, description: r.results.map((x) => `${x.jobId.slice(0, 8)}: ${humanize(x.finalStatus)}`).join(" · ") || "Nothing was due." }); },
    onError: (e) => toast({ title: "Processing failed", description: apiErrorMessage(e), variant: "destructive" }),
  });

  return (
    <div>
      <PageHeader eyebrow="Phase 6 · Transmission desk" title="Publishing"
        description="Only signed-off versions go out. Every slot is IST, every job is pinned to a SHA-256 hash, and every Meta call is logged permanently."
        right={
          <button data-testid="button-process-due" onClick={runDue} disabled={processDue.isPending}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition">
            {processDue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />} Process Due Jobs
          </button>
        } />

      <Composer onScheduled={(id) => { setFilter("all"); setSelected(id); }} />

      {dueCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-amber/35 bg-brand-amber/8 px-4 py-3 text-[13px]">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-4 w-4 text-brand-amber shrink-0" />
            <span>
              <strong>{dueCount}</strong> scheduled {dueCount === 1 ? "post is" : "posts are"} past due. Auto-cron runs daily at 11:30 AM IST — run now to publish immediately.
            </span>
          </div>
          <button
            type="button"
            disabled={processDue.isPending}
            onClick={runDue}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-foreground text-background text-[12px] font-medium hover:bg-foreground/90 disabled:opacity-50"
          >
            {processDue.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />}
            Publish Due Now
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-5 mt-8 fade-up" role="tablist">
        {FILTERS.map((f) => (
          <button key={f} data-testid={`filter-${f}`} onClick={() => { setFilter(f); setSelected(null); }}
            className={cn("h-8 px-3 rounded-full border text-[12px] font-medium transition-colors", filter === f ? "bg-foreground text-background border-foreground" : "border-border text-muted-foreground hover:text-foreground hover:bg-secondary")}>
            {f === "all" ? "All" : humanize(f)}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[400px_1fr] gap-6 items-start">
        <aside className="rounded-xl border border-card-border bg-card fade-up lg:sticky lg:top-6 overflow-hidden">
          <div className="px-4 py-3 border-b border-border/70 flex items-center justify-between">
            <span className="eyebrow">Queue · IST</span>
            <span className="font-mono text-[11px] text-muted-foreground tnum" data-testid="text-job-count">{items.length} jobs</span>
          </div>
          {jobs.isLoading ? <div className="p-3 space-y-2">{[0, 1, 2, 3].map((i) => <Bone key={i} className="h-20" />)}</div>
            : jobs.isError ? <div className="p-3"><ErrorBlock message={apiErrorMessage(jobs.error, "Could not load publishing jobs.")} onRetry={() => jobs.refetch()} /></div>
            : !items.length ? <div className="p-6"><EmptyNote icon={<Inbox className="h-4 w-4" />} title="No transmissions">{filter === "all" ? "Schedule an approved post above to open the first slot." : `No jobs are ${humanize(filter).toLowerCase()}.`}</EmptyNote></div>
            : (
              <ul className="divide-y divide-border/70 max-h-[72vh] overflow-y-auto">
                {items.map((j) => {
                  const on = activeId === j.id;
                  return (
                    <li key={j.id}>
                      <button data-testid={`row-job-${j.id}`} onClick={() => setSelected(j.id)} className={cn("relative w-full text-left px-4 py-3 transition-colors", on ? "bg-muted" : "hover:bg-muted/50")}>
                        {on && <span className="absolute left-0 top-3 bottom-3 w-0.5 bg-brand-red" />}
                        <div className="flex items-start gap-3">
                          <div className="w-[58px] shrink-0 rounded-md border border-border bg-background text-center py-1.5">
                            <div className="font-mono text-[9.5px] uppercase text-muted-foreground">{fmtIst(j.scheduledFor, { month: "short" })}</div>
                            <div className="text-[18px] font-semibold leading-none tnum">{fmtIst(j.scheduledFor, { day: "2-digit" })}</div>
                            <div className="font-mono text-[10px] mt-0.5 tnum">{fmtIst(j.scheduledFor, { hour: "2-digit", minute: "2-digit", hour12: false })}</div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-semibold leading-snug line-clamp-2">{j.postTitle}</div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span className="rounded bg-foreground text-background px-1.5 py-px font-medium">{formatLabel(j.format)}</span>
                              <span className={cn("rounded px-1.5 py-px font-mono text-[10px] font-semibold", (j as { platform?: string }).platform === "youtube" ? "bg-red-500/15 text-[#E5484D]" : "bg-secondary text-foreground")}>
                                {(j as { platform?: string }).platform === "youtube" ? "YT Shorts" : "IG"}
                              </span>
                              <StatusPill status={jobTone(j.status)} label={humanize(j.status)} />
                              <span className="font-mono">v{j.versionNumber}</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] text-muted-foreground">
                              <span className="text-foreground">@{j.socialAccountUsername}</span>
                              {j.targetDate && <span>target {j.targetDate}</span>}
                              <span className="tnum">{j.attemptCount}/{j.maxAttempts} attempts</span>
                            </div>
                            {j.igPermalink && (
                              <a href={j.igPermalink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} data-testid={`link-permalink-${j.id}`}
                                className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-brand-green hover:underline">
                                <ExternalLink className="h-3 w-3" /> {(j as { platform?: string }).platform === "youtube" ? "View on YouTube" : "View on Instagram"}
                              </a>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
        </aside>
        {activeId ? <Inspector key={activeId} id={activeId} allJobs={items} /> : (
          <div className="rounded-xl border border-dashed border-border p-12"><EmptyNote icon={<Send className="h-4 w-4" />} title="Nothing selected">Pick a job to inspect its hash lock, Meta containers and attempt log.</EmptyNote></div>
        )}
      </div>
    </div>
  );
}

function Composer({ onScheduled }: { onScheduled: (id: string) => void }) {
  const { toast } = useToast();
  const refresh = useRefresh();
  const approved = useListApprovalQueue({ status: "approved" }, { query: { queryKey: getListApprovalQueueQueryKey({ status: "approved" }) } });
  const ig = useGetInstagramIntegrationStatus({ query: { queryKey: getGetInstagramIntegrationStatusQueryKey() } });
  const yt = useQuery({
    queryKey: ["youtube-integration-status"],
    queryFn: async () => {
      const res = await fetch("/api/integrations/youtube/status", { credentials: "include" });
      if (!res.ok) return { accounts: [] as Array<{ id: string; username: string; connectionStatus: string }> };
      return (await res.json()) as {
        accounts: Array<{ id: string; username: string; connectionStatus: string }>;
      };
    },
  });
  const initialSlot = useMemo(() => defaultIstSlot(), []);
  const [postId, setPostId] = useState("");
  const [publishIg, setPublishIg] = useState(true);
  const [publishYt, setPublishYt] = useState(true);
  const [igAccountId, setIgAccountId] = useState("");
  const [ytAccountId, setYtAccountId] = useState("");
  const [date, setDate] = useState(initialSlot.date);
  const [time, setTime] = useState(initialSlot.time);

  const igAccounts = (ig.data?.accounts ?? []).filter((a) => a.connectionStatus === "connected" || a.connectionStatus === "expiring_soon");
  const ytAccounts = (yt.data?.accounts ?? []).filter((a) => a.connectionStatus === "connected" || a.connectionStatus === "expiring_soon");
  const hasAnyAccount = igAccounts.length > 0 || ytAccounts.length > 0;
  const posts = approved.data ?? [];
  const effPost = postId || posts[0]?.post.id || "";
  const selectedPostObj = posts.find((p) => p.post.id === effPost);
  const isReelPost = selectedPostObj?.post.format === "reel";

  const effIgId = igAccountId || igAccounts[0]?.id || "";
  const effYtId = ytAccountId || ytAccounts[0]?.id || "";
  const useIg = publishIg && igAccounts.length > 0 && !!effIgId;
  const useYt = publishYt && ytAccounts.length > 0 && !!effYtId && (isReelPost || !selectedPostObj);
  const primaryAccountId = useIg ? effIgId : useYt ? effYtId : "";
  const crossPostAccountId = useIg && useYt ? effYtId : undefined;
  const iso = date && time ? `${date}T${time}:00+05:30` : "";

  const schedule = useMutation({
    mutationFn: async (payload: {
      contentPostId: string;
      socialAccountId: string;
      scheduledFor: string;
      crossPostAccountId?: string;
      publishImmediately?: boolean;
    }) => {
      const { publishImmediately, ...body } = payload;
      const res = await fetch("/api/publishing/schedule", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Scheduling failed (${res.status})`);
      }
      const created = (await res.json()) as {
        id: string;
        postTitle: string;
        scheduledFor: string;
        approvedContentHash: string;
        crossPostedJob?: { id: string } | null;
      };

      if (publishImmediately) {
        const idsToRun = [created.id, created.crossPostedJob?.id].filter((x): x is string => Boolean(x));
        const runResults = await Promise.allSettled(
          idsToRun.map(async (jobId) => {
            const r = await fetch(`/api/publishing/jobs/${encodeURIComponent(jobId)}/retry`, {
              method: "POST",
              credentials: "include",
            });
            if (!r.ok) {
              const e = (await r.json().catch(() => null)) as { error?: string } | null;
              throw new Error(e?.error || `Publish failed (${r.status})`);
            }
            return r.json();
          }),
        );
        return { ...created, publishImmediately: true, runResults };
      }

      return { ...created, publishImmediately: false, runResults: [] as PromiseSettledResult<unknown>[] };
    },
    onSuccess: (job) => {
      refresh(job.id);
      setPostId("");
      if (job.publishImmediately) {
        const okCount = job.runResults.filter((r) => r.status === "fulfilled").length;
        const failCount = job.runResults.length - okCount;
        toast({
          title: failCount === 0
            ? (job.crossPostedJob ? "Published to IG + YT Shorts" : "Published now")
            : `Published ${okCount}/${job.runResults.length} platform(s)`,
          description: failCount > 0 ? "Check individual job logs in the queue below." : job.postTitle,
          variant: failCount > 0 ? "destructive" : "default",
        });
      } else {
        toast({
          title: job.crossPostedJob ? "Slots locked (IG + YT Shorts)" : "Slot locked",
          description: `${job.postTitle} · ${fmtIst(job.scheduledFor)} IST · sha256 ${job.approvedContentHash.slice(0, 12)}`,
        });
      }
      onScheduled(job.id);
    },
    onError: (e) => toast({ title: "Scheduling failed", description: apiErrorMessage(e), variant: "destructive" }),
  });

  const canSubmit = !!effPost && !!primaryAccountId && !!iso && !schedule.isPending;
  const submit = (publishImmediately = false) =>
    schedule.mutate({
      contentPostId: effPost,
      socialAccountId: primaryAccountId,
      scheduledFor: publishImmediately ? new Date().toISOString() : iso,
      ...(crossPostAccountId ? { crossPostAccountId } : {}),
      publishImmediately,
    });

  const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10";

  return (
    <section className="rounded-xl border-2 border-foreground bg-card p-5 fade-up" data-testid="panel-composer">
      <div className="flex items-center justify-between mb-4">
        <div className="eyebrow flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" /> Schedule approved post</div>
        <span className="font-mono text-[10.5px] text-muted-foreground">Asia/Kolkata · UTC+05:30</span>
      </div>
      {ig.isLoading || yt.isLoading || approved.isLoading ? <div className="grid md:grid-cols-4 gap-3"><Bone className="h-10" /><Bone className="h-10" /><Bone className="h-10" /><Bone className="h-10" /></div>
        : ig.isError ? <ErrorBlock message={apiErrorMessage(ig.error, "Could not check connected accounts.")} onRetry={() => ig.refetch()} />
        : !hasAnyAccount ? (
          <div className="flex items-start gap-3 rounded-lg border border-brand-amber/30 bg-brand-amber/8 px-4 py-3" data-testid="notice-no-account">
            <Link2Off className="h-4 w-4 text-brand-amber mt-0.5 shrink-0" />
            <div className="flex-1 text-[13px]">
              <div className="font-medium">No connected social account</div>
              <div className="text-muted-foreground mt-0.5">Connect an Instagram or YouTube account in Settings to schedule posts.</div>
            </div>
            <Link href="/settings" data-testid="link-connect-instagram" className="text-[12.5px] font-semibold text-foreground hover:text-brand-red whitespace-nowrap">Connect in Settings</Link>
          </div>
        ) : (
          <>
            <div className="grid md:grid-cols-[1.8fr_150px_110px_auto] gap-3 items-end">
              <label className="block min-w-0"><span className="text-[11.5px] font-medium text-muted-foreground">Approved post</span>
                <select data-testid="select-post" value={effPost} onChange={(e) => setPostId(e.target.value)} className={cn(field, "mt-1")} disabled={!posts.length}>
                  {!posts.length && <option value="">No approved posts</option>}
                  {posts.map((it) => <option key={it.post.id} value={it.post.id}>{(it.post.title || it.post.topicTitle || "Untitled")} · {formatLabel(it.post.format)} · v{it.post.currentVersionNumber ?? it.post.versionCount}</option>)}
                </select>
              </label>
              <label className="block"><span className="text-[11.5px] font-medium text-muted-foreground">Date (IST)</span>
                <input data-testid="input-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, "mt-1 font-mono")} />
              </label>
              <label className="block"><span className="text-[11.5px] font-medium text-muted-foreground">Time (IST)</span>
                <input data-testid="input-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(field, "mt-1 font-mono")} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button data-testid="button-schedule" disabled={!canSubmit} onClick={() => submit(false)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-foreground bg-background text-foreground text-[13px] font-semibold hover:bg-secondary disabled:opacity-50 transition">
                  {schedule.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} Schedule
                </button>
                <button data-testid="button-publish-now" disabled={!canSubmit} onClick={() => submit(true)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-brand-red text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition">
                  {schedule.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publish Now
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-[12.5px]">
              <span className="text-[11.5px] font-medium text-muted-foreground mr-1">Upload to:</span>

              <label className={cn("inline-flex items-center gap-2 font-medium", igAccounts.length ? "cursor-pointer" : "opacity-50 cursor-not-allowed")}>
                <input
                  type="checkbox"
                  data-testid="checkbox-publish-instagram"
                  checked={useIg}
                  disabled={!igAccounts.length}
                  onChange={(e) => setPublishIg(e.target.checked)}
                  className="h-4 w-4 accent-foreground"
                />
                <span>Instagram</span>
                {igAccounts.length > 1 ? (
                  <select
                    value={effIgId}
                    onChange={(e) => setIgAccountId(e.target.value)}
                    disabled={!useIg}
                    className="h-7 rounded border border-input bg-background px-2 text-[12px]"
                  >
                    {igAccounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
                  </select>
                ) : igAccounts.length === 1 ? (
                  <span className="font-mono text-[11px] text-muted-foreground">(@{igAccounts[0]!.username})</span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">(not connected)</span>
                )}
              </label>

              <span className="text-border">|</span>

              <label className={cn("inline-flex items-center gap-2 font-medium", ytAccounts.length && (isReelPost || !selectedPostObj) ? "cursor-pointer" : "opacity-50 cursor-not-allowed")}>
                <input
                  type="checkbox"
                  data-testid="checkbox-publish-youtube"
                  checked={useYt}
                  disabled={!ytAccounts.length || (!!selectedPostObj && !isReelPost)}
                  onChange={(e) => setPublishYt(e.target.checked)}
                  className="h-4 w-4 accent-foreground"
                />
                <span>YouTube Shorts</span>
                {ytAccounts.length > 1 ? (
                  <select
                    value={effYtId}
                    onChange={(e) => setYtAccountId(e.target.value)}
                    disabled={!useYt}
                    className="h-7 rounded border border-input bg-background px-2 text-[12px]"
                  >
                    {ytAccounts.map((y) => <option key={y.id} value={y.id}>@{y.username}</option>)}
                  </select>
                ) : ytAccounts.length === 1 ? (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    (@{ytAccounts[0]!.username}{selectedPostObj && !isReelPost ? " · Reels only" : ""})
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">(not connected)</span>
                )}
              </label>

              {!useIg && !useYt && (
                <span className="text-[11.5px] text-brand-amber ml-auto">Select at least one platform to schedule.</span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] text-muted-foreground">
              <span data-testid="text-iso-preview">scheduledFor {iso || "--"}</span>
              {!posts.length && <span className="text-brand-amber">Approve a version in the Approval Center first.</span>}
            </div>
            {schedule.isError && <div className="mt-2 flex gap-2 rounded-lg border border-brand-red/30 bg-brand-red/6 px-3 py-2 text-[12.5px] text-brand-red"><AlertTriangle className="h-4 w-4 shrink-0" />{apiErrorMessage(schedule.error, "Scheduling failed.")}</div>}
          </>
        )}
    </section>
  );
}

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-1 sm:gap-3 py-2 border-b border-border/60 last:border-0 text-[12.5px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono text-[11.5px] break-all" data-testid={testId}>{children}</span>
    </div>
  );
}

function Inspector({ id, allJobs }: { id: string; allJobs: Array<{ id: string; contentPostId: string; versionNumber: number; status: string }> }) {
  const { toast } = useToast();
  const refresh = useRefresh();
  const job = useGetPublishingJob(id, { query: { enabled: !!id, queryKey: getGetPublishingJobQueryKey(id) } });
  const cancel = useCancelPublishingJob();
  const retry = useRetryPublishingJob();

  if (job.isLoading) return <div className="space-y-3"><Bone className="h-32" /><Bone className="h-56" /><Bone className="h-48" /></div>;
  if (job.isError || !job.data) return <ErrorBlock message={apiErrorMessage(job.error, "Could not load this job.")} onRetry={() => job.refetch()} />;
  const j = job.data;
  const siblingJobs = allJobs.filter(
    (other) =>
      other.id !== j.id &&
      other.contentPostId === j.contentPostId &&
      other.versionNumber === j.versionNumber &&
      RETRYABLE.includes(other.status),
  );
  const busy = cancel.isPending || retry.isPending;
  const canCancel = CANCELLABLE.includes(j.status);
  const canRetry = RETRYABLE.includes(j.status);

  const doCancel = () => cancel.mutate({ id }, {
    onSuccess: () => { refresh(id); toast({ title: "Schedule cancelled", description: j.postTitle }); },
    onError: (e) => toast({ title: "Cancel failed", description: apiErrorMessage(e), variant: "destructive" }),
  });
  const doRetry = async () => {
    retry.mutate({ id }, {
      onSuccess: async (r) => {
        if (siblingJobs.length > 0 && j.status === "scheduled") {
          await Promise.allSettled(
            siblingJobs.map((sib) =>
              fetch(`/api/publishing/jobs/${encodeURIComponent(sib.id)}/retry`, {
                method: "POST",
                credentials: "include",
              }),
            ),
          );
          refresh(id);
          toast({ title: "Published on all scheduled platforms", description: `${j.postTitle}` });
          return;
        }
        refresh(id);
        toast({ title: "Run requested", description: `Status now ${humanize(r.status)}` });
      },
      onError: (e) => toast({ title: "Run failed", description: apiErrorMessage(e), variant: "destructive" }),
    });
  };

  return (
    <div className="space-y-5 fade-up min-w-0">
      <div className="rounded-xl border border-card-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="rounded bg-foreground text-background px-1.5 py-px text-[11px] font-medium">{formatLabel(j.format)}</span>
          <StatusPill status={jobTone(j.status)} label={humanize(j.status)} testId="status-job" />
          <span className="font-mono text-[11px] rounded border border-border px-1.5 py-px">v{j.versionNumber}</span>
          <span className="font-mono text-[11px] text-muted-foreground">@{j.socialAccountUsername}</span>
        </div>
        <h2 className="text-[22px] font-semibold leading-tight" data-testid="text-job-title">{j.postTitle}</h2>
        <div className="mt-2 font-mono text-[12px] text-muted-foreground" data-testid="text-job-scheduled">Transmits {fmtIst(j.scheduledFor, { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} IST</div>
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-brand-green/30 bg-brand-green/6 px-3.5 py-2.5" data-testid="badge-hash-lock">
          <Lock className="h-4 w-4 text-brand-green shrink-0" />
          <div className="min-w-0"><div className="eyebrow">Exact version lock</div><div className="font-mono text-[11.5px] break-all mt-0.5"><Hash className="inline h-3 w-3 mr-0.5" />sha256 {j.approvedContentHash}</div></div>
        </div>
        {j.igPermalink && (
          <a href={j.igPermalink} target="_blank" rel="noreferrer" data-testid="link-job-permalink" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-green hover:underline">
            <ExternalLink className="h-4 w-4" /> Confirmed on {(j as { platform?: string }).platform === "youtube" ? "YouTube" : "Instagram"}{j.publishedAt ? ` · ${fmtIst(j.publishedAt)} IST` : ""}
          </a>
        )}
      </div>

      <div className="rounded-xl border border-card-border bg-card p-5">
        <div className="eyebrow mb-2">Meta Graph record</div>
        <Row label="Idempotency key" testId="text-idempotency">{j.idempotencyKey}</Row>
        <Row label="IG container" testId="text-container">{j.igContainerId ?? "not created"}</Row>
        {j.format === "carousel" && <Row label="Child containers">{j.igChildContainerIds?.length ?? 0}</Row>}
        <Row label="IG media id">{j.igMediaId ?? "--"}</Row>
        <Row label="Attempts">{j.attemptCount} / {j.maxAttempts}{j.nextRetryAt ? ` · next ${fmtIst(j.nextRetryAt)} IST` : ""}</Row>
        {(j.lastErrorCode || j.lastErrorMessage) && (
          <div className="mt-3 flex gap-2 rounded-lg border border-brand-red/30 bg-brand-red/6 px-3 py-2 text-[12.5px]" data-testid="text-last-error">
            <AlertTriangle className="h-4 w-4 text-brand-red shrink-0 mt-0.5" />
            <div><span className="font-mono text-brand-red">{j.lastErrorCode ?? "error"}</span> {j.lastErrorMessage}</div>
          </div>
        )}
        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <button data-testid="button-retry-job" disabled={busy || !canRetry} onClick={doRetry}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-foreground text-background text-[13px] font-semibold hover:opacity-90 disabled:opacity-40 transition">
            {retry.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : j.status === "scheduled" ? <PlayCircle className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />} Run / Retry Now
          </button>
          <button data-testid="button-cancel-job" disabled={busy || !canCancel} onClick={doCancel}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-brand-red/40 text-brand-red text-[13px] font-medium hover:bg-brand-red/6 disabled:opacity-40 transition">
            {cancel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />} Cancel Schedule
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-card-border bg-card" data-testid="panel-attempts">
        <div className="px-5 pt-4 pb-3 border-b border-border/70 flex items-center justify-between">
          <div className="eyebrow flex items-center gap-1.5"><History className="h-3.5 w-3.5" /> Execution attempts</div>
          <span className="font-mono text-[10.5px] text-muted-foreground">append-only</span>
        </div>
        {!j.attempts.length ? <div className="p-6"><EmptyNote title="No attempts yet">The first verify_approval call will be logged here when the slot comes due or you run it now.</EmptyNote></div> : (
          <ol className="px-5 py-4">
            {j.attempts.map((a, i) => {
              const o = OUTCOME[a.outcome];
              return (
                <li key={a.id} data-testid={`row-attempt-${a.id}`} className="relative pl-6 pb-4 last:pb-0">
                  {i < j.attempts.length - 1 && <span className="absolute left-[5px] top-3 bottom-0 w-px bg-border" />}
                  <span className={cn("absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-card", o.dot)} />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] rounded border border-border px-1.5 py-px tnum">#{a.attemptNumber}</span>
                    <span className="font-mono text-[11.5px] font-medium">{a.phase}</span>
                    <span className={cn("inline-flex items-center rounded border px-1.5 py-px text-[10.5px] font-medium", o.cls)}>{o.label}</span>
                    {a.httpStatus != null && <span className="font-mono text-[11px] text-muted-foreground">HTTP {a.httpStatus}</span>}
                    {a.metaErrorCode && <span className="font-mono text-[11px] text-brand-red">meta {a.metaErrorCode}{a.metaErrorSubcode ? `/${a.metaErrorSubcode}` : ""}</span>}
                    <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">{fmtIst(a.startedAt)} IST</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
