import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  numeric,
  date,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";
import { socialAccountsTable } from "./approvals";
import { publishedMediaTable } from "./publishing";

export type AnalyticsReportType = "weekly" | "monthly" | "custom";

export const mediaInsightsTable = pgTable(
  "media_insights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    publishedMediaId: uuid("published_media_id")
      .notNull()
      .references(() => publishedMediaTable.id, { onDelete: "cascade" }),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reach: integer("reach"),
    impressions: integer("impressions"),
    likes: integer("likes"),
    comments: integer("comments"),
    saves: integer("saves"),
    shares: integer("shares"),
    views: integer("views"),
    avgWatchTimeMs: integer("avg_watch_time_ms"),
    totalWatchTimeMs: bigint("total_watch_time_ms", { mode: "number" }),
    engagementRate: numeric("engagement_rate", { precision: 6, scale: 4 }),
    rawMetrics: jsonb("raw_metrics")
      .$type<Record<string, unknown>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_media_insights_media_captured").on(
      table.publishedMediaId,
      table.capturedAt,
    ),
    index("idx_media_insights_workspace_captured").on(
      table.workspaceId,
      table.capturedAt,
    ),
  ],
);

export const accountInsightsTable = pgTable(
  "account_insights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccountsTable.id, { onDelete: "cascade" }),
    metricDate: date("metric_date").notNull(),
    followersCount: integer("followers_count"),
    followsCount: integer("follows_count"),
    mediaCount: integer("media_count"),
    reachDay: integer("reach_day"),
    profileViewsDay: integer("profile_views_day"),
    rawMetrics: jsonb("raw_metrics")
      .$type<Record<string, unknown>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_account_insights_account_date").on(
      table.socialAccountId,
      table.metricDate,
    ),
  ],
);

export const analyticsReportsTable = pgTable(
  "analytics_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccountsTable.id, { onDelete: "cascade" }),
    reportType: text("report_type").$type<AnalyticsReportType>().notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    summaryMetrics: jsonb("summary_metrics")
      .$type<Record<string, unknown>>()
      .notNull(),
    topPerformingMediaIds: uuid("top_performing_media_ids")
      .array()
      .notNull()
      .default([]),
    narrativeSummary: text("narrative_summary"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_analytics_reports_period").on(
      table.socialAccountId,
      table.reportType,
      table.periodStart,
      table.periodEnd,
    ),
  ],
);

export const contentPerformanceScoresTable = pgTable(
  "content_performance_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    publishedMediaId: uuid("published_media_id")
      .notNull()
      .unique()
      .references(() => publishedMediaTable.id, { onDelete: "cascade" }),
    format: text("format").notNull(),
    pillar: text("pillar").notNull(),
    scoreOverall: numeric("score_overall", { precision: 5, scale: 2 }).notNull(),
    scoreComponents: jsonb("score_components")
      .$type<Record<string, unknown>>()
      .notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export type MediaInsight = typeof mediaInsightsTable.$inferSelect;
export type AccountInsight = typeof accountInsightsTable.$inferSelect;
export type AnalyticsReport = typeof analyticsReportsTable.$inferSelect;
export type ContentPerformanceScore = typeof contentPerformanceScoresTable.$inferSelect;
