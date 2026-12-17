import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Play, Plus, Search, Trash2, ArrowUp, X, RotateCcw, Loader2, SlidersHorizontal } from "lucide-react";
import {
  useGetWorkspace, getGetWorkspaceQueryKey,
  useListTopics, getListTopicsQueryKey, useGetTopicDetail, getGetTopicDetailQueryKey, useSubmitTopicFeedback,
  useTriggerResearchRun, useListResearchRuns, getListResearchRunsQueryKey, useListResearchSources, getListResearchSourcesQueryKey,
  useCreateResearchSource, useDeleteResearchSource, getGetDashboardSummaryQueryKey,
  getListAutomationRunsQueryKey, getListAutomationEventsQueryKey,
  type ContentTopic, type ListTopicsParams, type ListTopicsStatus, type ListTopicsFormat, type TopicFeedbackInputAction, type ResearchSourceInputSourceType,
} from "@workspace/api-client-react";
import { PageHeader, Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst, humanize, duration } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PillarItem {
  key: string;
  label: string;
  weight: number;
}

const FALLBACK_PILLARS: PillarItem[] = [
  { key: "dsa", label: "Data Structures & Algorithms", weight: 0.25 },
  { key: "web_dev", label: "Web Development", weight: 0.2 },
  { key: "placement_prep", label: "Placement Preparation", weight: 0.2 },
  { key: "cs_fundamentals", label: "CS Fundamentals", weight: 0.15 },
  { key: "programming", label: "Programming Craft", weight: 0.1 },
  { key: "tech_edu", label: "Tech & Education", weight: 0.1 },
];

