import test from "node:test";
import assert from "node:assert/strict";
import { executeTerminal, pack, unpack } from "../server/cloud/runtime.mjs";
const run = (files, method, url, body = {}) =>
  executeTerminal({
    root: process.cwd(),
    files,
    method,
    url,
    headers: { host: "localhost", origin: "https://tradesimple-intel.vercel.app", "content-type": "application/json" },
    body: method === "GET" ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body)),
  });
const body = (r) => JSON.parse(Buffer.from(r.response.body, "base64"));
test("account checkpoint cannot contain a path outside the two SQLite files", () => {
  assert.throws(() => unpack(pack({ "../owner.sqlite": Buffer.from("bad") })), /Invalid account/);
});
test("a saved notebook survives an isolated server process and is absent for another account", async () => {
  const saved = await run({}, "POST", "/api/research/notebooks", {
    title: "Private cloud test",
    hypothesis: "Test persistence",
    status: "draft",
    tags: [],
    followups: [],
    evidence: [],
  });
  assert.equal(saved.response.status, 200, JSON.stringify(body(saved)));
  assert.equal(body(saved).ok, true, JSON.stringify(body(saved)));
  const checkpoint = unpack(saved.checkpoint);
  assert.ok(checkpoint["research.sqlite"]);
  const [owner, other] = await Promise.all([
    run(checkpoint, "GET", "/api/research/notebooks"),
    run({}, "GET", "/api/research/notebooks"),
  ]);
  assert.equal(body(owner).items.length, 1);
  assert.equal(body(owner).items[0].title, "Private cloud test");
  assert.equal(body(other).items.length, 0);
});
