import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import {
  db,
  pool,
  contentPostsTable,
  contentVersionsTable,
  contentApprovalsTable,
  contentAssetLinksTable,
  mediaAssetsTable,
  socialAccountsTable,
  socialCredentialsTable,
  publishingJobsTable,
  publishingAttemptsTable,
  publishedMediaTable,
  automationEventsTable,
  type PublishingJob,
  type PublishingAttemptPhase,
  type PublishingAttemptOutcome,
  type PublishedMediaType,
} from "@workspace/db";
import {
  computeContentHash,
  type ContentVersionContent,
} from "@workspace/content-schemas";
import { createSignedAssetUrl } from "@workspace/media-renderer/storage";
import {
  decryptSecretToken,
  encryptSecretToken,
  createSingleImageContainer,
  createCarouselItemContainer,
  createCarouselParentContainer,
  createReelContainer,
  getContainerStatus,
  publishMediaContainer,
  getMediaPermalink,
  listRecentAccountMedia,
  MetaGraphPublishError,
} from "@workspace/instagram-adapter";
import {
  getYouTubeOAuthReadiness,
  refreshYouTubeAccessToken,
  uploadYouTubeShort,
} from "./youtube-adapter";

const SIGNED_URL_TTL_SECONDS = 1800; // 30 minutes
const CONTAINER_POLL_INTERVAL_MS = 3000;
const MAX_IMAGE_POLL_ATTEMPTS = 30;
const MAX_REEL_POLL_ATTEMPTS = 60;

export interface PublishingJobSummaryDto {
  id: string;
  contentPostId: string;
  postTitle: string;
  format: "reel" | "carousel" | "single_image";
  targetDate: string | null;
  socialAccountId: string;
  socialAccountUsername: string;
  platform: string;
  approvedVersionId: string;
  versionNumber: number;
  approvedContentHash: string;
  idempotencyKey: string;
  scheduledFor: string;
  status: PublishingJob["status"];
  igContainerId: string | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  igMediaId: string | null;
  igPermalink: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingJobDetailDto extends PublishingJobSummaryDto {
  igChildContainerIds: string[] | null;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    phase: PublishingAttemptPhase;
    httpStatus: number | null;
    metaErrorCode: string | null;
    metaErrorSubcode: string | null;
    requestSummary: Record<string, unknown> | null;
    responseSummary: Record<string, unknown> | null;
    outcome: PublishingAttemptOutcome;
    startedAt: string;
    finishedAt: string | null;
  }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildFullCaption(
  caption: string,
  hashtags: string[],
  cta: string | null,
): string {
  const parts = [caption.trim()];
  if (cta?.trim() && !caption.includes(cta.trim())) {
    parts.push(cta.trim());
  }
  const cleanTags = hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith("#") ? h : `#${h}`));
  if (cleanTags.length > 0) {
    const tagLine = cleanTags.join(" ");
    if (!caption.includes(cleanTags[0]!)) {
      parts.push(tagLine);
    }
  }
  return parts.join("\n\n").slice(0, 2200);
}

async function logAttempt(params: {
  workspaceId: string;
  publishingJobId: string;
  attemptNumber: number;
  phase: PublishingAttemptPhase;
  httpStatus?: number | null;
  metaErrorCode?: string | null;
  metaErrorSubcode?: string | null;
  requestSummary?: Record<string, unknown> | null;
  responseSummary?: Record<string, unknown> | null;
  outcome: PublishingAttemptOutcome;
  startedAt: Date;
}): Promise<void> {
  await db.insert(publishingAttemptsTable).values({
    workspaceId: params.workspaceId,
    publishingJobId: params.publishingJobId,
    attemptNumber: params.attemptNumber,
    phase: params.phase,
    httpStatus: params.httpStatus ?? null,
    metaErrorCode: params.metaErrorCode ?? null,
    metaErrorSubcode: params.metaErrorSubcode ?? null,
    requestSummary: params.requestSummary ?? null,
    responseSummary: params.responseSummary ?? null,
    outcome: params.outcome,
    startedAt: params.startedAt,
    finishedAt: new Date(),
  });
}

