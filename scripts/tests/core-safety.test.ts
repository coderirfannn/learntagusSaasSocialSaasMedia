import test from "node:test";
import assert from "node:assert/strict";
import { computeContentHash } from "../../lib/content-schemas/src/index.ts";
import {
  encryptSecretToken,
  decryptSecretToken,
} from "../../lib/instagram-adapter/src/crypto.ts";
import { MetaGraphPublishError } from "../../lib/instagram-adapter/src/publish.ts";
import { computeEngagementRate } from "../../lib/instagram-adapter/src/insights.ts";

const TEST_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("computeContentHash is deterministic and sensitive to edits", () => {
  const base = {
    format: "single_image" as const,
    title: "Binary Search Edge Cases",
    hook: "Avoid integer overflow in mid calculation",
    caption: "Use low + Math.floor((high - low) / 2).",
    hashtags: ["#dsa", "#algorithms"],
    cta: "Save this for your next interview.",
    structuredPayload: {
      format: "single_image" as const,
      coverHeadline: "Binary Search",
      learningObjective: "Avoid overflow in mid calculation",
      targetTakeaway: "Use low + Math.floor((high - low) / 2)",
      scenes: [],
      slides: [
        {
          slideIndex: 0,
          slideRole: "cover" as const,
          headline: "Binary Search Edge Cases",
          bodyText: "Use low + Math.floor((high - low) / 2).",
          codeSnippet: null,
          visualNote: null,
        },
      ],
    },
  };

  const hashA = computeContentHash(base);
  const hashB = computeContentHash({ ...base });
  const hashEdited = computeContentHash({ ...base, caption: "Edited caption" });

  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, hashEdited);
});

test("AES-256-GCM token encryption roundtrip and tamper detection", () => {
  process.env["TOKEN_ENCRYPTION_KEY"] = TEST_KEY;
  const rawToken = "EAABsbCS1iHgBAtestToken12345";
  const encrypted = encryptSecretToken(rawToken);

  assert.notEqual(encrypted.ciphertext, rawToken);
  assert.equal(decryptSecretToken(encrypted), rawToken);

  const tampered = { ...encrypted, authTag: "00".repeat(16) };
  assert.throws(() => decryptSecretToken(tampered));
});

test("MetaGraphPublishError classifies auth, retryable, and timeout errors", () => {
  const authErr = new MetaGraphPublishError({
    message: "Invalid OAuth access token",
    httpStatus: 400,
    metaErrorCode: "190",
  });
  assert.equal(authErr.isAuthError, true);
  assert.equal(authErr.isRetryable, false);

  const timeoutErr = new MetaGraphPublishError({
    message: "Timed out",
    httpStatus: null,
    isTimeoutAmbiguous: true,
  });
  assert.equal(timeoutErr.isAuthError, false);
  assert.equal(timeoutErr.isTimeoutAmbiguous, true);
  assert.equal(timeoutErr.isRetryable, true);

  const rateLimitErr = new MetaGraphPublishError({
    message: "Too many calls",
    httpStatus: 429,
  });
  assert.equal(rateLimitErr.isRetryable, true);
});

test("computeEngagementRate handles valid reach, zero reach, and null reach", () => {
  assert.equal(
    computeEngagementRate({ likes: 50, comments: 10, saves: 25, shares: 15, reach: 1000 }),
    0.1,
  );
  assert.equal(
    computeEngagementRate({ likes: 10, comments: 0, saves: 0, shares: 0, reach: 0 }),
    null,
  );
  assert.equal(
    computeEngagementRate({ likes: 10, comments: 0, saves: 0, shares: 0, reach: null }),
    null,
  );
});
