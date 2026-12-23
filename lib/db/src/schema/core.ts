import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  integer,
  boolean,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export interface ContentPillarConfig {
  key: string;
  label: string;
  weight: number;
}

export interface FormatRotationPolicyConfig {
  dailyItemTarget: number;
  weeklySchedule: Record<string, "reel" | "carousel" | "single_image">;
}

export interface StudioDefaultsConfig {
  templateId?: string;
  theme?: string;
  fontFamily?: string;
  motionMode?: string;
  audioMode?: string;
  voiceId?: string;
}

export interface VisualTokensConfig {
  background: string;
  primaryText: string;
  redAccent: string;
  greenAccent: string;
  fontHeading: string;
  fontBody: string;
  logoDataUrl?: string | null;
  studioDefaults?: StudioDefaultsConfig;
}

export interface PostingWindowIstConfig {
  preferredHour: number;
  preferredMinute: number;
}

export const workspacesTable = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembersTable = pgTable(
  "workspace_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    role: text("role").$type<"owner" | "admin" | "editor" | "viewer">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_workspace_members_workspace_user").on(
      table.workspaceId,
      table.userId,
    ),
    index("idx_workspace_members_user_workspace").on(
      table.userId,
      table.workspaceId,
    ),
  ],
);

export const brandProfilesTable = pgTable("brand_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .unique()
    .references(() => workspacesTable.id, { onDelete: "cascade" }),
  brandName: text("brand_name").notNull().default("Learntagus"),
  voiceGuidelines: text("voice_guidelines").notNull(),
  targetAudience: text("target_audience").notNull(),
  contentPillars: jsonb("content_pillars").$type<ContentPillarConfig[]>().notNull(),
  formatRotationPolicy: jsonb("format_rotation_policy")
    .$type<FormatRotationPolicyConfig>()
    .notNull(),
  visualTokens: jsonb("visual_tokens").$type<VisualTokensConfig>().notNull(),
  defaultHashtags: text("default_hashtags").array().notNull().default([]),
  defaultCta: text("default_cta"),
  postingWindowIst: jsonb("posting_window_ist")
    .$type<PostingWindowIstConfig>()
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const brandTemplatesTable = pgTable(
  "brand_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    format: text("format").$type<"reel" | "carousel" | "single_image">().notNull(),
    templateKey: text("template_key").notNull(),
    version: integer("version").notNull().default(1),
    config: jsonb("config").$type<Record<string, unknown>>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_brand_templates_workspace_key_version").on(
      table.workspaceId,
      table.templateKey,
      table.version,
    ),
    index("idx_brand_templates_workspace_format").on(
      table.workspaceId,
      table.format,
      table.isActive,
    ),
  ],
);

export const automationRunsTable = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    workerName: text("worker_name")
      .$type<
        | "topic-discovery"
        | "content-generation"
        | "media-rendering"
        | "quality-validation"
        | "publishing"
        | "analytics"
      >()
      .notNull(),
    triggerSource: text("trigger_source")
      .$type<"scheduled_deployment" | "n8n" | "manual_api" | "retry">()
      .notNull(),
    status: text("status")
      .$type<"queued" | "running" | "succeeded" | "failed" | "partial">()
      .notNull(),
    idempotencyKey: text("idempotency_key").unique(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    summary: jsonb("summary").$type<Record<string, unknown> | null>(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_automation_runs_workspace_worker_created").on(
      table.workspaceId,
      table.workerName,
      table.createdAt,
    ),
  ],
);

export const automationEventsTable = pgTable(
  "automation_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    automationRunId: uuid("automation_run_id").references(
      () => automationRunsTable.id,
      { onDelete: "cascade" },
    ),
    severity: text("severity").$type<"info" | "warning" | "error">().notNull(),
    eventType: text("event_type").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    message: text("message").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_automation_events_workspace_severity_created").on(
      table.workspaceId,
      table.severity,
      table.createdAt,
    ),
  ],
);

export type Workspace = typeof workspacesTable.$inferSelect;
export type WorkspaceMember = typeof workspaceMembersTable.$inferSelect;
export type BrandProfile = typeof brandProfilesTable.$inferSelect;
export type BrandTemplate = typeof brandTemplatesTable.$inferSelect;
export type AutomationRun = typeof automationRunsTable.$inferSelect;
export type AutomationEvent = typeof automationEventsTable.$inferSelect;
