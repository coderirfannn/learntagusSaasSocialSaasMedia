import { isTokenEncryptionConfigured } from "./crypto";

export const META_GRAPH_VERSION = "v21.0";

export const META_REQUIRED_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement",
] as const;

export interface MetaOAuthReadiness {
  configured: boolean;
  missingEnvVars: string[];
  callbackUrl: string;
  requiredScopes: string[];
  graphVersion: string;
}

export interface MetaOAuthConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
}

export function resolveMetaCallbackUrl(requestOrigin?: string): string {
  const explicit = process.env["META_OAUTH_REDIRECT_URI"]?.trim();
  if (explicit) return explicit;
  if (requestOrigin) {
    return `${requestOrigin.replace(/\/+$/, "")}/api/integrations/instagram/callback`;
  }
  const devDomain = process.env["REPLIT_DEV_DOMAIN"]?.trim();
  if (devDomain) {
    return `https://${devDomain}/api/integrations/instagram/callback`;
  }
  return "https://social.learntagus.com/api/integrations/instagram/callback";
}

export function getMetaOAuthReadiness(
  requestOrigin?: string,
): MetaOAuthReadiness {
  const missing: string[] = [];
  if (!process.env["META_APP_ID"]?.trim()) missing.push("META_APP_ID");
  if (!process.env["META_APP_SECRET"]?.trim()) missing.push("META_APP_SECRET");
  if (!isTokenEncryptionConfigured()) missing.push("TOKEN_ENCRYPTION_KEY");

  return {
    configured: missing.length === 0,
    missingEnvVars: missing,
    callbackUrl: resolveMetaCallbackUrl(requestOrigin),
    requiredScopes: [...META_REQUIRED_SCOPES],
    graphVersion: META_GRAPH_VERSION,
  };
}

export function getMetaOAuthConfig(requestOrigin?: string): MetaOAuthConfig {
  const appId = process.env["META_APP_ID"]?.trim();
  const appSecret = process.env["META_APP_SECRET"]?.trim();
  if (!appId || !appSecret) {
    throw new Error(
      "META_APP_ID and META_APP_SECRET must be configured in Secrets before starting Instagram OAuth.",
    );
  }
  return {
    appId,
    appSecret,
    redirectUri: resolveMetaCallbackUrl(requestOrigin),
  };
}

