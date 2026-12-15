import { Router, type IRouter, type Request } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  db,
  socialAccountsTable,
  socialCredentialsTable,
  oauthStatesTable,
  automationEventsTable,
  type SocialAccount,
} from "@workspace/db";
import {
  buildMetaAuthorizationUrl,
  encryptSecretToken,
  exchangeCodeForLongLivedToken,
  generateOAuthStateToken,
  getMetaOAuthConfig,
  getMetaOAuthReadiness,
  META_REQUIRED_SCOPES,
  resolveInstagramBusinessAccount,
} from "@workspace/instagram-adapter";
import { requireAuth, requireRole } from "../middlewares/auth";

const router: IRouter = Router();

function getRequestOrigin(req: Request): string | undefined {
  const host = req.get("x-forwarded-host") || req.get("host");
  if (!host) return undefined;
  const proto = req.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

function serializeSocialAccount(a: SocialAccount) {
  return {
    id: a.id,
    platform: a.platform,
    externalAccountId: a.externalAccountId,
    facebookPageId: a.facebookPageId ?? null,
    username: a.username,
    accountType: a.accountType ?? null,
    profilePictureUrl: a.profilePictureUrl ?? null,
    connectionStatus: a.connectionStatus,
    scopes: a.scopes,
    tokenExpiresAt: a.tokenExpiresAt ? a.tokenExpiresAt.toISOString() : null,
    lastSyncedAt: a.lastSyncedAt ? a.lastSyncedAt.toISOString() : null,
    createdAt: a.createdAt.toISOString(),
  };
}

router.get("/integrations/instagram/status", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const readiness = getMetaOAuthReadiness(getRequestOrigin(req));
    const accounts = await db
      .select()
      .from(socialAccountsTable)
      .where(
        and(
          eq(socialAccountsTable.workspaceId, auth.workspace.id),
          eq(socialAccountsTable.platform, "instagram"),
        ),
      )
      .orderBy(desc(socialAccountsTable.createdAt));

    res.json({
      ...readiness,
      accounts: accounts.map(serializeSocialAccount),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load Instagram integration status");
    res.status(500).json({
      error: "Failed to load Instagram integration status.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/integrations/instagram/connect",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const origin = getRequestOrigin(req);
      const readiness = getMetaOAuthReadiness(origin);

      if (!readiness.configured) {
        res.status(400).json({
          error: `Meta Instagram OAuth is not configured yet. Missing secrets: ${readiness.missingEnvVars.join(", ")}.`,
          code: "META_OAUTH_NOT_CONFIGURED",
        });
        return;
      }

      const config = getMetaOAuthConfig(origin);
      const state = generateOAuthStateToken();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min TTL

      await db.insert(oauthStatesTable).values({
        state,
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        platform: "instagram",
        expiresAt,
      });

      const authorizationUrl = buildMetaAuthorizationUrl({
        appId: config.appId,
        redirectUri: config.redirectUri,
        state,
      });

      res.json({
        authorizationUrl,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to initialize OAuth.";
      req.log.error({ err }, "Failed to start Instagram OAuth");
      res.status(400).json({ error: message, code: "OAUTH_START_FAILED" });
    }
  },
);

/**
 * Official Meta OAuth 2.0 server-side callback.
 * Validates one-time CSRF state, exchanges code for 60-day long-lived token,
 * resolves linked Instagram Professional account, encrypts token with AES-256-GCM
 * into social_credentials, and redirects browser to /settings (never exposes tokens).
 */
router.get("/integrations/instagram/callback", async (req, res) => {
  const code = typeof req.query["code"] === "string" ? req.query["code"] : "";
  const state =
    typeof req.query["state"] === "string" ? req.query["state"] : "";
  const oauthError =
    typeof req.query["error_description"] === "string"
      ? req.query["error_description"]
      : typeof req.query["error"] === "string"
        ? req.query["error"]
        : "";

  if (oauthError) {
    res.redirect(
      `/settings?instagram=error&reason=${encodeURIComponent(oauthError.slice(0, 200))}`,
    );
    return;
  }

  if (!code || !state) {
    res.redirect(
      "/settings?instagram=error&reason=Missing+OAuth+code+or+state",
    );
    return;
  }

  try {
    const [stateRow] = await db
      .select()
      .from(oauthStatesTable)
      .where(eq(oauthStatesTable.state, state))
      .limit(1);

    if (
      !stateRow ||
      stateRow.consumedAt ||
      stateRow.expiresAt.getTime() < Date.now()
    ) {
      res.redirect(
        "/settings?instagram=error&reason=Invalid+or+expired+OAuth+state",
      );
      return;
    }

    // Consume state immediately (one-time use)
    await db
      .update(oauthStatesTable)
      .set({ consumedAt: new Date() })
      .where(eq(oauthStatesTable.state, state));

    const config = getMetaOAuthConfig(getRequestOrigin(req));
    const tokenResult = await exchangeCodeForLongLivedToken({
      appId: config.appId,
      appSecret: config.appSecret,
      redirectUri: config.redirectUri,
      code,
    });

    const igAccount = await resolveInstagramBusinessAccount(
      tokenResult.accessToken,
      { appId: config.appId, appSecret: config.appSecret },
    );
    const encrypted = encryptSecretToken(tokenResult.accessToken);

    const [savedAccount] = await db
      .insert(socialAccountsTable)
      .values({
        workspaceId: stateRow.workspaceId,
        platform: "instagram",
        externalAccountId: igAccount.externalAccountId,
        facebookPageId: igAccount.facebookPageId,
        username: igAccount.username,
        accountType: igAccount.accountType,
        profilePictureUrl: igAccount.profilePictureUrl,
        connectionStatus: "connected",
        scopes: [...META_REQUIRED_SCOPES],
        tokenExpiresAt: tokenResult.expiresAt,
        lastSyncedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          socialAccountsTable.workspaceId,
          socialAccountsTable.platform,
          socialAccountsTable.externalAccountId,
        ],
        set: {
          facebookPageId: igAccount.facebookPageId,
          username: igAccount.username,
          accountType: igAccount.accountType,
          profilePictureUrl: igAccount.profilePictureUrl,
          connectionStatus: "connected",
          scopes: [...META_REQUIRED_SCOPES],
          tokenExpiresAt: tokenResult.expiresAt,
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (savedAccount) {
      await db
        .insert(socialCredentialsTable)
        .values({
          workspaceId: stateRow.workspaceId,
          socialAccountId: savedAccount.id,
          accessTokenCiphertext: encrypted.ciphertext,
          accessTokenIv: encrypted.iv,
          accessTokenAuthTag: encrypted.authTag,
          encryptionKeyVersion: encrypted.keyVersion,
          tokenType: tokenResult.tokenType,
          expiresAt: tokenResult.expiresAt,
          rotatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [socialCredentialsTable.socialAccountId],
          set: {
            accessTokenCiphertext: encrypted.ciphertext,
            accessTokenIv: encrypted.iv,
            accessTokenAuthTag: encrypted.authTag,
            encryptionKeyVersion: encrypted.keyVersion,
            tokenType: tokenResult.tokenType,
            expiresAt: tokenResult.expiresAt,
            rotatedAt: new Date(),
            updatedAt: new Date(),
          },
        });

      await db.insert(automationEventsTable).values({
        workspaceId: stateRow.workspaceId,
        severity: "info",
        eventType: "instagram_connected",
        entityType: "social_account",
        entityId: savedAccount.id,
        message: `Connected Instagram Professional account @${savedAccount.username} (encrypted token stored server-side).`,
      });
    }

    res.redirect("/settings?instagram=connected");
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "OAuth callback failed.";
    req.log.error({ err }, "Instagram OAuth callback failed");
    res.redirect(
      `/settings?instagram=error&reason=${encodeURIComponent(reason.slice(0, 200))}`,
    );
  }
});

router.delete(
  "/integrations/instagram/accounts/:id",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const accountId = String(req.params["id"] ?? "");

      const [account] = await db
        .select()
        .from(socialAccountsTable)
        .where(
          and(
            eq(socialAccountsTable.workspaceId, auth.workspace.id),
            eq(socialAccountsTable.id, accountId),
          ),
        )
        .limit(1);

      if (!account) {
        res.status(404).json({
          error: "Social account not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      await db
        .delete(socialCredentialsTable)
        .where(eq(socialCredentialsTable.socialAccountId, account.id));

      const [updated] = await db
        .update(socialAccountsTable)
        .set({
          connectionStatus: "disconnected",
          tokenExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(socialAccountsTable.id, account.id))
        .returning();

      await db.insert(automationEventsTable).values({
        workspaceId: auth.workspace.id,
        severity: "warning",
        eventType: "instagram_disconnected",
        entityType: "social_account",
        entityId: account.id,
        message: `Disconnected Instagram account @${account.username} and purged encrypted credentials.`,
      });

      res.json(serializeSocialAccount(updated!));
    } catch (err) {
      req.log.error({ err }, "Failed to disconnect Instagram account");
      res.status(500).json({
        error: "Failed to disconnect Instagram account.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

export default router;
