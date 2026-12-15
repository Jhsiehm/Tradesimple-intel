import crypto from "node:crypto";
import { accountClient } from "../server/cloud/runtime.mjs";
import { collectAis, mergeAis, selectAis } from "../server/feeds/ais.mjs";
import { NAV_REGIONS } from "../shared/navRegions.mjs";
export const config = { maxDuration: 60 };
const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
};
export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET." });
  const authorization = req.headers.authorization || "";
  if (!authorization.startsWith("Bearer ")) return send(res, 401, { error: "Sign in required." });
  let store, lease;
  try {
    const verified = await fetch(process.env.SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: authorization },
      signal: AbortSignal.timeout(10000),
    });
    if (!verified.ok || !(await verified.json()).email_confirmed_at)
      return send(res, 401, { error: "Sign in required." });
    const url = new URL(req.url, "https://tradesimple-intel.vercel.app");
    const region = NAV_REGIONS.find((r) => r.id === (url.searchParams.get("theater") || "world"));
    if (!region) return send(res, 400, { error: "Unknown maritime region." });
    if (!process.env.AISSTREAM_API_KEY || !process.env.AIS_CACHE_WRITE_KEY)
      return send(res, 503, { error: "Global AIS is not configured.", items: [] });
    store = accountClient(authorization);
    const state = async () =>
      (
        await (await store.request("/rest/v1/ais_snapshot?select=items,collected_at,last_error&singleton=eq.1")).json()
      )[0];
    let snapshot = await state();
    if (!snapshot?.collected_at || Date.now() - Date.parse(snapshot.collected_at) > 15000) {
      const candidate = crypto.randomUUID();
      if (await store.rpc("claim_ais_collection", { secret: process.env.AIS_CACHE_WRITE_KEY, token: candidate })) {
        lease = candidate;
        const batch = await collectAis(process.env.AISSTREAM_API_KEY);
        const items = mergeAis(snapshot?.items || [], batch.items);
        const collected_at = batch.confirmed || batch.items.length ? new Date().toISOString() : snapshot?.collected_at;
        const saved = await store.rpc("commit_ais_collection", {
          secret: process.env.AIS_CACHE_WRITE_KEY,
          token: lease,
          positions: items,
          collected: collected_at || null,
          problem: batch.error,
        });
        if (!saved) throw Error("AIS cache changed while collecting. Please retry.");
        lease = null;
        snapshot = { items, collected_at, last_error: batch.error };
      } else if (!snapshot?.collected_at && !snapshot?.last_error)
        return send(res, 409, { error: "The global AIS feed is starting. Retrying shortly.", items: [] });
    }
    const current = mergeAis(snapshot?.items || [], []);
    const selected = selectAis(current, region);
    const fresh = snapshot?.collected_at && Date.now() - Date.parse(snapshot.collected_at) < 45000;
    return send(res, 200, {
      ok: Boolean(fresh) && !snapshot?.last_error,
      source: "AISStream · global shared collection",
      theater: region.id,
      asOf: snapshot?.collected_at || "",
      ...selected,
      error: snapshot?.last_error || (fresh ? "" : "Waiting for a fresh AIS collection."),
      coverage: "Provider receiver coverage; not every vessel or ocean position is observable.",
      latency:
        "Global positions retained up to 20 minutes; short collection batches refresh while Ships is open. " +
        selected.items.length +
        " shown of " +
        selected.total +
        " recently observed in this view." +
        (snapshot?.last_error ? " " + snapshot.last_error : ""),
      providerNotice: "AISStream announces shutdown on 2026-12-31 UTC.",
    });
  } catch {
    return send(res, 502, { error: "Global AIS is temporarily unavailable. Try again shortly.", items: [] });
  } finally {
    if (store && lease)
      await store
        .rpc("commit_ais_collection", {
          secret: process.env.AIS_CACHE_WRITE_KEY,
          token: lease,
          positions: null,
          collected: null,
          problem: "Collection interrupted. Retrying on the next request.",
        })
        .catch(() => {});
  }
}
