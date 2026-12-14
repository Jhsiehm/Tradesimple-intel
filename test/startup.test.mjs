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
  ])
    assert.equal(startupReceipt(body).status, "error");
  for (const body of [
    { ok: true, building: true },
    { ok: true, progress: { done: 2, total: 5 } },
  ])
    assert.equal(startupReceipt(body).status, "pending");
  assert.equal(startupReceipt({ ok: true, items: [] }).status, "ready");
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
