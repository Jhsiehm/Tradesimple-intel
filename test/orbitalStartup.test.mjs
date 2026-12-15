import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STARTUP_GROUPS } from "../shared/startup.mjs";
import {
  ORBITAL_SERVICES,
  ORBITAL_TARGETS,
  orbitalStartupStates,
  terminalStartupReady,
} from "../shared/orbitalStartup.mjs";
const ready = () =>
  ["interface", ...STARTUP_GROUPS.map((g) => g.id), "ships", "personal-x"].map((id) => ({ id, status: "ready" }));
test("every tab and account connection is represented in the orbital visual", () => {
  for (const group of STARTUP_GROUPS)
    assert.ok(
      Object.values(ORBITAL_TARGETS).some(([id]) => id === group.id),
      group.id,
    );
  const states = orbitalStartupStates(ready());
  assert.equal(states.length, ORBITAL_SERVICES.length - 1);
  assert.ok(states.every((s) => s.state === "synced"));
});
test("any unavailable tab keeps the terminal closed, independent of graphics or elapsed time", () => {
  assert.equal(terminalStartupReady(true, ready()), true);
  assert.equal(terminalStartupReady(false, ready()), false);
  assert.equal(terminalStartupReady(true, []), false);
  for (const row of ready())
    for (const status of ["waiting", "loading", "pending", "error", "denied"]) {
      const checks = ready().map((c) => (c.id === row.id ? { ...c, status } : c));
      assert.equal(terminalStartupReady(true, checks), false, `${row.id}: ${status}`);
    }
  for (const row of ready())
    assert.equal(
      terminalStartupReady(
        true,
        ready().filter((c) => c.id !== row.id),
      ),
      false,
    );
});
test("individual feed receipts light only the providers that actually answered", () => {
  const checks = ready().map((c) =>
    c.id === "maps"
      ? {
          ...c,
          status: "error",
          feeds: [
            { id: "hq", status: "ready" },
            { id: "air", status: "error" },
            { id: "earth.imagery", status: "ready" },
            { id: "earth.live", status: "pending" },
          ],
        }
      : c,
  );
  const states = Object.fromEntries(orbitalStartupStates(checks).map((s) => [s.id, s.state]));
  assert.equal(states.hq, "synced");
  assert.equal(states.air, "failed");
  assert.equal(states.imagery, "acquiring");
  assert.equal(states.weather, "pending");
  assert.equal(states.districts, "failed");
  assert.equal(terminalStartupReady(true, checks), false);
  checks.find((c) => c.id === "personal-x").status = "error";
  assert.equal(orbitalStartupStates(checks).find((s) => s.id === "social").state, "failed");
});
test("the imported reference network preserves valid recorded endpoints and satellite order", () => {
  const net = JSON.parse(fs.readFileSync(new URL("../src/boot/orbital/assets/network.json", import.meta.url)));
  assert.deepEqual(
    ORBITAL_SERVICES.slice(0, 20).map(([id]) => id),
    net.sats,
  );
  for (const [a, b, , basis] of net.edges) {
    for (const end of [a, b]) assert.ok(end < 0 ? -end - 1 < net.sats.length : end < net.nodes.length);
    assert.ok(net.bases[basis]?.length > 4);
  }
});
