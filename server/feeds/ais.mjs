import { bboxOf, inBox } from "../air.mjs";
import WebSocket from "ws";
export const AIS_MAX_AGE = 20 * 60 * 1000;
export const AIS_LIMIT = 40000;
export const AIS_TYPES = [
  "PositionReport",
  "StandardClassBPositionReport",
  "ExtendedClassBPositionReport",
  "LongRangeAisBroadcastMessage",
];
export function aisSubscription(apiKey) {
  return {
    APIKey: apiKey,
    BoundingBoxes: [
      [
        [-90, -180],
        [90, 180],
      ],
    ],
    FilterMessageTypes: AIS_TYPES,
  };
}
export function parseAis(message, now = Date.now()) {
  if (!AIS_TYPES.includes(message?.MessageType)) return null;
  const meta = message.MetaData || {},
    position = message.Message?.[message.MessageType] || {};
  const lat = meta.latitude ?? meta.Latitude ?? position.Latitude;
  const lon = meta.longitude ?? meta.Longitude ?? position.Longitude;
  const mmsi = String(meta.MMSI ?? position.UserID ?? "");
  if (
    !/^\d{9}$/.test(mmsi) ||
    typeof lat !== "number" ||
    typeof lon !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    return null;
  const stamped = Date.parse(meta.time_utc || "");
  const reported = Number.isFinite(stamped);
  if (reported && (stamped < now - AIS_MAX_AGE || stamped > now + 120000)) return null;
  return {
    id: mmsi,
    mmsi,
    name: String(meta.ShipName || mmsi)
      .trim()
      .slice(0, 100),
    lat,
    lon,
    seen: new Date(reported ? stamped : now).toISOString(),
    receivedAt: new Date(now).toISOString(),
    timeBasis: reported ? "provider report" : "received",
    speed: typeof position.Sog === "number" && position.Sog < 102.3 ? position.Sog : null,
    course: typeof position.Cog === "number" && position.Cog < 360 ? position.Cog : null,
  };
}
export function mergeAis(previous, updates, now = Date.now()) {
  const ships = new Map();
  for (const ship of [...previous, ...updates]) {
    const stamped = Date.parse(ship.seen);
    if (!Number.isFinite(stamped) || stamped < now - AIS_MAX_AGE || stamped > now + 120000) continue;
    if (!ships.has(ship.id) || Date.parse(ships.get(ship.id).seen) <= stamped) ships.set(ship.id, ship);
  }
  return [...ships.values()].sort((a, b) => Date.parse(b.seen) - Date.parse(a.seen)).slice(0, AIS_LIMIT);
}
export function selectAis(items, region, limit = 3000) {
  const scoped = items.filter((ship) => inBox(ship, bboxOf(region)));
  if (scoped.length <= limit) return { items: scoped, total: scoped.length, sampled: false };
  // Keep geographic spread rather than filling the world map with only the busiest coast.
  const cells = new Map();
  for (const ship of scoped) {
    const cell = Math.floor(ship.lat * 2) + ":" + Math.floor(ship.lon * 2);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(ship);
  }
  const selected = [];
  for (let depth = 0; selected.length < limit; depth++) {
    let added = false;
    for (const cell of cells.values())
      if (cell[depth] && selected.length < limit) {
        selected.push(cell[depth]);
        added = true;
      }
    if (!added) break;
  }
  return { items: selected, total: scoped.length, sampled: true };
}
/** A bounded collection window works inside a Vercel invocation; the socket is always closed. */
export function collectAis(apiKey, { durationMs = 6500, Socket = WebSocket } = {}) {
  return new Promise((resolve) => {
    const ships = new Map();
    let done = false,
      confirmed = false,
      timer,
      socket;
    const finish = (error = "") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        if (typeof socket?.terminate === "function") socket.terminate();
        else socket?.close();
      } catch {}
      resolve({ items: [...ships.values()], confirmed, error });
    };
    try {
      socket = new Socket("wss://stream.aisstream.io/v0/stream", { perMessageDeflate: true, handshakeTimeout: 10000 });
    } catch {
      finish("AIS provider connection failed.");
      return;
    }
    timer = setTimeout(
      () => finish(confirmed || ships.size ? "" : "AIS provider did not confirm the subscription."),
      10000,
    );
    socket.addEventListener("open", () => {
      if (!done) {
        clearTimeout(timer);
        timer = setTimeout(
          () => finish(confirmed || ships.size ? "" : "AIS provider did not confirm the subscription."),
          durationMs,
        );
        socket.send(JSON.stringify(aisSubscription(apiKey)));
      }
    });
    socket.addEventListener("error", () => finish("AIS provider connection failed."));
    socket.addEventListener("close", () =>
      finish(confirmed || ships.size ? "" : "AIS provider closed before sending positions."),
    );
    socket.addEventListener("message", async (event) => {
      try {
        const raw =
          typeof event.data === "string"
            ? event.data
            : typeof event.data.text === "function"
              ? await event.data.text()
              : Buffer.from(event.data).toString();
        if (done || raw.length > 1024 * 1024) return;
        const message = JSON.parse(raw);
        if (message.MessageType === "SubscriptionConfirmation") confirmed = true;
        if (message.error || message.Error) {
          finish("AIS provider rejected the subscription. Check the API key or provider connection limit.");
          return;
        }
        const ship = parseAis(message);
        if (ship && (ships.size < AIS_LIMIT || ships.has(ship.id))) ships.set(ship.id, ship);
      } catch {
        /* Ignore malformed provider frames. */
      }
    });
  });
}
