import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { gzipSync, gunzipSync } from "node:zlib";
export const checkpointFiles = ["cache.sqlite", "research.sqlite"];
export function pack(files) {
  return gzipSync(
    JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString("base64")]))),
  );
}
export function unpack(bytes) {
  const body = JSON.parse(gunzipSync(bytes, { maxOutputLength: 256 * 1024 * 1024 }));
  if (Object.keys(body).some((k) => !checkpointFiles.includes(k))) throw Error("Invalid account checkpoint.");
  return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, Buffer.from(v, "base64")]));
}
export async function executeTerminal({ root, files, method, url, headers, body }) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "intel-account-"));
  try {
    for (const [name, bytes] of Object.entries(files))
      await fs.writeFile(path.join(directory, name), bytes, { mode: 0o600 });
    await fs.writeFile(
      path.join(directory, "request.json"),
      JSON.stringify({ method, url, headers, body: body.toString("base64") }),
      { mode: 0o600 },
    );
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(root, "server/cloud/worker.mjs"), directory, root], {
        stdio: ["ignore", "ignore", "pipe"],
        env: {
          ...process.env,
          NTFY_TOPIC: "",
          NTFY_TOKEN: "",
          RESEARCH_API_CONNECTORS: "",
          RESEARCH_SQLITE_CONNECTORS: "",
        },
      });
      let error = "";
      child.stderr.on("data", (b) => {
        error = (error + b.toString()).slice(-2000);
      });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(Error("Terminal request exceeded its cloud runtime budget."));
      }, 250000);
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        code === 0 ? resolve() : reject(Error("Terminal calculation failed. " + error.slice(-300)));
      });
    });
    const response = JSON.parse(await fs.readFile(path.join(directory, "response.json"), "utf8"));
    const next = {};
    for (const name of checkpointFiles) {
      try {
        next[name] = await fs.readFile(path.join(directory, name));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    return { response, checkpoint: pack(next) };
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}
export function accountClient(token, env = process.env) {
  const base = env.SUPABASE_URL;
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: token };
  async function request(route, options = {}) {
    const response = await fetch(base + route, {
      ...options,
      headers: { ...headers, ...options.headers },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error(`Account storage request failed (${response.status}).`);
    return response;
  }
  return {
    request,
    async rpc(name, body) {
      return (
        await request("/rest/v1/rpc/" + name, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      ).json();
    },
    async state() {
      return (
        (await (await request("/rest/v1/terminal_state?select=revision,object_path&limit=1")).json())[0] || {
          revision: 0,
          object_path: null,
        }
      );
    },
    newPath(user) {
      return `${user}/${crypto.randomUUID()}.gz`;
    },
  };
}
