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
  normalizeRenderTemplate,
  renderKineticStoryFrameSvg,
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
  includeAiImages?: boolean;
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

function formatAssTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const cs = Math.round((clamped - Math.floor(clamped)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

function buildAnimatedAssSubtitles(params: {
  scenes: ContentSceneInput[];
  durationsSec: number[];
  fontName: string;
}): string {
  const safeFont = params.fontName.replace(/[,:]/g, "").trim() || "DejaVu Sans";
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Kara,${safeFont},44,&H0000D4FF,&H00FFFFFF,&H00101828,&HC0101828,-1,0,0,0,100,100,0,0,3,14,0,2,84,132,390,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  let cursorSec = 0;

  for (let i = 0; i < params.scenes.length; i++) {
    const sc = params.scenes[i]!;
    const dur = Math.max(1.2, params.durationsSec[i] ?? sc.durationMs / 1000);
    const rawText = (sc.subtitleText || sc.narrationText || "").replace(/\s+/g, " ").trim();
    const words = rawText.split(" ").filter(Boolean);

    if (words.length > 0) {
      const chunkSize = 5;
      const chunks: string[][] = [];
      for (let w = 0; w < words.length; w += chunkSize) {
        chunks.push(words.slice(w, w + chunkSize));
      }

      const chunkDur = dur / chunks.length;
      for (let c = 0; c < chunks.length; c++) {
        const chunkWords = chunks[c]!;
        const start = cursorSec + c * chunkDur;
        const end = cursorSec + (c + 1) * chunkDur;
        const csPerWord = Math.max(10, Math.round((chunkDur * 100) / chunkWords.length));
        const karaText = chunkWords
          .map((w) => `{\\k${csPerWord}}${w.replace(/[{}]/g, "")}`)
          .join(" ");
        events.push(
          `Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Kara,,0,0,0,,${karaText}`,
        );
      }
    }

    // Keep sequential clip duration (no xfade overlap) when using per-clip fade transitions
    cursorSec += dur;
  }

  return header + events.join("\n") + "\n";
}

function sanitizeAiSvgGroup(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  // Unwrap outer <svg> if model included it
  const innerMatch = cleaned.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
  if (innerMatch) cleaned = `<g>${innerMatch[1]}</g>`;
  if (!cleaned.startsWith("<g")) cleaned = `<g>${cleaned}</g>`;
  // Strip any unsafe tags/attributes
  cleaned = cleaned
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*')/gi, "");
  return cleaned.length > 20 ? cleaned : null;
}

async function generateContentSceneSvgs(params: {
  coverHeadline: string;
  pillar: string;
  scenes: ContentSceneInput[];
}): Promise<{
  svgs: Map<number, string>;
  aiUsage?: { model: string; inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  const svgs = new Map<number, string>();
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey || params.scenes.length === 0) return { svgs };

  const sceneSummary = params.scenes
    .map(
      (s) =>
        `Scene ${s.sceneIndex}: onScreen="${s.onScreenText || ""}", narration="${s.narrationText.slice(0, 140)}"`,
    )
    .join("\n");

  const prompt = `Create custom, clean technical SVG visual diagrams (868x320 coordinate space) for each scene of this educational Reel:
Topic: "${params.coverHeadline}" (${params.pillar})
${sceneSummary}

Return a STRICT JSON array of objects: [{"sceneIndex": 1, "svg": "<g>...</g>"}, ...]
Rules for every "svg":
- Must be a single <g>...</g> fitting cleanly inside 0 0 868 320 (leave 28px padding inside).
- Draw real visual concepts matching that scene (boxes, arrows, stack frames, tree/graph nodes, comparison bars, memory blocks, flowcharts, icons).
- Use dark-slate card palette: shapes in #1E293B/#334155, highlights in #38BDF8 (cyan), #10B981 (green), #E5484D (red), #F59E0B (amber), and crisp text in #F8FAFC using font-family="DejaVu Sans" or "DejaVu Sans Mono".
- Keep labels short (1-3 words) so nothing overflows.
- Use ONLY <g>, <rect>, <circle>, <line>, <path>, <polygon>, <text>. No <script>, no <image>, no markdown.`;

  const models = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      const parsed = JSON.parse(rawText) as Array<{ sceneIndex?: number; svg?: string }>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item.sceneIndex === "number") {
            const safeSvg = sanitizeAiSvgGroup(item.svg);
            if (safeSvg) svgs.set(item.sceneIndex, safeSvg);
          }
        }
        if (svgs.size > 0) {
          const um = json.usageMetadata;
          return {
            svgs,
            aiUsage: um
              ? {
                  model,
                  inputTokens: um.promptTokenCount ?? 0,
                  outputTokens: um.candidatesTokenCount ?? 0,
                  totalTokens:
                    um.totalTokenCount ??
                    (um.promptTokenCount ?? 0) + (um.candidatesTokenCount ?? 0),
                }
              : { model, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          };
        }
      }
    } catch {
      // try next model
    }
  }
  return { svgs };
}

