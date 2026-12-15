import path from "node:path";
import crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import { accountClient, executeTerminal, unpack } from "../server/cloud/runtime.mjs";
export const config = { maxDuration: 300 };
let bootCheck;
const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
};
export default async function handler(req, res) {
  const incoming = new URL(req.url, "https://tradesimple-intel.vercel.app");
  const requested =
    incoming.pathname === "/api/terminal" && incoming.searchParams.get("__terminal")
      ? "/api/" + incoming.searchParams.get("__terminal")
      : incoming.pathname;
  if (requested === "/api/health" && req.method === "GET") {
    try {
      bootCheck ||= executeTerminal({
        root: process.cwd(),
        files: {},
        method: "GET",
        url: "/api/tickers",
        headers: { host: "localhost" },
        body: Buffer.alloc(0),
      }).then((r) => {
        const b = JSON.parse(Buffer.from(r.response.body, "base64"));
        if (r.response.status !== 200 || !b.items?.length) throw Error("Registry did not load");
        return b.items.length;
      });
      return json(res, 200, { ok: true, terminal: true, registryCount: await bootCheck });
    } catch (error) {
      console.error("Terminal boot check failed:", error.message);
      bootCheck = null;
      return json(res, 503, { ok: false, error: "Terminal runtime is not ready." });
    }
  }
  const token = req.headers.authorization || "";
  if (!/^Bearer [\w.-]+$/.test(token)) return json(res, 401, { ok: false, error: "Sign in required." });
  const store = accountClient(token);
  let lease = null;
  let nextPath = null;
  try {
    const userResponse = await fetch(process.env.SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: token },
      signal: AbortSignal.timeout(10000),
    });
    if (!userResponse.ok) return json(res, 401, { ok: false, error: "Your session expired. Sign in again." });
    const user = await userResponse.json();
    if (!user.id || !user.email_confirmed_at)
      return json(res, 403, { ok: false, error: "Confirm your email to open the terminal." });
    const url = new URL(req.url, "https://tradesimple-intel.vercel.app");
    const routed = url.searchParams.get("__terminal");
    if (routed && url.pathname === "/api/terminal") url.pathname = "/api/" + routed;
    url.searchParams.delete("__terminal");
    if (url.pathname === "/api/session") return json(res, 200, { ok: true, auth: true, signedIn: true });
    if (url.pathname === "/api/live/stream") return json(res, 204, {});
    if (url.pathname === "/api/health") return json(res, 200, { ok: true });
    const mutation = !["GET", "HEAD"].includes(req.method);
    const exclusiveCheckpoint = mutation || url.pathname === "/api/startup";
    if (exclusiveCheckpoint) {
      lease = crypto.randomUUID();
      if (!(await store.rpc("claim_terminal_write", { token: lease })))
        return json(res, 409, { ok: false, error: "Another account action is still saving. Please retry shortly." });
    }
    if (url.pathname === "/api/ask" && req.method === "POST" && !(await store.rpc("reserve_ai_request", {})))
      return json(res, 429, { ok: false, error: "Your account or workspace daily AI request limit has been reached." });
    const state = await store.state();
    let files = {};
    if (state.object_path) {
      const r = await store.request("/storage/v1/object/authenticated/terminal-state/" + state.object_path);
      files = unpack(Buffer.from(await r.arrayBuffer()));
    }
    let body = Buffer.alloc(0);
    if (req.body !== undefined) {
      body = Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body));
    } else {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 3 * 1024 * 1024)
          return json(res, 413, { ok: false, error: "Request exceeds the cloud import limit (3 MiB)." });
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
    }
    if (body.length > 3 * 1024 * 1024)
      return json(res, 413, { ok: false, error: "Request exceeds the cloud import limit (3 MiB)." });
    const result = await executeTerminal({
      root: process.cwd(),
      files,
      method: req.method,
      url: url.pathname + url.search,
      headers: { ...req.headers, authorization: undefined, "accept-encoding": "identity" },
      body,
    });
    if (mutation && result.response.status >= 500) {
      res.statusCode = result.response.status;
      res.setHeader("Content-Type", result.response.headers["content-type"] || "application/json");
      return res.end(Buffer.from(result.response.body, "base64"));
    }
    if (result.checkpoint.length > 64 * 1024 * 1024)
      throw Error(
        "Account research exceeds the 64 MiB cloud checkpoint limit. Export and reduce saved datasets before continuing.",
      );
    nextPath = store.newPath(user.id);
    await store.request("/storage/v1/object/terminal-state/" + nextPath, {
      method: "POST",
      headers: { "Content-Type": "application/gzip" },
      body: result.checkpoint,
    });
    const saved = await store.rpc("commit_terminal_state", {
      expected_revision: state.revision,
      new_path: nextPath,
      token: lease,
    });
    if (!saved && exclusiveCheckpoint) throw Error("Account changed while saving. Please retry this action.");
    if (!saved) await store.request("/storage/v1/object/terminal-state/" + nextPath, { method: "DELETE" });
    else if (state.object_path)
      await store
        .request("/storage/v1/object/terminal-state/" + state.object_path, { method: "DELETE" })
        .catch(() => {});
    nextPath = null;
    for (const [name, value] of Object.entries(result.response.headers))
      if (!["content-length", "content-encoding", "transfer-encoding", "connection", "set-cookie"].includes(name))
        res.setHeader(name, value);
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = result.response.status;
    const bytes = Buffer.from(result.response.body, "base64");
    if (bytes.length > 1024 && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.end(gzipSync(bytes));
    } else res.end(bytes);
  } catch (error) {
    return json(res, 502, { ok: false, error: error.message || "Terminal request failed." });
  } finally {
    if (lease) await store.rpc("release_terminal_write", { token: lease }).catch(() => {});
    if (nextPath)
      await store.request("/storage/v1/object/terminal-state/" + nextPath, { method: "DELETE" }).catch(() => {});
  }
}
