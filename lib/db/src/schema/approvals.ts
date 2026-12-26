import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { workspacesTable } from "./core";
import { contentPostsTable, contentVersionsTable } from "./content";

export const socialAccountsTable = pgTable(
  "social_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(), // 'instagram'
    externalAccountId: text("external_account_id").notNull(),
    facebookPageId: text("facebook_page_id"),
    username: text("username").notNull(),
    accountType: text("account_type"), // 'BUSINESS' | 'MEDIA_CREATOR'
    profilePictureUrl: text("profile_picture_url"),
    connectionStatus: text("connection_status").notNull().default("connected"),
    scopes: text("scopes").array().notNull().default([]),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_social_accounts_workspace_platform_ext").on(
      table.workspaceId,
      table.platform,
      table.externalAccountId,
    ),
    index("idx_social_accounts_workspace").on(
      table.workspaceId,
      table.platform,
    ),
  ],
);

export const socialCredentialsTable = pgTable("social_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspacesTable.id, { onDelete: "cascade" }),
  socialAccountId: uuid("social_account_id")
    .notNull()
    .unique()
    .references(() => socialAccountsTable.id, { onDelete: "cascade" }),
  accessTokenCiphertext: text("access_token_ciphertext").notNull(),
  accessTokenIv: text("access_token_iv").notNull(),
  accessTokenAuthTag: text("access_token_auth_tag").notNull(),
  encryptionKeyVersion: text("encryption_key_version").notNull().default("v1"),
  tokenType: text("token_type").notNull().default("bearer"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  rotatedAt: timestamp("rotated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const oauthStatesTable = pgTable(
  "oauth_states",
  {
    state: text("state").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    platform: text("platform").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_oauth_states_expires").on(table.expiresAt)],
);

export const contentApprovalsTable = pgTable(
  "content_approvals",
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
    decision: text("decision").notNull(), // 'approved' | 'rejected' | 'regeneration_requested' | 'invalidated_by_edit'
    decidedBy: uuid("decided_by").notNull(),
    notes: text("notes"),
    versionContentHash: text("version_content_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_content_approvals_post_created").on(
      table.contentPostId,
      table.createdAt,
    ),
    index("idx_content_approvals_workspace").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export type SocialAccount = typeof socialAccountsTable.$inferSelect;
export type SocialCredential = typeof socialCredentialsTable.$inferSelect;
export type OAuthState = typeof oauthStatesTable.$inferSelect;
export type ContentApproval = typeof contentApprovalsTable.$inferSelect;

export const aiUsageLogsTable = pgTable(
  "ai_usage_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    contentPostId: uuid("content_post_id"),
    postTitle: text("post_title"),
    operation: text("operation").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    charactersUsed: integer("characters_used").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_ai_usage_logs_ws_created").on(table.workspaceId, table.createdAt),
  ],
);

export type AiUsageLog = typeof aiUsageLogsTable.$inferSelect;
