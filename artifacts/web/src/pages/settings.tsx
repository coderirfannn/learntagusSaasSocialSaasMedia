import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useGetWorkspace, getGetWorkspaceQueryKey, useUpdateBrandProfile, useListBrandTemplates, getListBrandTemplatesQueryKey, getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { InstagramSection } from "@/components/instagram-section";
import { YouTubeSection } from "@/components/youtube-section";
import { PageHeader, Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, formatLabel, fmtIst, pad2 } from "@/lib/format";
import { cn } from "@/lib/utils";

const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-[13.5px] outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10 transition";
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

async function resizeLogoToDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read SVG file."));
      reader.readAsDataURL(file);
    });
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Invalid image file."));
      el.src = url;
    });
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between mb-1.5"><span className="text-[12.5px] font-medium">{label}</span>{hint && <span className="text-[11.5px] text-muted-foreground">{hint}</span>}</div>
      {children}
    </label>
  );
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const ws = useGetWorkspace({ query: { queryKey: getGetWorkspaceQueryKey() } });
  const templates = useListBrandTemplates({ query: { queryKey: getListBrandTemplatesQueryKey() } });
  const update = useUpdateBrandProfile();

  const [f, setF] = useState({ brandName: "", voiceGuidelines: "", targetAudience: "", hashtags: "", defaultCta: "", hour: 19, minute: 0 });
  const [newPillar, setNewPillar] = useState("");
  const [dirty, setDirty] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const saveLogo = useMutation({
    mutationFn: async (logoDataUrl: string | null) => {
      const res = await fetch("/api/workspace/brand-profile", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoDataUrl }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to update logo (${res.status})`);
      }
      return res.json();
    },
    onSuccess: (profile) => {
      qc.setQueryData(getGetWorkspaceQueryKey(), (old: typeof ws.data) => (old ? { ...old, brandProfile: profile } : old));
      qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    },
    onError: (err) => toast({ title: "Logo update failed", description: apiErrorMessage(err), variant: "destructive" }),
  });

  const onLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await resizeLogoToDataUrl(file);
      await saveLogo.mutateAsync(dataUrl);
      toast({ title: "Brand logo saved", description: "You can toggle it on or off in Content Studio." });
    } catch (err) {
      toast({ title: "Could not process logo", description: apiErrorMessage(err), variant: "destructive" });
    }
  };

  const savePillars = useMutation({
    mutationFn: async (nextPillars: Array<{ key: string; label: string; weight: number }>) => {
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
    onSuccess: (profile) => {
      qc.setQueryData(getGetWorkspaceQueryKey(), (old: typeof ws.data) => (old ? { ...old, brandProfile: profile } : old));
      qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    },
    onError: (err) => toast({ title: "Could not update pillars", description: apiErrorMessage(err), variant: "destructive" }),
  });
  const initFor = useRef<string | null>(null);
  const bp = ws.data?.brandProfile;
  useEffect(() => {
    const versionKey = bp ? `${bp.id}:${bp.updatedAt}` : null;
    if (bp && versionKey && initFor.current !== versionKey && !dirty) {
      initFor.current = versionKey;
      setF({ brandName: bp.brandName, voiceGuidelines: bp.voiceGuidelines, targetAudience: bp.targetAudience, hashtags: bp.defaultHashtags.join(" "), defaultCta: bp.defaultCta ?? "", hour: bp.postingWindowIst.preferredHour, minute: bp.postingWindowIst.preferredMinute });
    }
  }, [bp, dirty]);

  const patchForm = (patch: Partial<typeof f>) => {
    setDirty(true);
    setF((prev) => ({ ...prev, ...patch }));
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const seen = new Set<string>();
    const hashtags = f.hashtags
      .split(/[\s,]+/)
      .map((h) => h.trim().replace(/^#+/, ""))
      .filter(Boolean)
      .map((h) => `#${h}`)
      .filter((h) => {
        const key = h.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    update.mutate({ data: { brandName: f.brandName.trim(), voiceGuidelines: f.voiceGuidelines.trim(), targetAudience: f.targetAudience.trim(), defaultHashtags: hashtags, defaultCta: f.defaultCta.trim() || null, postingWindowIst: { preferredHour: Number(f.hour), preferredMinute: Number(f.minute) } } }, {
      onSuccess: (profile) => {
        initFor.current = `${profile.id}:${profile.updatedAt}`;
        setDirty(false);
        qc.setQueryData(getGetWorkspaceQueryKey(), (old: typeof ws.data) => (old ? { ...old, brandProfile: profile } : old));
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        setF((s) => ({ ...s, hashtags: profile.defaultHashtags.join(" ") }));
        toast({ title: "Brand profile saved", description: `Updated ${fmtIst(profile.updatedAt)} IST` });
      },
      onError: (err) => toast({ title: "Could not save", description: apiErrorMessage(err), variant: "destructive" }),
    });
  };

  if (ws.isLoading) return <div className="space-y-5"><Bone className="h-9 w-64" /><Bone className="h-28" /><Bone className="h-96" /></div>;
  if (ws.isError || !ws.data) return <ErrorBlock message={apiErrorMessage(ws.error, "Could not load workspace.")} onRetry={() => ws.refetch()} />;

  const { workspace, brandProfile } = ws.data;
  const schedule = brandProfile.formatRotationPolicy.weeklySchedule;
  const valid = Boolean(f.brandName.trim() && f.voiceGuidelines.trim() && f.targetAudience.trim());
  const canEdit = workspace.role !== "viewer";

  return (
    <div>
      <PageHeader eyebrow="Workspace" title="Brand & Settings" description="The voice, audience and defaults every draft starts from." />
      <div className="space-y-5">
        <Panel testId="panel-workspace" bodyClassName="p-0">
          <dl className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border/70">
            {[["Workspace", workspace.name], ["Slug", workspace.slug], ["Timezone", workspace.timezone], ["Your role", workspace.role]].map(([k, v], i) => (
              <div key={k} className={cn("px-5 py-4", i % 2 === 1 && "border-l md:border-l-0 border-border/70")}><dt className="eyebrow">{k}</dt><dd className="mt-1.5 text-[14px] font-medium truncate" data-testid={`text-workspace-${k.toLowerCase().replace(/\s/g, "-")}`}>{v}</dd></div>
            ))}
          </dl>
        </Panel>

        <div className="grid lg:grid-cols-[1.5fr_1fr] gap-5 items-start">
          <Panel title="Brand profile" eyebrow={`Last updated ${fmtIst(brandProfile.updatedAt)} IST`} testId="panel-brand">
            <form onSubmit={save} className="space-y-5">
              <Field label="Brand name"><input data-testid="input-brand-name" disabled={!canEdit} className={cn(field, "h-10")} maxLength={120} value={f.brandName} onChange={(e) => patchForm({ brandName: e.target.value })} /></Field>
              <Field label="Brand logo" hint="Optional · PNG, JPG, WebP or SVG">
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-input bg-background px-3 py-2.5">
                  {(brandProfile.visualTokens as { logoDataUrl?: string | null })?.logoDataUrl ? (
                    <img
                      src={(brandProfile.visualTokens as { logoDataUrl?: string | null }).logoDataUrl ?? ""}
                      alt="Brand logo"
                      className="h-10 w-10 rounded-md border border-border object-contain bg-muted/40 p-0.5"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-md border border-dashed border-border bg-muted/30 grid place-items-center text-muted-foreground">
                      <ImagePlus className="h-4 w-4" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 text-[12px] text-muted-foreground">
                    {(brandProfile.visualTokens as { logoDataUrl?: string | null })?.logoDataUrl
                      ? "Logo uploaded. Toggle it per post in Content Studio."
                      : "No logo uploaded yet. Upload one to show alongside your brand name."}
                  </div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={onLogoFile}
                  />
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="button-upload-logo"
                        disabled={saveLogo.isPending}
                        onClick={() => logoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border text-[12px] font-medium hover:bg-secondary disabled:opacity-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {(brandProfile.visualTokens as { logoDataUrl?: string | null })?.logoDataUrl ? "Change" : "Upload logo"}
                      </button>
                      {(brandProfile.visualTokens as { logoDataUrl?: string | null })?.logoDataUrl && (
                        <button
                          type="button"
                          data-testid="button-remove-logo"
                          disabled={saveLogo.isPending}
                          onClick={() => saveLogo.mutate(null, { onSuccess: () => toast({ title: "Brand logo removed" }) })}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-brand-red/35 text-brand-red text-[12px] font-medium hover:bg-brand-red/6 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Field>
              <Field label="Voice guidelines" hint="How every caption should sound"><textarea data-testid="input-voice" disabled={!canEdit} rows={5} className={field} value={f.voiceGuidelines} onChange={(e) => patchForm({ voiceGuidelines: e.target.value })} /></Field>
              <Field label="Target audience"><textarea data-testid="input-audience" disabled={!canEdit} rows={3} className={field} value={f.targetAudience} onChange={(e) => patchForm({ targetAudience: e.target.value })} /></Field>
              <Field label="Default hashtags" hint="Space or comma separated"><input data-testid="input-hashtags" disabled={!canEdit} className={cn(field, "h-10 font-mono text-[12.5px]")} value={f.hashtags} onChange={(e) => patchForm({ hashtags: e.target.value })} placeholder="#dsa #placements" /></Field>
              <Field label="Default call to action" hint="Optional"><input data-testid="input-cta" disabled={!canEdit} className={cn(field, "h-10")} value={f.defaultCta} onChange={(e) => patchForm({ defaultCta: e.target.value })} /></Field>
              <Field label="Posting window (IST)" hint="24-hour">
                <div className="flex items-center gap-2">
                  <select data-testid="select-hour" disabled={!canEdit} className={cn(field, "h-10 w-24 font-mono")} value={f.hour} onChange={(e) => patchForm({ hour: Number(e.target.value) })}>
                    {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{pad2(i)}</option>)}
                  </select>
                  <span className="font-mono text-muted-foreground">:</span>
                  <select data-testid="select-minute" disabled={!canEdit} className={cn(field, "h-10 w-24 font-mono")} value={f.minute} onChange={(e) => patchForm({ minute: Number(e.target.value) })}>
                    {Array.from({ length: 60 }, (_, i) => <option key={i} value={i}>{pad2(i)}</option>)}
                  </select>
                  <span className="text-[12px] text-muted-foreground ml-1">Asia/Kolkata</span>
                </div>
              </Field>
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/70">
                {!canEdit ? <span className="text-[12px] text-muted-foreground mr-auto">Viewer role is read-only.</span>
                  : !valid && <span className="text-[12px] text-brand-red mr-auto">Name, voice and audience are required.</span>}
                <button data-testid="button-save-brand" disabled={!canEdit || !valid || update.isPending} className="mt-3 inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 disabled:opacity-50">
                  <Check className="h-4 w-4" /> {update.isPending ? "Saving…" : "Save profile"}
                </button>
              </div>
            </form>
          </Panel>

          <div className="space-y-5">
            <Panel title="Weekly format rotation" eyebrow={`${brandProfile.formatRotationPolicy.dailyItemTarget} item per day target`} testId="panel-rotation" bodyClassName="p-0">
              <ul className="divide-y divide-border/70">
                {DAYS.filter((d) => schedule[d]).concat(Object.keys(schedule).filter((d) => !DAYS.includes(d))).map((d) => (
                  <li key={d} className="flex items-center justify-between px-5 py-2.5" data-testid={`row-rotation-${d}`}>
                    <span className="text-[13px] capitalize">{d}</span>
                    <span className={cn("rounded-md px-2 py-0.5 text-[12px] font-medium", schedule[d] === "reel" ? "bg-brand-red/8 text-brand-red" : schedule[d] === "carousel" ? "bg-secondary text-foreground" : "bg-brand-green/8 text-brand-green")}>{formatLabel(schedule[d])}</span>
                  </li>
                ))}
                {Object.keys(schedule).length === 0 && <li className="p-5"><EmptyNote title="No rotation defined" /></li>}
              </ul>
            </Panel>
            <Panel title="Content pillars" eyebrow="Weighting" testId="panel-pillars">
              <ul className="space-y-3">
                {brandProfile.contentPillars.map((p) => {
                  const pct = Math.max(0, Math.min(p.weight <= 1 ? p.weight * 100 : p.weight, 100));
                  return (
                    <li key={p.key} className="group">
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="truncate">{p.label}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tnum text-muted-foreground">{Math.round(pct)}%</span>
                          {canEdit && brandProfile.contentPillars.length > 1 && (
                            <button
                              type="button"
                              disabled={savePillars.isPending}
                              title="Remove pillar"
                              onClick={() => {
                                const next = brandProfile.contentPillars.filter((item) => item.key !== p.key);
                                savePillars.mutate(next, {
                                  onSuccess: () => toast({ title: "Pillar removed", description: p.label }),
                                });
                              }}
                              className="rounded p-0.5 text-muted-foreground hover:text-brand-red hover:bg-brand-red/8 disabled:opacity-40"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-1.5 h-1 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-foreground origin-left" style={{ transform: `scaleX(${pct / 100})` }} /></div>
                    </li>
                  );
                })}
              </ul>
              {canEdit && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const label = newPillar.trim();
                    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
                    if (!label || !key) return;
                    if (brandProfile.contentPillars.some((p) => p.key === key)) {
                      toast({ title: "Pillar already exists", variant: "destructive" });
                      return;
                    }
                    const avgWeight = Number((1 / (brandProfile.contentPillars.length + 1)).toFixed(4));
                    savePillars.mutate([...brandProfile.contentPillars, { key, label, weight: avgWeight }], {
                      onSuccess: () => {
                        setNewPillar("");
                        toast({ title: "Pillar added", description: label });
                      },
                    });
                  }}
                  className="mt-4 pt-3 border-t border-border/70 flex gap-2"
                >
                  <input
                    data-testid="input-settings-new-pillar"
                    className={cn(field, "h-9 flex-1 text-[12.5px]")}
                    maxLength={80}
                    value={newPillar}
                    onChange={(e) => setNewPillar(e.target.value)}
                    placeholder="Add pillar (e.g. AI Tools)"
                  />
                  <button
                    type="submit"
                    disabled={!newPillar.trim() || savePillars.isPending}
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-foreground text-background text-[12px] font-medium hover:bg-foreground/90 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </form>
              )}
            </Panel>
          </div>
        </div>

        <InstagramSection />

        <YouTubeSection />

        <Panel title="Brand templates" eyebrow="Directory" testId="panel-templates">
          {templates.isLoading ? <div className="grid md:grid-cols-2 gap-3">{[0, 1].map((i) => <Bone key={i} className="h-20" />)}</div>
            : templates.isError ? <ErrorBlock message={apiErrorMessage(templates.error, "Could not load templates.")} onRetry={() => templates.refetch()} />
            : !templates.data?.length ? <EmptyNote title="No templates yet">Visual templates for reels, carousels and single images will be listed here once they are registered.</EmptyNote>
            : (
              <div className="overflow-x-auto -mx-5">
                <table className="w-full text-[13px]">
                  <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted-foreground">
                    <th className="font-normal px-5 pb-2.5">Template</th><th className="font-normal px-3 pb-2.5">Format</th><th className="font-normal px-3 pb-2.5">Key</th><th className="font-normal px-3 pb-2.5">Version</th><th className="font-normal px-5 pb-2.5">State</th>
                  </tr></thead>
                  <tbody>
                    {templates.data.map((t) => (
                      <tr key={t.id} data-testid={`row-template-${t.id}`} className="border-t border-border/70">
                        <td className="px-5 py-2.5 font-medium">{t.name}</td>
                        <td className="px-3 py-2.5">{formatLabel(t.format)}</td>
                        <td className="px-3 py-2.5 font-mono text-[12px] text-muted-foreground">{t.templateKey}</td>
                        <td className="px-3 py-2.5 font-mono text-[12px] tnum">v{t.version}</td>
                        <td className="px-5 py-2.5"><StatusPill status={t.isActive ? "active" : "inactive"} label={t.isActive ? "Active" : "Inactive"} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Panel>
      </div>
    </div>
  );
}
