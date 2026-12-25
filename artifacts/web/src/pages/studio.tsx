import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, Loader2, Search, RotateCw, Save, Plus, Trash2, ChevronUp, ChevronDown, ShieldCheck, History, Hash, AlertTriangle, PenLine, Check, X, Minus } from "lucide-react";
import {
  useGetFormatRotationRecommendation, getGetFormatRotationRecommendationQueryKey,
  useListTopics, getListTopicsQueryKey,
  useListContentPosts, getListContentPostsQueryKey,
  useGetContentPost, getGetContentPostQueryKey,
  getGetContentPostAssetsQueryKey,
  getGetDashboardSummaryQueryKey,
  getListApprovalQueueQueryKey,
  useGenerateContentPost, useCreateContentVersion, useRegenerateContentPost,
  type ContentPostDetail, type ContentScene, type ContentSlide, type ContentSlideSlideRole, type ListContentPostsParams,
  type ListContentPostsFormat, type GenerateContentInputFormat, type StructuredContentPayload,
} from "@workspace/api-client-react";
import { PageHeader, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { MediaPreviewPanel } from "@/components/media-preview-panel";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

const ctl = "h-9 rounded-lg border border-input bg-background px-2.5 text-[13px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10";
const area = "w-full rounded-lg border border-input bg-background px-3 py-2 text-[13px] leading-relaxed outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10";
const btnDark = "inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 disabled:opacity-50 transition";
const btnGhost = "inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md border border-border text-[12px] font-medium hover:bg-secondary disabled:opacity-50 transition";
const FORMATS: ListContentPostsFormat[] = ["reel", "carousel", "single_image"];
const STATUSES = ["all", "draft", "pending_approval", "changes_requested", "approved", "scheduled", "published"];
const ROLES: ContentSlideSlideRole[] = ["cover", "explanation", "example", "summary", "cta", "single"];

function postTone(s: string) {
  return s === "approved" || s === "published" ? "succeeded" : s === "failed" || s === "changes_requested" ? "failed" : s === "pending_approval" || s === "scheduled" ? "running" : "pending";
}
const qaColor = (v?: number | null) => v == null ? "text-muted-foreground" : v >= 80 ? "text-brand-green" : v < 60 ? "text-brand-red" : "text-brand-amber";
const sec = (ms: number) => (ms / 1000).toFixed(1);

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="block"><span className="flex justify-between text-[12px] font-medium"><span>{label}</span>{hint && <span className="font-mono text-[10.5px] text-muted-foreground font-normal">{hint}</span>}</span><div className="mt-1.5">{children}</div></label>;
}

