import crypto from "node:crypto";
import http from "node:http";
import {
  normalizeReelAudioMode,
  resolveBinary,
  type ReelAudioMode,
} from "@workspace/media-renderer";
import { processRenderJobById } from "./index";

const PORT = Number(process.env["PORT"] || "8080");
const WORKER_SECRET = process.env["RENDER_WORKER_SECRET"]?.trim() || "";

let renderQueue: Promise<void> = Promise.resolve();

function enqueueRenderJob(jobId: string, audioMode: ReelAudioMode): void {
  renderQueue = renderQueue
    .then(() => processRenderJobById(jobId, audioMode))
    .then(() => undefined)
    .catch((err) => {
      console.error(`[media-rendering-server] Error processing job ${jobId}:`, err);
    });
}

function isAuthorized(authHeader: string | undefined): boolean {
  if (!WORKER_SECRET || !authHeader?.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  const expected = Buffer.from(WORKER_SECRET, "utf8");
  const actual = Buffer.from(token, "utf8");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    const ffmpegPath = resolveBinary("ffmpeg");
    sendJson(res, 200, {
      ok: true,
      ffmpegAvailable: ffmpegPath !== "ffmpeg",
      ffmpegPath,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (req.method === "POST" && req.url === "/render") {
    if (!isAuthorized(req.headers.authorization)) {
      sendJson(res, 401, { error: "Unauthorized" });
      return;
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      totalBytes += (chunk as Buffer).length;
      if (totalBytes > 65_536) {
        sendJson(res, 413, { error: "Payload too large" });
        return;
      }
      chunks.push(chunk as Buffer);
    }

    let jobId = "";
    let audioMode: ReelAudioMode = "voiceover_music";
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        jobId?: unknown;
        audioMode?: unknown;
      };
      if (typeof parsed.jobId === "string") {
        jobId = parsed.jobId.trim();
      }
      audioMode = normalizeReelAudioMode(parsed.audioMode);
    } catch {
      sendJson(res, 400, { error: "Invalid JSON body" });
      return;
    }

    if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
      sendJson(res, 400, { error: "Valid UUID jobId is required" });
      return;
    }

    // Acknowledge immediately and process sequentially in isolated worker process
    sendJson(res, 202, { accepted: true, jobId });

    enqueueRenderJob(jobId, audioMode);
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[media-rendering-server] Listening on 0.0.0.0:${PORT}`);
});
