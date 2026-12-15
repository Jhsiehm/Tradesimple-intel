import test from "node:test";
import assert from "node:assert/strict";
import { aisSubscription, parseAis, mergeAis, selectAis, collectAis, AIS_MAX_AGE } from "../server/feeds/ais.mjs";
import { NAV_REGIONS } from "../shared/navRegions.mjs";
const now = Date.parse("2026-12-14T12:00:00Z");
const message = (lat, lon, type = "PositionReport") => ({
  MessageType: type,
  MetaData: {
    MMSI: 123456789,
    ShipName: "Test vessel",
    latitude: lat,
    longitude: lon,
    time_utc: new Date(now).toISOString(),
  },
  Message: { [type]: { Sog: 12, Cog: 90 } },
});
test("AIS subscribes to the whole globe and includes Class A, B and long-range reports", () => {
  const subscription = aisSubscription("test");
  assert.deepEqual(subscription.BoundingBoxes, [
    [
      [-90, -180],
      [90, 180],
    ],
  ]);
  for (const type of subscription.FilterMessageTypes) assert.ok(parseAis(message(-33, 151, type), now));
});
test("AIS accepts world positions, rejects invalid positions and stale reports", () => {
  assert.equal(parseAis(message(40, -74), now).lon, -74);
  assert.equal(parseAis(message(91, 5), now), null);
  assert.equal(parseAis(message(10, 181), now), null);
  assert.equal(parseAis({ ...message(10, 5), MetaData: { ...message(10, 5).MetaData, MMSI: "invalid" } }, now), null);
  assert.equal(parseAis(message(10, 5), now + AIS_MAX_AGE + 1), null);
});
test("AIS cache keeps the newest report per MMSI and expires old reports", () => {
  const first = parseAis(message(40, -74), now),
    newer = { ...first, lat: 41, seen: new Date(now + 1000).toISOString() };
  assert.equal(mergeAis([newer], [first], now + 1000)[0].lat, 41);
  assert.equal(mergeAis([first], [], now + AIS_MAX_AGE + 1).length, 0);
});
test("Pacific and Bering views cross the date line while excluding the Atlantic", () => {
  const ships = [
    { id: "east", lat: 60, lon: 179 },
    { id: "west", lat: 60, lon: -179 },
    { id: "atlantic", lat: 40, lon: -20 },
  ];
  for (const id of ["pacific", "bering"])
    assert.deepEqual(
      selectAis(
        ships,
        NAV_REGIONS.find((r) => r.id === id),
      ).items.map((s) => s.id),
      ["east", "west"],
    );
  assert.equal(NAV_REGIONS.filter((r) => r.group === "Oceans").length, 5);
  assert.equal(
    NAV_REGIONS.every((r) => r.live),
    true,
  );
});
test("bounded AIS collection closes its socket and never leaks provider error payloads", async () => {
  let socket;
  class Socket extends EventTarget {
    constructor() {
      super();
      socket = this;
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }
    send(body) {
      assert.deepEqual(JSON.parse(body).BoundingBoxes, [
        [
          [-90, -180],
          [90, 180],
        ],
      ]);
      queueMicrotask(() =>
        this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ error: "test-secret-value" }) })),
      );
    }
    close() {
      this.closed = true;
    }
  }
  const result = await collectAis("test-secret-value", { Socket, durationMs: 100 });
  assert.ok(socket.closed);
  assert.ok(!result.error.includes("test-secret-value"));
  assert.equal(result.items.length, 0);
});