export default function StudioPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const rotation = useGetFormatRotationRecommendation({ query: { queryKey: getGetFormatRotationRecommendationQueryKey() } });
  const topicParams = { status: "prioritized" as const };
  const topicsPri = useListTopics(topicParams, { query: { queryKey: getListTopicsQueryKey(topicParams) } });
  const shortParams = { status: "shortlisted" as const };
  const topicsShort = useListTopics(shortParams, { query: { queryKey: getListTopicsQueryKey(shortParams) } });
  const topics = useMemo(() => [...(topicsPri.data ?? []), ...(topicsShort.data ?? [])].sort((a, b) => b.compositeScore - a.compositeScore), [topicsPri.data, topicsShort.data]);

  const [topicId, setTopicId] = useState("");
  const [format, setFormat] = useState<"" | NonNullable<GenerateContentInputFormat>>("");
  const [targetDate, setTargetDate] = useState("");
  const [instr, setInstr] = useState("");
  const gen = useGenerateContentPost();

  const invalidateAll = (id?: string) => {
    qc.invalidateQueries({ queryKey: getListContentPostsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetFormatRotationRecommendationQueryKey() });
    qc.invalidateQueries({ queryKey: getListTopicsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    qc.invalidateQueries({ queryKey: getListApprovalQueueQueryKey() });
    if (id) {
      qc.invalidateQueries({ queryKey: getGetContentPostQueryKey(id) });
      qc.invalidateQueries({ queryKey: getGetContentPostAssetsQueryKey(id) });
    }
  };

  const generate = () => gen.mutate({ data: { topicId: topicId || null, format: format || null, targetDate: targetDate || null, editorInstructions: instr.trim() || null } }, {
    onSuccess: (d) => { invalidateAll(d.post.id); qc.setQueryData(getGetContentPostQueryKey(d.post.id), d); setSelected(d.post.id); setInstr(""); toast({ title: "Draft generated", description: d.currentVersion.title }); },
    onError: (e) => toast({ title: "Generation failed", description: apiErrorMessage(e), variant: "destructive" }),
  });

  const r = rotation.data;
  return (
    <div>
      <PageHeader eyebrow="Phase 3 · Content studio" title="Content Studio"
        description="Generate drafts from researched topics, shape every scene and slide, and lock each edit as an immutable, hashed version." />

      <section className="grid lg:grid-cols-[minmax(0,320px)_1fr] rounded-xl border border-card-border bg-card mb-6 fade-up overflow-hidden">
        <div className="p-5 bg-muted/50 border-b lg:border-b-0 lg:border-r border-border" data-testid="panel-rotation">
          <div className="eyebrow mb-2">Today · IST rotation</div>
          {rotation.isLoading ? <div className="space-y-2"><Bone className="h-7 w-32" /><Bone className="h-12" /></div>
            : rotation.isError ? <ErrorBlock message={apiErrorMessage(rotation.error, "Rotation unavailable.")} onRetry={() => rotation.refetch()} />
            : r && (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-[22px] font-semibold" data-testid="text-recommended-format">{formatLabel(r.recommendedFormat)}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{r.todayIst}</span>
                </div>
                <p className="mt-1.5 text-[12.5px] text-muted-foreground leading-relaxed">{r.reason}</p>
                <div className="mt-3 flex items-center gap-1.5">
                  {r.recentFormats.map((f, i) => <span key={i} title={formatLabel(f)} className={cn("h-5 px-1.5 rounded font-mono text-[10px] grid place-items-center", f === "reel" ? "bg-foreground text-background" : f === "carousel" ? "bg-brand-red/12 text-brand-red" : "bg-brand-green/12 text-brand-green")}>{f === "single_image" ? "IMG" : f.slice(0, 3).toUpperCase()}</span>)}
                  <span className="h-5 px-1.5 rounded border border-dashed border-foreground/40 font-mono text-[10px] grid place-items-center">NEXT</span>
                </div>
                {r.hasPostForToday ? (
                  <button data-testid="button-open-today" onClick={() => r.todayPostId && setSelected(r.todayPostId)} className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-brand-green hover:underline"><Check className="h-3.5 w-3.5" /> Today is covered, open post</button>
                ) : <div className="mt-3 text-[12px] font-medium text-brand-red">No post for today yet</div>}
              </>
            )}
        </div>
        <div className="p-5 space-y-3">
          <div className="grid sm:grid-cols-[1fr_150px_150px] gap-3">
            <Field label="Topic" hint={topics.length ? `${topics.length} ready` : undefined}>
              <select data-testid="select-generate-topic" className={cn(ctl, "w-full")} value={topicId} onChange={(e) => setTopicId(e.target.value)} disabled={gen.isPending}>
                <option value="">Auto: highest-ranked unused topic</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{Math.round(t.compositeScore <= 10 ? t.compositeScore * 10 : t.compositeScore)} · {t.title}</option>)}
              </select>
            </Field>
            <Field label="Format">
              <select data-testid="select-generate-format" className={cn(ctl, "w-full")} value={format} onChange={(e) => setFormat(e.target.value as typeof format)} disabled={gen.isPending}>
                <option value="">Rotation{r ? ` (${formatLabel(r.recommendedFormat)})` : ""}</option>
                {FORMATS.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}
              </select>
            </Field>
            <Field label="Target date">
              <input data-testid="input-generate-date" type="date" className={cn(ctl, "w-full font-mono")} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} disabled={gen.isPending} />
            </Field>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1"><Field label="Editor instructions" hint="optional">
              <input data-testid="input-generate-instructions" className={cn(ctl, "w-full")} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. Open with a placement interview question" disabled={gen.isPending} />
            </Field></div>
            <button data-testid="button-generate" onClick={generate} disabled={gen.isPending} className={btnDark}>
              {gen.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}{gen.isPending ? "Generating…" : "Generate draft"}
            </button>
          </div>
          {gen.isError && <div data-testid="error-generate" className="flex gap-2 rounded-lg border border-brand-red/30 bg-brand-red/6 px-3 py-2 text-[12.5px] text-brand-red"><AlertTriangle className="h-4 w-4 shrink-0" />{apiErrorMessage(gen.error, "Generation failed.")}</div>}
        </div>
      </section>

      <div className="grid lg:grid-cols-[340px_1fr] gap-6 items-start">
        <DraftList selected={selected} onSelect={setSelected} />
        {selected ? <Editor key={selected} id={selected} onChanged={() => invalidateAll(selected)} />
          : <div className="rounded-xl border border-dashed border-border p-12"><EmptyNote icon={<PenLine className="h-4 w-4" />} title="No draft open">Select a draft from the list, or generate a new one from a researched topic.</EmptyNote></div>}
      </div>
    </div>
  );
}

