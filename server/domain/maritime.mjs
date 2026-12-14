import { collectAis, mergeAis, selectAis } from "../feeds/ais.mjs";
import { readCache, writeCache } from "../lib/db.mjs";
import { NAV_REGIONS } from "../../shared/navRegions.mjs";
import { KEY } from "../lib/cacheKeys.mjs";
const flights = new WeakMap();
export async function aisSnapshot(db, region = NAV_REGIONS.find((r) => r.id === "world")) {
  const source = "AISStream · global collection",
    key = KEY.aisWorld;
  const blank = {
    ok: false,
    source,
    asOf: "",
    latency: "Global AIS reports require a server-side provider connection.",
    items: [],
  };
  if (!process.env.AISSTREAM_API_KEY) return { ...blank, missing: "AISSTREAM_API_KEY" };
  if (process.env.INTEL_TEST === "1") return { ...blank, error: "Live AIS is disabled in offline tests." };
  let snapshot = readCache(db, key);
  if (!snapshot || Date.now() - Date.parse(snapshot.asOf) > 15000) {
    if (!flights.has(db))
      flights.set(
        db,
        (async () => {
          const batch = await collectAis(process.env.AISSTREAM_API_KEY);
          const items = mergeAis(snapshot?.items || [], batch.items);
          const next = { items, asOf: new Date().toISOString(), error: batch.error };
          writeCache(db, key, next, 20 * 60 * 1000);
          return next;
        })().finally(() => flights.delete(db)),
      );
    snapshot = await flights.get(db);
  }
  return {
    ok: !snapshot.error,
    source,
    asOf: snapshot.asOf,
    ...selectAis(mergeAis(snapshot.items, []), region),
    error: snapshot.error,
    latency:
      "Worldwide reports retained up to 20 minutes; refreshed in short batches while Ships is open. Receiver coverage varies.",
    providerNotice: "AISStream announces shutdown on 2026-12-31 UTC.",
  };
}
