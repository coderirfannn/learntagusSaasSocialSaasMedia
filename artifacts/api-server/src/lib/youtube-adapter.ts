export const YOUTUBE_REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
] as const;

export function getYouTubeOAuthReadiness(origin?: string) {
  const clientId = process.env["GOOGLE_CLIENT_ID"]?.trim() || "";
  const clientSecret = process.env["GOOGLE_CLIENT_SECRET"]?.trim() || "";
  const explicitRedirect = process.env["YOUTUBE_OAUTH_REDIRECT_URI"]?.trim();
  const callbackUrl =
    explicitRedirect ||
    `${(origin || "http://localhost:5000").replace(/\/+$/, "")}/api/integrations/youtube/callback`;

  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push("GOOGLE_CLIENT_ID");
  if (!clientSecret) missingEnvVars.push("GOOGLE_CLIENT_SECRET");

  return {
    configured: missingEnvVars.length === 0,
    missingEnvVars,
    callbackUrl,
    requiredScopes: [...YOUTUBE_REQUIRED_SCOPES],
    clientId,
    clientSecret,
  };
}

export function buildYouTubeAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", YOUTUBE_REQUIRED_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeYouTubeCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  scopes: string[];
}> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `Google token exchange failed (${res.status})`,
    );
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresInSeconds: json.expires_in ?? 3600,
    scopes: (json.scope || YOUTUBE_REQUIRED_SCOPES.join(" ")).split(/\s+/).filter(Boolean),
  };
}

export async function refreshYouTubeAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const body = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `Google token refresh failed (${res.status})`,
    );
  }
  return {
    accessToken: json.access_token,
    expiresInSeconds: json.expires_in ?? 3600,
  };
}

export async function fetchYouTubeChannel(accessToken: string): Promise<{
  channelId: string;
  title: string;
  handle: string;
  profilePictureUrl: string | null;
}> {
  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12_000),
    },
  );
  const json = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
    }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `YouTube channel lookup failed (${res.status})`);
  }
  const ch = json.items?.[0];
  if (!ch) {
    throw new Error("No YouTube channel found on this Google account.");
  }
  const title = ch.snippet?.title?.trim() || "YouTube Channel";
  const handle = (ch.snippet?.customUrl || title).replace(/^@/, "");
  const pic = ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url || null;
  return {
    channelId: ch.id,
    title,
    handle,
    profilePictureUrl: pic,
  };
}

function sanitizeYouTubeText(raw: string): string {
  return raw
    .replace(/->/g, "→")
    .replace(/=>/g, "⇒")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/[<>]/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim();
}

function truncateUtf8Bytes(str: string, maxBytes: number): string {
  let bytes = 0;
  let out = "";
  for (const ch of str) {
    const chBytes = Buffer.byteLength(ch, "utf8");
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out.trim();
}

export async function uploadYouTubeShort(params: {
  accessToken: string;
  videoBuffer: Buffer;
  title: string;
  description: string;
  tags?: string[];
}): Promise<{ videoId: string; permalink: string }> {
  const cleanTitle = sanitizeYouTubeText(params.title).slice(0, 90) || "Learntagus Short";
  const shortsTitle = cleanTitle.toLowerCase().includes("#shorts")
    ? cleanTitle
    : `${cleanTitle} #Shorts`.slice(0, 100);

  const cleanDescBase = sanitizeYouTubeText(params.description);
  const fullDesc = cleanDescBase.toLowerCase().includes("#shorts")
    ? cleanDescBase
    : `${cleanDescBase}\n\n#Shorts`.trim();
  const safeDescription = truncateUtf8Bytes(fullDesc, 4800);

  const safeTags = (params.tags ?? [])
    .map((t) => sanitizeYouTubeText(t.replace(/^#/, "")))
    .filter((t) => t.length > 0 && t.length <= 40)
    .slice(0, 15);

  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(params.videoBuffer.length),
        "X-Upload-Content-Type": "video/mp4",
      },
      body: JSON.stringify({
        snippet: {
          title: shortsTitle,
          description: safeDescription,
          tags: safeTags,
          categoryId: "27", // Education
        },
        status: {
          privacyStatus: "public",
          selfDeclaredMadeForKids: false,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => "");
    throw new Error(`YouTube upload init failed (${initRes.status}): ${errText.slice(0, 250)}`);
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new Error("YouTube resumable upload did not return an upload Location URL.");
  }

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(params.videoBuffer.length),
    },
    body: new Uint8Array(params.videoBuffer),
    signal: AbortSignal.timeout(120_000),
  });

  const json = (await putRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!putRes.ok || !json.id) {
    throw new Error(
      json.error?.message || `YouTube video upload failed (${putRes.status})`,
    );
  }

  return {
    videoId: json.id,
    permalink: `https://youtube.com/shorts/${json.id}`,
  };
}

export async function fetchYouTubeChannelStats(accessToken: string): Promise<{
  subscriberCount: number | null;
  viewCount: number | null;
  videoCount: number | null;
  rawMetrics: Record<string, unknown>;
}> {
  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const json = (await res.json()) as {
    items?: Array<{
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
    }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `YouTube channel stats failed (${res.status})`);
  }
  const stats = json.items?.[0]?.statistics ?? {};
  const toNum = (v?: string) => (v !== undefined && !Number.isNaN(Number(v)) ? Number(v) : null);
  return {
    subscriberCount: toNum(stats.subscriberCount),
    viewCount: toNum(stats.viewCount),
    videoCount: toNum(stats.videoCount),
    rawMetrics: { platform: "youtube", statistics: stats },
  };
}

export async function fetchYouTubeVideoStats(params: {
  videoId: string;
  accessToken: string;
}): Promise<{
  views: number | null;
  likes: number | null;
  comments: number | null;
  rawMetrics: Record<string, unknown>;
}> {
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(params.videoId)}`,
    {
      headers: { Authorization: `Bearer ${params.accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const json = (await res.json()) as {
    items?: Array<{
      statistics?: {
        viewCount?: string;
        likeCount?: string;
        commentCount?: string;
      };
    }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `YouTube video stats failed (${res.status})`);
  }
  const stats = json.items?.[0]?.statistics ?? {};
  const toNum = (v?: string) => (v !== undefined && !Number.isNaN(Number(v)) ? Number(v) : null);
  return {
    views: toNum(stats.viewCount),
    likes: toNum(stats.likeCount),
    comments: toNum(stats.commentCount),
    rawMetrics: { platform: "youtube", statistics: stats },
  };
}
