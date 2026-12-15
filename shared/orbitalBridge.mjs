/**
 * TradeSimple globe bridge: drives the orbital loading screen from the terminal's real services.
 *
 * Runs inside the terminal (same origin as /api). It
 *   1. probes each subsystem's real route and reports its state to the globe,
 *   2. turns every real poll and detection into a pulse, from GET /api/live/stream
 *      ("status" events when a live-poller check runs, "alert" events naming the exact ticker).
 *      The stream is owner-only: on the public beta (GET /api/session says publicBeta) or when it is refused,
 *      the globe is told to pulse at the real refresh intervals instead ({ type: "tradesimple:rhythm" }),
 *   3. re-reads the routes that refresh on a cache lifetime rather than the poller, at that lifetime,
 *   4. resolves `ready` once the essential subsystems answer, so the app can mount and call handoff().
 *
 *   import { connectGlobe } from "../shared/orbitalBridge.mjs";   (also shipped standalone as tradesimple-globe-bridge.js)
 *   const globe = connectGlobe(iframe.contentWindow);           // or window, if the globe is on this page
 *   await globe.ready;                                           // essential services answered
 *   await globe.handoff();                                       // globe dissolves; resolves when it is done
 *   globe.stop();
 *
 * The globe artboard must be in live mode (Tweaks › source = live), or it switches itself on the first report.
 * Messages: { type: "tradesimple:service", id, state }, { type: "tradesimple:pulse", id, group?, symbols? },
 *           { type: "tradesimple:alert", source, symbol }, { type: "tradesimple:rhythm", source: "intervals" },
 *           { type: "tradesimple:handoff" }. State "denied" means the route answered 401/403: owner sign-in only.
 * The globe answers { type: "tradesimple:globe", event: "ready" | "not-ready" | "handoff-complete" }.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * One row per globe subsystem. `refresh` is the route's own cache lifetime (server writeCache TTL) for feeds the
 * live poller does not cover; poller-covered feeds pulse from /api/live/stream instead. `essential` gates `ready`.
 * The globe measures its own land mask and snapshot manifest, so they are not listed here.
 */
export const SUBSYSTEMS = [
  { id: "hq", path: "/api/hq", essential: true },
  { id: "join", path: "/api/tickers", essential: true },
  // data/agencies.json ships inside the server (server/intel.mjs); a healthy server means it is loaded
  { id: "agencies", path: "/api/health", essential: true, health: true },
  { id: "districts", path: "/geo/cd119.geojson" },
  { id: "sites", path: "/api/sites" },
  { id: "supply", path: "/api/markets/supply", refresh: 30 * MIN },
  { id: "choke", path: "/api/earth/lanes" },
  { id: "news", path: "/api/news" },
  { id: "social", path: "/api/news/x", refresh: 3 * MIN },
  { id: "markets", path: "/api/markets/globals", refresh: 2 * MIN, timeoutMs: 30_000 },
  { id: "imagery", path: "/api/earth/imagery", refresh: 3 * HOUR },
  { id: "ais", path: "/api/strait/ais" },
  { id: "air", path: "/api/air", refresh: 30_000 },
  { id: "house", path: "/api/markets/positions", timeoutMs: 45_000 },
  { id: "sec", path: "/api/markets/insiders", timeoutMs: 45_000 },
  { id: "contracts", path: "/api/contracts/feed?sort=recent&days=30", timeoutMs: 30_000 },
  { id: "lda", path: "/api/lobby" },
  { id: "fec", path: "/api/fec" },
];

/** shared/live.mjs LIVE_CHECKS id → globe subsystem (and the SEC group the 13F check belongs to). */
const CHECK_TO_GLOBE = {
  sec: { id: "sec", group: "filings" },
  whales: { id: "sec", group: "13f" },
  congress: { id: "house" },
  contracts: { id: "contracts" },
  lobbying: { id: "lda" },
  news: { id: "news" },
};

/**
 * Reads a route's body the way the terminal's own UI does:
 *   401 or 403 (public beta allowlist, signed out)            → denied (owner sign-in only)
 *   HTTP error, timeout, or { ok: false } without `missing`  → failed
 *   { ok: false, missing: "SOME_API_KEY" }                    → absent (not configured on this server)
 *   { ok: true, tokenMissing } or { ok: true, errors: [...] } → partial (answered, but not every source did)
 *   { stale: true }                                           → stale
 */
export function classify(status, body) {
  if (status === 401 || status === 403) return { state: "denied", note: "owner sign-in only" };
  if (!status || status >= 400 || !body || typeof body !== "object") return { state: "failed" };
  if (body.type === "FeatureCollection") return { state: "synced" };
  if (body.ok === false)
    return body.missing
      ? { state: "absent", note: `${body.missing} not set` }
      : { state: "failed", note: body.error || "" };
  if (body.stale === true) return { state: "stale" };
  if (body.tokenMissing) return { state: "partial", note: `${body.tokenMissing} not set` };
  if (Array.isArray(body.errors) && body.errors.length)
    return { state: "partial", note: `${body.errors.length} sources failed` };
  return { state: "synced" };
}

