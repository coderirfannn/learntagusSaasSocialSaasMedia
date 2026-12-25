import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Resvg } from "@resvg/resvg-js";
import type {
  ContentFormat,
  ContentSceneInput,
  ContentSlideInput,
} from "@workspace/content-schemas";
import {
  renderReelCoverSvg,
  renderReelSceneSvg,
  renderSlideSvg,
} from "./svg-templates";
import { generateReelAudio, type ReelAudioMode } from "./tts";

const execFileAsync = promisify(execFile);

const binaryCache = new Map<string, string>();

export function resolveBinary(name: string): string {
  const cached = binaryCache.get(name);
  if (cached) return cached;

  const candidateDirs: string[] = [];
  if (process.env["PATH"]) {
    candidateDirs.push(...process.env["PATH"].split(path.delimiter).filter(Boolean));
  }
  candidateDirs.push(
    "/repl/tools/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/run/current-system/sw/bin",
    "/nix/var/nix/profiles/default/bin",
  );

  // Also check Nix store runtime path directories (used by Replit workflows/deployments)
  try {
    const nixEntries = fsSync.readdirSync("/nix/store");
    for (const entry of nixEntries) {
      if (
        entry.includes("replit-runtime-path") ||
        entry.includes("imagemagick") ||
        entry.includes("ffmpeg")
      ) {
        candidateDirs.push(path.join("/nix/store", entry, "bin"));
      }
    }
  } catch {
    // /nix/store not present on non-Nix hosts
  }

  for (const dir of candidateDirs) {
    const full = path.join(dir, name);
    try {
      fsSync.accessSync(full, fsSync.constants.X_OK);
      binaryCache.set(name, full);
      return full;
    } catch {
      // keep searching
    }
  }

  return name;
}

export interface RenderedArtifactFile {
  assetType: "reel_video" | "reel_cover" | "carousel_slide" | "single_image";
  role: "primary_video" | "cover_image" | "carousel_slide" | "single_image";
  sortOrder: number;
  fileName: string;
  filePath: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  durationMs: number | null;
  sha256Checksum: string;
  licenseMetadata: Record<string, unknown> | null;
}

export async function sha256File(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

let cachedFontFiles: string[] | null = null;

function resolveBundledFontFiles(): string[] {
  if (cachedFontFiles) return cachedFontFiles;
  const candidateDirs = [
    path.resolve(import.meta.dirname, "fonts"),
    path.resolve(import.meta.dirname, "../fonts"),
    path.resolve(import.meta.dirname, "../../artifacts/api-server/dist/fonts"),
    path.resolve(import.meta.dirname, "../../artifacts/api-server/fonts"),
    path.resolve(import.meta.dirname, "../../../artifacts/api-server/dist/fonts"),
    path.resolve(import.meta.dirname, "../../../artifacts/api-server/fonts"),
    path.resolve(process.cwd(), "artifacts/api-server/dist/fonts"),
    path.resolve(process.cwd(), "artifacts/api-server/fonts"),
    path.resolve(process.cwd(), "../artifacts/api-server/dist/fonts"),
    path.resolve(process.cwd(), "../artifacts/api-server/fonts"),
    path.resolve(process.cwd(), "dist/fonts"),
    path.resolve(process.cwd(), "fonts"),
  ];

  const found: string[] = [];
  for (const dir of candidateDirs) {
    try {
      const entries = fsSync.readdirSync(dir);
      for (const entry of entries) {
        if (entry.toLowerCase().endsWith(".ttf") || entry.toLowerCase().endsWith(".otf")) {
          found.push(path.join(dir, entry));
        }
      }
      if (found.length > 0) break;
    } catch {
      // keep searching
    }
  }

  cachedFontFiles = found;
  return found;
}

export async function rasterizeSvgToPng(
  svgContent: string,
  outputPngPath: string,
  width: number,
  _height: number,
): Promise<void> {
  const fontFiles = resolveBundledFontFiles();
  const resvg = new Resvg(svgContent, {
    fitTo: {
      mode: "width",
      value: width,
    },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: "DejaVu Sans",
      sansSerifFamily: "DejaVu Sans",
      monospaceFamily: "DejaVu Sans Mono",
    },
  });
  const rendered = resvg.render();
  const pngBuffer = rendered.asPng();
  if (!pngBuffer || pngBuffer.length <= 0) {
    throw new Error(`Rasterized PNG is empty: ${outputPngPath}`);
  }
  await fs.writeFile(outputPngPath, pngBuffer);
}

export async function probeVideoFile(filePath: string): Promise<{
  width: number;
  height: number;
  durationMs: number;
  fileSizeBytes: number;
}> {
  const [{ stdout }, stat] = await Promise.all([
    execFileAsync(resolveBinary("ffprobe"), [
      "-v",
      "quiet",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ]),
    fs.stat(filePath),
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
    }>;
  };
  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const durationSec = Number(parsed.format?.duration ?? 0);

  return {
    width: videoStream?.width ?? 1080,
    height: videoStream?.height ?? 1920,
    durationMs: Math.round(durationSec * 1000),
    fileSizeBytes: stat.size,
  };
}

