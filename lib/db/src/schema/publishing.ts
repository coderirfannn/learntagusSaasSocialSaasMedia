import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";
import { contentPostsTable, contentVersionsTable } from "./content";
import { socialAccountsTable } from "./approvals";

export type PublishingJobStatus =
  | "scheduled"
  | "queued"
  | "creating_containers"
  | "waiting_container_ready"
  | "publishing"
  | "reconciling"
  | "published"
  | "failed"
  | "cancelled"
  | "blocked_auth";

export type PublishingAttemptPhase =
  | "verify_approval"
  | "create_container"
  | "poll_container"
  | "publish_media"
  | "reconcile";

export type PublishingAttemptOutcome =
  | "success"
  | "retryable_error"
  | "fatal_error"
  | "timeout_ambiguous";

export type PublishedMediaType = "REELS" | "CAROUSEL_ALBUM" | "IMAGE";

export const publishingJobsTable = pgTable(
  "publishing_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccountsTable.id, { onDelete: "restrict" }),
    contentPostId: uuid("content_post_id")
      .notNull()
      .references(() => contentPostsTable.id, { onDelete: "restrict" }),
    approvedVersionId: uuid("approved_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "restrict" }),
    approvedContentHash: text("approved_content_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    status: text("status")
      .$type<PublishingJobStatus>()
      .notNull()
      .default("scheduled"),
    igContainerId: text("ig_container_id"),
    igChildContainerIds: jsonb("ig_child_container_ids").$type<string[] | null>(),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedBy: text("locked_by"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_publishing_jobs_status_scheduled").on(
      table.status,
      table.scheduledFor,
    ),
    index("idx_publishing_jobs_workspace_scheduled").on(
      table.workspaceId,
      table.scheduledFor,
    ),
  ],
);

export const publishingAttemptsTable = pgTable(
  "publishing_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    publishingJobId: uuid("publishing_job_id")
      .notNull()
      .references(() => publishingJobsTable.id, { onDelete: "cascade" }),
    attemptNumber: integer("attempt_number").notNull(),
    phase: text("phase").$type<PublishingAttemptPhase>().notNull(),
    httpStatus: integer("http_status"),
    metaErrorCode: text("meta_error_code"),
    metaErrorSubcode: text("meta_error_subcode"),
    requestSummary: jsonb("request_summary").$type<Record<string, unknown> | null>(),
    responseSummary: jsonb("response_summary").$type<Record<string, unknown> | null>(),
    outcome: text("outcome").$type<PublishingAttemptOutcome>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_publishing_attempts_job_started").on(
      table.publishingJobId,
      table.startedAt,
    ),
  ],
);

export const publishedMediaTable = pgTable(
  "published_media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccountsTable.id, { onDelete: "restrict" }),
    contentPostId: uuid("content_post_id")
      .notNull()
      .references(() => contentPostsTable.id, { onDelete: "restrict" }),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "restrict" }),
    publishingJobId: uuid("publishing_job_id")
      .notNull()
      .unique()
      .references(() => publishingJobsTable.id, { onDelete: "restrict" }),
    igMediaId: text("ig_media_id").notNull().unique(),
    igPermalink: text("ig_permalink"),
    mediaType: text("media_type").$type<PublishedMediaType>().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_published_media_workspace_published").on(
      table.workspaceId,
      table.publishedAt,
    ),
  ],
);

export type PublishingJob = typeof publishingJobsTable.$inferSelect;
export type PublishingAttempt = typeof publishingAttemptsTable.$inferSelect;
export type PublishedMedia = typeof publishedMediaTable.$inferSelect;