export async function listPublishingJobs(
  workspaceId: string,
  statusFilter?: string,
): Promise<PublishingJobSummaryDto[]> {
  const conditions = [eq(publishingJobsTable.workspaceId, workspaceId)];
  if (statusFilter && statusFilter !== "all") {
    conditions.push(
      eq(publishingJobsTable.status, statusFilter as PublishingJob["status"]),
    );
  }

  const jobs = await db
    .select()
    .from(publishingJobsTable)
    .where(and(...conditions))
    .orderBy(desc(publishingJobsTable.scheduledFor), desc(publishingJobsTable.createdAt))
    .limit(100);

  if (jobs.length === 0) return [];

  const postIds = [...new Set(jobs.map((j) => j.contentPostId))];
  const versionIds = [...new Set(jobs.map((j) => j.approvedVersionId))];
  const accountIds = [...new Set(jobs.map((j) => j.socialAccountId))];
  const jobIds = jobs.map((j) => j.id);

  const [posts, versions, accounts, mediaRows] = await Promise.all([
    db.select().from(contentPostsTable).where(inArray(contentPostsTable.id, postIds)),
    db
      .select()
      .from(contentVersionsTable)
      .where(inArray(contentVersionsTable.id, versionIds)),
    db
      .select()
      .from(socialAccountsTable)
      .where(inArray(socialAccountsTable.id, accountIds)),
    db
      .select()
      .from(publishedMediaTable)
      .where(inArray(publishedMediaTable.publishingJobId, jobIds)),
  ]);

  const postMap = new Map(posts.map((p) => [p.id, p]));
  const versionMap = new Map(versions.map((v) => [v.id, v]));
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const mediaMap = new Map(mediaRows.map((m) => [m.publishingJobId, m]));

  return jobs.map((job) => {
    const post = postMap.get(job.contentPostId);
    const ver = versionMap.get(job.approvedVersionId);
    const acc = accountMap.get(job.socialAccountId);
    const pub = mediaMap.get(job.id);
    return {
      id: job.id,
      contentPostId: job.contentPostId,
      postTitle: ver?.title ?? "Untitled Post",
      format: (post?.format ?? "single_image") as PublishingJobSummaryDto["format"],
      targetDate: post?.targetDate ?? null,
      socialAccountId: job.socialAccountId,
      socialAccountUsername: acc?.username ?? "unknown",
      platform: acc?.platform ?? "instagram",
      approvedVersionId: job.approvedVersionId,
      versionNumber: ver?.versionNumber ?? 1,
      approvedContentHash: job.approvedContentHash,
      idempotencyKey: job.idempotencyKey,
      scheduledFor: job.scheduledFor.toISOString(),
      status: job.status,
      igContainerId: job.igContainerId ?? null,
      attemptCount: job.attemptCount,
      maxAttempts: job.maxAttempts,
      nextRetryAt: job.nextRetryAt ? job.nextRetryAt.toISOString() : null,
      lastErrorCode: job.lastErrorCode ?? null,
      lastErrorMessage: job.lastErrorMessage ?? null,
      igMediaId: pub?.igMediaId ?? null,
      igPermalink: pub?.igPermalink ?? null,
      publishedAt: pub?.publishedAt ? pub.publishedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    };
  });
}

export async function getPublishingJobDetail(
  workspaceId: string,
  jobId: string,
): Promise<PublishingJobDetailDto | null> {
  const [job] = await db
    .select()
    .from(publishingJobsTable)
    .where(
      and(
        eq(publishingJobsTable.workspaceId, workspaceId),
        eq(publishingJobsTable.id, jobId),
      ),
    )
    .limit(1);

  if (!job) return null;

  const [postRows, verRows, accRows, mediaRows, attempts] = await Promise.all([
    db
      .select()
      .from(contentPostsTable)
      .where(eq(contentPostsTable.id, job.contentPostId))
      .limit(1),
    db
      .select()
      .from(contentVersionsTable)
      .where(eq(contentVersionsTable.id, job.approvedVersionId))
      .limit(1),
    db
      .select()
      .from(socialAccountsTable)
      .where(eq(socialAccountsTable.id, job.socialAccountId))
      .limit(1),
    db
      .select()
      .from(publishedMediaTable)
      .where(eq(publishedMediaTable.publishingJobId, job.id))
      .limit(1),
    db
      .select()
      .from(publishingAttemptsTable)
      .where(eq(publishingAttemptsTable.publishingJobId, job.id))
      .orderBy(desc(publishingAttemptsTable.startedAt))
      .limit(50),
  ]);

  const post = postRows[0];
  const ver = verRows[0];
  const acc = accRows[0];
  const pub = mediaRows[0];

  return {
    id: job.id,
    contentPostId: job.contentPostId,
    postTitle: ver?.title ?? "Untitled Post",
    format: (post?.format ?? "single_image") as PublishingJobSummaryDto["format"],
    targetDate: post?.targetDate ?? null,
    socialAccountId: job.socialAccountId,
    socialAccountUsername: acc?.username ?? "unknown",
    platform: acc?.platform ?? "instagram",
    approvedVersionId: job.approvedVersionId,
    versionNumber: ver?.versionNumber ?? 1,
    approvedContentHash: job.approvedContentHash,
    idempotencyKey: job.idempotencyKey,
    scheduledFor: job.scheduledFor.toISOString(),
    status: job.status,
    igContainerId: job.igContainerId ?? null,
    igChildContainerIds: job.igChildContainerIds ?? null,
    attemptCount: job.attemptCount,
    maxAttempts: job.maxAttempts,
    nextRetryAt: job.nextRetryAt ? job.nextRetryAt.toISOString() : null,
    lastErrorCode: job.lastErrorCode ?? null,
    lastErrorMessage: job.lastErrorMessage ?? null,
    igMediaId: pub?.igMediaId ?? null,
    igPermalink: pub?.igPermalink ?? null,
    publishedAt: pub?.publishedAt ? pub.publishedAt.toISOString() : null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    attempts: attempts.map((a) => ({
      id: a.id,
      attemptNumber: a.attemptNumber,
      phase: a.phase,
      httpStatus: a.httpStatus ?? null,
      metaErrorCode: a.metaErrorCode ?? null,
      metaErrorSubcode: a.metaErrorSubcode ?? null,
      requestSummary: a.requestSummary ?? null,
      responseSummary: a.responseSummary ?? null,
      outcome: a.outcome,
      startedAt: a.startedAt.toISOString(),
      finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null,
    })),
  };
}

