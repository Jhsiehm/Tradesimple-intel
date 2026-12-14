/** Isolated per-request process: module globals, SQLite and background work cannot cross accounts. */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createHook, AsyncLocalStorage } from "node:async_hooks";
const [directory, root] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(path.join(directory, "request.json"), "utf8"));
process.env.INTEL_CACHE = path.join(directory, "cache.sqlite");
process.env.INTEL_RESEARCH = path.join(directory, "research.sqlite");
process.env.INTEL_NO_WARM = "";
process.env.TASKS_SCHEDULER = "off";
process.env.LIVE_POLLER = "off";
process.env.PUBLIC_ORIGIN = "https://tradesimple-intel.vercel.app";
const { openDb } = await import("../lib/db.mjs");
const { router } = await import("../routes/index.mjs");
const db = openDb(root);
const pending = new Map();
const scope = new AsyncLocalStorage();
const hook = createHook({
  init(id, type, _trigger, resource) {
    if (type === "PROMISE" && scope.getStore()) pending.set(id, resource);
  },
  promiseResolve(id) {
    pending.delete(id);
  },
});
hook.enable();
const chunks = [];
let size = 0;
const response = new EventEmitter();
Object.assign(response, {
  statusCode: 200,
  headers: {},
  headersSent: false,
  writableEnded: false,
  destroyed: false,
  setHeader(name, value) {
    this.headers[name.toLowerCase()] = value;
  },
  getHeader(name) {
    return this.headers[name.toLowerCase()];
  },
  removeHeader(name) {
    delete this.headers[name.toLowerCase()];
  },
  writeHead(status, headers = {}) {
    this.statusCode = status;
    for (const [k, v] of Object.entries(headers)) this.setHeader(k, v);
    this.headersSent = true;
    return this;
  },
  flushHeaders() {
    this.headersSent = true;
  },
  write(chunk) {
    this.headersSent = true;
    const b = Buffer.from(chunk);
    size += b.length;
    if (size > 32 * 1024 * 1024) throw Error("Response exceeds the cloud export limit.");
    chunks.push(b);
    return true;
  },
  end(chunk) {
    if (chunk) this.write(chunk);
    this.writableEnded = true;
    return this;
  },
  destroy() {
    this.destroyed = true;
    this.writableEnded = true;
  },
  on: EventEmitter.prototype.on,
});
const request = new PassThrough();
Object.assign(request, {
  method: input.method,
  url: input.url,
  headers: input.headers,
  socket: { remoteAddress: "127.0.0.1" },
  aborted: false,
});
const finish = () => {
  hook.disable();
  for (const row of db.prepare("pragma database_list").all())
    if (row.name !== "temp") db.exec(`PRAGMA ${row.name}.wal_checkpoint(TRUNCATE)`);
  fs.writeFileSync(
    path.join(directory, "response.json"),
    JSON.stringify({
      status: response.statusCode,
      headers: response.headers,
      body: Buffer.concat(chunks).toString("base64"),
    }),
  );
  process.exit(0);
};
const deadline = setTimeout(() => {
  if (response.writableEnded) return finish();
  chunks.length = 0;
  size = 0;
  response.writeHead(504, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      ok: false,
      error: "This research request exceeded the cloud runtime budget. Narrow its scope and try again.",
    }),
  );
  finish();
}, 240000);
try {
  const promise = scope.run(true, () => router().handle(request, response, { db, root }));
  request.end(input.body ? Buffer.from(input.body, "base64") : undefined);
  await promise;
  // Bounded requests resume long feed harvests from their saved partial cache on the next poll.
  const grace = input.method === "GET" ? 1200 : 210000;
  const until = Date.now() + grace;
  while (pending.size && Date.now() < until)
    await Promise.race([Promise.allSettled([...pending.values()]), new Promise((r) => setTimeout(r, 100))]);
  clearTimeout(deadline);
  finish();
} catch (error) {
  fs.writeFileSync(path.join(directory, "failure.txt"), String(error?.message || "Terminal request failed."));
  process.exit(1);
}
