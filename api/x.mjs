import crypto from "node:crypto";
import { accountClient } from "../server/cloud/runtime.mjs";
import {
  X_CALLBACK,
  X_COOKIE,
  seal,
  unseal,
  pkce,
  authorizationUrl,
  validateOAuthCookie,
  oauthCookie,
} from "../server/cloud/xOAuth.mjs";
export const config = { maxDuration: 60 };
const configured = () =>
  Boolean(process.env.X_CLIENT_ID && process.env.X_CLIENT_SECRET && process.env.X_TOKEN_ENCRYPTION_KEY);
const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
};
async function userOf(token) {
  if (!/^Bearer [\w.-]+$/.test(token || "")) throw Error("Sign in required.");
  const r = await fetch(process.env.SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: token },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error("Sign in required.");
  const user = await r.json();
  if (!user.id || !user.email_confirmed_at) throw Error("Sign in required.");
  return user;
}
const basic = () =>
  `Basic ${Buffer.from(`${process.env.X_CLIENT_ID}:${process.env.X_CLIENT_SECRET}`).toString("base64")}`;
async function exchange(parameters) {
  const r = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(parameters),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("X could not authorize this connection. Reconnect your account.");
  return r.json();
}
async function getConnection(store) {
  const rows = await (await store.request("/rest/v1/x_connections?select=*&limit=1")).json();
  return rows[0] || null;
}
async function callback(req, res, url) {
  res.setHeader("Set-Cookie", oauthCookie("", 0));
  try {
    if (!configured()) throw Error("Unavailable");
    const raw = String(req.headers.cookie || "")
      .split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(X_COOKIE + "="))
      ?.slice(X_COOKIE.length + 1);
    const flow = validateOAuthCookie(unseal(raw, "oauth-state"), url.searchParams.get("state"));
    const user = await userOf(flow.userToken);
    if (user.id !== flow.userId || url.searchParams.has("error") || !url.searchParams.get("code"))
      throw Error("Cancelled");
    const tokens = await exchange({
      grant_type: "authorization_code",
      code: url.searchParams.get("code"),
      redirect_uri: X_CALLBACK,
      code_verifier: flow.verifier,
    });
    const me = await fetch("https://api.x.com/2/users/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!me.ok) throw Error("X profile unavailable");
    const { data } = await me.json();
    if (!/^\d+$/.test(data?.id || "")) throw Error("Invalid X profile");
    const store = accountClient(flow.userToken);
    const existing = await getConnection(store);
    const payload = {
      user_id: user.id,
      x_user_id: data.id,
      username: data.username,
      encrypted_payload: seal({ ...tokens, expires_at: Date.now() + (tokens.expires_in || 7200) * 1000 }, "x-tokens"),
      revision: (existing?.revision || 0) + 1,
      lease_token: null,
      lease_until: null,
      updated_at: new Date().toISOString(),
    };
    await store.request("/rest/v1/x_connections?on_conflict=user_id", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(payload),
    });
    res.statusCode = 302;
    res.setHeader("Location", "/?x_connection=connected#research");
    res.end();
  } catch {
    res.statusCode = 302;
    res.setHeader("Location", "/?x_connection=failed#research");
    res.end();
  }
}
export default async function handler(req, res) {
  const url = new URL(req.url, "https://tradesimple-intel.vercel.app");
  const action = url.searchParams.get("action") || url.pathname.split("/").at(-1);
  res.setHeader("Cache-Control", "no-store");
  if (action === "callback") {
    if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
    return callback(req, res, url);
  }
  const token = req.headers.authorization || "";
  let store, lease;
  try {
    const user = await userOf(token);
    store = accountClient(token);
    if (action === "status" && req.method === "GET") {
      const row = await getConnection(store);
      return json(res, 200, { configured: configured(), connected: Boolean(row), username: row?.username || "" });
    }
    if (!configured()) return json(res, 503, { error: "X connections are not enabled for TradeSimple yet." });
    if (action === "start" && req.method === "POST") {
      const proof = pkce();
      res.setHeader(
        "Set-Cookie",
        oauthCookie(seal({ ...proof, userToken: token, userId: user.id, exp: Date.now() + 600000 }, "oauth-state")),
      );
      return json(res, 200, { url: authorizationUrl(process.env.X_CLIENT_ID, proof) });
    }
    let row = await getConnection(store);
    if (!row) return json(res, 404, { error: "Connect your X account in account settings first." });
    if (!((action === "disconnect" && req.method === "DELETE") || (action === "feed" && req.method === "GET")))
      return json(res, 405, { error: "Unsupported connection action." });
    lease = crypto.randomUUID();
    if (!(await store.rpc("claim_x_connection", { token: lease })))
      return json(res, 409, { error: "Your X connection is refreshing. Try again shortly." });
    // Another request may have rotated tokens before this lease was acquired.
    row = await getConnection(store);
    if (!row || row.lease_token !== lease) throw Error("X connection changed. Please try again.");
    let saved = unseal(row.encrypted_payload, "x-tokens");
    if (action === "disconnect") {
      const revoked = await fetch("https://api.x.com/2/oauth2/revoke", {
        method: "POST",
        headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: saved.access_token, client_id: process.env.X_CLIENT_ID }),
        signal: AbortSignal.timeout(10000),
      });
      if (!revoked.ok && revoked.status !== 401) throw Error("X could not revoke access. Try disconnecting again.");
      await store.request("/rest/v1/x_connections?user_id=eq." + user.id, { method: "DELETE" });
      return json(res, 200, { ok: true });
    }
    if (saved.cache?.until > Date.now()) return json(res, 200, saved.cache.wire);
    if (!(await store.rpc("reserve_x_request", {})))
      return json(res, 429, { error: "The account or workspace daily X refresh limit has been reached." });
    if (saved.expires_at < Date.now() + 60000) {
      if (!saved.refresh_token) throw Error("Reconnect X to refresh access.");
      const fresh = await exchange({ grant_type: "refresh_token", refresh_token: saved.refresh_token });
      saved = { ...saved, ...fresh, expires_at: Date.now() + (fresh.expires_in || 7200) * 1000 };
      // Persist rotated refresh tokens before any subsequent provider request can fail.
      await store.request(`/rest/v1/x_connections?user_id=eq.${user.id}&lease_token=eq.${lease}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ encrypted_payload: seal(saved, "x-tokens"), updated_at: new Date().toISOString() }),
      });
    }
    const timeline = new URL(`https://api.x.com/2/users/${row.x_user_id}/timelines/reverse_chronological`);
    timeline.search = new URLSearchParams({
      max_results: "25",
      "tweet.fields": "created_at,author_id,referenced_tweets",
      expansions: "author_id",
      "user.fields": "username,name",
    }).toString();
    const r = await fetch(timeline, {
      headers: { Authorization: `Bearer ${saved.access_token}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok)
      return json(res, r.status === 401 ? 403 : r.status === 429 ? 429 : 502, {
        error:
          r.status === 401
            ? "Reconnect your X account in settings."
            : r.status === 429
              ? "X rate limit reached. Try again later."
              : "X could not provide this timeline. Check your developer app access and API credit balance.",
      });
    const body = await r.json();
    const users = new Map((body.includes?.users || []).map((u) => [u.id, u]));
    const wire = {
      ok: true,
      source: `Your X following timeline · @${row.username}`,
      asOf: new Date().toISOString(),
      latency: "Personal chronological following timeline. Cached privately for 3 minutes. X API usage applies.",
      items: (body.data || []).map((post) => {
        const author = users.get(post.author_id);
        return {
          id: "personal-x-" + post.id,
          desk: "x",
          source: author?.name || author?.username || "X",
          feed: "personal-x",
          title: post.text,
          post: `https://x.com/${author?.username || "i"}/status/${post.id}`,
          link: `https://x.com/${author?.username || "i"}/status/${post.id}`,
          published: post.created_at || "",
          stamped: "",
          summary: "",
          symbols: [],
          via: "Your X account",
        };
      }),
    };
    saved.cache = { until: Date.now() + 180000, wire };
    await store.request(`/rest/v1/x_connections?user_id=eq.${user.id}&lease_token=eq.${lease}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        encrypted_payload: seal(saved, "x-tokens"),
        revision: row.revision + 1,
        updated_at: new Date().toISOString(),
      }),
    });
    return json(res, 200, wire);
  } catch (error) {
    return json(res, error.message === "Sign in required." ? 401 : 502, {
      error: error.message || "X connection failed.",
    });
  } finally {
    if (store && lease) await store.rpc("release_x_connection", { token: lease }).catch(() => {});
  }
}
