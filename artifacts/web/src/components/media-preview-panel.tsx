import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  useGetContentPostAssets,
  useGetWorkspace,
  getGetWorkspaceQueryKey,
  getGetContentPostAssetsQueryKey,
  getGetContentPostQueryKey,
  getListContentPostsQueryKey,
  type ContentPostSummaryFormat,
  type ContentScene,
  type ContentSlide,
} from "@workspace/api-client-react";
import {
  RENDER_FONT_OPTIONS,
  RENDER_TEMPLATE_OPTIONS,
  RENDER_THEME_OPTIONS,
  renderReelCoverSvg,
  renderReelSceneSvg,
  renderSlideSvg,
} from "@templates";
import {
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Volume2,
  Square,
  BookmarkCheck,
  Shuffle,
} from "lucide-react";

interface PreviewData {
  title: string;
  pillar: string;
  cta?: string;
  slides?: ContentSlide[];
  scenes?: ContentScene[];
}

interface MediaPreviewPanelProps {
  postId: string;
  format: ContentPostSummaryFormat;
  versionNumber: number;
  hasUnsavedChanges?: boolean;
  previewData?: PreviewData;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type ReelAudioMode = "voiceover_music" | "voiceover" | "music";
type ReelMotionMode = "subtle_zoom" | "dynamic_pan" | "none";

export function MediaPreviewPanel({
  postId,
  format,
  versionNumber,
  hasUnsavedChanges = false,
  previewData,
}: MediaPreviewPanelProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const ws = useGetWorkspace({ query: { queryKey: getGetWorkspaceQueryKey() } });
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [audioMode, setAudioMode] = useState<ReelAudioMode>("voiceover_music");
  const [fontFamily, setFontFamily] = useState<string>("DejaVu Sans");
  const [motionMode, setMotionMode] = useState<ReelMotionMode>("subtle_zoom");
  const [theme, setTheme] = useState<string>("light_editorial");
  const [templateId, setTemplateId] = useState<string>("editorial_default");
  const [includeLogo, setIncludeLogo] = useState<boolean>(true);
  const [includeAiImages, setIncludeAiImages] = useState<boolean>(false);
  const [voiceId, setVoiceId] = useState<string>("1qEiC6qsybMkmnNdVMbK");
  const [customVoiceId, setCustomVoiceId] = useState<string>("");
  const [previewingVoice, setPreviewingVoice] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const defaultsAppliedRef = useRef<boolean>(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const sd = (ws.data?.brandProfile.visualTokens as { studioDefaults?: Record<string, string> } | undefined)?.studioDefaults;
    if (sd && !defaultsAppliedRef.current) {
      defaultsAppliedRef.current = true;
      if (sd.templateId) setTemplateId(sd.templateId);
      if (sd.theme) setTheme(sd.theme);
      if (sd.fontFamily) setFontFamily(sd.fontFamily);
      if (sd.motionMode === "subtle_zoom" || sd.motionMode === "dynamic_pan" || sd.motionMode === "none") {
        setMotionMode(sd.motionMode);
      }
      if (sd.audioMode === "voiceover_music" || sd.audioMode === "voiceover" || sd.audioMode === "music") {
        setAudioMode(sd.audioMode);
      }
      if (sd.voiceId) setVoiceId(sd.voiceId);
    }
  }, [ws.data]);