function buildKineticSfxWav(params: {
  scenes: ContentSceneInput[];
  sceneDurationsSec: number[];
  totalDurationSec: number;
}): Buffer {
  const sampleRate = 44100;
  const numChannels = 2;
  const totalSamples = Math.max(
    sampleRate,
    Math.ceil(params.totalDurationSec * sampleRate),
  );
  const floatBuf = new Float32Array(totalSamples * numChannels);

  const addPop = (atSec: number, gain = 0.22) => {
    const start = Math.floor(atSec * sampleRate);
    const len = Math.floor(0.06 * sampleRate);
    for (let j = 0; j < len && start + j < totalSamples; j++) {
      const p = j / len;
      const env = Math.sin(Math.PI * p) * Math.exp(-3.5 * p);
      const freq = 240 + 420 * p;
      const s = Math.sin(2 * Math.PI * freq * (j / sampleRate)) * env * gain;
      const idx = (start + j) * 2;
      floatBuf[idx] = (floatBuf[idx] ?? 0) + s;
      floatBuf[idx + 1] = (floatBuf[idx + 1] ?? 0) + s;
    }
  };

  const addSlam = (atSec: number, gain = 0.36) => {
    const start = Math.floor(atSec * sampleRate);
    const len = Math.floor(0.16 * sampleRate);
    for (let j = 0; j < len && start + j < totalSamples; j++) {
      const p = j / len;
      const env = Math.exp(-7 * p);
      const freq = 150 - 102 * Math.pow(p, 0.5);
      const s = Math.sin(2 * Math.PI * freq * (j / sampleRate)) * env * gain;
      const idx = (start + j) * 2;
      floatBuf[idx] = (floatBuf[idx] ?? 0) + s;
      floatBuf[idx + 1] = (floatBuf[idx + 1] ?? 0) + s;
    }
  };

  const addWhoosh = (atSec: number, gain = 0.16) => {
    const start = Math.floor(atSec * sampleRate);
    const len = Math.floor(0.22 * sampleRate);
    let lp = 0;
    for (let j = 0; j < len && start + j < totalSamples; j++) {
      const p = j / len;
      const env = Math.sin(Math.PI * p);
      const white = Math.sin(j * 12.9898) * 43758.5453;
      const noise = (white - Math.floor(white)) * 2 - 1;
      lp = lp * 0.84 + noise * 0.16;
      const sweep = Math.sin(2 * Math.PI * (140 + 180 * p) * (j / sampleRate)) * 0.25;
      const s = (lp + sweep) * env * gain;
      const idx = (start + j) * 2;
      floatBuf[idx] = (floatBuf[idx] ?? 0) + s;
      floatBuf[idx + 1] = (floatBuf[idx + 1] ?? 0) + s;
    }
  };

  let cursor = 0;
  for (let i = 0; i < params.scenes.length; i++) {
    const sc = params.scenes[i]!;
    const dur = params.sceneDurationsSec[i] ?? 2.5;
    const isHook = sc.sceneIndex === 1;
    const isLast = i === params.scenes.length - 1;

    if (isHook) {
      addPop(cursor + 0.12);
      addPop(cursor + 0.52);
      addSlam(cursor + 1.05);
    } else if (isLast && params.scenes.length > 1) {
      addPop(cursor + 0.12);
      addSlam(cursor + 0.48);
      addPop(cursor + 0.82, 0.26);
    } else if (sc.sceneIndex % 3 === 2) {
      addPop(cursor + 0.14);
      addPop(cursor + 0.48);
      addPop(cursor + 0.82);
      addSlam(cursor + 1.22, 0.24);
    } else if (sc.sceneIndex % 3 === 0) {
      addPop(cursor + 0.14);
      addPop(cursor + 0.42);
      addPop(cursor + 1.15, 0.24);
    } else {
      addPop(cursor + 0.12);
      addPop(cursor + 0.32);
      addPop(cursor + 0.52);
      addPop(cursor + 0.72);
      addSlam(cursor + 0.96, 0.22);
    }

    if (!isLast && dur > 0.5) {
      addWhoosh(cursor + dur - 0.26);
    }
    cursor += dur;
  }

  const dataBytes = totalSamples * numChannels * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(numChannels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * numChannels * 2, 28);
  wav.writeUInt16LE(numChannels * 2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < floatBuf.length; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, floatBuf[i] ?? 0));
    wav.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return wav;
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
  includeAiImages?: boolean;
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

  // 2. Generate custom on-topic 4K vector SVG diagrams per scene via Gemini when opted-in
  const svgGen = params.includeAiImages
    ? await generateContentSceneSvgs({
        coverHeadline: params.coverHeadline,
        pillar: params.pillar,
        scenes: sorted,
      })
    : { svgs: new Map<number, string>(), aiUsage: undefined };
  const sceneSvgMap = svgGen.svgs;

  // 3. Render Cover PNG (1080x1920)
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
    coverImageDataUrl: null,
  });
  await rasterizeSvgToPng(coverSvg, coverPath, 1080, 1920);
  const [coverStat, coverChecksum] = await Promise.all([
    fs.stat(coverPath),
    sha256File(coverPath),
  ]);

  const resolvedTemplate = normalizeRenderTemplate(params.templateId);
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

  if (resolvedTemplate === "kinetic_story_cards") {
    const kineticFps = 10;
    const sceneDurationsSec = sorted.map(
      (s, i) =>
        audioResult?.sceneDurationsSec[i] ??
        Math.max(1.8, s.durationMs / 1000),
    );
    const totalKineticSec = sceneDurationsSec.reduce((a, b) => a + b, 0);
    let elapsedSec = 0;
    let frameIdx = 0;

    for (let i = 0; i < sorted.length; i++) {
      const scene = sorted[i]!;
      const sceneDur = sceneDurationsSec[i]!;
      const frameCount = Math.max(10, Math.round(sceneDur * kineticFps));
      const isLastScene = i === sorted.length - 1;
      let cachedHoldKey = "";
      let cachedHoldPath = "";

      for (let f = 0; f < frameCount; f++) {
        frameIdx += 1;
        const localTimeSec = (f / frameCount) * sceneDur;
        const remainingTotalSec = Math.max(
          0,
          totalKineticSec - (elapsedSec + localTimeSec),
        );
        const framePath = path.join(
          params.outDir,
          `kframe-${String(frameIdx).padStart(5, "0")}.png`,
        );

        const isHoldPhase =
          localTimeSec > 1.70 &&
          (isLastScene || localTimeSec < sceneDur - 0.30);
        const holdKey = `${i}:${Math.ceil(remainingTotalSec)}`;

        if (isHoldPhase && holdKey === cachedHoldKey && cachedHoldPath) {
          await fs.copyFile(cachedHoldPath, framePath);
          continue;
        }

        const svg = renderKineticStoryFrameSvg({
          scene,
          totalScenes: sorted.length,
          brandName: params.brandName,
          pillar: params.pillar,
          fontFamily: params.fontFamily,
          theme: params.theme,
          logoUrl: params.logoUrl,
          hideStaticSubtitle: true,
          sceneImageDataUrl: sceneSvgMap.get(scene.sceneIndex) ?? null,
          localTimeSec,
          sceneDurationSec: sceneDur,
          remainingTotalSec,
          isLastScene,
        });
        await rasterizeSvgToPng(svg, framePath, 1080, 1920);
        if (isHoldPhase) {
          cachedHoldKey = holdKey;
          cachedHoldPath = framePath;
        }
      }

      elapsedSec += sceneDur;
    }

    const sfxPath = path.join(params.outDir, "kinetic-sfx.wav");
    const sfxBuf = buildKineticSfxWav({
      scenes: sorted,
      sceneDurationsSec,
      totalDurationSec: totalKineticSec,
    });
    await fs.writeFile(sfxPath, sfxBuf);

    const mixedWithSfxPath = path.join(params.outDir, "kinetic-final-audio.wav");
    let finalAudioInputs = audioInputs;
    try {
      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          ...audioInputs,
          "-i",
          sfxPath,
          "-filter_complex",
          "[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];[a0][a1]amix=inputs=2:duration=first:dropout_transition=0,volume=1.8[aout]",
          "-map",
          "[aout]",
          "-ar",
          "44100",
          "-ac",
          "2",
          mixedWithSfxPath,
        ],
        { timeout: 30_000 },
      );
      finalAudioInputs = ["-i", mixedWithSfxPath];
    } catch {
      finalAudioInputs = audioInputs;
    }

    const assPath = path.join(params.outDir, "captions.ass");
    const assContent = buildAnimatedAssSubtitles({
      scenes: sorted,
      durationsSec: sceneDurationsSec,
      fontName: params.fontFamily || "DejaVu Sans",
    });
    await fs.writeFile(assPath, assContent, "utf8");
    const escapedAssPath = assPath
      .replace(/\\/g, "/")
      .replace(/:/g, "\\:")
      .replace(/'/g, "\\'");
    const bundledFonts = resolveBundledFontFiles();
    const fontsDirArg = bundledFonts.length
      ? `:fontsdir='${path.dirname(bundledFonts[0]!).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")}'`
      : "";
    const assFilter = `ass='${escapedAssPath}'${fontsDirArg}`;

    const framePattern = path.join(params.outDir, "kframe-%05d.png");
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-framerate",
        String(kineticFps),
        "-i",
        framePattern,
        ...finalAudioInputs,
        "-vf",
        `${assFilter},fps=24,format=yuv420p`,
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-threads",
        "1",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-shortest",
        videoPath,
      ],
      { timeout: 180_000 },
    );
  } else {
  // 4. Render each scene frame (1080x1920)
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
      hideStaticSubtitle: true,
      sceneImageDataUrl: sceneSvgMap.get(scene.sceneIndex) ?? null,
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
      const fadeOutStart = Math.max(0.4, sp.durationSec - 0.22).toFixed(3);
      const motionFilter =
        motionMode === "dynamic_pan"
          ? `zoompan=z='1.06':x='if(eq(${i % 2},0),(iw-iw/zoom)*on/${frames},(iw-iw/zoom)*(1-on/${frames}))':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=${fps}`
          : `zoompan=z='min(zoom+0.0009,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=${fps}`;
      const filter = `${motionFilter},fade=t=in:st=0:d=0.22,fade=t=out:st=${fadeOutStart}:d=0.22,format=yuv420p`;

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

    const assPath = path.join(params.outDir, "captions.ass");
    const assContent = buildAnimatedAssSubtitles({
      scenes: sorted,
      durationsSec: scenePaths.map((sp) => sp.durationSec),
      fontName: params.fontFamily || "DejaVu Sans",
    });
    await fs.writeFile(assPath, assContent, "utf8");
    const escapedAssPath = assPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const bundledFonts = resolveBundledFontFiles();
    const fontsDirArg = bundledFonts.length
      ? `:fontsdir='${path.dirname(bundledFonts[0]!).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")}'`
      : "";
    const assFilter = `ass='${escapedAssPath}'${fontsDirArg}`;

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
        "-vf",
        `${assFilter},format=yuv420p`,
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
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
  }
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
          ? {
              voiceId: audioResult.voiceId,
              ttsModel: audioResult.ttsModel,
              ttsCharactersUsed: sorted.reduce((acc, s) => acc + s.narrationText.trim().length, 0),
            }
          : {}),
        ...(svgGen.aiUsage ? { diagramAiUsage: svgGen.aiUsage } : {}),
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
