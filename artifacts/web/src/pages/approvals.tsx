import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RotateCw, XCircle, Hash, Lock, ShieldCheck, History, Inbox, AlertTriangle } from "lucide-react";
import {
  useListApprovalQueue, getListApprovalQueueQueryKey,
  useListContentApprovals, getListContentApprovalsQueryKey,
  useGetContentPost, getGetContentPostQueryKey,
  useApproveContentPost, useRejectContentPost,
  getListContentPostsQueryKey, getGetDashboardSummaryQueryKey,
  type ListApprovalQueueParams, type ContentApprovalRecordDecision,
} from "@workspace/api-client-react";
import { PageHeader, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { MediaPreviewPanel } from "@/components/media-preview-panel";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

const FILTERS = ["all", "pending_approval", "approved", "changes_requested", "draft"];
const qaColor = (v?: number | null) => v == null ? "text-muted-foreground" : v >= 80 ? "text-brand-green" : v < 60 ? "text-brand-red" : "text-brand-amber";
const postTone = (s: string) => s === "approved" || s === "published" ? "succeeded" : s === "changes_requested" || s === "failed" ? "failed" : s === "pending_approval" ? "running" : "pending";

const DECISION: Record<ContentApprovalRecordDecision, { label: string; cls: string }> = {
  approved: { label: "Approved", cls: "bg-brand-green/10 text-brand-green border-brand-green/25" },
  rejected: { label: "Rejected", cls: "bg-brand-red/8 text-brand-red border-brand-red/25" },
  regeneration_requested: { label: "Regeneration requested", cls: "bg-brand-amber/10 text-brand-amber border-brand-amber/25" },
  invalidated_by_edit: { label: "Invalidated by edit", cls: "bg-secondary text-muted-foreground border-border" },
};

function DecisionBadge({ d }: { d: ContentApprovalRecordDecision }) {
  const x = DECISION[d];
  return <span className={cn("inline-flex items-center rounded border px-1.5 py-px text-[10.5px] font-medium", x.cls)}>{x.label}</span>;
}

export default function ApprovalsPage() {
  const [filter, setFilter] = useState("pending_approval");
  const [selected, setSelected] = useState<string | null>(null);
  const params = useMemo<ListApprovalQueueParams>(() => (filter === "all" ? {} : { status: filter }), [filter]);
  const queue = useListApprovalQueue(params, { query: { queryKey: getListApprovalQueueQueryKey(params), placeholderData: (p) => p } });
  const items = queue.data ?? [];
  const activeId = selected ?? items[0]?.post.id ?? null;

  return (
    <div>
      <PageHeader eyebrow="Phase 5 · Human-in-the-loop" title="Approval Center"
        description="Nothing publishes without a signature. Approval binds to one exact version and its SHA-256 hash; any later edit voids it." />

      <div className="flex flex-wrap gap-1.5 mb-5 fade-up" role="tablist">
        {FILTERS.map((f) => (
          <button key={f} data-testid={`filter-${f}`} onClick={() => { setFilter(f); setSelected(null); }}
            className={cn("h-8 px-3 rounded-full border text-[12px] font-medium transition-colors", filter === f ? "bg-foreground text-background border-foreground" : "border-border text-muted-foreground hover:text-foreground hover:bg-secondary")}>
            {f === "all" ? "All" : humanize(f)}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[360px_1fr] gap-6 items-start">
        <aside className="rounded-xl border border-card-border bg-card fade-up lg:sticky lg:top-6 overflow-hidden">
          <div className="px-4 py-3 border-b border-border/70 flex items-center justify-between">
            <span className="eyebrow">Review queue</span>
            <span className="font-mono text-[11px] text-muted-foreground tnum" data-testid="text-queue-count">{items.length} items</span>
          </div>
          {queue.isLoading ? <div className="p-3 space-y-2">{[0, 1, 2, 3].map((i) => <Bone key={i} className="h-20" />)}</div>
            : queue.isError ? <div className="p-3"><ErrorBlock message={apiErrorMessage(queue.error, "Could not load the queue.")} onRetry={() => queue.refetch()} /></div>
            : !items.length ? <div className="p-6"><EmptyNote icon={<Inbox className="h-4 w-4" />} title="Queue is clear">{filter === "all" ? "No drafts exist yet. Generate one in Content Studio." : `Nothing is ${humanize(filter).toLowerCase()} right now.`}</EmptyNote></div>
            : (
              <ul className="divide-y divide-border/70 max-h-[72vh] overflow-y-auto">
                {items.map((it) => {
                  const p = it.post;
                  const on = activeId === p.id;
                  return (
                    <li key={p.id}>
                      <button data-testid={`row-approval-${p.id}`} onClick={() => setSelected(p.id)} className={cn("relative w-full text-left px-4 py-3 transition-colors", on ? "bg-muted" : "hover:bg-muted/50")}>
                        {on && <span className="absolute left-0 top-3 bottom-3 w-0.5 bg-brand-red" />}
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-semibold leading-snug line-clamp-2">{p.title || p.topicTitle || "Untitled draft"}</div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span className="rounded bg-foreground text-background px-1.5 py-px font-medium">{formatLabel(p.format)}</span>
                              <StatusPill status={postTone(p.status)} label={humanize(p.status)} />
                              <span className="font-mono">v{p.currentVersionNumber ?? p.versionCount}</span>
                              {p.targetDate && <span className="font-mono">{p.targetDate} IST</span>}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span className={cn("font-mono", it.renderedAssetCount ? "text-foreground" : "text-brand-red")}>{it.renderedAssetCount} asset{it.renderedAssetCount === 1 ? "" : "s"}</span>
                              {it.latestDecision ? <DecisionBadge d={it.latestDecision} /> : <span className="italic">No decision yet</span>}
                            </div>
                          </div>
                          <div className="text-right"><div className={cn("font-mono text-[15px] font-semibold tnum", qaColor(p.qaScore))}>{p.qaScore != null ? Math.round(p.qaScore) : "--"}</div><div className="eyebrow text-[9px]">QA</div></div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
        </aside>
        {activeId ? <ReviewPane key={activeId} id={activeId} /> : (
          <div className="rounded-xl border border-dashed border-border p-12"><EmptyNote icon={<ShieldCheck className="h-4 w-4" />} title="Nothing selected">Pick a draft from the queue to review its rendered media and copy.</EmptyNote></div>
        )}
      </div>
    </div>
  );
}

function ReviewPane({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [notes, setNotes] = useState("");
  const detail = useGetContentPost(id, { query: { enabled: !!id, queryKey: getGetContentPostQueryKey(id) } });
  const history = useListContentApprovals(id, { query: { enabled: !!id, queryKey: getListContentApprovalsQueryKey(id) } });
  const approve = useApproveContentPost();
  const reject = useRejectContentPost();

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListApprovalQueueQueryKey() });
    qc.invalidateQueries({ queryKey: getListContentApprovalsQueryKey(id) });
    qc.invalidateQueries({ queryKey: getGetContentPostQueryKey(id) });
    qc.invalidateQueries({ queryKey: getListContentPostsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
  };

  if (detail.isLoading) return <div className="space-y-3"><Bone className="h-28" /><Bone className="h-80" /><Bone className="h-48" /></div>;
  if (detail.isError || !detail.data) return <ErrorBlock message={apiErrorMessage(detail.error, "Could not load this draft.")} onRetry={() => detail.refetch()} />;

  const { post, currentVersion: v } = detail.data;
  const qa = v.qaReport;
  const isApprovedExact = post.approvedVersionId === v.id;
  const busy = approve.isPending || reject.isPending;
  const p = v.structuredPayload;

  const doApprove = () => approve.mutate({ id, data: { contentVersionId: v.id, notes: notes.trim() || null } }, {
    onSuccess: () => { refresh(); setNotes(""); toast({ title: `v${v.versionNumber} approved`, description: `Locked to sha256 ${v.contentHash.slice(0, 12)}` }); },
    onError: (e) => toast({ title: "Approval failed", description: apiErrorMessage(e), variant: "destructive" }),
  });
  const doReject = (decision: "rejected" | "regeneration_requested") => reject.mutate({ id, data: { decision, notes: notes.trim() || null } }, {
    onSuccess: () => { refresh(); setNotes(""); toast({ title: decision === "rejected" ? "Changes requested" : "Regeneration requested", description: `Recorded against v${v.versionNumber}` }); },
    onError: (e) => toast({ title: "Decision not recorded", description: apiErrorMessage(e), variant: "destructive" }),
  });

  return (
    <div className="space-y-5 fade-up min-w-0">
      <div className="rounded-xl border border-card-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="rounded bg-foreground text-background px-1.5 py-px text-[11px] font-medium">{formatLabel(post.format)}</span>
          <StatusPill status={postTone(post.status)} label={humanize(post.status)} testId="status-review-post" />
          <span className="font-mono text-[11px] rounded border border-border px-1.5 py-px" data-testid="badge-review-version">v{v.versionNumber}</span>
          {post.targetDate && <span className="font-mono text-[11px] text-muted-foreground">target {post.targetDate} IST</span>}
        </div>
        <h2 className="text-[22px] font-semibold leading-tight" data-testid="text-review-title">{v.title}</h2>
        <div className={cn("mt-4 flex flex-wrap items-center gap-3 rounded-lg border px-3.5 py-2.5", isApprovedExact ? "border-brand-green/30 bg-brand-green/6" : "border-border bg-muted/60")} data-testid="badge-hash-lock">
          <Lock className={cn("h-4 w-4", isApprovedExact ? "text-brand-green" : "text-muted-foreground")} />
          <div className="min-w-0 flex-1">
            <div className="eyebrow">{isApprovedExact ? "Approved and locked" : "Version under review"}</div>
            <div className="font-mono text-[11.5px] break-all mt-0.5" title={v.contentHash}><Hash className="inline h-3 w-3 mr-0.5" />sha256 {v.contentHash}</div>
          </div>
          {qa && <div className="text-right"><div className={cn("font-mono text-[24px] font-semibold leading-none tnum", qaColor(qa.overallScore))} data-testid="text-review-qa">{Math.round(qa.overallScore)}</div><div className="eyebrow text-[9px] mt-1">QA {qa.passed ? "passed" : "failed"}</div></div>}
        </div>
      </div>

      <MediaPreviewPanel postId={post.id} format={post.format} versionNumber={v.versionNumber} />

      <div className="rounded-xl border border-card-border bg-card p-5 space-y-4" data-testid="panel-copy-review">
        <div className="eyebrow">Copy review</div>
        {v.hook && <div><div className="text-[11.5px] font-medium text-muted-foreground mb-1">Hook</div><p className="text-[15px] font-medium leading-snug">{v.hook}</p></div>}
        <div><div className="text-[11.5px] font-medium text-muted-foreground mb-1">Caption <span className="font-mono">({v.caption.length} / 2200)</span></div><p className="text-[13.5px] leading-relaxed whitespace-pre-wrap rounded-lg bg-muted/50 border border-border/70 p-3">{v.caption}</p></div>
        <div className="flex flex-wrap gap-1.5">{v.hashtags.map((t) => <span key={t} className="font-mono text-[11.5px] rounded bg-secondary px-1.5 py-0.5">{t}</span>)}</div>
        {v.cta && <div><div className="text-[11.5px] font-medium text-muted-foreground mb-1">Call to action</div><p className="text-[13.5px] font-medium text-brand-red">{v.cta}</p></div>}
        <div className="border-t border-border/70 pt-4">
          <div className="text-[11.5px] font-medium text-muted-foreground mb-2">{post.format === "reel" ? `Scenes (${p.scenes.length})` : `Slides (${p.slides.length})`}</div>
          <ol className="space-y-2">
            {post.format === "reel" ? p.scenes.map((s) => (
              <li key={s.sceneIndex} className="grid grid-cols-[64px_1fr] gap-3 text-[12.5px]">
                <span className="font-mono text-[11px] text-muted-foreground tnum">{(s.startMs / 1000).toFixed(1)}s</span>
                <div><div>{s.narrationText}</div>{s.onScreenText && <div className="text-muted-foreground mt-0.5">On screen: {s.onScreenText}</div>}</div>
              </li>
            )) : p.slides.map((s) => (
              <li key={s.slideIndex} className="grid grid-cols-[64px_1fr] gap-3 text-[12.5px]">
                <span className="font-mono text-[11px] text-muted-foreground">{String(s.slideIndex + 1).padStart(2, "0")} {s.slideRole}</span>
                <div><div className="font-medium">{s.headline}</div>{s.bodyText && <div className="text-muted-foreground mt-0.5">{s.bodyText}</div>}</div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="rounded-xl border-2 border-foreground bg-card p-5" data-testid="panel-decision">
        <div className="flex items-center justify-between mb-3"><div className="eyebrow">Sign-off</div><span className="font-mono text-[10.5px] text-muted-foreground">binds to v{v.versionNumber} · {v.contentHash.slice(0, 12)}</span></div>
        <textarea data-testid="input-review-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reviewer notes (optional). These are stored in the audit trail."
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[13px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10" />
        {(approve.isError || reject.isError) && <div className="mt-2 flex gap-2 rounded-lg border border-brand-red/30 bg-brand-red/6 px-3 py-2 text-[12.5px] text-brand-red"><AlertTriangle className="h-4 w-4 shrink-0" />{apiErrorMessage(approve.error ?? reject.error, "Decision failed.")}</div>}
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <button data-testid="button-approve" disabled={busy || isApprovedExact} onClick={doApprove}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-brand-green text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition">
            {approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{isApprovedExact ? `v${v.versionNumber} already approved` : `Approve Exact Version (v${v.versionNumber})`}
          </button>
          <button data-testid="button-request-regeneration" disabled={busy} onClick={() => doReject("regeneration_requested")}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-border text-[13px] font-medium hover:bg-secondary disabled:opacity-50 transition">
            <RotateCw className="h-4 w-4" /> Request Regeneration
          </button>
          <button data-testid="button-reject" disabled={busy} onClick={() => doReject("rejected")}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-brand-red/40 text-brand-red text-[13px] font-medium hover:bg-brand-red/6 disabled:opacity-50 transition">
            <XCircle className="h-4 w-4" /> Reject / Request Changes
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-card-border bg-card" data-testid="panel-audit-trail">
        <div className="px-5 pt-4 pb-3 border-b border-border/70 flex items-center justify-between">
          <div className="eyebrow flex items-center gap-1.5"><History className="h-3.5 w-3.5" /> Approval audit trail</div>
          <span className="font-mono text-[10.5px] text-muted-foreground">append-only</span>
        </div>
        {history.isLoading ? <div className="p-5 space-y-2"><Bone className="h-12" /><Bone className="h-12" /></div>
          : history.isError ? <div className="p-5"><ErrorBlock message={apiErrorMessage(history.error, "Could not load audit trail.")} onRetry={() => history.refetch()} /></div>
          : !history.data?.length ? <div className="p-6"><EmptyNote title="No decisions recorded">The first approval or rejection for this post will appear here, permanently.</EmptyNote></div>
          : (
            <ol className="px-5 py-4">
              {history.data.map((r, i) => (
                <li key={r.id} data-testid={`row-audit-${r.id}`} className="relative pl-6 pb-4 last:pb-0">
                  {i < history.data.length - 1 && <span className="absolute left-[5px] top-3 bottom-0 w-px bg-border" />}
                  <span className={cn("absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-card", r.decision === "approved" ? "bg-brand-green" : r.decision === "rejected" ? "bg-brand-red" : r.decision === "regeneration_requested" ? "bg-brand-amber" : "bg-muted-foreground/50")} />
                  <div className="flex flex-wrap items-center gap-2">
                    <DecisionBadge d={r.decision} />
                    <span className="font-mono text-[11px] rounded border border-border px-1.5 py-px">v{r.versionNumber}</span>
                    <span className="font-mono text-[11px] text-muted-foreground" title={r.versionContentHash}>sha256 {r.versionContentHash.slice(0, 12)}</span>
                    <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">{fmtIst(r.createdAt)} IST</span>
                  </div>
                  {r.notes && <p className="mt-1.5 text-[12.5px] leading-relaxed text-foreground/85">{r.notes}</p>}
                </li>
              ))}
            </ol>
          )}
      </div>
    </div>
  );
}
