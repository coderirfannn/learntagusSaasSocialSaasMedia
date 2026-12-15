import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import {
  db,
  brandProfilesTable,
  contentTopicsTable,
  contentPostsTable,
  contentVersionsTable,
  contentSlidesTable,
  contentScenesTable,
  mediaAssetsTable,
  contentAssetLinksTable,
  renderJobsTable,
  automationRunsTable,
  automationEventsTable,
  type RenderJob,
} from "@workspace/db";
import type { ContentSlideInput } from "@workspace/content-schemas";
import type { RenderedArtifactFile } from "@workspace/media-renderer";

export async function executeRenderJob(job: RenderJob): Promise<RenderJob> {
  const [claimed] = await db
    .update(renderJobsTable)
    .set({
      status: "rendering",
      startedAt: new Date(),
      errorMessage: null,
      updatedAt: new Date(),
    })
    .where(and(eq(renderJobsTable.id, job.id), eq(renderJobsTable.status, "queued")))
    .returning();

  if (!claimed) {
    const [existing] = await db
      .select()
      .from(renderJobsTable)
      .where(eq(renderJobsTable.id, job.id))
      .limit(1);
    return existing ?? job;
  }

  const [automationRun] = await db
    .insert(automationRunsTable)
    .values({
      workspaceId: job.workspaceId,
      workerName: "media-rendering",
      triggerSource: "manual_api",
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "learntagus-render-"));

  try {
    const [[post], [version], [brand]] = await Promise.all([
      db
        .select()
        .from(contentPostsTable)
        .where(eq(contentPostsTable.id, job.contentPostId))
        .limit(1),
      db
        .select()
        .from(contentVersionsTable)
        .where(eq(contentVersionsTable.id, job.contentVersionId))
        .limit(1),
      db
        .select()
        .from(brandProfilesTable)
        .where(eq(brandProfilesTable.workspaceId, job.workspaceId))
        .limit(1),
    ]);

    if (!post || !version) {
      throw new Error("Content post or version not found for render job.");
    }

    const {
      renderReelToMp4,
      renderSlidesToPngs,
      resolveBinary,
      uploadRenderedFile,
    } = await import("@workspace/media-renderer");

    if (post.format === "reel" && resolveBinary("ffmpeg") === "ffmpeg") {
      throw new Error(
        "Reel MP4 rendering requires an isolated worker with ffmpeg installed (not available in Vercel Serverless). Switch format to Carousel or Single Image, or run workers/media-rendering.",
      );
    }

    const [slides, scenes, topicRows] = await Promise.all([
      db
        .select()
        .from(contentSlidesTable)
        .where(eq(contentSlidesTable.contentVersionId, version.id))
        .orderBy(asc(contentSlidesTable.slideIndex)),
      db
        .select()
        .from(contentScenesTable)
        .where(eq(contentScenesTable.contentVersionId, version.id))
        .orderBy(asc(contentScenesTable.sceneIndex)),
      post.topicId
        ? db
            .select({ pillar: contentTopicsTable.pillar })
            .from(contentTopicsTable)
            .where(eq(contentTopicsTable.id, post.topicId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    const brandName = brand?.brandName ?? "Learntagus";
    const pillar = topicRows[0]?.pillar ?? "programming";
    const payload = (version.structuredPayload ?? {}) as Record<string, unknown>;
    const coverHeadline = String(payload["coverHeadline"] ?? version.title);
    const learningObjective = String(
      payload["learningObjective"] ?? version.caption.slice(0, 160),
    );
    const targetTakeaway = String(payload["targetTakeaway"] ?? version.cta ?? "");

    let renderedFiles: RenderedArtifactFile[] = [];

    if (post.format === "reel") {
      renderedFiles = await renderReelToMp4({
        scenes: scenes.map((s) => ({
          sceneIndex: s.sceneIndex,
          startMs: s.startMs,
          durationMs: s.durationMs,
          narrationText: s.narrationText,
          subtitleText: s.subtitleText,
          onScreenText: s.onScreenText ?? null,
          visualCue: s.visualCue ?? null,
        })),
        coverHeadline,
        learningObjective,
        brandName,
        pillar,
        outDir: tmpDir,
      });
    } else {
      renderedFiles = await renderSlidesToPngs({
        format: post.format === "single_image" ? "single_image" : "carousel",
        slides: slides.map((sl) => ({
          slideIndex: sl.slideIndex,
          slideRole: sl.slideRole as ContentSlideInput["slideRole"],
          headline: sl.headline,
          bodyText: sl.bodyText ?? null,
          codeSnippet: sl.codeSnippet ?? null,
          visualNotes: sl.visualNotes ?? null,
        })),
        brandName,
        pillar,
        targetTakeaway,
        outDir: tmpDir,
      });
    }

    await db
      .delete(contentAssetLinksTable)
      .where(eq(contentAssetLinksTable.contentVersionId, version.id));

    for (const file of renderedFiles) {
      const storagePath = `workspaces/${job.workspaceId}/posts/${post.id}/v${version.versionNumber}/${file.fileName}`;
      const uploaded = await uploadRenderedFile({
        storagePath,
        filePath: file.filePath,
        contentType: file.mimeType,
      });

      const [asset] = await db
        .insert(mediaAssetsTable)
        .values({
          workspaceId: job.workspaceId,
          assetType: file.assetType,
          storageBucket: uploaded.bucket,
          storagePath: uploaded.path,
          mimeType: file.mimeType,
          fileSizeBytes: file.fileSizeBytes,
          width: file.width,
          height: file.height,
          durationMs: file.durationMs,
          sha256Checksum: file.sha256Checksum,
          licenseMetadata: file.licenseMetadata,
          renderStatus: "ready",
        })
        .onConflictDoUpdate({
          target: [mediaAssetsTable.storageBucket, mediaAssetsTable.storagePath],
          set: {
            fileSizeBytes: file.fileSizeBytes,
            width: file.width,
            height: file.height,
            durationMs: file.durationMs,
            sha256Checksum: file.sha256Checksum,
            licenseMetadata: file.licenseMetadata,
            renderStatus: "ready",
            updatedAt: new Date(),
          },
        })
        .returning();

      if (asset) {
        await db.insert(contentAssetLinksTable).values({
          workspaceId: job.workspaceId,
          contentVersionId: version.id,
          mediaAssetId: asset.id,
          role: file.role,
          sortOrder: file.sortOrder,
        });
      }
    }

    const [completedJob] = await db
      .update(renderJobsTable)
      .set({
        status: "completed",
        assetsProduced: renderedFiles.length,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(renderJobsTable.id, job.id))
      .returning();

    await db
      .update(contentPostsTable)
      .set({
        status: "pending_approval",
        updatedAt: new Date(),
      })
      .where(eq(contentPostsTable.id, post.id));

    if (automationRun) {
      await db
        .update(automationRunsTable)
        .set({
          status: "succeeded",
          finishedAt: new Date(),
        })
        .where(eq(automationRunsTable.id, automationRun.id));

      await db.insert(automationEventsTable).values({
        workspaceId: job.workspaceId,
        automationRunId: automationRun.id,
        severity: "info",
        eventType: "media_rendered",
        entityType: "content_post",
        entityId: post.id,
        message: `Rendered ${renderedFiles.length} ${post.format} asset(s) for v${version.versionNumber} and uploaded to private Supabase Storage.`,
      });
    }

    return completedJob ?? claimed;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    const [failedJob] = await db
      .update(renderJobsTable)
      .set({
        status: "failed",
        errorMessage: message.slice(0, 1000),
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(renderJobsTable.id, job.id))
      .returning();

    await db
      .update(contentPostsTable)
      .set({
        status: "draft",
        updatedAt: new Date(),
      })
      .where(eq(contentPostsTable.id, job.contentPostId));

    if (automationRun) {
      await db
        .update(automationRunsTable)
        .set({
          status: "failed",
          finishedAt: new Date(),
          errorMessage: message.slice(0, 1000),
        })
        .where(eq(automationRunsTable.id, automationRun.id));

      await db.insert(automationEventsTable).values({
        workspaceId: job.workspaceId,
        automationRunId: automationRun.id,
        severity: "error",
        eventType: "media_render_failed",
        entityType: "content_post",
        entityId: job.contentPostId,
        message: `Media render failed: ${message.slice(0, 400)}`,
      });
    }

    return failedJob ?? claimed;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
