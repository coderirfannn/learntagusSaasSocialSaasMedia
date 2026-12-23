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
  encryptSecretToken,
  generateOAuthStateToken,
} from "@workspace/instagram-adapter";
import {
  buildYouTubeAuthorizationUrl,
  exchangeYouTubeCodeForTokens,
  fetchYouTubeChannel,
  getYouTubeOAuthReadiness,
} from "../lib/youtube-adapter";
import { requireAuth, requireRole } from "../middlewares/auth";

const router: IRouter = Router();

function getRequestOrigin(req: Request): string | undefined {
  const host = req.get("x-forwarded-host") || req.get("host");
  if (!host) return undefined;
  const proto = req.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

function serializeYouTubeAccount(a: SocialAccount) {
  return {
    id: a.id,
    platform: a.platform,
    externalAccountId: a.externalAccountId,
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

router.get("/integrations/youtube/status", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const readiness = getYouTubeOAuthReadiness(getRequestOrigin(req));
    const accounts = await db
      .select()
      .from(socialAccountsTable)
      .where(
        and(
          eq(socialAccountsTable.workspaceId, auth.workspace.id),
          eq(socialAccountsTable.platform, "youtube"),
        ),
      )
      .orderBy(desc(socialAccountsTable.createdAt));

    res.json({
      configured: readiness.configured,
      missingEnvVars: readiness.missingEnvVars,
      callbackUrl: readiness.callbackUrl,
      requiredScopes: readiness.requiredScopes,
      accounts: accounts.map(serializeYouTubeAccount),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to get YouTube integration status");
    res.status(500).json({ error: "Failed to load YouTube status.", code: "INTERNAL_ERROR" });
  }
});

router.post(
  "/integrations/youtube/oauth/start",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const readiness = getYouTubeOAuthReadiness(getRequestOrigin(req));
      if (!readiness.configured) {
        res.status(400).json({
          error: `Google OAuth is not configured. Missing: ${readiness.missingEnvVars.join(", ")}`,
          code: "OAUTH_NOT_CONFIGURED",
        });
        return;
      }

      const state = generateOAuthStateToken();
      await db.insert(oauthStatesTable).values({
        state,
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        platform: "youtube",
        expiresAt: new Date(Date.now() + 10 * 60_000),
      });

      const authorizationUrl = buildYouTubeAuthorizationUrl({
        clientId: readiness.clientId,
        redirectUri: readiness.callbackUrl,
        state,
      });

      res.json({ authorizationUrl });
    } catch (err) {
      req.log.error({ err }, "Failed to start YouTube OAuth");
      res.status(500).json({ error: "Failed to start YouTube OAuth.", code: "INTERNAL_ERROR" });
    }
  },
);

router.get("/integrations/youtube/callback", async (req, res) => {
  const code = typeof req.query["code"] === "string" ? req.query["code"] : "";
  const state = typeof req.query["state"] === "string" ? req.query["state"] : "";
  const oauthErr = typeof req.query["error"] === "string" ? req.query["error"] : "";

  if (oauthErr) {
    res.redirect(`/settings?youtube=error&reason=${encodeURIComponent(oauthErr)}`);
    return;
  }
  if (!code || !state) {
    res.redirect(`/settings?youtube=error&reason=${encodeURIComponent("Missing OAuth code or state")}`);
    return;
  }

  try {
    const [stateRow] = await db
      .select()
      .from(oauthStatesTable)
      .where(
        and(
          eq(oauthStatesTable.state, state),
          eq(oauthStatesTable.platform, "youtube"),
        ),
      )
      .limit(1);

    if (!stateRow || stateRow.consumedAt || stateRow.expiresAt.getTime() < Date.now()) {
      res.redirect(`/settings?youtube=error&reason=${encodeURIComponent("OAuth state expired or invalid")}`);
      return;
    }

    await db
      .update(oauthStatesTable)
      .set({ consumedAt: new Date() })
      .where(eq(oauthStatesTable.state, stateRow.state));

    const readiness = getYouTubeOAuthReadiness(getRequestOrigin(req));
    const tokens = await exchangeYouTubeCodeForTokens({
      code,
      clientId: readiness.clientId,
      clientSecret: readiness.clientSecret,
      redirectUri: readiness.callbackUrl,
    });

    const channel = await fetchYouTubeChannel(tokens.accessToken);
    const expiresAt = new Date(Date.now() + tokens.expiresInSeconds * 1000);

    const [existing] = await db
      .select()
      .from(socialAccountsTable)
      .where(
        and(
          eq(socialAccountsTable.workspaceId, stateRow.workspaceId),
          eq(socialAccountsTable.platform, "youtube"),
          eq(socialAccountsTable.externalAccountId, channel.channelId),
        ),
      )
      .limit(1);

    let accountId: string;
    if (existing) {
      await db
        .update(socialAccountsTable)
        .set({
          username: channel.handle,
          accountType: "YOUTUBE_CHANNEL",
          profilePictureUrl: channel.profilePictureUrl,
          connectionStatus: "connected",
          scopes: tokens.scopes,
          tokenExpiresAt: expiresAt,
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(socialAccountsTable.id, existing.id));
      accountId = existing.id;
    } else {
      const [inserted] = await db
        .insert(socialAccountsTable)
        .values({
          workspaceId: stateRow.workspaceId,
          platform: "youtube",
          externalAccountId: channel.channelId,
          username: channel.handle,
          accountType: "YOUTUBE_CHANNEL",
          profilePictureUrl: channel.profilePictureUrl,
          connectionStatus: "connected",
          scopes: tokens.scopes,
          tokenExpiresAt: expiresAt,
          lastSyncedAt: new Date(),
        })
        .returning();
      accountId = inserted!.id;
    }

    const encrypted = encryptSecretToken(
      JSON.stringify({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      }),
    );

    const [existingCred] = await db
      .select()
      .from(socialCredentialsTable)
      .where(eq(socialCredentialsTable.socialAccountId, accountId))
      .limit(1);

    if (existingCred) {
      await db
        .update(socialCredentialsTable)
        .set({
          accessTokenCiphertext: encrypted.ciphertext,
          accessTokenIv: encrypted.iv,
          accessTokenAuthTag: encrypted.authTag,
          expiresAt,
          rotatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(socialCredentialsTable.id, existingCred.id));
    } else {
      await db.insert(socialCredentialsTable).values({
        workspaceId: stateRow.workspaceId,
        socialAccountId: accountId,
        accessTokenCiphertext: encrypted.ciphertext,
        accessTokenIv: encrypted.iv,
        accessTokenAuthTag: encrypted.authTag,
        expiresAt,
      });
    }

    await db.insert(automationEventsTable).values({
      workspaceId: stateRow.workspaceId,
      severity: "info",
      eventType: "youtube_connected",
      entityType: "social_account",
      entityId: accountId,
      message: `Connected YouTube channel @${channel.handle} (${channel.channelId}).`,
    });

    res.redirect("/settings?youtube=connected");
  } catch (err) {
    req.log.error({ err }, "YouTube OAuth callback failed");
    const msg = err instanceof Error ? err.message : "YouTube connection failed";
    res.redirect(`/settings?youtube=error&reason=${encodeURIComponent(msg)}`);
  }
});

router.delete(
  "/integrations/youtube/accounts/:id",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const id = String(req.params["id"] ?? "");
      const [updated] = await db
        .update(socialAccountsTable)
        .set({ connectionStatus: "disconnected", updatedAt: new Date() })
        .where(
          and(
            eq(socialAccountsTable.workspaceId, auth.workspace.id),
            eq(socialAccountsTable.id, id),
            eq(socialAccountsTable.platform, "youtube"),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: "YouTube account not found.", code: "NOT_FOUND" });
        return;
      }
      res.json({ ok: true, id: updated.id });
    } catch (err) {
      req.log.error({ err }, "Failed to disconnect YouTube account");
      res.status(500).json({ error: "Failed to disconnect YouTube account.", code: "INTERNAL_ERROR" });
    }
  },
);

export default router;
