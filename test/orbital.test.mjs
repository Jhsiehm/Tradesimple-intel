import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { classify, connectGlobe, SUBSYSTEMS } from "../shared/orbitalBridge.mjs";

const asset = (f) => new URL(`../src/boot/orbital/assets/${f}`, import.meta.url);
const net = JSON.parse(fs.readFileSync(asset("network.json"), "utf8"));
const scene = fs.readFileSync(new URL("../src/boot/orbital/parts/registry.js", import.meta.url), "utf8");

test("every orbital link joins real nodes and carries the field or filing that records it", () => {
  const nodes = net.nodes.length;
  const sats = net.sats.length;
  for (const [a, b, type, basis] of net.edges) {
    for (const end of [a, b]) assert.ok(end < 0 ? -end - 1 < sats : end < nodes, `endpoint ${end}`);
    assert.ok(["member", "supply", "site", "district", "adr", "pipeline"].includes(type), type);
    assert.ok(net.bases[basis]?.length > 4, `basis for ${type}`);
  }
  for (const n of net.nodes) assert.ok(n[8], `placement note for ${n[0]}`);
});

test("the scene lists the same subsystems, in the same order, as the network data", () => {
  const ids = [...scene.matchAll(/^\s+S\(["']([a-z]+)["'], /gm)].map((m) => m[1]);
  assert.deepEqual(ids, net.sats);
  for (const s of SUBSYSTEMS) assert.ok(net.sats.includes(s.id), s.id);
});

test("land raster and district outlines have the shapes the scene reads", () => {
  assert.equal(fs.statSync(asset("land.bin")).size, (720 * 360) / 8);
  const d = new Int16Array(fs.readFileSync(asset("districts.bin")).buffer.slice(0));
  let i = 0,
    rings = 0;
  while (i < d.length) {
    const n = d[i + 1];
    assert.ok(n >= 4, "ring length");
    i += 2 + n * 2;
    rings++;
  }
  assert.equal(i, d.length);
  assert.ok(rings > 400, `${rings} rings`);
});

test("bridge reads route answers the way the terminal does", () => {
  assert.equal(
    classify(403, { ok: false, error: "This feature is not available in the public beta." }).state,
    "denied",
  );
  assert.equal(classify(401, null).state, "denied");
  assert.equal(classify(200, { ok: false, missing: "LDA_API_KEY" }).state, "absent");
  assert.equal(classify(200, { ok: true, tokenMissing: "X_BEARER_TOKEN" }).state, "partial");
  assert.equal(classify(200, { ok: true, errors: ["BBC World: HTTP 403"] }).state, "partial");
  assert.equal(classify(200, { ok: true, stale: true }).state, "stale");
  assert.equal(classify(200, { type: "FeatureCollection", features: [] }).state, "synced");
  assert.equal(classify(500, null).state, "failed");
  assert.equal(classify(0, null).state, "failed");
});

test("on the public beta the bridge is ready without owner routes and falls back to real intervals", async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    if (u.endsWith("/api/session")) return json(200, { ok: true, auth: false, signedIn: false, publicBeta: true });
    if (u.includes("/api/hq")) return json(403, { ok: false, error: "Not in the public beta." });
    if (u.includes("/api/lobby")) return json(200, { ok: false, missing: "LDA_API_KEY" });
    return json(200, { ok: true, items: [] });
  };
  const msgs = [];
  const globe = connectGlobe({ postMessage: (m) => msgs.push(m) }, { fetchImpl, EventSourceImpl: undefined });
  await Promise.race([globe.ready, new Promise((_, no) => setTimeout(() => no(new Error("never ready")), 3000))]);
  await new Promise((r) => setTimeout(r, 50));
  globe.stop();
  const last = {};
  for (const m of msgs) if (m.type === "tradesimple:service") last[m.id] = m.state;
  assert.equal(last.hq, "denied");
  assert.equal(last.lda, "absent");
  assert.equal(last.join, "synced");
  assert.ok(msgs.some((m) => m.type === "tradesimple:rhythm" && m.source === "intervals"));
});