function DraftList({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const [status, setStatus] = useState("all");
  const [format, setFormat] = useState<ListContentPostsFormat | "">("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const params = useMemo(() => {
    const p: ListContentPostsParams = {};
    if (status !== "all") p.status = status;
    if (format) p.format = format;
    if (date) p.targetDate = date;
    if (search.trim()) p.search = search.trim();
    return p;
  }, [status, format, date, search]);
  const posts = useListContentPosts(params, { query: { queryKey: getListContentPostsQueryKey(params), placeholderData: (prev) => prev } });

  return (
    <aside className="rounded-xl border border-card-border bg-card fade-up lg:sticky lg:top-6">
      <div className="p-3 space-y-2 border-b border-border/70">
        <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input data-testid="input-search-posts" className={cn(ctl, "pl-8 w-full")} placeholder="Search drafts" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="grid grid-cols-3 gap-2">
          <select data-testid="select-filter-status" className={cn(ctl, "h-8 text-[12px]")} value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{s === "all" ? "Any status" : humanize(s)}</option>)}</select>
          <select data-testid="select-filter-format" className={cn(ctl, "h-8 text-[12px]")} value={format} onChange={(e) => setFormat(e.target.value as ListContentPostsFormat | "")}><option value="">Any format</option>{FORMATS.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}</select>
          <input data-testid="input-filter-date" type="date" className={cn(ctl, "h-8 text-[11px] font-mono px-1.5")} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      {posts.isLoading ? <div className="p-3 space-y-2">{[0, 1, 2, 3].map((i) => <Bone key={i} className="h-16" />)}</div>
        : posts.isError ? <div className="p-3"><ErrorBlock message={apiErrorMessage(posts.error, "Could not load drafts.")} onRetry={() => posts.refetch()} /></div>
        : !posts.data?.length ? <div className="p-6"><EmptyNote title="No drafts here">{Object.keys(params).length ? "Clear a filter to see more." : "Generate your first draft above."}</EmptyNote></div>
        : (
          <ul className="divide-y divide-border/70 max-h-[70vh] overflow-y-auto">
            {posts.data.map((p) => (
              <li key={p.id}>
                <button data-testid={`row-post-${p.id}`} onClick={() => onSelect(p.id)} className={cn("w-full text-left px-4 py-3 transition-colors relative", selected === p.id ? "bg-muted" : "hover:bg-muted/50")}>
                  {selected === p.id && <span className="absolute left-0 top-3 bottom-3 w-0.5 bg-brand-red" />}
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold leading-snug line-clamp-2">{p.title || p.topicTitle || "Untitled draft"}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="rounded bg-foreground text-background px-1.5 py-px font-medium">{formatLabel(p.format)}</span>
                        <StatusPill status={postTone(p.status)} label={humanize(p.status)} />
                        <span className="font-mono">v{p.currentVersionNumber ?? p.versionCount}</span>
                        {p.targetDate && <span className="font-mono">{p.targetDate}</span>}
                      </div>
                    </div>
                    <div className="text-right"><div className={cn("font-mono text-[15px] font-semibold tnum", qaColor(p.qaScore))}>{p.qaScore != null ? Math.round(p.qaScore) : "--"}</div><div className="eyebrow text-[9px]">QA</div></div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
    </aside>
  );
}

type Draft = { title: string; hook: string; caption: string; hashtags: string; cta: string; targetDate: string; payload: StructuredContentPayload };
function toDraft(d: ContentPostDetail): Draft {
  const v = d.currentVersion;
  return { title: v.title, hook: v.hook ?? "", caption: v.caption, hashtags: v.hashtags.join(" "), cta: v.cta ?? "", targetDate: d.post.targetDate ?? "", payload: JSON.parse(JSON.stringify(v.structuredPayload)) };
}

function Editor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { toast } = useToast();
  const detail = useGetContentPost(id, { query: { enabled: !!id, queryKey: getGetContentPostQueryKey(id) } });
  const save = useCreateContentVersion();
  const regen = useRegenerateContentPost();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [base, setBase] = useState("");
  const [regenInstr, setRegenInstr] = useState("");
  const loadedVersion = useRef<string | null>(null);
  const d = detail.data;

  useEffect(() => {
    if (d && loadedVersion.current !== d.currentVersion.id) {
      loadedVersion.current = d.currentVersion.id;
      const nd = toDraft(d); setDraft(nd); setBase(JSON.stringify(nd));
    }
  }, [d]);

  if (detail.isLoading || (!d && !detail.isError)) return <div className="space-y-3"><Bone className="h-24" /><Bone className="h-64" /><Bone className="h-40" /></div>;
  if (detail.isError || !d) return <ErrorBlock message={apiErrorMessage(detail.error, "Could not load draft.")} onRetry={() => detail.refetch()} />;
  if (!draft) return <Bone className="h-64" />;

  const dirty = JSON.stringify(draft) !== base;
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const setPayload = (p: Partial<StructuredContentPayload>) => set({ payload: { ...draft.payload, ...p } });
  const v = d.currentVersion;
  const qa = v.qaReport;
  const isReel = draft.payload.format === "reel";
  const totalMs = draft.payload.scenes.reduce((a, s) => Math.max(a, s.startMs + s.durationMs), 0);
  const tags = draft.hashtags.split(/[\s,]+/).filter(Boolean).map((t) => (t.startsWith("#") ? t : `#${t}`));

  const doSave = () => save.mutate({ id, data: { title: draft.title.trim(), hook: draft.hook.trim() || null, caption: draft.caption, hashtags: tags, cta: draft.cta.trim() || null, targetDate: draft.targetDate || null, structuredPayload: draft.payload } }, {
    onSuccess: (nd) => { onChanged(); toast({ title: `Saved as v${nd.currentVersion.versionNumber}`, description: `hash ${nd.currentVersion.contentHash.slice(0, 12)}` }); },
    onError: (e) => toast({ title: "Version not saved", description: apiErrorMessage(e), variant: "destructive" }),
  });
  const doRegen = () => regen.mutate({ id, data: { editorInstructions: regenInstr.trim() || null } }, {
    onSuccess: (nd) => { onChanged(); setRegenInstr(""); toast({ title: `Regenerated as v${nd.currentVersion.versionNumber}` }); },
    onError: (e) => toast({ title: "Regeneration failed", description: apiErrorMessage(e), variant: "destructive" }),
  });

  const updScene = (i: number, p: Partial<ContentScene>) => setPayload({ scenes: draft.payload.scenes.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const updSlide = (i: number, p: Partial<ContentSlide>) => setPayload({ slides: draft.payload.slides.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const reindexScenes = (arr: ContentScene[]) => {
    let cursor = 0;
    return arr.map((s, i) => {
      const next = { ...s, sceneIndex: i + 1, startMs: cursor };
      cursor += Math.max(0, s.durationMs);
      return next;
    });
  };
  const reindexSlides = (arr: ContentSlide[]) => arr.map((s, i) => ({ ...s, slideIndex: i + 1 }));
  const move = <T,>(arr: T[], i: number, dir: number) => { const a = [...arr]; const j = i + dir; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

  return (
    <div className="space-y-5 fade-up min-w-0">
      <div className="rounded-xl border border-card-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="rounded bg-foreground text-background px-1.5 py-px text-[11px] font-medium">{formatLabel(d.post.format)}</span>
          <StatusPill status={postTone(d.post.status)} label={humanize(d.post.status)} testId="status-post" />
          <span data-testid="badge-version" className="font-mono text-[11px] rounded border border-border px-1.5 py-px">v{v.versionNumber}</span>
          <span data-testid="badge-hash" title={v.contentHash} className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground rounded bg-secondary px-1.5 py-px"><Hash className="h-3 w-3" />sha256 {v.contentHash.slice(0, 12)}</span>
          {d.post.topicTitle && <span className="text-[12px] text-muted-foreground truncate max-w-[260px]">from {d.post.topicTitle}</span>}
          <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">{v.aiModel ?? "manual"} · {fmtIst(v.createdAt)} IST</span>
        </div>
        <input data-testid="input-title" className="w-full text-[22px] font-semibold leading-tight bg-transparent outline-none border-b border-transparent focus:border-border pb-1" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        <div className="grid md:grid-cols-2 gap-3 mt-4">
          <Field label="Hook" hint={`${draft.hook.length} chars`}><textarea data-testid="input-hook" rows={2} className={area} value={draft.hook} onChange={(e) => set({ hook: e.target.value })} /></Field>
          <Field label="Cover headline"><textarea data-testid="input-cover-headline" rows={2} className={area} value={draft.payload.coverHeadline} onChange={(e) => setPayload({ coverHeadline: e.target.value })} /></Field>
          <Field label="Learning objective"><input data-testid="input-objective" className={cn(ctl, "w-full")} value={draft.payload.learningObjective} onChange={(e) => setPayload({ learningObjective: e.target.value })} /></Field>
          <Field label="Target takeaway"><input data-testid="input-takeaway" className={cn(ctl, "w-full")} value={draft.payload.targetTakeaway} onChange={(e) => setPayload({ targetTakeaway: e.target.value })} /></Field>
        </div>
      </div>

      <div className="rounded-xl border border-card-border bg-card">
        <header className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-border/70">
          <div><div className="eyebrow mb-1">{isReel ? `Script · ${draft.payload.scenes.length} scenes · ${sec(totalMs)}s` : `Slides · ${draft.payload.slides.length}`}</div><h2 className="text-[14px] font-semibold">{isReel ? "Reel scenes" : d.post.format === "carousel" ? "Carousel slides" : "Single image"}</h2></div>
          <button data-testid="button-add-item" className={btnGhost} onClick={() => isReel
            ? setPayload({ scenes: reindexScenes([...draft.payload.scenes, { sceneIndex: 0, startMs: totalMs, durationMs: 5000, narrationText: "", subtitleText: "", onScreenText: "", visualCue: "" }]) })
            : setPayload({ slides: reindexSlides([...draft.payload.slides, { slideIndex: 0, slideRole: "explanation", headline: "", bodyText: "", codeSnippet: "", visualNotes: "" }]) })}>
            <Plus className="h-3.5 w-3.5" /> Add {isReel ? "scene" : "slide"}
          </button>
        </header>
        {isReel && totalMs > 0 && (
          <div className="px-5 pt-4"><div className="flex h-2 rounded-full overflow-hidden bg-secondary">
            {draft.payload.scenes.map((s, i) => <div key={i} className={i % 2 ? "bg-foreground/60" : "bg-foreground"} style={{ flexGrow: s.durationMs }} title={`Scene ${i + 1}`} />)}
          </div><div className={cn("mt-1 font-mono text-[10.5px]", totalMs < 30000 || totalMs > 40000 ? "text-brand-red" : "text-muted-foreground")}>{sec(totalMs)}s total · target 30–40s</div></div>
        )}
        <ol className="divide-y divide-border/70">
          {isReel ? draft.payload.scenes.map((s, i) => (
            <li key={i} data-testid={`row-scene-${i}`} className="px-5 py-4 grid md:grid-cols-[44px_1fr] gap-3">
              <ItemRail n={i} onUp={() => setPayload({ scenes: reindexScenes(move(draft.payload.scenes, i, -1)) })} onDown={() => setPayload({ scenes: reindexScenes(move(draft.payload.scenes, i, 1)) })} onDel={() => setPayload({ scenes: reindexScenes(draft.payload.scenes.filter((_, j) => j !== i)) })} />
              <div className="space-y-2.5 min-w-0">
                <div className="grid grid-cols-2 gap-2 max-w-xs">
                  <Field label="Start ms"><input data-testid={`input-scene-start-${i}`} type="number" min={0} step={100} className={cn(ctl, "w-full font-mono h-8")} value={s.startMs} onChange={(e) => updScene(i, { startMs: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                  <Field label="Duration ms"><input data-testid={`input-scene-duration-${i}`} type="number" min={0} step={100} className={cn(ctl, "w-full font-mono h-8")} value={s.durationMs} onChange={(e) => updScene(i, { durationMs: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                </div>
                <Field label="Narration"><textarea data-testid={`input-scene-narration-${i}`} rows={2} className={area} value={s.narrationText} onChange={(e) => updScene(i, { narrationText: e.target.value })} /></Field>
                <div className="grid md:grid-cols-3 gap-2">
                  <Field label="Subtitle"><input data-testid={`input-scene-subtitle-${i}`} className={cn(ctl, "w-full")} value={s.subtitleText} onChange={(e) => updScene(i, { subtitleText: e.target.value })} /></Field>
                  <Field label="On-screen text"><input data-testid={`input-scene-onscreen-${i}`} className={cn(ctl, "w-full")} value={s.onScreenText ?? ""} onChange={(e) => updScene(i, { onScreenText: e.target.value })} /></Field>
                  <Field label="Visual cue"><input data-testid={`input-scene-visual-${i}`} className={cn(ctl, "w-full")} value={s.visualCue ?? ""} onChange={(e) => updScene(i, { visualCue: e.target.value })} /></Field>
                </div>
              </div>
            </li>
          )) : draft.payload.slides.map((s, i) => (
            <li key={i} data-testid={`row-slide-${i}`} className="px-5 py-4 grid md:grid-cols-[44px_1fr] gap-3">
              <ItemRail n={i} onUp={() => setPayload({ slides: reindexSlides(move(draft.payload.slides, i, -1)) })} onDown={() => setPayload({ slides: reindexSlides(move(draft.payload.slides, i, 1)) })} onDel={() => setPayload({ slides: reindexSlides(draft.payload.slides.filter((_, j) => j !== i)) })} />
              <div className="space-y-2.5 min-w-0">
                <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2">
                  <Field label="Role"><select data-testid={`select-slide-role-${i}`} className={cn(ctl, "w-full")} value={s.slideRole} onChange={(e) => updSlide(i, { slideRole: e.target.value as ContentSlideSlideRole })}>{ROLES.map((r) => <option key={r} value={r}>{humanize(r)}</option>)}</select></Field>
                  <Field label="Headline"><input data-testid={`input-slide-headline-${i}`} className={cn(ctl, "w-full font-medium")} value={s.headline} onChange={(e) => updSlide(i, { headline: e.target.value })} /></Field>
                </div>
                <Field label="Body"><textarea data-testid={`input-slide-body-${i}`} rows={2} className={area} value={s.bodyText ?? ""} onChange={(e) => updSlide(i, { bodyText: e.target.value })} /></Field>
                <div className="grid md:grid-cols-2 gap-2">
                  <Field label="Code snippet"><textarea data-testid={`input-slide-code-${i}`} rows={3} className={cn(area, "font-mono text-[12px] bg-muted/50")} value={s.codeSnippet ?? ""} onChange={(e) => updSlide(i, { codeSnippet: e.target.value })} /></Field>
                  <Field label="Visual notes"><textarea data-testid={`input-slide-visual-${i}`} rows={3} className={area} value={s.visualNotes ?? ""} onChange={(e) => updSlide(i, { visualNotes: e.target.value })} /></Field>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-xl border border-card-border bg-card p-5 space-y-3">
        <div className="eyebrow">Publishing copy</div>
        <Field label="Caption" hint={`${draft.caption.length} / 2200`}><textarea data-testid="input-caption" rows={5} className={area} value={draft.caption} onChange={(e) => set({ caption: e.target.value })} /></Field>
        <Field label="Hashtags" hint={`${tags.length} tags`}><input data-testid="input-hashtags" className={cn(ctl, "w-full font-mono text-[12px]")} value={draft.hashtags} onChange={(e) => set({ hashtags: e.target.value })} /></Field>
        <div className="grid md:grid-cols-[1fr_180px] gap-3">
          <Field label="Call to action"><input data-testid="input-cta" className={cn(ctl, "w-full")} value={draft.cta} onChange={(e) => set({ cta: e.target.value })} /></Field>
          <Field label="Target date"><input data-testid="input-target-date" type="date" className={cn(ctl, "w-full font-mono")} value={draft.targetDate} onChange={(e) => set({ targetDate: e.target.value })} /></Field>
        </div>
      </div>

      <div className="sticky bottom-3 z-10 rounded-xl border border-card-border bg-background/95 backdrop-blur p-3 shadow-[0_8px_24px_-12px_rgba(16,24,40,.25)]">
        {(save.isError || regen.isError) && <div data-testid="error-save" className="mb-2 flex gap-2 rounded-lg border border-brand-red/30 bg-brand-red/6 px-3 py-2 text-[12.5px] text-brand-red"><AlertTriangle className="h-4 w-4 shrink-0" />{apiErrorMessage(save.error ?? regen.error, "Action failed.")}</div>}
        <div className="flex flex-col md:flex-row gap-2 md:items-center">
          <div className="text-[12px] text-muted-foreground flex-1">
            {dirty ? <span className="text-foreground font-medium">Unsaved edits. Saving creates v{d.versions.length ? Math.max(...d.versions.map((x) => x.versionNumber)) + 1 : v.versionNumber + 1} and invalidates any prior approval.</span> : "Versions are immutable. Every save is hashed and kept."}
          </div>
          {dirty && <button data-testid="button-discard" onClick={() => setDraft(JSON.parse(base))} className={btnGhost}><X className="h-3.5 w-3.5" /> Discard</button>}
          <button data-testid="button-save-version" disabled={!dirty || save.isPending || !draft.title.trim()} onClick={doSave} className={btnDark}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save new version
          </button>
        </div>
      </div>

      <MediaPreviewPanel
        postId={d.post.id}
        format={d.post.format}
        versionNumber={v.versionNumber}
        hasUnsavedChanges={dirty}
        previewData={{
          title: draft.title,
          pillar: (d.post as { topicPillar?: string | null }).topicPillar ?? "programming",
          cta: draft.cta,
          slides: draft.payload.slides,
          scenes: draft.payload.scenes,
        }}
      />

      <div className="grid xl:grid-cols-2 gap-5">
        <div className="rounded-xl border border-card-border bg-card p-5" data-testid="panel-qa">
          <div className="flex items-center justify-between mb-3"><div className="eyebrow flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Quality validator</div>
            {qa && <StatusPill status={qa.passed ? "succeeded" : "failed"} label={qa.passed ? "Passed" : "Failed"} testId="status-qa" />}</div>
          {!qa ? <EmptyNote title="No QA report">Save or regenerate to run validation.</EmptyNote> : (
            <>
              <div className="flex items-end gap-2 mb-4"><span data-testid="text-qa-score" className={cn("font-mono text-[34px] font-semibold leading-none tnum", qaColor(qa.overallScore))}>{Math.round(qa.overallScore)}</span><span className="text-[12px] text-muted-foreground pb-1">/ 100 · {fmtIst(qa.evaluatedAt)}</span></div>
              <ul className="space-y-2">
                {qa.checks.map((c) => (
                  <li key={c.key} data-testid={`row-qa-${c.key}`} className="flex gap-2.5 text-[12.5px]">
                    <span className={cn("mt-0.5 h-4 w-4 shrink-0 rounded grid place-items-center", c.status === "pass" ? "bg-brand-green/12 text-brand-green" : c.status === "warn" ? "bg-brand-amber/15 text-brand-amber" : "bg-brand-red/12 text-brand-red")}>
                      {c.status === "pass" ? <Check className="h-3 w-3" /> : c.status === "warn" ? <Minus className="h-3 w-3" /> : <X className="h-3 w-3" />}
                    </span>
                    <div className="min-w-0"><div className="font-medium">{c.label}</div><div className="text-muted-foreground leading-snug">{c.message}</div></div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-5 pt-4 border-t border-border/70 space-y-2">
            <div className="eyebrow">Regenerate with AI</div>
            <textarea data-testid="input-regen-instructions" rows={2} className={area} placeholder="Optional: tighten scene 3, add a Python example" value={regenInstr} onChange={(e) => setRegenInstr(e.target.value)} disabled={regen.isPending} />
            <button data-testid="button-regenerate" onClick={doRegen} disabled={regen.isPending} className={cn(btnGhost, "h-9 w-full")}>
              {regen.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}{regen.isPending ? "Regenerating…" : "Regenerate as new version"}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-card-border bg-card p-5" data-testid="panel-versions">
          <div className="eyebrow flex items-center gap-1.5 mb-3"><History className="h-3.5 w-3.5" /> Version history · {d.versions.length}</div>
          <ol className="relative border-l border-border ml-1 space-y-4">
            {[...d.versions].sort((a, b) => b.versionNumber - a.versionNumber).map((x) => (
              <li key={x.id} data-testid={`row-version-${x.versionNumber}`} className="pl-4 relative">
                <span className={cn("absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full", x.id === v.id ? "bg-brand-red" : "bg-muted-foreground/50")} />
                <div className="flex justify-between gap-2"><span className="text-[13px] font-medium">v{x.versionNumber}{x.id === v.id && <span className="ml-1.5 font-mono text-[10px] text-brand-red">CURRENT</span>}{x.id === d.post.approvedVersionId && <span className="ml-1.5 font-mono text-[10px] text-brand-green">APPROVED</span>}</span>
                  <span className={cn("font-mono text-[12px] tnum", qaColor(x.qaScore))}>{x.qaScore != null ? Math.round(x.qaScore) : "--"}</span></div>
                <div className="text-[12px] text-muted-foreground truncate">{x.title}</div>
                <div className="font-mono text-[10.5px] text-muted-foreground mt-0.5" title={x.contentHash}>{x.contentHash.slice(0, 16)} · {x.aiModel ?? "manual edit"} · {fmtIst(x.createdAt)}</div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function ItemRail({ n, onUp, onDown, onDel }: { n: number; onUp: () => void; onDown: () => void; onDel: () => void }) {
  return (
    <div className="flex md:flex-col items-center gap-1">
      <span className="font-mono text-[13px] font-semibold tnum">{String(n + 1).padStart(2, "0")}</span>
      <button data-testid={`button-up-${n}`} onClick={onUp} className="p-1 rounded text-muted-foreground hover:bg-secondary"><ChevronUp className="h-3.5 w-3.5" /></button>
      <button data-testid={`button-down-${n}`} onClick={onDown} className="p-1 rounded text-muted-foreground hover:bg-secondary"><ChevronDown className="h-3.5 w-3.5" /></button>
      <button data-testid={`button-remove-${n}`} onClick={onDel} className="p-1 rounded text-muted-foreground hover:text-brand-red hover:bg-brand-red/8"><Trash2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}
