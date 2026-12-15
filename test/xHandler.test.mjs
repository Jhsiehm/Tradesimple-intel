import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import handler from "../api/x.mjs";
import { unseal, X_COOKIE } from "../server/cloud/xOAuth.mjs";
function response() {
  return {
    headers: {},
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(body) {
      this.body = body;
    },
  };
}
test("X routes require a verified app session before returning connection data", async () => {
  const res = response();
  await handler({ url: "/api/x?action=status", method: "GET", headers: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.headers["cache-control"], "no-store");
});
test("X start binds encrypted state to the signed-in account and never returns tokens", async (t) => {
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.X_CLIENT_ID = "test-client";
  process.env.X_CLIENT_SECRET = "test-secret";
  process.env.X_TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url) => {
    assert.equal(url, "https://supabase.test/auth/v1/user");
    return Response.json({ id: "user-1", email_confirmed_at: "2026-01-01" });
  };
  const res = response();
  await handler(
    { url: "/api/x?action=start", method: "POST", headers: { authorization: "Bearer jwt.test.value" } },
    res,
  );
  assert.equal(res.statusCode, 200);
  assert.ok(!res.body.includes("jwt.test.value"));
  const cookie = res.headers["set-cookie"];
  assert.ok(cookie.startsWith(X_COOKIE + "="));
  const flow = unseal(cookie.split(";")[0].slice(X_COOKIE.length + 1), "oauth-state");
  assert.equal(flow.userId, "user-1");
  assert.equal(flow.userToken, "Bearer jwt.test.value");
  const destination = new URL(JSON.parse(res.body).url);
  assert.equal(destination.searchParams.get("state"), flow.state);
  assert.equal(destination.searchParams.get("scope"), "tweet.read users.read offline.access");
});
test("an invalid callback clears the cookie and makes no provider request", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => {
    assert.fail("Invalid callback must not reach a provider");
  };
  const res = response();
  await handler({ url: "/api/x?action=callback&state=bad&code=bad", method: "GET", headers: {} }, res);
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, "/?x_connection=failed#research");
  assert.ok(res.headers["set-cookie"].includes("Max-Age=0"));
});
