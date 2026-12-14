const META_GRAPH_VERSION = "v21.0";
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

export class MetaGraphPublishError extends Error {
  public readonly httpStatus: number | null;
  public readonly metaErrorCode: string | null;
  public readonly metaErrorSubcode: string | null;
  public readonly isAuthError: boolean;
  public readonly isRetryable: boolean;
  public readonly isTimeoutAmbiguous: boolean;
  public readonly responseSummary: Record<string, unknown> | null;

  constructor(params: {
    message: string;
    httpStatus: number | null;
    metaErrorCode?: string | null;
    metaErrorSubcode?: string | null;
    isTimeoutAmbiguous?: boolean;
    responseSummary?: Record<string, unknown> | null;
  }) {
    super(params.message);
    this.name = "MetaGraphPublishError";
    this.httpStatus = params.httpStatus;
    this.metaErrorCode = params.metaErrorCode ?? null;
    this.metaErrorSubcode = params.metaErrorSubcode ?? null;
    this.isTimeoutAmbiguous = Boolean(params.isTimeoutAmbiguous);
    this.responseSummary = params.responseSummary ?? null;

    this.isAuthError =
      params.httpStatus === 401 ||
      params.metaErrorCode === "190" ||
      params.metaErrorCode === "102";

    this.isRetryable =
      !this.isAuthError &&
      (this.isTimeoutAmbiguous ||
        params.httpStatus === 429 ||
        (params.httpStatus !== null && params.httpStatus >= 500) ||
        params.metaErrorCode === "2" ||
        params.metaErrorCode === "4" ||
        params.metaErrorCode === "17");
  }
}

export interface MetaGraphCallResult<T> {
  data: T;
  httpStatus: number;
  appUsageHeader: string | null;
}