export type ReelMotionMode = "subtle_zoom" | "dynamic_pan" | "none";

export function normalizeReelMotionMode(raw: unknown): ReelMotionMode {
  if (raw === "subtle_zoom" || raw === "dynamic_pan" || raw === "none") {
    return raw;
  }
  return "subtle_zoom";
}

export async function renderSlidesToPngs(params: {
  format: Extract<ContentFormat, "carousel" | "single_image">;
  slides: ContentSlideInput[];
  brandName: string;
  pillar: string;
  targetTakeaway?: string;
  outDir: string;
  fontFamily?: string;
  theme?: string;
  templateId?: string;
  logoUrl?: string | null;
  voiceId?: string;
}): Promise<RenderedArtifactFile[]> {
  const sorted = [...params.slides].sort((a, b) => a.slideIndex - b.slideIndex);
  if (sorted.length === 0) {
    throw new Error("Cannot render slides: no slides found in content version.");
  }

  const results: RenderedArtifactFile[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const slide = sorted[i]!;
    const fileName =
      params.format === "single_image"
        ? "single-post.png"
        : `slide-${String(i + 1).padStart(2, "0")}.png`;
    const filePath = path.join(params.outDir, fileName);

    const svg = renderSlideSvg({
      slide,
      totalSlides: sorted.length,
      brandName: params.brandName,
      pillar: params.pillar,
      targetTakeaway: params.targetTakeaway,
      fontFamily: params.fontFamily,
      theme: params.theme,
      templateId: params.templateId,
      logoUrl: params.logoUrl,
    });

    await rasterizeSvgToPng(svg, filePath, 1080, 1350);
    const [stat, checksum] = await Promise.all([
      fs.stat(filePath),
      sha256File(filePath),
    ]);

    results.push({
      assetType:
        params.format === "single_image" ? "single_image" : "carousel_slide",
      role: params.format === "single_image" ? "single_image" : "carousel_slide",
      sortOrder: i + 1,
      fileName,
      filePath,
      mimeType: "image/png",
      fileSizeBytes: stat.size,
      width: 1080,
      height: 1350,
      durationMs: null,
      sha256Checksum: checksum,
      licenseMetadata: {
        template:
          params.format === "single_image"
            ? "learntagus-card-v1"
            : "learntagus-clean-v1",
        origin: "generated_original",
      },
    });
  }

  return results;
}

