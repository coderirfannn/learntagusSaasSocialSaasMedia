import { spawn } from "node:child_process";
import path from "node:path";
import { Router, type IRouter } from "express";
import { and, asc, desc, eq } from "drizzle-orm";
import {
  db,
  contentPostsTable,
  mediaAssetsTable,
  contentAssetLinksTable,
  renderJobsTable,
  type RenderJob,
} from "@workspace/db";
import {
  createSignedAssetUrls,
  invalidateSignedAssetUrlsForPrefix,
} from "@workspace/media-renderer/storage";
import { requireAuth, requireRole } from "../middlewares/auth";
import { executeRenderJob } from "../lib/render-service";

const router: IRouter = Router();

interface VoiceOptionDto {
  voiceId: string;
  name: string;
  accent?: string;
  gender?: string;
  previewUrl?: string | null;
}

const FALLBACK_VOICES: VoiceOptionDto[] = [
  { voiceId: "1qEiC6qsybMkmnNdVMbK", name: "Indian Tech Mentor (Default)", accent: "indian", gender: "male" },
  { voiceId: "pNInz6obpgDQGcFmaJgB", name: "Adam - Dominant, Firm", accent: "american", gender: "male" },
  { voiceId: "TX3LPaxmHKxFdv7VOQHJ", name: "Liam - Social Media Creator", accent: "american", gender: "male" },
  { voiceId: "Xb7hH8MSUJpSbSDYk0k2", name: "Alice - Engaging Educator", accent: "british", gender: "female" },
  { voiceId: "EXAVITQu4vr4xnSDxMaL", name: "Sarah - Reassuring, Confident", accent: "american", gender: "female" },
  { voiceId: "JBFqnCBsd6RMkjVDRZzb", name: "George - Warm Storyteller", accent: "british", gender: "male" },
];

let cachedVoices: { items: VoiceOptionDto[]; expiresAt: number } | null = null;
const voiceSampleCache = new Map<string, { buf: Buffer; expiresAt: number }>();

router.get("/media/voices", requireAuth, async (_req, res) => {
  if (cachedVoices && Date.now() < cachedVoices.expiresAt) {
    res.json({ voices: cachedVoices.items });
    return;
  }

  const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
  if (!apiKey) {
    res.json({ voices: FALLBACK_VOICES });
    return;
  }

  try {
    const r = await fetch("https://api.elevenlabs.io/v1/voices", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) {
      res.json({ voices: FALLBACK_VOICES });
      return;
    }
    const data = (await r.json()) as {
      voices?: Array<{
        voice_id: string;
        name: string;
        preview_url?: string | null;
        labels?: { accent?: string; gender?: string };
      }>;
    };
    const apiVoices: VoiceOptionDto[] = (data.voices ?? []).map((v) => ({
      voiceId: v.voice_id,
      name: v.name,
      accent: v.labels?.accent,
      gender: v.labels?.gender,
      previewUrl: v.preview_url ?? null,
    }));

    const hasIndianDefault = apiVoices.some((v) => v.voiceId === "1qEiC6qsybMkmnNdVMbK");
    const items = hasIndianDefault
      ? apiVoices
      : [FALLBACK_VOICES[0]!, ...apiVoices];

    cachedVoices = { items, expiresAt: Date.now() + 5 * 60_000 };
    res.json({ voices: items });
  } catch {
    res.json({ voices: FALLBACK_VOICES });
  }
});

router.get("/media/voices/:voiceId/preview", requireAuth, async (req, res) => {
  const voiceId = String(req.params["voiceId"] ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(voiceId)) {
    res.status(400).json({ error: "Invalid voiceId", code: "VALIDATION_ERROR" });
    return;
  }

  const cached = voiceSampleCache.get(voiceId);
  if (cached && Date.now() < cached.expiresAt) {
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(cached.buf);
    return;
  }

  const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
  if (!apiKey) {
    res.status(503).json({ error: "ElevenLabs API key not configured.", code: "NOT_CONFIGURED" });
    return;
  }

  try {
    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: "Namaste! Here is how your Reel voiceover will sound.",
          model_id: "eleven_multilingual_v2",
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!r.ok) {
      res.status(r.status).json({ error: "Could not generate voice preview.", code: "TTS_ERROR" });
      return;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (voiceSampleCache.size >= 30) {
      const firstKey = voiceSampleCache.keys().next().value;
      if (firstKey) voiceSampleCache.delete(firstKey);
    }
    voiceSampleCache.set(voiceId, { buf, expiresAt: Date.now() + 60 * 60_000 });
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(buf);
  } catch {
    res.status(502).json({ error: "Voice preview timed out.", code: "TTS_TIMEOUT" });
  }
});