export function buildMetaAuthorizationUrl(params: {
  appId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(
    `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`,
  );
  url.searchParams.set("client_id", params.appId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("state", params.state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", META_REQUIRED_SCOPES.join(","));
  return url.toString();
}

export interface LongLivedTokenResult {
  accessToken: string;
  tokenType: string;
  expiresAt: Date;
}

export async function exchangeCodeForLongLivedToken(params: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<LongLivedTokenResult> {
  // Step 1: Exchange authorization code for short-lived user access token
  const shortUrl = new URL(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`,
  );
  shortUrl.searchParams.set("client_id", params.appId);
  shortUrl.searchParams.set("client_secret", params.appSecret);
  shortUrl.searchParams.set("redirect_uri", params.redirectUri);
  shortUrl.searchParams.set("code", params.code);

  const shortRes = await fetch(shortUrl.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(20_000),
  });
  if (!shortRes.ok) {
    const errText = await shortRes.text().catch(() => "");
    throw new Error(
      `Meta short-lived token exchange failed (${shortRes.status}): ${errText.slice(0, 240)}`,
    );
  }
  const shortJson = (await shortRes.json()) as { access_token?: string };
  if (!shortJson.access_token) {
    throw new Error("Meta did not return an access_token during code exchange.");
  }

  // Step 2: Exchange short-lived token for 60-day long-lived user access token
  const longUrl = new URL(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`,
  );
  longUrl.searchParams.set("grant_type", "fb_exchange_token");
  longUrl.searchParams.set("client_id", params.appId);
  longUrl.searchParams.set("client_secret", params.appSecret);
  longUrl.searchParams.set("fb_exchange_token", shortJson.access_token);

  const longRes = await fetch(longUrl.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(20_000),
  });
  if (!longRes.ok) {
    const errText = await longRes.text().catch(() => "");
    throw new Error(
      `Meta long-lived token exchange failed (${longRes.status}): ${errText.slice(0, 240)}`,
    );
  }
  const longJson = (await longRes.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
  };
  if (!longJson.access_token) {
    throw new Error("Meta did not return a long-lived access_token.");
  }

  const expiresInSec =
    typeof longJson.expires_in === "number" && longJson.expires_in > 0
      ? longJson.expires_in
      : 60 * 24 * 60 * 60; // default 60 days

  return {
    accessToken: longJson.access_token,
    tokenType: longJson.token_type ?? "bearer",
    expiresAt: new Date(Date.now() + expiresInSec * 1000),
  };
}

export interface ResolvedInstagramAccount {
  externalAccountId: string;
  facebookPageId: string;
  username: string;
  accountType: "BUSINESS" | "MEDIA_CREATOR";
  profilePictureUrl: string | null;
}

export async function resolveInstagramBusinessAccount(
  accessToken: string,
  appCreds?: { appId: string; appSecret: string },
): Promise<ResolvedInstagramAccount> {
  type IgNode = {
    id: string;
    username?: string;
    profile_picture_url?: string;
  };
  type PageNode = {
    id: string;
    name?: string;
    access_token?: string;
    instagram_business_account?: IgNode;
    connected_instagram_account?: IgNode;
  };

  const url = new URL(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts`,
  );
  url.searchParams.set(
    "fields",
    "id,name,access_token,instagram_business_account{id,username,profile_picture_url},connected_instagram_account{id,username,profile_picture_url}",
  );
  url.searchParams.set("limit", "100");
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Failed to query Meta Pages for linked Instagram account (${res.status}): ${errText.slice(0, 240)}`,
    );
  }

  const json = (await res.json()) as { data?: PageNode[] };
  const pages = json.data ?? [];

  for (const p of pages) {
    const ig = p.instagram_business_account ?? p.connected_instagram_account;
    if (ig?.id) {
      return {
        externalAccountId: ig.id,
        facebookPageId: p.id,
        username: ig.username ?? `ig_${ig.id}`,
        accountType: p.instagram_business_account?.id ? "BUSINESS" : "MEDIA_CREATOR",
        profilePictureUrl: ig.profile_picture_url ?? null,
      };
    }
  }

  // Fallback: query each Page directly using its Page access_token (handles New Pages Experience)
  for (const p of pages) {
    const pageUrl = new URL(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${p.id}`,
    );
    pageUrl.searchParams.set(
      "fields",
      "id,name,instagram_business_account{id,username,profile_picture_url},connected_instagram_account{id,username,profile_picture_url}",
    );
    pageUrl.searchParams.set("access_token", p.access_token || accessToken);

    const pageRes = await fetch(pageUrl.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
    });
    if (!pageRes.ok) continue;

    const pageData = (await pageRes.json()) as PageNode;
    const ig =
      pageData.instagram_business_account ??
      pageData.connected_instagram_account;
    if (ig?.id) {
      return {
        externalAccountId: ig.id,
        facebookPageId: p.id,
        username: ig.username ?? `ig_${ig.id}`,
        accountType: pageData.instagram_business_account?.id
          ? "BUSINESS"
          : "MEDIA_CREATOR",
        profilePictureUrl: ig.profile_picture_url ?? null,
      };
    }
  }

  // Fallback 2: Use debug_token granular_scopes target_ids (handles Meta Business Portfolio / Unified Login where /me/accounts is empty)
  if (appCreds) {
    const debugUrl = new URL(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/debug_token`,
    );
    debugUrl.searchParams.set("input_token", accessToken);
    debugUrl.searchParams.set(
      "access_token",
      `${appCreds.appId}|${appCreds.appSecret}`,
    );

    const debugRes = await fetch(debugUrl.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
    });

    if (debugRes.ok) {
      const debugJson = (await debugRes.json()) as {
        data?: {
          granular_scopes?: Array<{
            scope?: string;
            target_ids?: string[];
          }>;
        };
      };
      const scopes = debugJson.data?.granular_scopes ?? [];
      const igTargetIds = new Set<string>();
      const pageTargetIds = new Set<string>();

      for (const s of scopes) {
        const ids = s.target_ids ?? [];
        if (
          s.scope === "instagram_basic" ||
          s.scope === "instagram_content_publish" ||
          s.scope === "instagram_manage_insights"
        ) {
          ids.forEach((id) => igTargetIds.add(id));
        } else if (
          s.scope === "pages_show_list" ||
          s.scope === "pages_read_engagement"
        ) {
          ids.forEach((id) => pageTargetIds.add(id));
        }
      }

      const firstPageId = [...pageTargetIds][0] ?? "";

      for (const igId of igTargetIds) {
        const igUrl = new URL(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${igId}`,
        );
        igUrl.searchParams.set("fields", "id,username,profile_picture_url");
        igUrl.searchParams.set("access_token", accessToken);
        const igRes = await fetch(igUrl.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(15_000),
        });
        if (igRes.ok) {
          const igData = (await igRes.json()) as IgNode;
          if (igData.id) {
            return {
              externalAccountId: igData.id,
              facebookPageId: firstPageId,
              username: igData.username ?? `ig_${igData.id}`,
              accountType: "BUSINESS",
              profilePictureUrl: igData.profile_picture_url ?? null,
            };
          }
        }
      }

      for (const pageId of pageTargetIds) {
        const pUrl = new URL(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${pageId}`,
        );
        pUrl.searchParams.set(
          "fields",
          "id,name,instagram_business_account{id,username,profile_picture_url},connected_instagram_account{id,username,profile_picture_url}",
        );
        pUrl.searchParams.set("access_token", accessToken);
        const pRes = await fetch(pUrl.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(15_000),
        });
        if (pRes.ok) {
          const pData = (await pRes.json()) as PageNode;
          const ig =
            pData.instagram_business_account ?? pData.connected_instagram_account;
          if (ig?.id) {
            return {
              externalAccountId: ig.id,
              facebookPageId: pageId,
              username: ig.username ?? `ig_${ig.id}`,
              accountType: pData.instagram_business_account?.id
                ? "BUSINESS"
                : "MEDIA_CREATOR",
              profilePictureUrl: ig.profile_picture_url ?? null,
            };
          }
        }
      }
    }
  }

  const pageSummary =
    pages.length === 0
      ? "0 Facebook Pages returned by /me/accounts"
      : `${pages.length} Facebook Page(s) returned [${pages.map((p) => p.name || p.id).join(", ")}]`;

  throw new Error(
    `No Instagram Professional (Business or Creator) account linked to your Facebook Pages was found (${pageSummary}). Ensure your Instagram account is linked to the Facebook Page in Page Settings -> Linked Accounts.`,
  );
}
