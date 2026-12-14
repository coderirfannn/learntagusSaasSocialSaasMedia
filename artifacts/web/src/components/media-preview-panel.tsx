import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetContentPostAssets,
  getGetContentPostAssetsQueryKey,
  useTriggerContentRender,
  getGetContentPostQueryKey,
  getListContentPostsQueryKey,
  type ContentPostSummaryFormat,
} from "@workspace/api-client-react";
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
} from "lucide-react";

interface MediaPreviewPanelProps {
  postId: string;
  format: ContentPostSummaryFormat;
  versionNumber: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaPreviewPanel({
  postId,
  format,
  versionNumber,
}: MediaPreviewPanelProps) {
  const queryClient = useQueryClient();
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);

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

  const triggerRender = useTriggerContentRender({
    mutation: {
      onSuccess: () => {
        setRenderError(null);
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

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gray-100 text-[#101828]">
            {format === "reel" ? (
              <Film className="h-4 w-4" />
            ) : format === "carousel" ? (
              <Layers className="h-4 w-4" />
            ) : (
              <ImageIcon className="h-4 w-4" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#101828]">
              Rendered Media Preview (v{versionNumber})
            </h3>
            <p className="text-xs text-gray-500">
              Isolated FFmpeg &amp; template renderer · Private Supabase Storage signed URLs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {latestJob && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
                latestJob.status === "completed"
                  ? "bg-emerald-50 text-[#16A36A]"
                  : latestJob.status === "failed"
                    ? "bg-red-50 text-[#E5484D]"
                    : "bg-amber-50 text-amber-700"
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
            disabled={isWorking}
            onClick={() => triggerRender.mutate({ id: postId })}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#101828] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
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

      {(renderError || latestJob?.status === "failed") && (
        <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-[#E5484D]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Render failed</p>
            <p className="mt-0.5 text-red-700">
              {renderError || latestJob?.errorMessage || "Unknown rendering error."}
            </p>
          </div>
        </div>
      )}

      {isWorking && assets.length === 0 && (
        <div className="mt-4 flex flex-col items-center justify-center rounded-md border border-dashed border-gray-200 bg-gray-50/60 py-10 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#E5484D]" />
          <p className="mt-2.5 text-sm font-medium text-[#101828]">
            Rendering {format.replace("_", " ")} in isolated worker...
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Assets are being generated and uploaded to private Supabase Storage. This panel refreshes automatically.
          </p>
        </div>
      )}

      {!isWorking && assets.length === 0 && (
        <div className="mt-4 flex flex-col items-center justify-center rounded-md border border-dashed border-gray-200 bg-gray-50/40 py-8 text-center">
          <p className="text-sm font-medium text-[#101828]">
            No rendered media for v{versionNumber} yet
          </p>
          <p className="mt-1 max-w-md text-xs text-gray-500">
            Click Render to generate branded{" "}
            {format === "reel"
              ? "1080x1920 H.264 MP4 video and cover image"
              : "1080x1350 PNG slides"}{" "}
            for pre-approval preview.
          </p>
        </div>
      )}

      {/* Reel Video + Cover Preview */}
      {format === "reel" && videoAsset && (
        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,320px)_1fr]">
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-black">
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
              <div className="rounded-md border border-gray-100 bg-gray-50 p-3.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Reel Output Specifications
                </p>
                <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-gray-500">Resolution</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {videoAsset.width ?? 1080}x{videoAsset.height ?? 1920}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Duration</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {videoAsset.durationMs
                        ? `${(videoAsset.durationMs / 1000).toFixed(1)}s`
                        : "n/a"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">File Size</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {formatBytes(videoAsset.fileSizeBytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">SHA-256</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {videoAsset.sha256Checksum.slice(0, 12)}
                    </dd>
                  </div>
                </dl>
              </div>

              {coverAsset && (
                <div className="flex items-center gap-3 rounded-md border border-gray-200 p-2.5">
                  <img
                    src={coverAsset.signedUrl}
                    alt="Reel Cover"
                    className="h-20 w-12 rounded border border-gray-200 object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-medium text-[#101828]">Reel Cover PNG</p>
                    <p className="font-mono text-[11px] text-gray-500">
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

            <div className="flex items-center justify-between border-t border-gray-100 pt-3 text-xs text-gray-500">
              <span className="inline-flex items-center gap-1.5 text-[#16A36A]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Private storage · 1h signed URL
              </span>
              <a
                href={videoAsset.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#101828] hover:underline"
              >
                Open MP4 <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Carousel & Single-Image Preview */}
      {format !== "reel" && currentSlide && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col items-center gap-4 md:flex-row md:items-start">
            <div className="relative w-full max-w-[340px] overflow-hidden rounded-lg border border-gray-200 bg-gray-50 shadow-xs">
              <img
                key={currentSlide.signedUrl}
                src={currentSlide.signedUrl}
                alt={`Rendered slide ${safeSlideIdx + 1}`}
                className="aspect-[4/5] w-full object-contain"
              />
              {slideAssets.length > 1 && (
                <div className="flex items-center justify-between border-t border-gray-200 bg-white px-3 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((i) =>
                        i === 0 ? slideAssets.length - 1 : i - 1,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[#101828] hover:bg-gray-100"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <span className="font-mono text-[11px] text-gray-600">
                    Slide {safeSlideIdx + 1} / {slideAssets.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((i) => (i + 1) % slideAssets.length)
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[#101828] hover:bg-gray-100"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <div className="rounded-md border border-gray-100 bg-gray-50 p-3.5 text-xs">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Rendered Slide Metadata
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <dt className="text-gray-500">Dimensions</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {currentSlide.width ?? 1080}x{currentSlide.height ?? 1350}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Size</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {formatBytes(currentSlide.fileSizeBytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">SHA-256</dt>
                    <dd className="font-mono font-medium text-[#101828]">
                      {currentSlide.sha256Checksum.slice(0, 12)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Storage</dt>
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
                  <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wide text-gray-500">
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
                            : "border-gray-200 hover:border-gray-400"
                        }`}
                      >
                        <img
                          src={sl.signedUrl}
                          alt={`Slide ${idx + 1}`}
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
