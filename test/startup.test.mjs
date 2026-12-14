import test from "node:test";
import assert from "node:assert/strict";
import { STARTUP_GROUPS, startupReceipt } from "../shared/startup.mjs";
import { warmStartupGroup } from "../server/routes/startup.mjs";
import { handlers, MANIFEST } from "../server/routes/index.mjs";
import { compile, queryOf } from "../server/router.mjs";
test("every warm-up target exists and matches the declared read-only route", () => {
  for (const group of STARTUP_GROUPS)
    for (const [id, path] of group.routes) {
      assert.equal(typeof handlers[id], "function", id);
      assert.ok(
        compile(MANIFEST.find((route) => route.id === id).path)(new URL(path, "http://localhost").pathname),
        path,
      );
    }
});
test("readiness never labels failed or incomplete feeds as ready", () => {
  for (const body of [
    { ok: false },
    { ok: true, error: "quota" },
    { ok: true, errors: ["partial source"] },
    { ok: true, missing: "key" },
    { ok: true, missing: ["OPENROUTER_API_KEY"] },
  ])
    assert.equal(startupReceipt(body).status, "error");
  for (const body of [
    { ok: true, building: true },
    { ok: true, progress: { done: 2, total: 5 } },
  ])
    assert.equal(startupReceipt(body).status, "pending");
  assert.equal(startupReceipt({ ok: true, items: [] }).status, "ready");
  assert.equal(startupReceipt({ ok: true, configured: true, missing: [] }).status, "ready");
});
test("warm-up aggregates real receipts and rejects arbitrary routes", async () => {
  const context = { query: queryOf(new URLSearchParams("group=research")) };
  const result = await warmStartupGroup(context, {
    "research.notebooks": async () => ({ ok: true }),
    "research.datasets": async () => ({ ok: false, error: "offline" }),
  });
  assert.equal(result.ready, false);
  assert.equal(result.checks[0].status, "ready");
  assert.equal(result.checks[1].status, "error");
  assert.equal((await warmStartupGroup({ query: queryOf(new URLSearchParams("group=/api/arbitrary")) }, {})).ok, false);
});
test("a slow source remains pending and can resume on the next batch", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const task = warmStartupGroup(
    { query: queryOf(new URLSearchParams("group=research")) },
    {
      "research.notebooks": () => new Promise(() => {}),
    },
  );
  t.mock.timers.tick(45000);
  const result = await task;
  assert.equal(result.ready, false);
  assert.equal(result.checks[0].status, "pending");
  assert.match(result.checks[0].message, /retry automatically/);
});