export async function scheduleApprovedPost(params: {
  workspaceId: string;
  userId: string;
  contentPostId: string;
  socialAccountId: string;
  scheduledForIso: string;
  allowAlreadyScheduled?: boolean;
}): Promise<PublishingJobSummaryDto> {
  const scheduledFor = new Date(params.scheduledForIso);
  if (Number.isNaN(scheduledFor.getTime())) {
    throw new Error("Invalid scheduledFor timestamp.");
  }

  const [post] = await db
    .select()
    .from(contentPostsTable)
    .where(
      and(
        eq(contentPostsTable.workspaceId, params.workspaceId),
        eq(contentPostsTable.id, params.contentPostId),
      ),
    )
    .limit(1);

  if (!post) {
    throw new Error("Content post not found in this workspace.");
  }
  const statusOk =
    post.status === "approved" ||
    (params.allowAlreadyScheduled && post.status === "scheduled");
  if (!statusOk || !post.approvedVersionId) {
    throw new Error(
      "Only human-approved posts can be scheduled for publishing. Approve the exact version in Approval Center first.",
    );
  }
  if (post.currentVersionId !== post.approvedVersionId) {
    throw new Error(
      "Post was modified after approval. Re-approve the latest version before scheduling.",
    );
  }

  const [version] = await db
    .select()
    .from(contentVersionsTable)
    .where(eq(contentVersionsTable.id, post.approvedVersionId))
    .limit(1);

  if (!version) {
    throw new Error("Approved content version record not found.");
  }

  const [account] = await db
    .select()
    .from(socialAccountsTable)
    .where(
      and(
        eq(socialAccountsTable.workspaceId, params.workspaceId),
        eq(socialAccountsTable.id, params.socialAccountId),
      ),
    )
    .limit(1);

  if (!account) {
    throw new Error("Selected Instagram account not found in this workspace.");
  }
  if (
    account.connectionStatus !== "connected" &&
    account.connectionStatus !== "expiring_soon"
  ) {
    throw new Error(
      `Account @${account.username} is ${account.connectionStatus}. Reconnect in Settings first.`,
    );
  }
  if (account.platform === "youtube" && post.format !== "reel") {
    throw new Error("Only Reel posts can be published to YouTube Shorts.");
  }

  // Ensure rendered media exists for the exact approved version
  const versionAssets = await db
    .select()
    .from(contentAssetLinksTable)
    .where(eq(contentAssetLinksTable.contentVersionId, version.id));

  if (versionAssets.length === 0) {
    throw new Error(
      `Version v${version.versionNumber} has no rendered media assets. Render media in Content Studio before scheduling.`,
    );
  }

  const idempotencyKey = `pub:${account.id}:${post.id}:${version.id}:${crypto.randomBytes(6).toString("hex")}`;

  const [created] = await db
    .insert(publishingJobsTable)
    .values({
      workspaceId: params.workspaceId,
      socialAccountId: account.id,
      contentPostId: post.id,
      approvedVersionId: version.id,
      approvedContentHash: version.contentHash,
      idempotencyKey,
      scheduledFor,
      status: "scheduled",
      createdBy: params.userId,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create publishing job.");
  }

  await db
    .update(contentPostsTable)
    .set({
      socialAccountId: account.id,
      status: "scheduled",
      updatedAt: new Date(),
    })
    .where(eq(contentPostsTable.id, post.id));

  await db.insert(automationEventsTable).values({
    workspaceId: params.workspaceId,
    severity: "info",
    eventType: "publishing_job_scheduled",
    entityType: "publishing_job",
    entityId: created.id,
    message: `Scheduled "${version.title}" (v${version.versionNumber}) for @${account.username} at ${scheduledFor.toISOString()}.`,
  });

  const list = await listPublishingJobs(params.workspaceId);
  const found = list.find((item) => item.id === created.id);
  if (!found) {
    throw new Error("Failed to reload scheduled publishing job.");
  }
  return found;
}

export async function cancelPublishingJob(params: {
  workspaceId: string;
  jobId: string;
}): Promise<PublishingJobSummaryDto | null> {
  const [job] = await db
    .select()
    .from(publishingJobsTable)
    .where(
      and(
        eq(publishingJobsTable.workspaceId, params.workspaceId),
        eq(publishingJobsTable.id, params.jobId),
      ),
    )
    .limit(1);

  if (!job) return null;

  if (!["scheduled", "queued", "failed", "blocked_auth"].includes(job.status)) {
    throw new Error(
      `Cannot cancel a publishing job in "${job.status}" state.`,
    );
  }

  await db
    .update(publishingJobsTable)
    .set({
      status: "cancelled",
      updatedAt: new Date(),
    })
    .where(eq(publishingJobsTable.id, job.id));

  // If the post is still in 'scheduled' state and its approvedVersionId matches, revert to 'approved'
  await db
    .update(contentPostsTable)
    .set({
      status: "approved",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contentPostsTable.id, job.contentPostId),
        eq(contentPostsTable.status, "scheduled"),
        eq(contentPostsTable.approvedVersionId, job.approvedVersionId),
      ),
    );

  const list = await listPublishingJobs(params.workspaceId);
  return list.find((item) => item.id === job.id) ?? null;
}

/**
 * Core pre-flight verification + Meta Graph v21.0 two-step container publishing + timeout reconciliation.
 * Safe to invoke from the isolated scheduled worker OR manual API trigger.
 */
