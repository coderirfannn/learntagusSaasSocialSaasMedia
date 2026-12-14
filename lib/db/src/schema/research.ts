import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  numeric,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";

export const researchRunsTable = pgTable(
  "research_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    triggerType: text("trigger_type")
      .$type<"scheduled" | "manual" | "n8n">()
      .notNull(),
    status: text("status")
      .$type<"queued" | "running" | "completed" | "failed">()
      .notNull(),
    pillarFocus: text("pillar_focus"),
    topicsDiscovered: integer("topics_discovered").notNull().default(0),
    topicsAccepted: integer("topics_accepted").notNull().default(0),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_research_runs_workspace_created").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const researchSourcesTable = pgTable(
  "research_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sourceType: text("source_type")
      .$type<"rss" | "documentation" | "curriculum" | "trend_query" | "manual_seed">()
      .notNull(),
    url: text("url"),
    pillar: text("pillar").notNull(),
    reliabilityWeight: numeric("reliability_weight", { precision: 3, scale: 2 })
      .notNull()
      .default("1.00"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_research_sources_workspace_active").on(
      table.workspaceId,
      table.isActive,
      table.pillar,
    ),
  ],
);

export const contentTopicsTable = pgTable(
  "content_topics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    researchRunId: uuid("research_run_id").references(() => researchRunsTable.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    normalizedSlug: text("normalized_slug").notNull(),
    pillar: text("pillar").notNull(),
    summary: text("summary").notNull(),
    recommendedFormat: text("recommended_format")
      .$type<"reel" | "carousel" | "single_image">()
      .notNull(),
    scoreRelevance: numeric("score_relevance", { precision: 4, scale: 2 }).notNull(),
    scoreEducational: numeric("score_educational", { precision: 4, scale: 2 }).notNull(),
    scoreOriginality: numeric("score_originality", { precision: 4, scale: 2 }).notNull(),
    scoreEvidence: numeric("score_evidence", { precision: 4, scale: 2 }).notNull(),
    scoreBrandFit: numeric("score_brand_fit", { precision: 4, scale: 2 }).notNull(),
    compositeScore: numeric("composite_score", { precision: 4, scale: 2 }).notNull(),
    status: text("status")
      .$type<"discovered" | "shortlisted" | "prioritized" | "used" | "rejected" | "duplicate">()
      .notNull(),
    priorityBoost: integer("priority_boost").notNull().default(0),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_content_topics_workspace_slug").on(
      table.workspaceId,
      table.normalizedSlug,
    ),
    index("idx_content_topics_workspace_status_score").on(
      table.workspaceId,
      table.status,
      table.priorityBoost,
      table.compositeScore,
    ),
  ],
);

export const topicEvidenceTable = pgTable(
  "topic_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => contentTopicsTable.id, { onDelete: "cascade" }),
    researchSourceId: uuid("research_source_id").references(
      () => researchSourcesTable.id,
      { onDelete: "set null" },
    ),
    sourceTitle: text("source_title").notNull(),
    sourceUrl: text("source_url"),
    excerpt: text("excerpt").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_topic_evidence_topic").on(table.topicId, table.capturedAt),
  ],
);

export const topicFeedbackTable = pgTable(
  "topic_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => contentTopicsTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    action: text("action")
      .$type<"prioritize" | "reject" | "restore" | "note">()
      .notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_topic_feedback_topic").on(table.topicId, table.createdAt),
  ],
);

export type ResearchRun = typeof researchRunsTable.$inferSelect;
export type ResearchSource = typeof researchSourcesTable.$inferSelect;
export type ContentTopic = typeof contentTopicsTable.$inferSelect;
export type TopicEvidence = typeof topicEvidenceTable.$inferSelect;
export type TopicFeedback = typeof topicFeedbackTable.$inferSelect;