  const saveDefaults = useMutation({
    mutationFn: async () => {
      const effectiveVoice =
        voiceId === "__custom__" ? customVoiceId.trim() || "1qEiC6qsybMkmnNdVMbK" : voiceId;
      const res = await fetch("/api/workspace/brand-profile", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studioDefaults: {
            templateId,
            theme,
            fontFamily,
            motionMode,
            audioMode,
            voiceId: effectiveVoice,
          },
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to save defaults (${res.status})`);
      }
      return res.json();
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(getGetWorkspaceQueryKey(), (old: typeof ws.data) =>
        old ? { ...old, brandProfile: profile } : old,
      );
      toast({ title: "Studio defaults saved", description: "New posts will start with this style." });
    },
    onError: (err) => {
      toast({ title: "Could not save defaults", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    },
  });

  const voicesQuery = useQuery({
    queryKey: ["media-voices"],
    enabled: format === "reel",
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch("/api/media/voices", { credentials: "include" });
      if (!res.ok) return { voices: [] as Array<{ voiceId: string; name: string; accent?: string; gender?: string; previewUrl?: string | null }> };
      return (await res.json()) as {
        voices: Array<{ voiceId: string; name: string; accent?: string; gender?: string; previewUrl?: string | null }>;
      };
    },
  });
  const voiceOptions = voicesQuery.data?.voices?.length
    ? voicesQuery.data.voices
    : [{ voiceId: "1qEiC6qsybMkmnNdVMbK", name: "Indian Tech Mentor (Default)", accent: "indian", gender: "male", previewUrl: null }];

  const toggleVoicePreview = async () => {
    if (previewingVoice && audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      setPreviewingVoice(false);
      return;
    }
    const effectiveVoice =
      voiceId === "__custom__" ? customVoiceId.trim() : voiceId;
    if (!effectiveVoice) return;
    const matched = voiceOptions.find((v) => v.voiceId === effectiveVoice);
    const src = matched?.previewUrl || `/api/media/voices/${encodeURIComponent(effectiveVoice)}/preview`;
    try {
      setPreviewingVoice(true);
      const audio = new Audio(src);
      audioElRef.current = audio;
      audio.onended = () => setPreviewingVoice(false);
      audio.onerror = () => {
        setPreviewingVoice(false);
        toast({ title: "Voice preview unavailable", variant: "destructive" });
      };
      await audio.play();
    } catch {
      setPreviewingVoice(false);
    }
  };

  const assetsQuery = useGetContentPostAssets(postId, {
    query: {
      enabled: Boolean(postId),
      queryKey: getGetContentPostAssetsQueryKey(postId),
      refetchInterval: (query) => {
        const status = query.state.data?.latestJob?.status;
        return status === "queued" || status === "rendering" ? 2500 : false;
      },
    },
  });

  const triggerRender = useMutation({
    mutationFn: async ({
      id,
      mode,
      font,
      motion,
      renderTheme,
      template,
      withLogo,
      withAiImages,
      selectedVoiceId,
    }: {
      id: string;
      mode: ReelAudioMode;
      font: string;
      motion: ReelMotionMode;
      renderTheme: string;
      template: string;
      withLogo: boolean;
      withAiImages: boolean;
      selectedVoiceId?: string;
    }) => {
      const res = await fetch(`/api/content/posts/${encodeURIComponent(id)}/render`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioMode: mode,
          fontFamily: font,
          motionMode: motion,
          theme: renderTheme,
          templateId: template,
          includeLogo: withLogo,
          includeAiImages: withAiImages,
          ...(selectedVoiceId ? { voiceId: selectedVoiceId } : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Render failed (${res.status})`);
      }
      return res.json();
    },
    onSuccess: () => {
      setRenderError(null);
      setShowLivePreview(false);
      void queryClient.invalidateQueries({
        queryKey: getGetContentPostAssetsQueryKey(postId),
      });
      void queryClient.invalidateQueries({
        queryKey: getGetContentPostQueryKey(postId),
      });
      void queryClient.invalidateQueries({
        queryKey: getListContentPostsQueryKey(),
      });
    },
    onError: (err) => {
      setRenderError(
        err instanceof Error ? err.message : "Failed to queue render job.",
      );
    },
  });

  const data = assetsQuery.data;
  const latestJob = data?.latestJob;
  const assets = data?.assets ?? [];
  const isWorking =
    triggerRender.isPending ||
    latestJob?.status === "queued" ||
    latestJob?.status === "rendering";

  const videoAsset = assets.find((a) => a.role === "primary_video");
  const coverAsset = assets.find((a) => a.role === "cover_image");
  const slideAssets = assets.filter(
    (a) => a.role === "carousel_slide" || a.role === "single_image",
  );
  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slideAssets.length - 1));
  const currentSlide = slideAssets[safeSlideIdx];

  const brandName = ws.data?.brandProfile.brandName ?? "Learntagus";
  const savedLogoUrl =
    (ws.data?.brandProfile.visualTokens as { logoDataUrl?: string | null } | undefined)?.logoDataUrl ?? null;
  const activeLogoUrl = includeLogo ? savedLogoUrl : null;

  const liveSvgList = useMemo(() => {
    if (!previewData) return [];
    if (format === "reel") {
      const scenes = previewData.scenes ?? [];
      const totalSec = Math.max(5, scenes.reduce((acc, s) => acc + s.durationMs, 0) / 1000);
      const cover = renderReelCoverSvg({
        coverHeadline: previewData.title || "Reel Headline",
        learningObjective: scenes[0]?.narrationText || "Quick concept breakdown",
        brandName,
        pillar: previewData.pillar,
        durationSec: totalSec,
        fontFamily,
        theme,
        templateId,
        logoUrl: activeLogoUrl,
      });
      const sceneSvgs = scenes.map((s) =>
        renderReelSceneSvg({
          scene: {
            sceneIndex: s.sceneIndex,
            startMs: s.startMs,
            durationMs: s.durationMs,
            narrationText: s.narrationText,
            subtitleText: s.subtitleText,
            onScreenText: s.onScreenText ?? null,
            visualCue: s.visualCue ?? null,
          },
          totalScenes: scenes.length,
          brandName,
          pillar: previewData.pillar,
          fontFamily,
          theme,
          templateId,
          logoUrl: activeLogoUrl,
        }),
      );
      return [cover, ...sceneSvgs];
    }

    const slides = previewData.slides ?? [];
    return slides.map((sl) =>
      renderSlideSvg({
        slide: {
          slideIndex: sl.slideIndex,
          slideRole: sl.slideRole,
          headline: sl.headline,
          bodyText: sl.bodyText ?? null,
          codeSnippet: sl.codeSnippet ?? null,
          visualNotes: sl.visualNotes ?? null,
        },
        totalSlides: slides.length,
        brandName,
        pillar: previewData.pillar,
        targetTakeaway: previewData.cta,
        fontFamily,
        theme,
        templateId,
        logoUrl: activeLogoUrl,
      }),
    );
  }, [previewData, format, brandName, fontFamily, theme, templateId, activeLogoUrl]);

  const livePreviewActive = Boolean(!isWorking && previewData && liveSvgList.length > 0 && (showLivePreview || assets.length === 0));
  const safePreviewIdx = Math.min(previewIdx, Math.max(0, liveSvgList.length - 1));
  const currentLiveSvg = liveSvgList[safePreviewIdx] ?? null;

  return (
    <section className="rounded-lg border border-card-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-foreground">
            {format === "reel" ? (
              <Film className="h-4 w-4" />
            ) : format === "carousel" ? (
              <Layers className="h-4 w-4" />
            ) : (
              <ImageIcon className="h-4 w-4" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Rendered Media Preview (v{versionNumber})
            </h3>
            <p className="text-xs text-muted-foreground">
              Isolated FFmpeg &amp; template renderer · Private Supabase Storage signed URLs
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Layout template"
            disabled={isWorking}
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              if (previewData) setShowLivePreview(true);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground outline-none"
          >
            {RENDER_TEMPLATE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Render theme"
            disabled={isWorking}
            value={theme}
            onChange={(e) => {
              setTheme(e.target.value);
              if (previewData) setShowLivePreview(true);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground outline-none"
          >
            {RENDER_THEME_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Font family"
            disabled={isWorking}
            value={fontFamily}
            onChange={(e) => {
              setFontFamily(e.target.value);
              if (previewData) setShowLivePreview(true);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground outline-none"
          >
            {RENDER_FONT_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <label
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium select-none ${
              savedLogoUrl ? "cursor-pointer text-foreground hover:bg-muted" : "cursor-not-allowed text-muted-foreground opacity-60"
            }`}
            title={savedLogoUrl ? "Toggle brand logo in this post" : "Upload a logo in Brand & Settings first"}
          >
            <input
              type="checkbox"
              data-testid="checkbox-include-logo"
              disabled={isWorking || !savedLogoUrl}
              checked={Boolean(savedLogoUrl && includeLogo)}
              onChange={(e) => {
                setIncludeLogo(e.target.checked);
                if (previewData) setShowLivePreview(true);
              }}
              className="h-3.5 w-3.5 accent-foreground"
            />
            Logo
          </label>

          {format === "reel" && (
            <label
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground select-none hover:bg-muted"
              title="Generate content-matched AI visuals inside Reel scenes (crops bottom edge so zero watermark is visible)"
            >
              <input
                type="checkbox"
                data-testid="checkbox-include-ai-images"
                disabled={isWorking}
                checked={includeAiImages}
                onChange={(e) => setIncludeAiImages(e.target.checked)}
                className="h-3.5 w-3.5 accent-foreground"
              />
              AI Images
            </label>
          )}

          {previewData && assets.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLivePreview((v) => !v)}
              className="h-8 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted transition"
            >
              {showLivePreview ? "Show Rendered" : "Live Preview"}
            </button>
          )}

          {format === "reel" && (
            <>
              <select
                aria-label="Reel motion"
                disabled={isWorking}
                value={motionMode}
                onChange={(e) => setMotionMode(e.target.value as ReelMotionMode)}
                className="h-8 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground outline-none"
              >
                <option value="subtle_zoom">Motion: Subtle Zoom</option>
                <option value="dynamic_pan">Motion: Dynamic Pan</option>
                <option value="none">Motion: Static</option>
              </select>

              <div
                className="inline-flex rounded-md border border-border bg-muted p-0.5 text-[11px]"
                role="group"
                aria-label="Reel audio mode"
              >
                {(
                  [
                    ["voiceover_music", "Voice + Music"],
                    ["voiceover", "Voice Only"],
                    ["music", "Music Only"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={isWorking}
                    onClick={() => setAudioMode(mode)}
                    className={`rounded px-2 py-1 font-medium transition ${
                      audioMode === mode
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {audioMode !== "music" && (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Character voice"
                    data-testid="select-voice"
                    disabled={isWorking}
                    value={voiceId}
                    onChange={(e) => {
                      if (audioElRef.current) {
                        audioElRef.current.pause();
                        setPreviewingVoice(false);
                      }
                      setVoiceId(e.target.value);
                    }}
                    className="h-8 max-w-[200px] rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground outline-none"
                  >
                    {voiceOptions.map((v) => (
                      <option key={v.voiceId} value={v.voiceId}>
                        {v.name}
                      </option>
                    ))}
                    <option value="__custom__">Custom Voice ID...</option>
                  </select>
                  {voiceId === "__custom__" && (
                    <input
                      type="text"
                      data-testid="input-custom-voice-id"
                      disabled={isWorking}
                      value={customVoiceId}
                      onChange={(e) => setCustomVoiceId(e.target.value)}
                      placeholder="Paste Voice ID"
                      className="h-8 w-36 rounded-md border border-border bg-background px-2 font-mono text-[11px] text-foreground outline-none"
                    />
                  )}
                  <button
                    type="button"
                    data-testid="button-preview-voice"
                    disabled={voiceId === "__custom__" && !customVoiceId.trim()}
                    onClick={toggleVoicePreview}
                    title={previewingVoice ? "Stop voice preview" : "Preview voice"}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {previewingVoice ? <Square className="h-3 w-3 text-[#E5484D]" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {previewingVoice ? "Stop" : "Hear"}
                  </button>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            data-testid="button-shuffle-style"
            disabled={isWorking}
            onClick={() => {
              const pickOther = <T,>(arr: readonly T[], current: T): T => {
                const others = arr.filter((x) => x !== current);
                const pool = others.length ? others : arr;
                return pool[Math.floor(Math.random() * pool.length)]!;
              };
              const nextTpl = pickOther(RENDER_TEMPLATE_OPTIONS.map((t) => t.value), templateId);
              const nextTheme = pickOther(RENDER_THEME_OPTIONS.map((t) => t.value), theme);
              const nextFont = pickOther(RENDER_FONT_OPTIONS.map((f) => f.value), fontFamily);
              setTemplateId(nextTpl);
              setTheme(nextTheme);
              setFontFamily(nextFont);
              if (format === "reel") {
                setMotionMode(pickOther(["subtle_zoom", "dynamic_pan"] as const, motionMode === "none" ? "subtle_zoom" : motionMode));
                if (voiceOptions.length > 1) {
                  setVoiceId(pickOther(voiceOptions.map((v) => v.voiceId), voiceId));
                }
              }
              if (previewData) setShowLivePreview(true);
              toast({
                title: "Style rotated",
                description: `${nextTpl.replace(/_/g, " ")} · ${nextTheme.replace(/_/g, " ")} · ${nextFont}`,
              });
            }}
            title="Auto-rotate Template, Theme, Font, Motion & Voice so every Short looks unique (YPP safe)"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 transition"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Auto Style
          </button>

          <button
            type="button"
            data-testid="button-save-studio-defaults"
            disabled={saveDefaults.isPending}
            onClick={() => saveDefaults.mutate()}
            title="Save current Template, Theme, Font, Motion, Audio & Voice as workspace defaults"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 transition"
          >
            <BookmarkCheck className="h-3.5 w-3.5" />
            {saveDefaults.isPending ? "Saving..." : "Set Default"}
          </button>

          {latestJob && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
                latestJob.status === "completed"
                  ? "bg-emerald-500/10 text-[#16A36A]"
                  : latestJob.status === "failed"
                    ? "bg-red-500/10 text-[#E5484D]"
                    : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
              }`}
            >
              {latestJob.status === "completed" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : latestJob.status === "failed" ? (
                <AlertCircle className="h-3.5 w-3.5" />
              ) : (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {latestJob.status.toUpperCase()}
            </span>
          )}

          <button
            type="button"
            disabled={isWorking || hasUnsavedChanges}
            title={hasUnsavedChanges ? "Save your edits as a new version before rendering" : undefined}
            onClick={() =>
              triggerRender.mutate({
                id: postId,
                mode: audioMode,
                font: fontFamily,
                motion: motionMode,
                renderTheme: theme,
                template: templateId,
                withLogo: Boolean(savedLogoUrl && includeLogo),
                withAiImages: format === "reel" && includeAiImages,
                selectedVoiceId:
                  format === "reel" && audioMode !== "music"
                    ? voiceId === "__custom__"
                      ? customVoiceId.trim() || undefined
                      : voiceId
                    : undefined,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3.5 py-1.5 text-xs font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isWorking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Rendering...
              </>
            ) : assets.length > 0 ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Re-render Media
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Render {format === "reel" ? "Reel MP4" : format === "carousel" ? "Carousel PNGs" : "Post PNG"}
              </>
            )}
          </button>
        </div>
      </div>

      {hasUnsavedChanges && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Save your edits as a new version before rendering so the preview reflects your latest changes.</span>
        </div>
      )}

      {(renderError || latestJob?.status === "failed") && (
        <div className="mt-4 flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-[#E5484D]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Render failed</p>
            <p className="mt-0.5 text-red-600 dark:text-red-300">
              {renderError || latestJob?.errorMessage || "Unknown rendering error."}
            </p>
          </div>
        </div>
      )}

      {isWorking && assets.length === 0 && (
        <div className="mt-4 flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/40 py-10 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#E5484D]" />
          <p className="mt-2.5 text-sm font-medium text-foreground">
            Rendering {format.replace("_", " ")} in isolated worker...
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Assets are being generated and uploaded to private Supabase Storage. This panel refreshes automatically.
          </p>
        </div>
      )}

      {!isWorking && assets.length === 0 && !livePreviewActive && (
        <div className="mt-4 flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/30 py-8 text-center">
          <p className="text-sm font-medium text-foreground">
            No rendered media for v{versionNumber} yet
          </p>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Click Render to generate branded{" "}
            {format === "reel"
              ? "1080x1920 H.264 MP4 video and cover image"
              : "1080x1350 PNG slides"}{" "}
            for pre-approval preview.
          </p>
        </div>
      )}

      {livePreviewActive && currentLiveSvg && (
        <div className="mt-5 space-y-3" data-testid="live-template-preview">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Live Template Preview · {RENDER_TEMPLATE_OPTIONS.find((t) => t.value === templateId)?.label.replace("Template: ", "")} · {RENDER_THEME_OPTIONS.find((t) => t.value === theme)?.label.replace("Theme: ", "")}
            </span>
            {liveSvgList.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewIdx((i) => (i === 0 ? liveSvgList.length - 1 : i - 1))}
                  className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {format === "reel" && safePreviewIdx === 0
                    ? `Cover (${safePreviewIdx + 1}/${liveSvgList.length})`
                    : `${format === "reel" ? "Scene" : "Slide"} ${safePreviewIdx + 1} / ${liveSvgList.length}`}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewIdx((i) => (i + 1) % liveSvgList.length)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
          <div className="flex justify-center">
            <div
              className={`w-full overflow-hidden rounded-lg border border-border shadow-sm [&>svg]:h-auto [&>svg]:w-full ${
                format === "reel" ? "max-w-[300px]" : "max-w-[360px]"
              }`}
              dangerouslySetInnerHTML={{ __html: currentLiveSvg }}
            />
          </div>
        </div>
      )}

      {/* Reel Video + Cover Preview */}
      {!livePreviewActive && format === "reel" && videoAsset && (
        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,320px)_1fr]">
          <div className="overflow-hidden rounded-lg border border-border bg-black">
            <video
              key={videoAsset.signedUrl}
              src={videoAsset.signedUrl}
              poster={coverAsset?.signedUrl}
              controls
              playsInline
              className="aspect-[9/16] w-full object-contain"
            />
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="rounded-md border border-border bg-muted/40 p-3.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Reel Output Specifications
                </p>
                <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Resolution</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {videoAsset.width ?? 1080}x{videoAsset.height ?? 1920}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Duration</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {videoAsset.durationMs
                        ? `${(videoAsset.durationMs / 1000).toFixed(1)}s`
                        : "n/a"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">File Size</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {formatBytes(videoAsset.fileSizeBytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">SHA-256</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {videoAsset.sha256Checksum.slice(0, 12)}
                    </dd>
                  </div>
                </dl>
              </div>

              {coverAsset && (
                <div className="flex items-center gap-3 rounded-md border border-border p-2.5">
                  <img
                    src={coverAsset.signedUrl}
                    alt="Reel Cover"
                    className="h-20 w-12 rounded border border-border object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-medium text-foreground">Reel Cover PNG</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {coverAsset.width ?? 1080}x{coverAsset.height ?? 1920} ·{" "}
                      {formatBytes(coverAsset.fileSizeBytes)}
                    </p>
                    <a
                      href={coverAsset.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-medium text-[#E5484D] hover:underline"
                    >
                      Open cover <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 text-[#16A36A]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Private storage · 1h signed URL
              </span>
              <a
                href={videoAsset.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
              >
                Open MP4 <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Carousel & Single-Image Preview */}
      {!livePreviewActive && format !== "reel" && currentSlide && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col items-center gap-4 md:flex-row md:items-start">
            <div className="relative w-full max-w-[340px] overflow-hidden rounded-lg border border-border bg-muted/40 shadow-xs">
              <img
                key={currentSlide.signedUrl}
                src={currentSlide.signedUrl}
                alt={`Rendered slide ${safeSlideIdx + 1}`}
                decoding="async"
                className="aspect-[4/5] w-full object-contain"
              />
              {slideAssets.length > 1 && (
                <div className="flex items-center justify-between border-t border-border bg-card px-3 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((i) =>
                        i === 0 ? slideAssets.length - 1 : i - 1,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-foreground hover:bg-muted"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Slide {safeSlideIdx + 1} / {slideAssets.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((i) => (i + 1) % slideAssets.length)
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-foreground hover:bg-muted"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <div className="rounded-md border border-border bg-muted/40 p-3.5 text-xs">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Rendered Slide Metadata
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <dt className="text-muted-foreground">Dimensions</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {currentSlide.width ?? 1080}x{currentSlide.height ?? 1350}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Size</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {formatBytes(currentSlide.fileSizeBytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">SHA-256</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {currentSlide.sha256Checksum.slice(0, 12)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Storage</dt>
                    <dd className="font-medium text-[#16A36A]">Private Signed</dd>
                  </div>
                </dl>
                <a
                  href={currentSlide.signedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 font-medium text-[#E5484D] hover:underline"
                >
                  Open full-resolution PNG <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {slideAssets.length > 1 && (
                <div>
                  <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    All Slides ({slideAssets.length})
                  </p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {slideAssets.map((sl, idx) => (
                      <button
                        key={sl.id}
                        type="button"
                        onClick={() => setActiveSlideIdx(idx)}
                        className={`overflow-hidden rounded border transition ${
                          idx === safeSlideIdx
                            ? "border-[#E5484D] ring-2 ring-[#E5484D]/20"
                            : "border-border hover:border-muted-foreground"
                        }`}
                      >
                        <img
                          src={sl.signedUrl}
                          alt={`Slide ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[4/5] w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
