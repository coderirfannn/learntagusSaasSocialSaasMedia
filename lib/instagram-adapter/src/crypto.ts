import crypto from "node:crypto";

export interface EncryptedTokenPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: string;
}

const KEY_VERSION = "v1";

/**
 * Parses TOKEN_ENCRYPTION_KEY (64-char hex or 32-byte base64) into a 32-byte Buffer.
 * Never falls back to an insecure hardcoded key.
 */
export function parseEncryptionKey(rawKey?: string): Buffer {
  const value = (rawKey ?? process.env["TOKEN_ENCRYPTION_KEY"] ?? "").trim();
  if (!value) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is not configured. Provide a 32-byte hex (64 chars) or base64 key in Secrets.",
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    return Buffer.from(value, "hex");
  }

  const fromBase64 = Buffer.from(value, "base64");
  if (fromBase64.length === 32) {
    return fromBase64;
  }

  throw new Error(
    "TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex characters or 44-char base64).",
  );
}

export function isTokenEncryptionConfigured(): boolean {
  try {
    parseEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecretToken(
  plaintext: string,
  rawKey?: string,
): EncryptedTokenPayload {
  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: KEY_VERSION,
  };
}

export function decryptSecretToken(
  payload: Pick<EncryptedTokenPayload, "ciphertext" | "iv" | "authTag">,
  rawKey?: string,
): string {
  const key = parseEncryptionKey(rawKey);
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const ciphertext = Buffer.from(payload.ciphertext, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function generateOAuthStateToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}