export async function executePublishingJob(
  jobId: string,
  workerId = `worker-${process.pid}`,
): Promise<{
  jobId: string;
  finalStatus: PublishingJob["status"];
  igMediaId?: string | null;
  error?: string | null;
}> {
  // Step 1: Acquire PostgreSQL row lock using FOR UPDATE SKIP LOCKED
  const lockClient = await pool.connect();
  let lockedJob: PublishingJob | null = null;
  let attemptNumber = 1;
  try {
    await lockClient.query("BEGIN");
    const lockRes = await lockClient.query<{ id: string; attempt_count: number }>(
      `SELECT id, attempt_count
       FROM public.publishing_jobs
       WHERE id = $1
         AND status IN ('scheduled', 'queued', 'failed', 'blocked_auth', 'reconciling')
       FOR UPDATE SKIP LOCKED`,
      [jobId],
    );
    if (lockRes.rows.length === 0) {
      await lockClient.query("ROLLBACK");
      return {
        jobId,
        finalStatus: "queued",
        error: "Job is already locked or not in an executable state.",
      };
    }
    attemptNumber = Number(lockRes.rows[0]!.attempt_count) + 1;
    await lockClient.query(
      `UPDATE public.publishing_jobs
       SET status = 'queued',
           attempt_count = $2,
           locked_at = now(),
           locked_by = $3,
           last_error_code = NULL,
           last_error_message = NULL,
           updated_at = now()
       WHERE id = $1`,
      [jobId, attemptNumber, workerId],
    );
    await lockClient.query("COMMIT");

    const [reloaded] = await db
      .select()
      .from(publishingJobsTable)
      .where(eq(publishingJobsTable.id, jobId))
      .limit(1);
    lockedJob = reloaded ?? null;
  } catch (err) {
    await lockClient.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    lockClient.release();
  }

  if (!lockedJob) {
    return { jobId, finalStatus: "failed", error: "Job vanished after lock." };
  }

  const job = lockedJob;

  // Step 2: Mandatory Pre-Flight Approval & Exact SHA-256 Content Hash Verification
  const verifyStart = new Date();
  const [postRows, versionRows, approvalRows] = await Promise.all([
    db
      .select()
      .from(contentPostsTable)
      .where(eq(contentPostsTable.id, job.contentPostId))
      .limit(1),
    db
      .select()
      .from(contentVersionsTable)
      .where(eq(contentVersionsTable.id, job.approvedVersionId))
      .limit(1),
    db
      .select()
      .from(contentApprovalsTable)
      .where(eq(contentApprovalsTable.contentPostId, job.contentPostId))
      .orderBy(desc(contentApprovalsTable.createdAt))
      .limit(1),
  ]);

  const post = postRows[0];
  const version = versionRows[0];
  const latestApproval = approvalRows[0];

  let mismatchReason: string | null = null;
  if (!post || !version) {
    mismatchReason = "Content post or approved version no longer exists.";
  } else if (post.approvedVersionId !== job.approvedVersionId) {
    mismatchReason =
      "Post approved_version_id does not match publishing_jobs.approved_version_id.";
  } else if (post.currentVersionId !== job.approvedVersionId) {
    mismatchReason =
      "A newer unapproved version exists on this post (current_version_id != approved_version_id).";
  } else if (
    !latestApproval ||
    latestApproval.decision !== "approved" ||
    latestApproval.contentVersionId !== job.approvedVersionId ||
    latestApproval.versionContentHash !== job.approvedContentHash
  ) {
    mismatchReason =
      "Latest content_approvals audit record does not approve this exact version and SHA-256 hash.";
  } else {
    const canonical: ContentVersionContent = {
      format: post.format as ContentVersionContent["format"],
      title: version.title,
      hook: version.hook ?? "",
      caption: version.caption,
      hashtags: version.hashtags,
      cta: version.cta ?? "",
      structuredPayload:
        version.structuredPayload as ContentVersionContent["structuredPayload"],
    };
    const recomputedHash = computeContentHash(canonical);
    if (
      recomputedHash !== job.approvedContentHash ||
      version.contentHash !== job.approvedContentHash
    ) {
      mismatchReason = `SHA-256 content hash mismatch (expected ${job.approvedContentHash.slice(0, 12)}, got ${recomputedHash.slice(0, 12)}).`;
    }
  }

  if (mismatchReason) {
    await logAttempt({
      workspaceId: job.workspaceId,
      publishingJobId: job.id,
      attemptNumber,
      phase: "verify_approval",
      outcome: "fatal_error",
      requestSummary: {
        approvedVersionId: job.approvedVersionId,
        expectedHashPrefix: job.approvedContentHash.slice(0, 16),
      },
      responseSummary: { code: "APPROVAL_MISMATCH", reason: mismatchReason },
      startedAt: verifyStart,
    });
    await db
      .update(publishingJobsTable)
      .set({
        status: "failed",
        lastErrorCode: "APPROVAL_MISMATCH",
        lastErrorMessage: mismatchReason,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(publishingJobsTable.id, job.id));

    return { jobId: job.id, finalStatus: "failed", error: mismatchReason };
  }

  await logAttempt({
    workspaceId: job.workspaceId,
    publishingJobId: job.id,
    attemptNumber,
    phase: "verify_approval",
    outcome: "success",
    requestSummary: {
      approvedVersionId: job.approvedVersionId,
      hashPrefix: job.approvedContentHash.slice(0, 16),
    },
    responseSummary: { verified: true },
    startedAt: verifyStart,
  });

  // Step 3: Load Social Account & Decrypt AES-256-GCM Credentials
  const [accountRows, credRows] = await Promise.all([
    db
      .select()
      .from(socialAccountsTable)
      .where(eq(socialAccountsTable.id, job.socialAccountId))
      .limit(1),
    db
      .select()
      .from(socialCredentialsTable)
      .where(eq(socialCredentialsTable.socialAccountId, job.socialAccountId))
      .limit(1),
  ]);

  const account = accountRows[0];
  const cred = credRows[0];

  if (!account || account.connectionStatus !== "connected" || !cred) {
    const msg =
      "Instagram account is disconnected or missing encrypted credentials. Reconnect in Settings.";
    await db
      .update(publishingJobsTable)
      .set({
        status: "blocked_auth",
        lastErrorCode: "AUTH_MISSING",
        lastErrorMessage: msg,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(publishingJobsTable.id, job.id));
    return { jobId: job.id, finalStatus: "blocked_auth", error: msg };
  }

  let accessToken: string;
  try {
    accessToken = decryptSecretToken({
      ciphertext: cred.accessTokenCiphertext,
      iv: cred.accessTokenIv,
      authTag: cred.accessTokenAuthTag,
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Failed to decrypt Instagram access token.";
    await db
      .update(publishingJobsTable)
      .set({
        status: "blocked_auth",
        lastErrorCode: "TOKEN_DECRYPT_ERROR",
        lastErrorMessage: msg,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(publishingJobsTable.id, job.id));
    return { jobId: job.id, finalStatus: "blocked_auth", error: msg };
  }

  // Step 4: Load Exact Approved Rendered Media & Mint 30-minute Signed HTTPS URLs
  const assetLinks = await db
    .select({
      role: contentAssetLinksTable.role,
      sortOrder: contentAssetLinksTable.sortOrder,
      storagePath: mediaAssetsTable.storagePath,
      mimeType: mediaAssetsTable.mimeType,
    })
    .from(contentAssetLinksTable)
    .innerJoin(
      mediaAssetsTable,
      eq(contentAssetLinksTable.mediaAssetId, mediaAssetsTable.id),
    )
    .where(eq(contentAssetLinksTable.contentVersionId, version!.id))
    .orderBy(asc(contentAssetLinksTable.sortOrder));

  if (assetLinks.length === 0) {
    const msg = "No rendered media assets found for the approved version.";
    await db
      .update(publishingJobsTable)
      .set({
        status: "failed",
        lastErrorCode: "MISSING_MEDIA",
        lastErrorMessage: msg,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(publishingJobsTable.id, job.id));
    return { jobId: job.id, finalStatus: "failed", error: msg };
  }

  const signedAssets = await Promise.all(
    assetLinks.map(async (item) => ({
      ...item,
      signedUrl: await createSignedAssetUrl(
        item.storagePath,
        SIGNED_URL_TTL_SECONDS,
      ),
    })),
  );

  const fullCaption = buildFullCaption(
    version!.caption,
    version!.hashtags,
    version!.cta ?? null,
  );
  const igUserId = account.externalAccountId;
  const mediaType: PublishedMediaType =
    post!.format === "reel"
      ? "REELS"
      : post!.format === "carousel"
        ? "CAROUSEL_ALBUM"
        : "IMAGE";

  if (account.platform === "youtube") {
    const ytStart = new Date();
    try {
      if (post!.format !== "reel") {
        throw new Error("Only Reel posts can be published to YouTube Shorts.");
      }
      const videoAsset = signedAssets.find((a) => a.role === "primary_video");
      if (!videoAsset) {
        throw new Error("Missing rendered MP4 video asset for YouTube Shorts upload.");
      }

      let ytAccessToken = accessToken;
      let ytRefreshToken: string | null = null;
      try {
        const parsedCred = JSON.parse(accessToken) as {
          accessToken?: string;
          refreshToken?: string | null;
        };
        if (parsedCred.accessToken) ytAccessToken = parsedCred.accessToken;
        if (parsedCred.refreshToken) ytRefreshToken = parsedCred.refreshToken;
      } catch {
        // plain token fallback
      }

      if (ytRefreshToken) {
        const readiness = getYouTubeOAuthReadiness();
        if (readiness.configured) {
          const refreshed = await refreshYouTubeAccessToken({
            refreshToken: ytRefreshToken,
            clientId: readiness.clientId,
            clientSecret: readiness.clientSecret,
          });
          ytAccessToken = refreshed.accessToken;
          const updatedEnc = encryptSecretToken(
            JSON.stringify({ accessToken: ytAccessToken, refreshToken: ytRefreshToken }),
          );
          await db
            .update(socialCredentialsTable)
            .set({
              accessTokenCiphertext: updatedEnc.ciphertext,
              accessTokenIv: updatedEnc.iv,
              accessTokenAuthTag: updatedEnc.authTag,
              expiresAt: new Date(Date.now() + refreshed.expiresInSeconds * 1000),
              rotatedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(socialCredentialsTable.id, cred.id));
        }
      }

      const vidRes = await fetch(videoAsset.signedUrl, { signal: AbortSignal.timeout(60_000) });
      if (!vidRes.ok) {
        throw new Error(`Failed to download rendered MP4 (${vidRes.status})`);
      }
      const videoBuffer = Buffer.from(await vidRes.arrayBuffer());

      const uploaded = await uploadYouTubeShort({
        accessToken: ytAccessToken,
        videoBuffer,
        title: version!.title,
        description: fullCaption,
        tags: version!.hashtags,
      });

      await logAttempt({
        workspaceId: job.workspaceId,
        publishingJobId: job.id,
        attemptNumber,
        phase: "publish_media",
        httpStatus: 200,
        requestSummary: { platform: "youtube", channelId: account.externalAccountId },
        responseSummary: { videoId: uploaded.videoId, permalink: uploaded.permalink },
        outcome: "success",
        startedAt: ytStart,
      });

      const publishedAt = new Date();
      await db.insert(publishedMediaTable).values({
        workspaceId: job.workspaceId,
        socialAccountId: account.id,
        publishingJobId: job.id,
        contentPostId: post!.id,
        contentVersionId: version!.id,
        igMediaId: uploaded.videoId,
        igPermalink: uploaded.permalink,
        mediaType: "REELS",
        publishedAt,
      });

      await db
        .update(publishingJobsTable)
        .set({
          status: "published",
          igContainerId: uploaded.videoId,
          lockedAt: null,
          lockedBy: null,
          updatedAt: new Date(),
        })
        .where(eq(publishingJobsTable.id, job.id));

      await db
        .update(contentPostsTable)
        .set({ status: "published", updatedAt: new Date() })
        .where(eq(contentPostsTable.id, post!.id));

      await db.insert(automationEventsTable).values({
        workspaceId: job.workspaceId,
        severity: "info",
        eventType: "youtube_short_published",
        entityType: "publishing_job",
        entityId: job.id,
        message: `Published YouTube Short "${version!.title}" to @${account.username} (${uploaded.permalink}).`,
      });

      return { jobId: job.id, finalStatus: "published", igMediaId: uploaded.videoId };
    } catch (ytErr) {
      const msg = ytErr instanceof Error ? ytErr.message : "YouTube Shorts upload failed.";
      await logAttempt({
        workspaceId: job.workspaceId,
        publishingJobId: job.id,
        attemptNumber,
        phase: "publish_media",
        httpStatus: 500,
        requestSummary: { platform: "youtube" },
        responseSummary: { error: msg },
        outcome: "retryable_error",
        startedAt: ytStart,
      });
      await db
        .update(publishingJobsTable)
        .set({
          status: "failed",
          lastErrorCode: "YOUTUBE_UPLOAD_ERROR",
          lastErrorMessage: msg.slice(0, 500),
          lockedAt: null,
          lockedBy: null,
          updatedAt: new Date(),
        })
        .where(eq(publishingJobsTable.id, job.id));
      return { jobId: job.id, finalStatus: "failed", error: msg };
    }
  }

  try {
    // Step 5A: Create Meta Container(s) if not already created
    let containerId = job.igContainerId;
    if (!containerId) {
      await db
        .update(publishingJobsTable)
        .set({ status: "creating_containers", updatedAt: new Date() })
        .where(eq(publishingJobsTable.id, job.id));

      const createStart = new Date();
      if (post!.format === "single_image") {
        const img = signedAssets.find((a) => a.role === "single_image") ?? signedAssets[0]!;
        const res = await createSingleImageContainer({
          igUserId,
          accessToken,
          imageUrl: img.signedUrl,
          caption: fullCaption,
        });
        containerId = res.data.id;
        await logAttempt({
          workspaceId: job.workspaceId,
          publishingJobId: job.id,
          attemptNumber,
          phase: "create_container",
          httpStatus: res.httpStatus,
          outcome: "success",
          requestSummary: { format: "single_image", igUserId },
          responseSummary: { containerId },
          startedAt: createStart,
        });
      } else if (post!.format === "carousel") {
        const slides = signedAssets.filter((a) => a.role === "carousel_slide");
        if (slides.length < 2) {
          throw new Error("Carousel publishing requires at least 2 rendered slides.");
        }
        const childIds: string[] = [];
        for (const slide of slides) {
          const childRes = await createCarouselItemContainer({
            igUserId,
            accessToken,
            imageUrl: slide.signedUrl,
          });
          childIds.push(childRes.data.id);
        }
        await db
          .update(publishingJobsTable)
          .set({ igChildContainerIds: childIds, updatedAt: new Date() })
          .where(eq(publishingJobsTable.id, job.id));

        const parentRes = await createCarouselParentContainer({
          igUserId,
          accessToken,
          childIds,
          caption: fullCaption,
        });
        containerId = parentRes.data.id;
        await logAttempt({
          workspaceId: job.workspaceId,
          publishingJobId: job.id,
          attemptNumber,
          phase: "create_container",
          httpStatus: parentRes.httpStatus,
          outcome: "success",
          requestSummary: {
            format: "carousel",
            igUserId,
            slideCount: childIds.length,
          },
          responseSummary: { containerId, childIds },
          startedAt: createStart,
        });
      } else {
        const video = signedAssets.find((a) => a.role === "primary_video");
        const cover = signedAssets.find((a) => a.role === "cover_image");
        if (!video) {
          throw new Error("Reel publishing requires a rendered primary_video MP4.");
        }
        const res = await createReelContainer({
          igUserId,
          accessToken,
          videoUrl: video.signedUrl,
          coverUrl: cover?.signedUrl,
          caption: fullCaption,
          shareToFeed: true,
        });
        containerId = res.data.id;
        await logAttempt({
          workspaceId: job.workspaceId,
          publishingJobId: job.id,
          attemptNumber,
          phase: "create_container",
          httpStatus: res.httpStatus,
          outcome: "success",
          requestSummary: { format: "reel", igUserId, hasCover: Boolean(cover) },
          responseSummary: { containerId },
          startedAt: createStart,
        });
      }

      await db
        .update(publishingJobsTable)
        .set({ igContainerId: containerId, updatedAt: new Date() })
        .where(eq(publishingJobsTable.id, job.id));
    }

    // Step 5B: Poll Container Status until FINISHED (or already PUBLISHED)
    await db
      .update(publishingJobsTable)
      .set({ status: "waiting_container_ready", updatedAt: new Date() })
      .where(eq(publishingJobsTable.id, job.id));

    const pollStart = new Date();
    const maxPolls =
      post!.format === "reel" ? MAX_REEL_POLL_ATTEMPTS : MAX_IMAGE_POLL_ATTEMPTS;
    let containerStatus: string = "IN_PROGRESS";

    for (let i = 0; i < maxPolls; i++) {
      const statusRes = await getContainerStatus({
        containerId,
        accessToken,
      });
      containerStatus = statusRes.data.status_code ?? "FINISHED";
      if (containerStatus === "FINISHED" || containerStatus === "PUBLISHED") {
        await logAttempt({
          workspaceId: job.workspaceId,
          publishingJobId: job.id,
          attemptNumber,
          phase: "poll_container",
          httpStatus: statusRes.httpStatus,
          outcome: "success",
          requestSummary: { containerId, polls: i + 1 },
          responseSummary: { statusCode: containerStatus },
          startedAt: pollStart,
        });
        break;
      }
      if (containerStatus === "ERROR" || containerStatus === "EXPIRED") {
        throw new Error(
          `Instagram media container ${containerId} entered ${containerStatus} state: ${statusRes.data.status ?? "unknown"}`,
        );
      }
      await sleep(CONTAINER_POLL_INTERVAL_MS);
    }

    if (containerStatus !== "FINISHED" && containerStatus !== "PUBLISHED") {
      throw new MetaGraphPublishError({
        message: `Container ${containerId} did not reach FINISHED within poll window.`,
        httpStatus: 504,
        isTimeoutAmbiguous: true,
      });
    }

    // Step 5C: Call media_publish (with Timeout Reconciliation to prevent duplicates)
    await db
      .update(publishingJobsTable)
      .set({ status: "publishing", updatedAt: new Date() })
      .where(eq(publishingJobsTable.id, job.id));
    await db
      .update(contentPostsTable)
      .set({ status: "publishing", updatedAt: new Date() })
      .where(eq(contentPostsTable.id, post!.id));

    let publishedIgMediaId: string | null = null;
    let publishedPermalink: string | null = null;

    const publishStart = new Date();
    try {
      const pubRes = await publishMediaContainer({
        igUserId,
        accessToken,
        creationId: containerId,
      });
      publishedIgMediaId = pubRes.data.id;
      await logAttempt({
        workspaceId: job.workspaceId,
        publishingJobId: job.id,
        attemptNumber,
        phase: "publish_media",
        httpStatus: pubRes.httpStatus,
        outcome: "success",
        requestSummary: { igUserId, creationId: containerId },
        responseSummary: { igMediaId: publishedIgMediaId },
        startedAt: publishStart,
      });
    } catch (pubErr) {
      if (
        pubErr instanceof MetaGraphPublishError &&
        pubErr.isTimeoutAmbiguous
      ) {
        // Timeout reconciliation: check if Meta actually published it before ever retrying
        await logAttempt({
          workspaceId: job.workspaceId,
          publishingJobId: job.id,
          attemptNumber,
          phase: "publish_media",
          httpStatus: pubErr.httpStatus,
          metaErrorCode: pubErr.metaErrorCode,
          metaErrorSubcode: pubErr.metaErrorSubcode,
          outcome: "timeout_ambiguous",
          requestSummary: { igUserId, creationId: containerId },
          responseSummary: pubErr.responseSummary ?? { message: pubErr.message },
          startedAt: publishStart,
        });

        await db
          .update(publishingJobsTable)
          .set({ status: "reconciling", updatedAt: new Date() })
          .where(eq(publishingJobsTable.id, job.id));

        const reconcileStart = new Date();
        const recent = await listRecentAccountMedia({
          igUserId,
          accessToken,
          limit: 10,
        });
        const captionPrefix = fullCaption.slice(0, 60);
        const match = recent.data.data.find(
          (m) =>
            m.caption &&
            m.caption.startsWith(captionPrefix) &&
            m.timestamp &&
            Math.abs(Date.now() - new Date(m.timestamp).getTime()) <
              15 * 60 * 1000,
        );

        if (match) {
          publishedIgMediaId = match.id;
          publishedPermalink = match.permalink ?? null;
          await logAttempt({
            workspaceId: job.workspaceId,
            publishingJobId: job.id,
            attemptNumber,
            phase: "reconcile",
            httpStatus: recent.httpStatus,
            outcome: "success",
            requestSummary: { igUserId, containerId },
            responseSummary: {
              reconciled: true,
              igMediaId: match.id,
              permalink: match.permalink ?? null,
            },
            startedAt: reconcileStart,
          });
        } else {
          await logAttempt({
            workspaceId: job.workspaceId,
            publishingJobId: job.id,
            attemptNumber,
            phase: "reconcile",
            httpStatus: recent.httpStatus,
            outcome: "retryable_error",
            requestSummary: { igUserId, containerId },
            responseSummary: { reconciled: false },
            startedAt: reconcileStart,
          });
          throw pubErr;
        }
      } else {
        throw pubErr;
      }
    }

    if (!publishedIgMediaId) {
      throw new Error("Instagram media_publish did not return a media ID.");
    }

    if (!publishedPermalink) {
      try {
        const permRes = await getMediaPermalink({
          mediaId: publishedIgMediaId,
          accessToken,
        });
        publishedPermalink = permRes.data.permalink ?? null;
      } catch {
        // Permalink lookup is best-effort; media is already confirmed published
      }
    }

    const publishedAt = new Date();
    await db
      .insert(publishedMediaTable)
      .values({
        workspaceId: job.workspaceId,
        socialAccountId: account.id,
        contentPostId: post!.id,
        contentVersionId: version!.id,
        publishingJobId: job.id,
        igMediaId: publishedIgMediaId,
        igPermalink: publishedPermalink,
        mediaType,
        publishedAt,
      })
      .onConflictDoNothing();

    await db
      .update(publishingJobsTable)
      .set({
        status: "published",
        lockedAt: null,
        lockedBy: null,
        updatedAt: publishedAt,
      })
      .where(eq(publishingJobsTable.id, job.id));

    await db
      .update(contentPostsTable)
      .set({
        status: "published",
        updatedAt: publishedAt,
      })
      .where(eq(contentPostsTable.id, post!.id));

    await db.insert(automationEventsTable).values({
      workspaceId: job.workspaceId,
      severity: "info",
      eventType: "instagram_post_published",
      entityType: "published_media",
      entityId: job.id,
      message: `Published "${version!.title}" (v${version!.versionNumber}) to @${account.username} (IG Media ID: ${publishedIgMediaId}).`,
    });

    return {
      jobId: job.id,
      finalStatus: "published",
      igMediaId: publishedIgMediaId,
    };
  } catch (err) {
    const isMetaErr = err instanceof MetaGraphPublishError;
    const message =
      err instanceof Error ? err.message : "Unknown publishing error.";

    if (isMetaErr && err.isAuthError) {
      await db
        .update(socialAccountsTable)
        .set({ connectionStatus: "revoked", updatedAt: new Date() })
        .where(eq(socialAccountsTable.id, account.id));

      await db
        .update(publishingJobsTable)
        .set({
          status: "blocked_auth",
          lastErrorCode: err.metaErrorCode ?? "AUTH_ERROR",
          lastErrorMessage: message,
          lockedAt: null,
          lockedBy: null,
          updatedAt: new Date(),
        })
        .where(eq(publishingJobsTable.id, job.id));

      await db.insert(automationEventsTable).values({
        workspaceId: job.workspaceId,
        severity: "error",
        eventType: "instagram_auth_revoked",
        entityType: "social_account",
        entityId: account.id,
        message: `Instagram token for @${account.username} was rejected by Meta (${err.metaErrorCode ?? "401"}). Reconnect in Settings.`,
      });

      return { jobId: job.id, finalStatus: "blocked_auth", error: message };
    }

    const canRetry =
      isMetaErr && err.isRetryable && attemptNumber < job.maxAttempts;
    const nextRetryAt = canRetry
      ? new Date(Date.now() + attemptNumber * 5 * 60 * 1000)
      : null;
    const finalStatus: PublishingJob["status"] = canRetry
      ? "scheduled"
      : "failed";

    await db
      .update(publishingJobsTable)
      .set({
        status: finalStatus,
        nextRetryAt,
        lastErrorCode: isMetaErr
          ? (err.metaErrorCode ?? `HTTP_${err.httpStatus ?? "NET"}`)
          : "PUBLISH_ERROR",
        lastErrorMessage: message,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(publishingJobsTable.id, job.id));

    if (finalStatus === "failed") {
      await db
        .update(contentPostsTable)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(contentPostsTable.id, post!.id));
    }

    return { jobId: job.id, finalStatus, error: message };
  }
}

export async function processDuePublishingJobs(params?: {
  workspaceId?: string;
  workerId?: string;
}): Promise<{
  processedCount: number;
  results: Array<{
    jobId: string;
    finalStatus: PublishingJob["status"];
    igMediaId?: string | null;
    error?: string | null;
  }>;
}> {
  const now = new Date();
  const conditions = [
    inArray(publishingJobsTable.status, ["scheduled", "queued"]),
    lte(publishingJobsTable.scheduledFor, now),
  ];
  if (params?.workspaceId) {
    conditions.push(eq(publishingJobsTable.workspaceId, params.workspaceId));
  }

  const dueJobs = await db
    .select({ id: publishingJobsTable.id, nextRetryAt: publishingJobsTable.nextRetryAt })
    .from(publishingJobsTable)
    .where(and(...conditions))
    .orderBy(asc(publishingJobsTable.scheduledFor))
    .limit(20);

  const eligible = dueJobs.filter(
    (j) => !j.nextRetryAt || j.nextRetryAt.getTime() <= now.getTime(),
  );

  const results: Array<{
    jobId: string;
    finalStatus: PublishingJob["status"];
    igMediaId?: string | null;
    error?: string | null;
  }> = [];

  for (const job of eligible) {
    const res = await executePublishingJob(job.id, params?.workerId);
    results.push(res);
  }

  return {
    processedCount: results.length,
    results,
  };
}