async function metaGraphRequest<T>(params: {
  method: "GET" | "POST";
  path: string;
  accessToken: string;
  query?: Record<string, string | undefined>;
  formBody?: Record<string, string | undefined>;
  timeoutMs?: number;
}): Promise<MetaGraphCallResult<T>> {
  const url = new URL(`${META_GRAPH_BASE}${params.path}`);
  if (params.method === "GET") {
    url.searchParams.set("access_token", params.accessToken);
  }
  if (params.query) {
    for (const [key, val] of Object.entries(params.query)) {
      if (val !== undefined) {
        url.searchParams.set(key, val);
      }
    }
  }

  let body: URLSearchParams | undefined;
  if (params.method === "POST") {
    body = new URLSearchParams();
    body.set("access_token", params.accessToken);
    if (params.formBody) {
      for (const [key, val] of Object.entries(params.formBody)) {
        if (val !== undefined) {
          body.set(key, val);
        }
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
  );

  try {
    const response = await fetch(url.toString(), {
      method: params.method,
      headers: body
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : undefined,
      body: body ? body.toString() : undefined,
      signal: controller.signal,
    });

    const appUsageHeader =
      response.headers.get("x-app-usage") ??
      response.headers.get("x-business-use-case-usage");

    let json: Record<string, unknown> = {};
    try {
      json = (await response.json()) as Record<string, unknown>;
    } catch {
      json = {};
    }

    if (!response.ok) {
      const errObj = (json.error as Record<string, unknown> | undefined) ?? {};
      const code =
        errObj.code !== undefined && errObj.code !== null
          ? String(errObj.code)
          : null;
      const subcode =
        errObj.error_subcode !== undefined && errObj.error_subcode !== null
          ? String(errObj.error_subcode)
          : null;
      const message =
        typeof errObj.message === "string"
          ? errObj.message
          : `Meta Graph API returned HTTP ${response.status}`;

      throw new MetaGraphPublishError({
        message,
        httpStatus: response.status,
        metaErrorCode: code,
        metaErrorSubcode: subcode,
        isTimeoutAmbiguous: response.status >= 500,
        responseSummary: {
          errorType: errObj.type ?? null,
          code,
          subcode,
          message,
          fbtraceId: errObj.fbtrace_id ?? null,
        },
      });
    }

    return {
      data: json as T,
      httpStatus: response.status,
      appUsageHeader,
    };
  } catch (err) {
    if (err instanceof MetaGraphPublishError) {
      throw err;
    }
    const isAbort = err instanceof Error && err.name === "AbortError";
    throw new MetaGraphPublishError({
      message: isAbort
        ? `Meta Graph API request timed out after ${params.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : "Network error calling Meta Graph API",
      httpStatus: null,
      isTimeoutAmbiguous: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function createSingleImageContainer(params: {
  igUserId: string;
  accessToken: string;
  imageUrl: string;
  caption: string;
}): Promise<MetaGraphCallResult<{ id: string }>> {
  return metaGraphRequest<{ id: string }>({
    method: "POST",
    path: `/${encodeURIComponent(params.igUserId)}/media`,
    accessToken: params.accessToken,
    formBody: {
      image_url: params.imageUrl,
      caption: params.caption,
    },
  });
}

export async function createCarouselItemContainer(params: {
  igUserId: string;
  accessToken: string;
  imageUrl: string;
}): Promise<MetaGraphCallResult<{ id: string }>> {
  return metaGraphRequest<{ id: string }>({
    method: "POST",
    path: `/${encodeURIComponent(params.igUserId)}/media`,
    accessToken: params.accessToken,
    formBody: {
      image_url: params.imageUrl,
      is_carousel_item: "true",
    },
  });
}

export async function createCarouselParentContainer(params: {
  igUserId: string;
  accessToken: string;
  childIds: string[];
  caption: string;
}): Promise<MetaGraphCallResult<{ id: string }>> {
  return metaGraphRequest<{ id: string }>({
    method: "POST",
    path: `/${encodeURIComponent(params.igUserId)}/media`,
    accessToken: params.accessToken,
    formBody: {
      media_type: "CAROUSEL",
      children: params.childIds.join(","),
      caption: params.caption,
    },
  });
}

export async function createReelContainer(params: {
  igUserId: string;
  accessToken: string;
  videoUrl: string;
  coverUrl?: string;
  caption: string;
  shareToFeed?: boolean;
}): Promise<MetaGraphCallResult<{ id: string }>> {
  return metaGraphRequest<{ id: string }>({
    method: "POST",
    path: `/${encodeURIComponent(params.igUserId)}/media`,
    accessToken: params.accessToken,
    formBody: {
      media_type: "REELS",
      video_url: params.videoUrl,
      cover_url: params.coverUrl,
      caption: params.caption,
      share_to_feed: params.shareToFeed === false ? "false" : "true",
    },
  });
}

export interface ContainerStatusResponse {
  id: string;
  status_code?: "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";
  status?: string;
}

export async function getContainerStatus(params: {
  containerId: string;
  accessToken: string;
}): Promise<MetaGraphCallResult<ContainerStatusResponse>> {
  return metaGraphRequest<ContainerStatusResponse>({
    method: "GET",
    path: `/${encodeURIComponent(params.containerId)}`,
    accessToken: params.accessToken,
    query: {
      fields: "id,status_code,status",
    },
  });
}

export async function publishMediaContainer(params: {
  igUserId: string;
  accessToken: string;
  creationId: string;
}): Promise<MetaGraphCallResult<{ id: string }>> {
  return metaGraphRequest<{ id: string }>({
    method: "POST",
    path: `/${encodeURIComponent(params.igUserId)}/media_publish`,
    accessToken: params.accessToken,
    formBody: {
      creation_id: params.creationId,
    },
    timeoutMs: 45_000,
  });
}

export async function getMediaPermalink(params: {
  mediaId: string;
  accessToken: string;
}): Promise<MetaGraphCallResult<{ id: string; permalink?: string; media_type?: string; timestamp?: string }>> {
  return metaGraphRequest({
    method: "GET",
    path: `/${encodeURIComponent(params.mediaId)}`,
    accessToken: params.accessToken,
    query: {
      fields: "id,permalink,media_type,timestamp",
    },
  });
}

export interface RecentAccountMediaItem {
  id: string;
  caption?: string;
  media_type?: string;
  timestamp?: string;
  permalink?: string;
}

export async function listRecentAccountMedia(params: {
  igUserId: string;
  accessToken: string;
  limit?: number;
}): Promise<MetaGraphCallResult<{ data: RecentAccountMediaItem[] }>> {
  return metaGraphRequest<{ data: RecentAccountMediaItem[] }>({
    method: "GET",
    path: `/${encodeURIComponent(params.igUserId)}/media`,
    accessToken: params.accessToken,
    query: {
      fields: "id,caption,media_type,timestamp,permalink",
      limit: String(params.limit ?? 10),
    },
  });
}

export async function getContentPublishingLimit(params: {
  igUserId: string;
  accessToken: string;
}): Promise<MetaGraphCallResult<{ data: Array<{ quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }> }>> {
  return metaGraphRequest({
    method: "GET",
    path: `/${encodeURIComponent(params.igUserId)}/content_publishing_limit`,
    accessToken: params.accessToken,
    query: {
      fields: "quota_usage,config",
    },
  });
}
