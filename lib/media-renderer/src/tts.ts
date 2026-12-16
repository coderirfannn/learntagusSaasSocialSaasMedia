import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_VOICE_ID = "pNInz6obpgDQGcFmaJgB"; // Adam — clear narration
const DEFAULT_MODEL_ID = "eleven_multilingual_v2";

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

export interface ElevenLabsReelVoiceoverResult {
  voiceoverPath: string;
  sceneDurationsSec: number[];
  totalDurationSec: number;
  voiceId: string;
  modelId: string;
}

/**
 * Generates per-scene ElevenLabs voiceover clips, aligns each scene's duration
 * so spoken narration is never cut off, and concatenates them into a single
 * stereo WAV track ready to mux with the Reel video.
 * Returns null if ELEVENLABS_API_KEY is not configured or all clips fail.
 */
export async function generateReelVoiceover(params: {
  scenes: Array<{ narrationText: string; durationMs: number }>;
  outDir: string;
  ffmpegBin: string;
  ffprobeBin: string;
}): Promise<ElevenLabsReelVoiceoverResult | null> {
  const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
  if (!apiKey) return null;

  const voiceId =
    process.env["ELEVENLABS_VOICE_ID"]?.trim() || DEFAULT_VOICE_ID;
  const modelId =
    process.env["ELEVENLABS_MODEL_ID"]?.trim() || DEFAULT_MODEL_ID;

  const hasAnyNarration = params.scenes.some(
    (s) => s.narrationText.trim().length > 0,
  );
  if (!hasAnyNarration) return null;

  try {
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
          apiKey,
          voiceId,
          modelId,
          text,
          outPath: rawMp3,
        });
        const spokenDur = await probeAudioDurationSec(params.ffprobeBin, rawMp3);
        const finalDur = Math.max(baseDurSec, spokenDur + 0.35);
        sceneDurationsSec.push(finalDur);

        // Normalize to 44.1kHz stereo and pad to exact scene duration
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
    return {
      voiceoverPath,
      sceneDurationsSec,
      totalDurationSec,
      voiceId,
      modelId,
    };
  } catch (err) {
    console.warn(
      "[media-renderer] ElevenLabs TTS failed, falling back to synthesized audio:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}