export async function renderReelToMp4(params: {
  scenes: ContentSceneInput[];
  coverHeadline: string;
  learningObjective: string;
  brandName: string;
  pillar: string;
  outDir: string;
  audioMode?: ReelAudioMode;
  fontFamily?: string;
  motionMode?: ReelMotionMode;
  theme?: string;
  templateId?: string;
  logoUrl?: string | null;
  voiceId?: string;
}): Promise<RenderedArtifactFile[]> {
  const sorted = [...params.scenes].sort((a, b) => a.sceneIndex - b.sceneIndex);
  if (sorted.length === 0) {
    throw new Error("Cannot render Reel: no scenes found in content version.");
  }

  const ffmpegBin = resolveBinary("ffmpeg");
  const ffprobeBin = resolveBinary("ffprobe");

  // 1. Optional ElevenLabs audio (voiceover, background music, or both mixed)
  const audioResult = await generateReelAudio({
    mode: params.audioMode ?? "voiceover_music",
    scenes: sorted.map((s) => ({
      narrationText: s.narrationText,
      durationMs: s.durationMs,
    })),
    pillar: params.pillar,
    coverHeadline: params.coverHeadline,
    outDir: params.outDir,
    ffmpegBin,
    ffprobeBin,
    voiceId: params.voiceId,
  });

  const totalDurationMs = sorted.reduce((acc, s) => acc + s.durationMs, 0);
  const totalDurationSec = audioResult
    ? Math.max(5, audioResult.totalDurationSec)
    : Math.max(5, totalDurationMs / 1000);

  // 2. Render Cover PNG (1080x1920)
  const coverFileName = "reel-cover.png";
  const coverPath = path.join(params.outDir, coverFileName);
  const coverSvg = renderReelCoverSvg({
    coverHeadline: params.coverHeadline,
    learningObjective: params.learningObjective,
    brandName: params.brandName,
    pillar: params.pillar,
    durationSec: totalDurationSec,
    fontFamily: params.fontFamily,
    theme: params.theme,
    templateId: params.templateId,
    logoUrl: params.logoUrl,
  });
  await rasterizeSvgToPng(coverSvg, coverPath, 1080, 1920);
  const [coverStat, coverChecksum] = await Promise.all([
    fs.stat(coverPath),
    sha256File(coverPath),
  ]);

  // 3. Render each scene frame (1080x1920)
  const scenePaths: Array<{ filePath: string; durationSec: number }> = [];
  for (let i = 0; i < sorted.length; i++) {
    const scene = sorted[i]!;
    const sceneFile = path.join(
      params.outDir,
      `scene-${String(i + 1).padStart(2, "0")}.png`,
    );
    const svg = renderReelSceneSvg({
      scene,
      totalScenes: sorted.length,
      brandName: params.brandName,
      pillar: params.pillar,
      fontFamily: params.fontFamily,
      theme: params.theme,
      templateId: params.templateId,
      logoUrl: params.logoUrl,
    });
    await rasterizeSvgToPng(svg, sceneFile, 1080, 1920);
    scenePaths.push({
      filePath: sceneFile,
      durationSec:
        audioResult?.sceneDurationsSec[i] ??
        Math.max(1.5, scene.durationMs / 1000),
    });
  }

  // 4. Encode video scenes with optional Ken Burns motion, then mux audio
  const motionMode = normalizeReelMotionMode(params.motionMode);
  const videoFileName = "reel.mp4";
  const videoPath = path.join(params.outDir, videoFileName);

  const audioInputs = audioResult
    ? ["-i", audioResult.audioPath]
    : [
        "-f",
        "lavfi",
        "-i",
        `aevalsrc=0.022*sin(2*PI*220*t)+0.015*sin(2*PI*277.18*t)+0.012*sin(2*PI*329.63*t):s=44100:c=stereo:d=${totalDurationSec.toFixed(2)}`,
      ];

  if (motionMode === "none") {
    const concatLines: string[] = [];
    for (const sp of scenePaths) {
      concatLines.push(`file '${sp.filePath.replace(/'/g, "'\\''")}'`);
      concatLines.push(`duration ${sp.durationSec.toFixed(3)}`);
    }
    const lastScene = scenePaths[scenePaths.length - 1]!;
    concatLines.push(`file '${lastScene.filePath.replace(/'/g, "'\\''")}'`);
    const concatPath = path.join(params.outDir, "scenes.txt");
    await fs.writeFile(concatPath, concatLines.join("\n") + "\n", "utf8");

    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatPath,
        ...audioInputs,
        "-vf",
        "fps=15,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-tune",
        "stillimage",
        "-threads",
        "1",
        "-crf",
        "24",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-shortest",
        videoPath,
      ],
      { timeout: 120_000 },
    );
  } else {
    const fps = 15;
    const clipPaths: string[] = [];
    for (let i = 0; i < scenePaths.length; i++) {
      const sp = scenePaths[i]!;
      const frames = Math.max(24, Math.round(sp.durationSec * fps));
      const clipPath = path.join(params.outDir, `clip-${String(i + 1).padStart(2, "0")}.mp4`);
      const filter =
        motionMode === "dynamic_pan"
          ? `zoompan=z='1.06':x='if(eq(${i % 2},0),(iw-iw/zoom)*on/${frames},(iw-iw/zoom)*(1-on/${frames}))':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=${fps},format=yuv420p`
          : `zoompan=z='min(zoom+0.0009,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=${fps},format=yuv420p`;

      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          "-loop",
          "1",
          "-i",
          sp.filePath,
          "-vf",
          filter,
          "-t",
          sp.durationSec.toFixed(3),
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-threads",
          "1",
          "-crf",
          "24",
          "-an",
          clipPath,
        ],
        { timeout: 60_000 },
      );
      clipPaths.push(clipPath);
    }

    const clipConcatPath = path.join(params.outDir, "clips.txt");
    await fs.writeFile(
      clipConcatPath,
      clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n") + "\n",
      "utf8",
    );

    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        clipConcatPath,
        ...audioInputs,
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-shortest",
        videoPath,
      ],
      { timeout: 120_000 },
    );
  }

  const [probe, videoChecksum] = await Promise.all([
    probeVideoFile(videoPath),
    sha256File(videoPath),
  ]);

  return [
    {
      assetType: "reel_video",
      role: "primary_video",
      sortOrder: 1,
      fileName: videoFileName,
      filePath: videoPath,
      mimeType: "video/mp4",
      fileSizeBytes: probe.fileSizeBytes,
      width: probe.width,
      height: probe.height,
      durationMs: probe.durationMs,
      sha256Checksum: videoChecksum,
      licenseMetadata: {
        template: "learntagus-vertical-v1",
        audioOrigin: audioResult?.audioOrigin ?? "synthesized_original_sine_chord",
        ...(audioResult?.voiceId
          ? { voiceId: audioResult.voiceId, ttsModel: audioResult.ttsModel }
          : {}),
        license: "royalty_free_original",
      },
    },
    {
      assetType: "reel_cover",
      role: "cover_image",
      sortOrder: 1,
      fileName: coverFileName,
      filePath: coverPath,
      mimeType: "image/png",
      fileSizeBytes: coverStat.size,
      width: 1080,
      height: 1920,
      durationMs: null,
      sha256Checksum: coverChecksum,
      licenseMetadata: {
        template: "learntagus-vertical-v1",
        origin: "generated_original",
      },
    },
  ];
}