export function connectGlobe(
  target,
  { base = "", fetchImpl = globalThis.fetch, EventSourceImpl = globalThis.EventSource } = {},
) {
  const post = (msg) => {
    try {
      target.postMessage(msg, "*");
    } catch {
      /* globe gone */
    }
  };
  const states = new Map();
  const timers = new Set();
  let stopped = false;
  let stream = null;
  let markReady;
  const ready = new Promise((r) => (markReady = r));

  let healthy = false;
  // ready: the server answers, and every essential subsystem either answered or is refused by design (owner-only)
  const checkReady = () => {
    const essential = SUBSYSTEMS.filter((s) => s.essential);
    if (healthy && essential.every((s) => ["synced", "denied"].includes(states.get(s.id)))) markReady();
  };
  const report = (id, state, extra = {}) => {
    states.set(id, state);
    post({ type: "tradesimple:service", id, state, ...extra });
    checkReady();
  };

  async function probe(sub, { initial }) {
    if (stopped) return;
    if (initial) report(sub.id, "acquiring");
    const ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), sub.timeoutMs ?? 20_000);
    let status = 0;
    let body = null;
    try {
      const res = await fetchImpl(base + sub.path, { signal: ctrl.signal, headers: { accept: "application/json" } });
      status = res.status;
      body = await res.json();
    } catch {
      status = 0;
    } finally {
      clearTimeout(kill);
    }
    if (stopped) return;
    const { state } = classify(status, body);
    if (sub.health && state === "synced") healthy = true;
    if (initial || state !== states.get(sub.id)) report(sub.id, state);
    // a refresh that answered is one real poll of that feed: pulse it
    if (!initial && (state === "synced" || state === "partial" || state === "stale"))
      post({ type: "tradesimple:pulse", id: sub.id });
  }

  function schedule(sub) {
    if (!sub.refresh) return;
    const t = setInterval(() => probe(sub, { initial: false }), sub.refresh);
    timers.add(t);
  }

  const intervals = () => post({ type: "tradesimple:rhythm", source: "intervals" });

  function listen() {
    if (!EventSourceImpl) return intervals();
    const last = new Map();
    stream = new EventSourceImpl(base + "/api/live/stream");
    // a refused stream (401/403) closes for good; reconnects keep readyState CONNECTING and are left alone
    stream.onerror = () => {
      if (stream && stream.readyState === 2) intervals();
    };
    stream.addEventListener("status", (e) => {
      let data;
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      for (const check of data.checks || []) {
        const to = CHECK_TO_GLOBE[check.id];
        if (!to || !check.lastChecked) continue;
        // a check finished a run when its lastChecked moves; the first reading is only a baseline
        if (last.has(check.id) && last.get(check.id) !== check.lastChecked) post({ type: "tradesimple:pulse", ...to });
        last.set(check.id, check.lastChecked);
      }
    });
    stream.addEventListener("alert", (e) => {
      let row;
      try {
        row = JSON.parse(e.data);
      } catch {
        return;
      }
      if (row?.live?.symbol && !row.replay)
        post({ type: "tradesimple:alert", source: row.live.source, symbol: row.live.symbol });
    });
  }

  async function session() {
    try {
      const res = await fetchImpl(base + "/api/session", { headers: { accept: "application/json" } });
      healthy = res.ok;
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  // essentials first, so the globe reaches `ready` as early as the server allows; the rest follow in parallel
  const essential = SUBSYSTEMS.filter((s) => s.essential);
  const rest = SUBSYSTEMS.filter((s) => !s.essential);
  session().then((s) => {
    if (stopped) return;
    Promise.all(essential.map((x) => probe(x, { initial: true }))).then(() => {
      rest.forEach((x) => probe(x, { initial: true }));
    });
    SUBSYSTEMS.forEach(schedule);
    // the live stream is owner-only: skip it on the public beta unless signed in
    if (s && s.publicBeta && !s.signedIn) intervals();
    else listen();
  });

  return {
    ready,
    states,
    /** Plays the globe's exit; resolves on its handoff-complete message, or after 2 s if it never answers. */
    handoff() {
      return new Promise((resolve) => {
        const done = (e) => {
          if (e?.data?.type === "tradesimple:globe" && e.data.event === "handoff-complete") finish();
        };
        const finish = () => {
          globalThis.removeEventListener?.("message", done);
          clearTimeout(t);
          resolve();
        };
        const t = setTimeout(finish, 2000);
        globalThis.addEventListener?.("message", done);
        post({ type: "tradesimple:handoff" });
      });
    },
    stop() {
      stopped = true;
      timers.forEach(clearInterval);
      timers.clear();
      stream?.close();
    },
  };
}
