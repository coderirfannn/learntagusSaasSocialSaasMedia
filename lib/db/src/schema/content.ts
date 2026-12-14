import {
  pgTable,
  uuid,
  text,
  integer,
  date,
  timestamp,
  jsonb,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";
import { contentTopicsTable } from "./research";

export const contentPostsTable = pgTable(
  "content_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id"),
    topicId: uuid("topic_id").references(() => contentTopicsTable.id, {
      onDelete: "set null",
    }),
    format: text("format").notNull(), // 'reel' | 'carousel' | 'single_image'
    targetDate: date("target_date"), // YYYY-MM-DD in Asia/Kolkata
    status: text("status").notNull().default("draft"),
    currentVersionId: uuid("current_version_id"),
    approvedVersionId: uuid("approved_version_id"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_content_posts_workspace_status_date").on(
      table.workspaceId,
      table.status,
      table.targetDate,
    ),
    index("idx_content_posts_workspace_created").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const contentVersionsTable = pgTable(
  "content_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentPostId: uuid("content_post_id")
      .notNull()
      .references(() => contentPostsTable.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    title: text("title").notNull(),
    hook: text("hook"),
    caption: text("caption").notNull(),
    hashtags: text("hashtags").array().notNull().default([]),
    cta: text("cta"),
    structuredPayload: jsonb("structured_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    contentHash: text("content_hash").notNull(),
    aiProvider: text("ai_provider"),
    aiModel: text("ai_model"),
    qaReport: jsonb("qa_report").$type<Record<string, unknown> | null>(),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_versions_post_number").on(
      table.contentPostId,
      table.versionNumber,
    ),
    index("idx_content_versions_workspace_post").on(
      table.workspaceId,
      table.contentPostId,
      table.versionNumber,
    ),
  ],
);

export const contentSlidesTable = pgTable(
  "content_slides",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "cascade" }),
    slideIndex: integer("slide_index").notNull(),
    slideRole: text("slide_role").notNull(),
    headline: text("headline").notNull(),
    bodyText: text("body_text"),
    codeSnippet: text("code_snippet"),
    visualNotes: text("visual_notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_slides_version_index").on(
      table.contentVersionId,
      table.slideIndex,
    ),
    index("idx_content_slides_version").on(
      table.contentVersionId,
      table.slideIndex,
    ),
  ],
);

export const contentScenesTable = pgTable(
  "content_scenes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "cascade" }),
    sceneIndex: integer("scene_index").notNull(),
    startMs: integer("start_ms").notNull(),
    durationMs: integer("duration_ms").notNull(),
    narrationText: text("narration_text").notNull(),
    subtitleText: text("subtitle_text").notNull(),
    onScreenText: text("on_screen_text"),
    visualCue: text("visual_cue"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_scenes_version_index").on(
      table.contentVersionId,
      table.sceneIndex,
    ),
    index("idx_content_scenes_version").on(
      table.contentVersionId,
      table.sceneIndex,
    ),
  ],
);

export type ContentPost = typeof contentPostsTable.$inferSelect;
export type ContentVersion = typeof contentVersionsTable.$inferSelect;
export type ContentSlide = typeof contentSlidesTable.$inferSelect;
export type ContentScene = typeof contentScenesTable.$inferSelect;
