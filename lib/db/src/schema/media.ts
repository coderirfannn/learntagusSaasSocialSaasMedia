import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  timestamp,
  jsonb,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";
import { contentPostsTable, contentVersionsTable } from "./content";

export const mediaAssetsTable = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    assetType: text("asset_type").notNull(), // 'reel_video' | 'reel_cover' | 'carousel_slide' | 'single_image' | 'voiceover_audio' | 'background_music'
    storageBucket: text("storage_bucket").notNull(),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSizeBytes: bigint("file_size_bytes", { mode: "number" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    sha256Checksum: text("sha256_checksum").notNull(),
    licenseMetadata: jsonb("license_metadata").$type<Record<
      string,
      unknown
    > | null>(),
    renderStatus: text("render_status").notNull().default("ready"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_media_assets_bucket_path").on(
      table.storageBucket,
      table.storagePath,
    ),
    index("idx_media_assets_workspace_created").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const contentAssetLinksTable = pgTable(
  "content_asset_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "cascade" }),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssetsTable.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // 'primary_video' | 'cover_image' | 'carousel_slide' | 'single_image' | 'audio_track'
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_asset_links_version_role_order").on(
      table.contentVersionId,
      table.role,
      table.sortOrder,
    ),
    index("idx_content_asset_links_version").on(
      table.contentVersionId,
      table.role,
      table.sortOrder,
    ),
  ],
);

export const renderJobsTable = pgTable(
  "render_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentPostId: uuid("content_post_id")
      .notNull()
      .references(() => contentPostsTable.id, { onDelete: "cascade" }),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersionsTable.id, { onDelete: "cascade" }),
    format: text("format").notNull(), // 'reel' | 'carousel' | 'single_image'
    status: text("status").notNull().default("queued"), // 'queued' | 'rendering' | 'completed' | 'failed'
    assetsProduced: integer("assets_produced").notNull().default(0),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_render_jobs_workspace_post").on(
      table.workspaceId,
      table.contentPostId,
      table.createdAt,
    ),
    index("idx_render_jobs_status").on(table.status, table.createdAt),
  ],
);

export type MediaAsset = typeof mediaAssetsTable.$inferSelect;
export type ContentAssetLink = typeof contentAssetLinksTable.$inferSelect;
export type RenderJob = typeof renderJobsTable.$inferSelect;
