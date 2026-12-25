import fs from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const MEDIA_BUCKET = "learntagus-media";

let cachedServiceClient: SupabaseClient | null = null;

function getServiceStorageClient(): SupabaseClient {
  if (cachedServiceClient) return cachedServiceClient;
  const url = process.env["SUPABASE_URL"]?.trim();
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!url || !serviceKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for private media storage.",
    );
  }
  cachedServiceClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedServiceClient;
}

let bucketVerified = false;

export async function ensurePrivateMediaBucket(): Promise<void> {
  if (bucketVerified) return;
  const sb = getServiceStorageClient();
  const { data: buckets, error: listErr } = await sb.storage.listBuckets();
  if (listErr) {
    throw new Error(`Failed to list Supabase Storage buckets: ${listErr.message}`);
  }

  const existing = (buckets ?? []).find((b) => b.name === MEDIA_BUCKET);
  if (!existing) {
    const { error: createErr } = await sb.storage.createBucket(MEDIA_BUCKET, {
      public: false,
      fileSizeLimit: 50 * 1024 * 1024, // 50 MB (Supabase Free tier compatible)
      allowedMimeTypes: ["image/png", "image/jpeg", "video/mp4", "audio/mpeg"],
    });
    if (createErr && !createErr.message.toLowerCase().includes("already exists")) {
      throw new Error(
        `Failed to create private storage bucket "${MEDIA_BUCKET}": ${createErr.message}`,
      );
    }
  }
  bucketVerified = true;
}

export async function uploadRenderedFile(params: {
  storagePath: string;
  filePath: string;
  contentType: string;
}): Promise<{ bucket: string; path: string }> {
  await ensurePrivateMediaBucket();
  const sb = getServiceStorageClient();
  const buffer = await fs.readFile(params.filePath);

  const { error } = await sb.storage
    .from(MEDIA_BUCKET)
    .upload(params.storagePath, buffer, {
      contentType: params.contentType,
      upsert: true,
    });

  if (error) {
    throw new Error(
      `Failed to upload ${params.storagePath} to Supabase Storage: ${error.message}`,
    );
  }

  return { bucket: MEDIA_BUCKET, path: params.storagePath };
}

const signedUrlCache = new Map<string, { url: string; expiresAtMs: number }>();

export function invalidateSignedAssetUrlsForPrefix(storagePathPrefix: string): void {
  for (const key of signedUrlCache.keys()) {
    const idx = key.indexOf(":");
    const pathPart = idx !== -1 ? key.slice(idx + 1) : key;
    if (pathPart.startsWith(storagePathPrefix)) {
      signedUrlCache.delete(key);
    }
  }
}

/**
 * Batch-signs private storage paths with an in-memory TTL cache so repeated
 * studio/approval views don't re-sign every asset over the network.
 */
export async function createSignedAssetUrls(
  storagePaths: string[],
  expiresInSeconds = 3600,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniquePaths = Array.from(new Set(storagePaths.filter(Boolean)));
  if (uniquePaths.length === 0) return result;

  const now = Date.now();
  const uncached: string[] = [];
  for (const p of uniquePaths) {
    const cacheKey = `${expiresInSeconds}:${p}`;
    const hit = signedUrlCache.get(cacheKey);
    if (hit && hit.expiresAtMs > now) {
      result.set(p, hit.url);
    } else {
      uncached.push(p);
    }
  }

  if (uncached.length > 0) {
    const sb = getServiceStorageClient();
    const { data, error } = await sb.storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(uncached, expiresInSeconds);

    if (error) {
      throw new Error(
        `Failed to batch-sign media URLs: ${error.message}`,
      );
    }

    const ttlMs = Math.min(900_000, Math.floor((expiresInSeconds * 1000) / 2));
    const expiresAtMs = now + ttlMs;

    for (const item of data ?? []) {
      if (item.error || !item.signedUrl || !item.path) {
        throw new Error(
          `Failed to sign media URL for ${item.path ?? "unknown"}: ${item.error ?? "unknown error"}`,
        );
      }
      result.set(item.path, item.signedUrl);
      signedUrlCache.set(`${expiresInSeconds}:${item.path}`, {
        url: item.signedUrl,
        expiresAtMs,
      });
    }
  }

  return result;
}

export async function createSignedAssetUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const urls = await createSignedAssetUrls([storagePath], expiresInSeconds);
  const url = urls.get(storagePath);
  if (!url) {
    throw new Error(`Failed to sign media URL for ${storagePath}: missing URL`);
  }
  return url;
}
