import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_VOICE_ID = "1qEiC6qsybMkmnNdVMbK"; // Indian tech-mentor voice
const DEFAULT_MODEL_ID = "eleven_multilingual_v2";

export type ReelAudioMode = "voiceover" | "music" | "voiceover_music";

export function normalizeReelAudioMode(raw: unknown): ReelAudioMode {
  if (raw === "music" || raw === "voiceover" || raw === "voiceover_music") {
    return raw;
  }
  return "voiceover_music";
}

function buildMusicPrompt(pillar: string, headline: string): string {
  const p = pillar.toLowerCase();
  if (p.includes("dsa") || p.includes("algorithm")) {
    return "Minimal lo-fi chill coding beat, clean electronic pulse, subtle bass, focused tech study vibe, no vocals";
  }
  if (p.includes("web") || p.includes("programming")) {
    return "Modern sleek electronic tech beat, crisp synth groove, clean rhythmic percussion, no vocals";
  }
  if (p.includes("placement") || p.includes("career")) {
    return "Upbeat inspiring modern tech background groove, motivational electronic rhythm, no vocals";
  }
  if (p.includes("cs") || p.includes("fundamental")) {
    return "Calm focused ambient electronic study music, warm synth pads, gentle steady pulse, no vocals";
  }
  const topicHint = headline.trim().slice(0, 60);
  return `Modern clean tech educational background music, subtle electronic beat, inspiring mood${topicHint ? `, fitting ${topicHint}` : ""}, no vocals`;
}

async function probeAudioDurationSec(
  ffprobeBin: string,
  audioPath: string,
): Promise<number> {
  const { stdout } = await execFileAsync(ffprobeBin, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    audioPath,
  ]);
  const parsed = Number.parseFloat(stdout.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function synthesizeElevenLabsClip(params: {
  apiKey: string;
  voiceId: string;
  modelId: string;
  text: string;
  outPath: string;
}): Promise<void> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(params.voiceId)}?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": params.apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text: params.text,
      model_id: params.modelId,
      voice_settings: {
        stability: 0.5,
        similarity_boost: 0.75,
      },
    }),
    signal: AbortSignal.timeout(25_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `ElevenLabs TTS failed (${res.status}): ${errText.slice(0, 200)}`,
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error("ElevenLabs returned an empty audio buffer.");
  }
  await fs.writeFile(params.outPath, buf);
}