function useWorkspacePillars() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const ws = useGetWorkspace({ query: { queryKey: getGetWorkspaceQueryKey() } });
  const pillars: PillarItem[] = ws.data?.brandProfile.contentPillars?.length
    ? ws.data.brandProfile.contentPillars
    : FALLBACK_PILLARS;
  const canEdit = ws.data ? ws.data.workspace.role !== "viewer" && ws.data.workspace.role !== "editor" : false;

  const pillarLabel = (k?: string | null) =>
    k ? pillars.find((p) => p.key === k)?.label ?? humanize(k) : "All pillars";

  const save = useMutation({
    mutationFn: async (nextPillars: PillarItem[]) => {
      const res = await fetch("/api/workspace/brand-profile", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentPillars: nextPillars }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to update pillars (${res.status})`);
      }
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
      qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      qc.invalidateQueries({ queryKey: getListTopicsQueryKey() });
    },
    onError: (err) => {
      toast({ title: "Could not update pillars", description: apiErrorMessage(err), variant: "destructive" });
    },
  });

  return { pillars, pillarLabel, canEdit, savePillars: save.mutateAsync, savingPillars: save.isPending };
}
const STATUSES: (ListTopicsStatus | "all")[] = ["all", "prioritized", "shortlisted", "discovered", "used", "rejected"];
const FORMATS: ListTopicsFormat[] = ["reel", "carousel", "single_image"];
const SOURCE_TYPES: ResearchSourceInputSourceType[] = ["documentation", "curriculum", "rss", "trend_query", "manual_seed"];
const FACTORS: { key: keyof ContentTopic; label: string; short: string }[] = [
  { key: "scoreRelevance", label: "Relevance", short: "REL" }, { key: "scoreEducational", label: "Educational value", short: "EDU" },
  { key: "scoreOriginality", label: "Originality", short: "ORI" }, { key: "scoreEvidence", label: "Evidence", short: "EVD" },
  { key: "scoreBrandFit", label: "Brand fit", short: "FIT" },
];
const pct = (v: number) => Math.round(v <= 10 ? v * 10 : v);
const ctl = "h-9 rounded-lg border border-input bg-background px-2.5 text-[13px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10";
const btnDark = "inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 disabled:opacity-50 transition";
const btnGhost = "inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md border border-border text-[12px] font-medium hover:bg-secondary disabled:opacity-50 transition";

function topicTone(s: string) {
  return s === "prioritized" ? "succeeded" : s === "rejected" ? "failed" : s === "shortlisted" ? "running" : s === "used" ? "pending" : s;
}
function runTone(s: string) { return s === "completed" ? "succeeded" : s; }

function Bar({ value, max = 10, className }: { value: number; max?: number; className?: string }) {
  const ratio = max <= 1 ? Math.min(Math.max(value, 0), 1) : Math.min(pct(value), 100) / 100;
  return <div className={cn("h-1 rounded-full bg-secondary overflow-hidden", className)}><div className="h-full bg-foreground origin-left" style={{ transform: `scaleX(${ratio})` }} /></div>;
}

function Score({ value }: { value: number }) {
  const v = pct(value);
  return <div className={cn("font-mono text-[22px] font-semibold tnum leading-none", v >= 75 ? "text-brand-green" : v < 50 ? "text-brand-red" : "text-foreground")}>{v}</div>;
}

type Tab = "queue" | "sources" | "runs";

export default function TopicsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("queue");
  const [pillarFocus, setPillarFocus] = useState("");
  const [maxTopics, setMaxTopics] = useState(4);
  const [selected, setSelected] = useState<string | null>(null);
  const [pillarsOpen, setPillarsOpen] = useState(false);
  const [newPillarLabel, setNewPillarLabel] = useState("");
  const trigger = useTriggerResearchRun();
  const { pillars, pillarLabel, canEdit, savePillars, savingPillars } = useWorkspacePillars();

  const invalidateTopics = () => {
    qc.invalidateQueries({ queryKey: getListTopicsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    qc.invalidateQueries({ queryKey: getListAutomationRunsQueryKey() });
    qc.invalidateQueries({ queryKey: getListAutomationEventsQueryKey() });
  };

  const run = () => trigger.mutate({ data: { pillarFocus: pillarFocus || null, maxTopics } }, {
    onSuccess: (r) => {
      invalidateTopics();
      qc.invalidateQueries({ queryKey: getListResearchRunsQueryKey() });
      toast({ title: `Research ${r.run.status}: ${r.run.topicsAccepted} of ${r.run.topicsDiscovered} accepted`, description: `${r.providerUsed} · ${r.modelUsed}` });
    },
    onError: (err) => {
      qc.invalidateQueries({ queryKey: getListResearchRunsQueryKey() });
      qc.invalidateQueries({ queryKey: getListAutomationRunsQueryKey() });
      qc.invalidateQueries({ queryKey: getListAutomationEventsQueryKey() });
      toast({ title: "Research run failed", description: apiErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <div>
      <PageHeader eyebrow="Phase 2 · Topic research" title="Topic Research"
        description="Candidate topics discovered from configured sources, scored on five factors. Nothing moves to drafting without your call."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <select data-testid="select-pillar-focus" className={ctl} value={pillarFocus} onChange={(e) => setPillarFocus(e.target.value)} disabled={trigger.isPending}>
              <option value="">All Pillars</option>
              {pillars.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <button type="button" data-testid="button-manage-pillars" onClick={() => setPillarsOpen(true)} className={cn(btnGhost, "h-9 px-3")}>
              <SlidersHorizontal className="h-3.5 w-3.5" /> Pillars
            </button>
            <select data-testid="select-max-topics" className={cn(ctl, "font-mono")} value={maxTopics} onChange={(e) => setMaxTopics(Number(e.target.value))} disabled={trigger.isPending}>
              {[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} topics</option>)}
            </select>
            <button data-testid="button-run-research" onClick={run} disabled={trigger.isPending} className={btnDark}>
              {trigger.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {trigger.isPending ? "Researching…" : "Run Topic Research"}
            </button>
          </div>
        } />

      {trigger.isPending && (
        <div data-testid="status-research-running" className="mb-5 flex items-center gap-3 rounded-lg border border-border bg-muted/60 px-4 py-3 text-[13px] fade-up">
          <span className="relative flex h-2 w-2"><span className="absolute inset-0 rounded-full bg-brand-red animate-ping opacity-60" /><span className="relative h-2 w-2 rounded-full bg-brand-red" /></span>
          Researching {pillarLabel(pillarFocus).toLowerCase()} — gathering evidence and scoring up to {maxTopics} topics. This can take a minute.
        </div>
      )}

      <div className="flex gap-6 border-b border-border mb-6">
        {([["queue", "Topic queue"], ["sources", "Research sources"], ["runs", "Research runs"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} data-testid={`tab-${k}`} onClick={() => setTab(k)}
            className={cn("relative pb-3 text-[13.5px] font-medium transition-colors", tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {l}{tab === k && <span className="absolute left-0 right-0 -bottom-px h-0.5 bg-brand-red" />}
          </button>
        ))}
      </div>

      {tab === "queue" && <TopicQueue onSelect={setSelected} onChanged={invalidateTopics} />}
      {tab === "sources" && <SourcesSection />}
      {tab === "runs" && <RunsSection />}

      <TopicSheet id={selected} onClose={() => setSelected(null)} onChanged={invalidateTopics} />

      <Dialog open={pillarsOpen} onOpenChange={setPillarsOpen}>
        <DialogContent className="sm:max-w-[480px] bg-background">
          <DialogTitle className="text-[17px] font-semibold">Content pillars</DialogTitle>
          <DialogDescription className="text-[13px] text-muted-foreground -mt-1">
            Add or remove the topic categories used for AI research and scoring in your workspace.
          </DialogDescription>
          <div className="space-y-4 mt-2">
            <ul className="divide-y divide-border/70 rounded-lg border border-border max-h-64 overflow-y-auto">
              {pillars.map((p) => (
                <li key={p.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.label}</div>
                    <div className="font-mono text-[10.5px] text-muted-foreground">{p.key} · {Math.round((p.weight <= 1 ? p.weight * 100 : p.weight))}%</div>
                  </div>
                  <button
                    type="button"
                    disabled={!canEdit || savingPillars || pillars.length <= 1}
                    title={pillars.length <= 1 ? "At least 1 pillar is required" : "Remove pillar"}
                    onClick={async () => {
                      const next = pillars.filter((item) => item.key !== p.key);
                      if (next.length === 0) return;
                      await savePillars(next);
                      if (pillarFocus === p.key) setPillarFocus("");
                      toast({ title: "Pillar removed", description: p.label });
                    }}
                    className="rounded p-1 text-muted-foreground hover:text-brand-red hover:bg-brand-red/8 disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            {canEdit ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const label = newPillarLabel.trim();
                  const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
                  if (!label || !key) return;
                  if (pillars.some((p) => p.key === key)) {
                    toast({ title: "Pillar already exists", variant: "destructive" });
                    return;
                  }
                  const avgWeight = Number((1 / (pillars.length + 1)).toFixed(4));
                  await savePillars([...pillars, { key, label, weight: avgWeight }]);
                  setNewPillarLabel("");
                  toast({ title: "Pillar added", description: label });
                }}
                className="flex gap-2"
              >
                <input
                  data-testid="input-new-pillar"
                  className={cn(ctl, "flex-1")}
                  maxLength={80}
                  value={newPillarLabel}
                  onChange={(e) => setNewPillarLabel(e.target.value)}
                  placeholder="e.g. AI Tools, System Design, Marketing"
                />
                <button type="submit" disabled={!newPillarLabel.trim() || savingPillars} className={btnDark}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </form>
            ) : (
              <p className="text-[12px] text-muted-foreground">Only workspace owners and admins can edit pillars.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function useFeedback(onChanged: () => void) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fb = useSubmitTopicFeedback();
  const send = (id: string, action: TopicFeedbackInputAction, reason?: string, after?: () => void) =>
    fb.mutate({ id, data: { action, reason: reason?.trim() || null } }, {
      onSuccess: () => {
        onChanged();
        qc.invalidateQueries({ queryKey: getGetTopicDetailQueryKey(id) });
        toast({ title: action === "note" ? "Note added" : `Topic ${action === "prioritize" ? "prioritized" : action === "reject" ? "rejected" : "restored"}` });
        after?.();
      },
      onError: (err) => toast({ title: "Feedback not saved", description: apiErrorMessage(err), variant: "destructive" }),
    });
  return { send, pending: fb.isPending, vars: fb.variables };
}

function TopicQueue({ onSelect, onChanged }: { onSelect: (id: string) => void; onChanged: () => void }) {
  const { pillars, pillarLabel } = useWorkspacePillars();
  const [status, setStatus] = useState<ListTopicsStatus | "all">("all");
  const [pillar, setPillar] = useState("");
  const [format, setFormat] = useState<ListTopicsFormat | "">("");
  const [search, setSearch] = useState("");
  const params = useMemo(() => {
    const p: ListTopicsParams = {};
    if (status !== "all") p.status = status;
    if (pillar) p.pillar = pillar;
    if (format) p.format = format;
    if (search.trim()) p.search = search.trim();
    return p;
  }, [status, pillar, format, search]);
  const topics = useListTopics(params, { query: { queryKey: getListTopicsQueryKey(params), placeholderData: (prev) => prev } });
  const fb = useFeedback(onChanged);
  const filtered = status !== "all" || pillar || format || search.trim();

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="flex flex-wrap rounded-lg bg-secondary p-0.5 text-[12px]">
          {STATUSES.map((s) => (
            <button key={s} data-testid={`button-status-${s}`} onClick={() => setStatus(s)}
              className={cn("px-2.5 h-7 rounded-md font-medium capitalize transition", status === s ? "bg-background text-foreground shadow-[0_1px_2px_rgba(16,24,40,.08)]" : "text-muted-foreground hover:text-foreground")}>{s}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 lg:ml-auto">
          <select data-testid="select-filter-pillar" className={ctl} value={pillar} onChange={(e) => setPillar(e.target.value)}>
            <option value="">All pillars</option>{pillars.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <select data-testid="select-filter-format" className={ctl} value={format} onChange={(e) => setFormat(e.target.value as ListTopicsFormat | "")}>
            <option value="">All formats</option>{FORMATS.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}
          </select>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input data-testid="input-search-topics" className={cn(ctl, "pl-8 w-56")} placeholder="Search topics" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      {topics.isLoading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Bone key={i} className="h-28" />)}</div>
        : topics.isError ? <ErrorBlock message={apiErrorMessage(topics.error, "Could not load topics.")} onRetry={() => topics.refetch()} />
        : !topics.data?.length ? (
          <EmptyNote icon={<Search className="h-4 w-4" />} title={filtered ? "No topics match these filters" : "The queue is empty"}>
            {filtered ? "Loosen a filter or clear the search." : "Run topic research to discover and score candidates from your configured sources."}
          </EmptyNote>
        ) : (
          <ol className="rounded-xl border border-card-border bg-card divide-y divide-border/70 fade-up">
            {topics.data.map((t, i) => {
              const busy = fb.pending && fb.vars?.id === t.id;
              return (
                <li key={t.id} data-testid={`row-topic-${t.id}`} className="group grid grid-cols-[32px_1fr] md:grid-cols-[40px_64px_1fr_auto] gap-x-4 gap-y-3 px-5 py-4 hover:bg-muted/40 transition-colors">
                  <span className="font-mono text-[11px] text-muted-foreground pt-1 tnum">{String(i + 1).padStart(2, "0")}</span>
                  <div className="hidden md:block pt-0.5"><Score value={t.compositeScore} /><div className="eyebrow mt-1.5">score</div></div>
                  <div className="min-w-0 col-span-1">
                    <button data-testid={`button-open-topic-${t.id}`} onClick={() => onSelect(t.id)} className="text-left text-[14.5px] font-semibold leading-snug hover:text-brand-red transition-colors">{t.title}</button>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                      <StatusPill status={topicTone(t.status)} label={humanize(t.status)} />
                      <span className="rounded-md bg-foreground text-background px-1.5 py-px text-[11px] font-medium">{formatLabel(t.recommendedFormat)}</span>
                      <span>{pillarLabel(t.pillar)}</span><span className="text-border">|</span>
                      <span className="font-mono">{t.evidenceCount} evidence</span>
                      <span className="md:hidden font-mono">· score {pct(t.compositeScore)}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-md">
                      {FACTORS.map((f) => (
                        <div key={f.key} title={f.label}>
                          <div className="flex justify-between font-mono text-[9.5px] text-muted-foreground"><span>{f.short}</span><span className="tnum">{pct(t[f.key] as number)}</span></div>
                          <Bar value={t[f.key] as number} className="mt-1" />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="col-start-2 md:col-start-auto flex md:flex-col gap-1.5 md:items-end">
                    {t.status === "rejected" ? (
                      <button data-testid={`button-restore-${t.id}`} disabled={busy} onClick={() => fb.send(t.id, "restore")} className={btnGhost}><RotateCcw className="h-3 w-3" /> Restore</button>
                    ) : (
                      <>
                        {t.status !== "prioritized" && t.status !== "used" && (
                          <button data-testid={`button-prioritize-${t.id}`} disabled={busy} onClick={() => fb.send(t.id, "prioritize")} className={cn(btnGhost, "hover:border-brand-green/40 hover:text-brand-green")}><ArrowUp className="h-3 w-3" /> Prioritize</button>
                        )}
                        {t.status !== "used" && (
                          <button data-testid={`button-reject-${t.id}`} disabled={busy} onClick={() => fb.send(t.id, "reject")} className={cn(btnGhost, "hover:border-brand-red/40 hover:text-brand-red")}><X className="h-3 w-3" /> Reject</button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="py-5 border-t border-border/70"><div className="eyebrow mb-3">{title}</div>{children}</section>;
}

function TopicSheet({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { pillarLabel } = useWorkspacePillars();
  const detail = useGetTopicDetail(id ?? "", { query: { enabled: !!id, queryKey: getGetTopicDetailQueryKey(id ?? "") } });
  const fb = useFeedback(onChanged);
  const [action, setAction] = useState<TopicFeedbackInputAction>("note");
  const [reason, setReason] = useState("");
  const d = detail.data;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!id || (action === "note" && !reason.trim())) return;
    fb.send(id, action, reason, () => setReason(""));
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent className="w-full sm:max-w-[560px] overflow-y-auto bg-background p-0">
        <div className="px-6 pt-6">
          {detail.isLoading || !d ? (
            detail.isError ? <div className="pt-6"><ErrorBlock message={apiErrorMessage(detail.error, "Could not load topic.")} onRetry={() => detail.refetch()} /></div>
              : <div className="space-y-3 pt-4"><SheetTitle className="sr-only">Loading topic</SheetTitle><SheetDescription className="sr-only">Loading</SheetDescription><Bone className="h-4 w-32" /><Bone className="h-8 w-full" /><Bone className="h-24" /><Bone className="h-40" /></div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 mb-3 pr-8">
                <StatusPill status={topicTone(d.topic.status)} label={humanize(d.topic.status)} testId="status-topic-detail" />
                <span className="rounded-md bg-foreground text-background px-1.5 py-px text-[11px] font-medium">{formatLabel(d.topic.recommendedFormat)}</span>
                <span className="text-[12px] text-muted-foreground">{pillarLabel(d.topic.pillar)}</span>
              </div>
              <SheetTitle className="text-[20px] leading-snug font-semibold text-foreground" data-testid="text-topic-title">{d.topic.title}</SheetTitle>
              <SheetDescription className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground" data-testid="text-topic-summary">{d.topic.summary}</SheetDescription>
              <div className="mt-2 font-mono text-[11px] text-muted-foreground">Discovered {fmtIst(d.topic.createdAt)} IST{d.topic.priorityBoost ? ` · boost +${d.topic.priorityBoost}` : ""}</div>

              <Section title="Score breakdown">
                <div className="flex items-end gap-3 mb-4"><Score value={d.topic.compositeScore} /><span className="text-[12px] text-muted-foreground pb-0.5">composite</span></div>
                <div className="space-y-2.5">
                  {FACTORS.map((f) => (
                    <div key={f.key} className="grid grid-cols-[105px_1fr_32px] sm:grid-cols-[130px_1fr_32px] items-center gap-3 text-[12.5px]">
                      <span>{f.label}</span><Bar value={d.topic[f.key] as number} /><span className="font-mono tnum text-right">{pct(d.topic[f.key] as number)}</span>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title={`Evidence · ${d.evidence.length}`}>
                {d.evidence.length === 0 ? <EmptyNote title="No evidence recorded" /> : (
                  <ul className="space-y-3">
                    {d.evidence.map((ev) => (
                      <li key={ev.id} data-testid={`row-evidence-${ev.id}`} className="rounded-lg border border-border px-3.5 py-3">
                        {ev.sourceUrl ? (
                          <a href={ev.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-evidence-${ev.id}`} className="inline-flex items-center gap-1.5 text-[13px] font-medium hover:text-brand-red">{ev.sourceTitle}<ExternalLink className="h-3 w-3" /></a>
                        ) : <div className="text-[13px] font-medium">{ev.sourceTitle}</div>}
                        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground border-l-2 border-border pl-3">{ev.excerpt}</p>
                        <div className="mt-2 font-mono text-[10.5px] text-muted-foreground">captured {fmtIst(ev.capturedAt)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="Editorial decision">
                <form onSubmit={submit} className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-0.5 rounded-lg bg-secondary p-0.5 text-[12px]">
                    {(["prioritize", "reject", "restore", "note"] as TopicFeedbackInputAction[]).map((a) => (
                      <button type="button" key={a} data-testid={`button-action-${a}`} onClick={() => setAction(a)}
                        className={cn("h-7 rounded-md font-medium capitalize transition", action === a ? "bg-background shadow-[0_1px_2px_rgba(16,24,40,.08)] text-foreground" : "text-muted-foreground hover:text-foreground")}>{a === "note" ? "Add note" : a}</button>
                    ))}
                  </div>
                  <textarea data-testid="input-feedback-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
                    placeholder={action === "note" ? "Note for the team (required)" : "Reason (optional)"}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[13px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10" />
                  <div className="flex justify-end">
                    <button data-testid="button-submit-feedback" disabled={fb.pending || (action === "note" && !reason.trim())}
                      className={cn(btnDark, action === "reject" && "bg-brand-red hover:bg-brand-red/90", action === "prioritize" && "bg-brand-green hover:bg-brand-green/90")}>
                      {fb.pending ? "Saving…" : action === "note" ? "Add note" : humanize(action)}
                    </button>
                  </div>
                </form>
              </Section>

              <Section title={`Audit trail · ${d.feedback.length}`}>
                {d.feedback.length === 0 ? <p className="text-[12.5px] text-muted-foreground pb-4">No decisions recorded yet.</p> : (
                  <ol className="relative border-l border-border ml-1 space-y-4 pb-6">
                    {d.feedback.map((f) => (
                      <li key={f.id} data-testid={`row-feedback-${f.id}`} className="pl-4 relative">
                        <span className={cn("absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full", f.action === "prioritize" ? "bg-brand-green" : f.action === "reject" ? "bg-brand-red" : "bg-muted-foreground/60")} />
                        <div className="flex justify-between gap-3"><span className="text-[13px] font-medium capitalize">{f.action === "note" ? "Note" : f.action}</span><span className="font-mono text-[11px] text-muted-foreground tnum">{fmtIst(f.createdAt)}</span></div>
                        {f.reason && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{f.reason}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </Section>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function SourcesSection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { pillars, pillarLabel } = useWorkspacePillars();
  const sources = useListResearchSources({ query: { queryKey: getListResearchSourcesQueryKey() } });
  const create = useCreateResearchSource();
  const del = useDeleteResearchSource();
  const [open, setOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const empty = { name: "", sourceType: "documentation" as ResearchSourceInputSourceType, url: "", pillar: pillars[0]?.key ?? "dsa", reliabilityWeight: "0.8" };
  const [f, setF] = useState(empty);
  const refresh = () => qc.invalidateQueries({ queryKey: getListResearchSourcesQueryKey() });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({ data: { name: f.name.trim(), sourceType: f.sourceType, url: f.url.trim() || null, pillar: f.pillar, reliabilityWeight: Number(f.reliabilityWeight) } }, {
      onSuccess: (s) => { refresh(); setOpen(false); setF(empty); toast({ title: "Source added", description: s.name }); },
      onError: (err) => toast({ title: "Could not add source", description: apiErrorMessage(err), variant: "destructive" }),
    });
  };
  const remove = (id: string) => del.mutate({ id }, {
    onSuccess: () => { refresh(); setConfirmId(null); toast({ title: "Source removed" }); },
    onError: (err) => toast({ title: "Could not delete", description: apiErrorMessage(err), variant: "destructive" }),
  });
  const w = Number(f.reliabilityWeight);
  const valid = f.name.trim().length >= 2 && f.pillar && w >= 0 && w <= 1;

  return (
    <Panel title="Research sources" eyebrow={sources.data ? `${sources.data.length} configured` : "Inputs"} testId="panel-sources"
      action={<button data-testid="button-add-source" onClick={() => setOpen(true)} className={btnGhost}><Plus className="h-3.5 w-3.5" /> Add source</button>}>
      {sources.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Bone key={i} className="h-10" />)}</div>
        : sources.isError ? <ErrorBlock message={apiErrorMessage(sources.error, "Could not load sources.")} onRetry={() => sources.refetch()} />
        : !sources.data?.length ? <EmptyNote title="No sources configured">Add documentation, curricula, feeds or seed queries the researcher should draw evidence from.</EmptyNote>
        : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="font-normal px-5 pb-2.5">Source</th><th className="font-normal px-3 pb-2.5">Type</th><th className="font-normal px-3 pb-2.5">Pillar</th><th className="font-normal px-3 pb-2.5">Reliability</th><th className="px-5 pb-2.5" />
              </tr></thead>
              <tbody>
                {sources.data.map((s) => (
                  <tr key={s.id} data-testid={`row-source-${s.id}`} className="border-t border-border/70 hover:bg-muted/50">
                    <td className="px-5 py-2.5 max-w-[340px]">
                      <div className="font-medium flex items-center gap-2">{s.name}{!s.isActive && <StatusPill status="pending" label="Inactive" />}</div>
                      {s.url && <a href={s.url} target="_blank" rel="noreferrer" className="font-mono text-[11px] text-muted-foreground hover:text-brand-red truncate block">{s.url}</a>}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">{humanize(s.sourceType)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{pillarLabel(s.pillar)}</td>
                    <td className="px-3 py-2.5"><div className="flex items-center gap-2"><Bar value={s.reliabilityWeight} max={1} className="w-16" /><span className="font-mono text-[12px] tnum">{s.reliabilityWeight.toFixed(2)}</span></div></td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      {confirmId === s.id ? (
                        <span className="inline-flex gap-1.5">
                          <button data-testid={`button-confirm-delete-${s.id}`} disabled={del.isPending} onClick={() => remove(s.id)} className={cn(btnGhost, "border-brand-red/40 text-brand-red")}>{del.isPending ? "Deleting…" : "Delete"}</button>
                          <button data-testid={`button-cancel-delete-${s.id}`} onClick={() => setConfirmId(null)} className={btnGhost}>Cancel</button>
                        </span>
                      ) : (
                        <button data-testid={`button-delete-source-${s.id}`} onClick={() => setConfirmId(s.id)} className="p-1.5 rounded-md text-muted-foreground hover:text-brand-red hover:bg-brand-red/8" title="Delete source"><Trash2 className="h-3.5 w-3.5" /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[460px] bg-background">
          <DialogTitle className="text-[17px] font-semibold">Add research source</DialogTitle>
          <DialogDescription className="text-[13px] text-muted-foreground -mt-1">Evidence from this source is weighted by its reliability.</DialogDescription>
          <form onSubmit={submit} className="space-y-4 mt-2">
            <label className="block"><span className="text-[12.5px] font-medium">Name</span>
              <input data-testid="input-source-name" className={cn(ctl, "w-full mt-1.5")} maxLength={140} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="MDN Web Docs" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-[12.5px] font-medium">Type</span>
                <select data-testid="select-source-type" className={cn(ctl, "w-full mt-1.5")} value={f.sourceType} onChange={(e) => setF({ ...f, sourceType: e.target.value as ResearchSourceInputSourceType })}>
                  {SOURCE_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
                </select></label>
              <label className="block"><span className="text-[12.5px] font-medium">Pillar</span>
                <select data-testid="select-source-pillar" className={cn(ctl, "w-full mt-1.5")} value={f.pillar} onChange={(e) => setF({ ...f, pillar: e.target.value })}>
                  {pillars.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select></label>
            </div>
            <label className="block"><span className="text-[12.5px] font-medium">URL <span className="text-muted-foreground font-normal">optional</span></span>
              <input data-testid="input-source-url" type="url" className={cn(ctl, "w-full mt-1.5 font-mono text-[12px]")} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></label>
            <label className="block"><span className="text-[12.5px] font-medium">Reliability weight <span className="font-mono text-muted-foreground font-normal">{w.toFixed(2)}</span></span>
              <input data-testid="input-source-reliability" type="range" min={0} max={1} step={0.05} className="w-full mt-2 accent-foreground" value={f.reliabilityWeight} onChange={(e) => setF({ ...f, reliabilityWeight: e.target.value })} /></label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" data-testid="button-cancel-source" onClick={() => setOpen(false)} className={cn(btnGhost, "h-9 px-3.5")}>Cancel</button>
              <button data-testid="button-save-source" disabled={!valid || create.isPending} className={btnDark}>{create.isPending ? "Adding…" : "Add source"}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function RunsSection() {
  const { pillarLabel } = useWorkspacePillars();
  const params = { limit: 50 };
  const runs = useListResearchRuns(params, { query: { queryKey: getListResearchRunsQueryKey(params), refetchInterval: 30000 } });
  return (
    <Panel title="Research runs" eyebrow="History" testId="panel-research-runs">
      {runs.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Bone key={i} className="h-9" />)}</div>
        : runs.isError ? <ErrorBlock message={apiErrorMessage(runs.error, "Could not load runs.")} onRetry={() => runs.refetch()} />
        : !runs.data?.length ? <EmptyNote title="No research runs yet">Scheduled, manual and n8n-triggered discovery runs will be logged here.</EmptyNote>
        : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="font-normal px-5 pb-2.5">Started (IST)</th><th className="font-normal px-3 pb-2.5">Trigger</th><th className="font-normal px-3 pb-2.5">Focus</th><th className="font-normal px-3 pb-2.5">Status</th><th className="font-normal px-3 pb-2.5">Accepted / found</th><th className="font-normal px-3 pb-2.5">Duration</th><th className="font-normal px-5 pb-2.5">Error</th>
              </tr></thead>
              <tbody>
                {runs.data.map((r) => (
                  <tr key={r.id} data-testid={`row-research-run-${r.id}`} className="border-t border-border/70 hover:bg-muted/50">
                    <td className="px-5 py-2.5 font-mono text-[12px] tnum whitespace-nowrap">{fmtIst(r.startedAt ?? r.createdAt)}</td>
                    <td className="px-3 py-2.5 capitalize">{r.triggerType}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{pillarLabel(r.pillarFocus)}</td>
                    <td className="px-3 py-2.5"><StatusPill status={runTone(r.status)} label={humanize(r.status)} /></td>
                    <td className="px-3 py-2.5 font-mono text-[12px] tnum"><span className="text-foreground font-medium">{r.topicsAccepted}</span><span className="text-muted-foreground"> / {r.topicsDiscovered}</span></td>
                    <td className="px-3 py-2.5 font-mono text-[12px] tnum">{duration(r.startedAt, r.completedAt)}</td>
                    <td className="px-5 py-2.5 text-brand-red text-[12.5px] max-w-[260px] truncate" title={r.errorMessage ?? ""}>{r.errorMessage || <span className="text-muted-foreground/60">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Panel>
  );
}
