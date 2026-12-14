import fs from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const MEDIA_BUCKET = "learntagus-media";

function getServiceStorageClient(): SupabaseClient {
  const url = process.env["SUPABASE_URL"]?.trim();
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!url || !serviceKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for private media storage.",
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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

export async function createSignedAssetUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  await ensurePrivateMediaBucket();
  const sb = getServiceStorageClient();
  const { data, error } = await sb.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to sign media URL for ${storagePath}: ${error?.message ?? "unknown error"}`,
    );
  }
  return data.signedUrl;
}