async function synthesizeElevenLabsMusic(params: {
  apiKey: string;
  pillar: string;
  headline: string;
  durationSec: number;
  outDir: string;
  ffmpegBin: string;
}): Promise<string> {
  const prompt = buildMusicPrompt(params.pillar, params.headline);
  const res = await fetch("https://api.elevenlabs.io/v1/sound-generation", {
    method: "POST",
    headers: {
      "xi-api-key": params.apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text: prompt,
      duration_seconds: 22,
      prompt_influence: 0.4,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `ElevenLabs music failed (${res.status}): ${errText.slice(0, 200)}`,
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error("ElevenLabs returned an empty music buffer.");
  }

  const rawMp3 = path.join(params.outDir, "music-raw.mp3");
  const musicWav = path.join(params.outDir, "music.wav");
  await fs.writeFile(rawMp3, buf);

  const fadeOutStart = Math.max(0.5, params.durationSec - 1.0);
  await execFileAsync(
    params.ffmpegBin,
    [
      "-y",
      "-stream_loop",
      "-1",
      "-i",
      rawMp3,
      "-t",
      params.durationSec.toFixed(3),
      "-af",
      `afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.0`,
      "-ar",
      "44100",
      "-ac",
      "2",
      musicWav,
    ],
    { timeout: 30_000 },
  );

  return musicWav;
}

async function buildVoiceoverTrack(params: {
  apiKey: string;
  voiceId: string;
  modelId: string;
  scenes: Array<{ narrationText: string; durationMs: number }>;
  outDir: string;
  ffmpegBin: string;
  ffprobeBin: string;
}): Promise<{
  voiceoverPath: string;
  sceneDurationsSec: number[];
  totalDurationSec: number;
} | null> {
  const hasAnyNarration = params.scenes.some(
    (s) => s.narrationText.trim().length > 0,
  );
  if (!hasAnyNarration) return null;

  const sceneDurationsSec: number[] = [];
  const paddedSegments: string[] = [];

  for (let i = 0; i < params.scenes.length; i++) {
    const scene = params.scenes[i]!;
    const baseDurSec = Math.max(1.5, scene.durationMs / 1000);
    const text = scene.narrationText.trim();
    const segPath = path.join(
      params.outDir,
      `voice-seg-${String(i + 1).padStart(2, "0")}.wav`,
    );

    if (text.length > 0) {
      const rawMp3 = path.join(
        params.outDir,
        `voice-raw-${String(i + 1).padStart(2, "0")}.mp3`,
      );
      await synthesizeElevenLabsClip({
        apiKey: params.apiKey,
        voiceId: params.voiceId,
        modelId: params.modelId,
        text,
        outPath: rawMp3,
      });
      const spokenDur = await probeAudioDurationSec(params.ffprobeBin, rawMp3);
      const finalDur = Math.max(baseDurSec, spokenDur + 0.35);
      sceneDurationsSec.push(finalDur);

      await execFileAsync(
        params.ffmpegBin,
        [
          "-y",
          "-i",
          rawMp3,
          "-af",
          `apad=whole_dur=${finalDur.toFixed(3)}`,
          "-t",
          finalDur.toFixed(3),
          "-ar",
          "44100",
          "-ac",
          "2",
          segPath,
        ],
        { timeout: 30_000 },
      );
    } else {
      sceneDurationsSec.push(baseDurSec);
      await execFileAsync(
        params.ffmpegBin,
        [
          "-y",
          "-f",
          "lavfi",
          "-i",
          `anullsrc=r=44100:cl=stereo:d=${baseDurSec.toFixed(3)}`,
          "-t",
          baseDurSec.toFixed(3),
          segPath,
        ],
        { timeout: 15_000 },
      );
    }

    paddedSegments.push(segPath);
  }

  const concatAudioList = path.join(params.outDir, "voice-concat.txt");
  await fs.writeFile(
    concatAudioList,
    paddedSegments
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join("\n") + "\n",
    "utf8",
  );

  const voiceoverPath = path.join(params.outDir, "voiceover.wav");
  await execFileAsync(
    params.ffmpegBin,
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatAudioList,
      "-c",
      "copy",
      voiceoverPath,
    ],
    { timeout: 30_000 },
  );

  const totalDurationSec = sceneDurationsSec.reduce((a, b) => a + b, 0);
  return { voiceoverPath, sceneDurationsSec, totalDurationSec };
}

export interface ElevenLabsReelAudioResult {
  audioPath: string;
  sceneDurationsSec: number[];
  totalDurationSec: number;
  audioOrigin:
    | "elevenlabs_tts"
    | "elevenlabs_music"
    | "elevenlabs_tts_and_music";
  voiceId?: string;
  ttsModel?: string;
}

/**
 * Generates Reel audio via ElevenLabs in one of three modes:
 * - "voiceover": spoken narration per scene
 * - "music": content-matched background music only
 * - "voiceover_music": spoken narration + soft background music mixed
 * Falls back to null (synthesized ambient chord) if ELEVENLABS_API_KEY is missing or fails.
 */
export async function generateReelAudio(params: {
  mode: ReelAudioMode;
  scenes: Array<{ narrationText: string; durationMs: number }>;
  pillar: string;
  coverHeadline: string;
  outDir: string;
  ffmpegBin: string;
  ffprobeBin: string;
  voiceId?: string;
}): Promise<ElevenLabsReelAudioResult | null> {
  const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
  if (!apiKey) return null;

  const voiceId =
    params.voiceId?.trim() ||
    process.env["ELEVENLABS_VOICE_ID"]?.trim() ||
    DEFAULT_VOICE_ID;
  const modelId =
    process.env["ELEVENLABS_MODEL_ID"]?.trim() || DEFAULT_MODEL_ID;

  const baseDurations = params.scenes.map((s) =>
    Math.max(1.5, s.durationMs / 1000),
  );
  const baseTotalSec = Math.max(
    5,
    baseDurations.reduce((a, b) => a + b, 0),
  );

  if (params.mode === "music") {
    try {
      const musicPath = await synthesizeElevenLabsMusic({
        apiKey,
        pillar: params.pillar,
        headline: params.coverHeadline,
        durationSec: baseTotalSec,
        outDir: params.outDir,
        ffmpegBin: params.ffmpegBin,
      });
      return {
        audioPath: musicPath,
        sceneDurationsSec: baseDurations,
        totalDurationSec: baseTotalSec,
        audioOrigin: "elevenlabs_music",
      };
    } catch (err) {
      console.warn(
        "[media-renderer] ElevenLabs music failed, falling back:",
        err instanceof Error ? err.message : String(err),
      );
      return null;
    }
  }

  let voice: Awaited<ReturnType<typeof buildVoiceoverTrack>> = null;
  try {
    voice = await buildVoiceoverTrack({
      apiKey,
      voiceId,
      modelId,
      scenes: params.scenes,
      outDir: params.outDir,
      ffmpegBin: params.ffmpegBin,
      ffprobeBin: params.ffprobeBin,
    });
  } catch (err) {
    console.warn(
      "[media-renderer] ElevenLabs TTS failed:",
      err instanceof Error ? err.message : String(err),
    );
  }

  if (params.mode === "voiceover") {
    if (!voice) return null;
    return {
      audioPath: voice.voiceoverPath,
      sceneDurationsSec: voice.sceneDurationsSec,
      totalDurationSec: voice.totalDurationSec,
      audioOrigin: "elevenlabs_tts",
      voiceId,
      ttsModel: modelId,
    };
  }

  // Mode: "voiceover_music"
  const targetDurations = voice?.sceneDurationsSec ?? baseDurations;
  const targetTotalSec = Math.max(
    5,
    targetDurations.reduce((a, b) => a + b, 0),
  );

  let musicPath: string | null = null;
  try {
    musicPath = await synthesizeElevenLabsMusic({
      apiKey,
      pillar: params.pillar,
      headline: params.coverHeadline,
      durationSec: targetTotalSec,
      outDir: params.outDir,
      ffmpegBin: params.ffmpegBin,
    });
  } catch (err) {
    console.warn(
      "[media-renderer] ElevenLabs music mix failed:",
      err instanceof Error ? err.message : String(err),
    );
  }

  if (voice && musicPath) {
    const mixedPath = path.join(params.outDir, "mixed-audio.wav");
    await execFileAsync(
      params.ffmpegBin,
      [
        "-y",
        "-i",
        voice.voiceoverPath,
        "-i",
        musicPath,
        "-filter_complex",
        "[0:a]volume=1.0[v];[1:a]volume=0.18[m];[v][m]amix=inputs=2:duration=first:dropout_transition=2[out]",
        "-map",
        "[out]",
        "-ar",
        "44100",
        "-ac",
        "2",
        mixedPath,
      ],
      { timeout: 30_000 },
    );
    return {
      audioPath: mixedPath,
      sceneDurationsSec: voice.sceneDurationsSec,
      totalDurationSec: targetTotalSec,
      audioOrigin: "elevenlabs_tts_and_music",
      voiceId,
      ttsModel: modelId,
    };
  }

  if (voice) {
    return {
      audioPath: voice.voiceoverPath,
      sceneDurationsSec: voice.sceneDurationsSec,
      totalDurationSec: voice.totalDurationSec,
      audioOrigin: "elevenlabs_tts",
      voiceId,
      ttsModel: modelId,
    };
  }

  if (musicPath) {
    return {
      audioPath: musicPath,
      sceneDurationsSec: baseDurations,
      totalDurationSec: baseTotalSec,
      audioOrigin: "elevenlabs_music",
    };
  }

  return null;
}