function serializeRenderJob(job: RenderJob) {
  return {
    id: job.id,
    workspaceId: job.workspaceId,
    contentPostId: job.contentPostId,
    contentVersionId: job.contentVersionId,
    format: job.format,
    status: job.status,
    assetsProduced: job.assetsProduced,
    errorMessage: job.errorMessage ?? null,
    startedAt: job.startedAt ? job.startedAt.toISOString() : null,
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    createdAt: job.createdAt.toISOString(),
  };
}

function spawnIsolatedRenderWorker(jobId: string): void {
  // Resolve workspace root reliably whether started from root or artifacts/api-server
  const cwd = process.cwd();
  const workspaceRoot = cwd.endsWith("artifacts/api-server")
    ? path.resolve(cwd, "../..")
    : cwd;
  const workerScript = path.join(
    workspaceRoot,
    "workers/media-rendering/src/index.ts",
  );

  const child = spawn(
    "pnpm",
    [
      "--filter",
      "@workspace/scripts",
      "exec",
      "tsx",
      workerScript,
      "--job-id",
      jobId,
    ],
    {
      cwd: workspaceRoot,
      detached: true,
      stdio: "ignore",
      env: process.env,
    },
  );
  child.unref();
}

router.post(
  "/content/posts/:id/render",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const postId = String(req.params["id"] ?? "");

      const bodyObj = (req.body ?? {}) as {
        audioMode?: unknown;
        fontFamily?: unknown;
        motionMode?: unknown;
        theme?: unknown;
        templateId?: unknown;
        includeLogo?: unknown;
        includeAiImages?: unknown;
        voiceId?: unknown;
      };
      const rawAudioMode = bodyObj.audioMode ?? req.query["audioMode"];
      const audioMode =
        rawAudioMode === "music" ||
        rawAudioMode === "voiceover" ||
        rawAudioMode === "voiceover_music"
          ? rawAudioMode
          : "voiceover_music";
      const fontFamily =
        typeof bodyObj.fontFamily === "string" && bodyObj.fontFamily.trim()
          ? bodyObj.fontFamily.trim()
          : "DejaVu Sans";
      const rawMotion = bodyObj.motionMode;
      const motionMode =
        rawMotion === "subtle_zoom" || rawMotion === "dynamic_pan" || rawMotion === "none"
          ? rawMotion
          : "subtle_zoom";
      const theme =
        typeof bodyObj.theme === "string" && bodyObj.theme.trim()
          ? bodyObj.theme.trim()
          : "light_editorial";
      const templateId =
        typeof bodyObj.templateId === "string" && bodyObj.templateId.trim()
          ? bodyObj.templateId.trim()
          : "editorial_default";
      const includeLogo = bodyObj.includeLogo !== false;
      const includeAiImages = bodyObj.includeAiImages === true;
      const voiceId =
        typeof bodyObj.voiceId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(bodyObj.voiceId.trim())
          ? bodyObj.voiceId.trim()
          : undefined;

      const [post] = await db
        .select()
        .from(contentPostsTable)
        .where(
          and(
            eq(contentPostsTable.workspaceId, auth.workspace.id),
            eq(contentPostsTable.id, postId),
          ),
        )
        .limit(1);

      if (!post || !post.currentVersionId) {
        res.status(404).json({
          error: "Content post or current version not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      const [job] = await db
        .insert(renderJobsTable)
        .values({
          workspaceId: auth.workspace.id,
          contentPostId: post.id,
          contentVersionId: post.currentVersionId,
          format: post.format,
          status: "queued",
          createdBy: auth.user.id,
        })
        .returning();

      if (!job) {
        res.status(500).json({
          error: "Failed to queue render job.",
          code: "INTERNAL_ERROR",
        });
        return;
      }

      await db
        .update(contentPostsTable)
        .set({ status: "rendering", updatedAt: new Date() })
        .where(eq(contentPostsTable.id, post.id));

      invalidateSignedAssetUrlsForPrefix(
        `workspaces/${auth.workspace.id}/posts/${post.id}/`,
      );

      const remoteWorkerUrl = process.env["RENDER_WORKER_URL"]?.trim().replace(/\/+$/, "");
      if (remoteWorkerUrl) {
        const workerSecret = process.env["RENDER_WORKER_SECRET"]?.trim() || "";
        try {
          const dispatchRes = await fetch(`${remoteWorkerUrl}/render`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(workerSecret ? { Authorization: `Bearer ${workerSecret}` } : {}),
            },
            body: JSON.stringify({ jobId: job.id, audioMode, fontFamily, motionMode, theme, templateId, includeLogo, includeAiImages, voiceId }),
            signal: AbortSignal.timeout(55_000),
          });
          if (!dispatchRes.ok) {
            const errBody = await dispatchRes.text().catch(() => "");
            throw new Error(
              `Remote render worker returned HTTP ${dispatchRes.status}: ${errBody.slice(0, 200)}`,
            );
          }
          res.status(202).json(serializeRenderJob(job));
          return;
        } catch (dispatchErr) {
          const msg =
            dispatchErr instanceof Error
              ? dispatchErr.message
              : "Failed to reach remote render worker.";
          await db
            .update(renderJobsTable)
            .set({
              status: "failed",
              errorMessage: msg.slice(0, 1000),
              completedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(renderJobsTable.id, job.id));
          await db
            .update(contentPostsTable)
            .set({ status: "draft", updatedAt: new Date() })
            .where(eq(contentPostsTable.id, post.id));
          res.status(502).json({ error: msg, code: "RENDER_WORKER_ERROR" });
          return;
        }
      }

      if (process.env["VERCEL"] === "1") {
        // Vercel Serverless cannot keep detached child processes alive or run pnpm/tsx
        const finished = await executeRenderJob(job);
        res.status(finished.status === "failed" ? 422 : 200).json(serializeRenderJob(finished));
        return;
      }

      // Dispatch to isolated out-of-process worker (Rule 6: no heavy rendering in HTTP handlers)
      spawnIsolatedRenderWorker(job.id);

      res.status(202).json(serializeRenderJob(job));
    } catch (err) {
      req.log.error({ err }, "Failed to trigger media render");
      res.status(500).json({
        error: "Failed to queue media render.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/content/posts/:id/assets", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const postId = String(req.params["id"] ?? "");

    const [post] = await db
      .select()
      .from(contentPostsTable)
      .where(
        and(
          eq(contentPostsTable.workspaceId, auth.workspace.id),
          eq(contentPostsTable.id, postId),
        ),
      )
      .limit(1);

    if (!post) {
      res.status(404).json({
        error: "Content post not found.",
        code: "NOT_FOUND",
      });
      return;
    }

    const [latestJobRows, linkedRows] = await Promise.all([
      db
        .select()
        .from(renderJobsTable)
        .where(
          and(
            eq(renderJobsTable.workspaceId, auth.workspace.id),
            eq(renderJobsTable.contentPostId, post.id),
          ),
        )
        .orderBy(desc(renderJobsTable.createdAt))
        .limit(1),
      post.currentVersionId
        ? db
            .select({
              link: contentAssetLinksTable,
              asset: mediaAssetsTable,
            })
            .from(contentAssetLinksTable)
            .innerJoin(
              mediaAssetsTable,
              eq(contentAssetLinksTable.mediaAssetId, mediaAssetsTable.id),
            )
            .where(
              and(
                eq(contentAssetLinksTable.workspaceId, auth.workspace.id),
                eq(
                  contentAssetLinksTable.contentVersionId,
                  post.currentVersionId,
                ),
              ),
            )
            .orderBy(asc(contentAssetLinksTable.sortOrder))
        : Promise.resolve([]),
    ]);

    const signedUrls = await createSignedAssetUrls(
      linkedRows.map(({ asset }) => asset.storagePath),
      3600,
    );

    const assets = linkedRows.map(({ link, asset }) => {
      const baseSignedUrl = signedUrls.get(asset.storagePath) ?? "";
      const cacheBustedUrl = baseSignedUrl
        ? `${baseSignedUrl}${baseSignedUrl.includes("?") ? "&" : "?"}cb=${asset.sha256Checksum.slice(0, 8)}`
        : "";
      return {
        id: asset.id,
        assetType: asset.assetType,
        role: link.role,
        sortOrder: link.sortOrder,
        mimeType: asset.mimeType,
        fileSizeBytes: asset.fileSizeBytes,
        width: asset.width ?? null,
        height: asset.height ?? null,
        durationMs: asset.durationMs ?? null,
        sha256Checksum: asset.sha256Checksum,
        renderStatus: asset.renderStatus,
        signedUrl: cacheBustedUrl,
        createdAt: asset.createdAt.toISOString(),
      };
    });

    let latestJob = latestJobRows[0];
    if (
      latestJob &&
      (latestJob.status === "queued" || latestJob.status === "rendering") &&
      Date.now() - latestJob.createdAt.getTime() > 8 * 60_000
    ) {
      const [timedOut] = await db
        .update(renderJobsTable)
        .set({
          status: "failed",
          errorMessage: "Render timed out or worker restarted. Please click Re-render.",
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(renderJobsTable.id, latestJob.id))
        .returning();
      if (timedOut) latestJob = timedOut;
      await db
        .update(contentPostsTable)
        .set({ status: "draft", updatedAt: new Date() })
        .where(
          and(
            eq(contentPostsTable.id, post.id),
            eq(contentPostsTable.status, "rendering"),
          ),
        );
    }

    res.json({
      contentPostId: post.id,
      contentVersionId: post.currentVersionId ?? null,
      ...(latestJob ? { latestJob: serializeRenderJob(latestJob) } : {}),
      assets,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load content post assets");
    res.status(500).json({
      error: "Failed to load rendered media assets.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
