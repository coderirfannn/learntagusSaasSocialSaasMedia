import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  createSingleImageContainer,
  getContainerStatus,
  publishMediaContainer,
  MetaGraphPublishError,
} from "../../lib/instagram-adapter/src/publish.ts";

test("Meta Graph mocked boundary: container create -> poll -> publish", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const urlStr = typeof input === "string" ? input : input.toString();
    calls.push(urlStr);

    if (urlStr.includes("/media_publish")) {
      return new Response(JSON.stringify({ id: "ig_media_999" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (urlStr.includes("/media")) {
      return new Response(JSON.stringify({ id: "ig_container_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ id: "ig_container_123", status_code: "FINISHED" }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const container = await createSingleImageContainer({
      igUserId: "178414000000",
      imageUrl: "https://example.com/slide.png",
      caption: "Test post",
      accessToken: "test-token",
    });
    assert.equal(container.data.id, "ig_container_123");

    const status = await getContainerStatus({
      containerId: container.data.id,
      accessToken: "test-token",
    });
    assert.equal(status.data.status_code, "FINISHED");

    const published = await publishMediaContainer({
      igUserId: "178414000000",
      creationId: container.data.id,
      accessToken: "test-token",
    });
    assert.equal(published.data.id, "ig_media_999");
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Meta Graph mocked boundary: 401/190 error maps to non-retryable auth error", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          message: "Error validating access token",
          type: "OAuthException",
          code: 190,
        },
      }),
      { status: 400, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        publishMediaContainer({
          igUserId: "178414000000",
          creationId: "c_1",
          accessToken: "expired-token",
        }),
      (err: unknown) => {
        assert.ok(err instanceof MetaGraphPublishError);
        assert.equal(err.isAuthError, true);
        assert.equal(err.isRetryable, false);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Express API security headers, auth gate, and cron secret enforcement", async () => {
  process.env["DATABASE_URL"] ||= "postgresql://postgres:postgres@127.0.0.1:5432/test";
  process.env["SUPABASE_URL"] ||= "https://example.supabase.co";
  process.env["SUPABASE_ANON_KEY"] ||= "test-anon-key";
  process.env["SUPABASE_SERVICE_ROLE_KEY"] ||= "test-service-key";
  process.env["CRON_SECRET"] = "test-cron-secret-value";

  const { default: app } = await import("../../artifacts/api-server/dist/vercel.mjs");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const pubRes = await fetch(`${baseUrl}/api/publishing/jobs`);
    assert.equal(pubRes.status, 401);
    assert.equal(pubRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(pubRes.headers.get("x-frame-options"), "DENY");
    assert.equal(pubRes.headers.get("x-powered-by"), null);

    const analyticsRes = await fetch(`${baseUrl}/api/analytics/overview`);
    assert.equal(analyticsRes.status, 401);

    const cronNoAuth = await fetch(`${baseUrl}/api/publishing/cron`);
    assert.equal(cronNoAuth.status, 401);

    const cronBadAuth = await fetch(`${baseUrl}/api/analytics/cron`, {
      headers: { Authorization: "Bearer wrong-secret" },
    });
    assert.equal(cronBadAuth.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
