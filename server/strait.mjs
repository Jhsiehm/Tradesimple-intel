import { fetchJson, fetchText } from "./lib/http.mjs";
import { readCache, writeCache } from "./lib/db.mjs";
import { KEY } from "./lib/cacheKeys.mjs";

export async function straitNews(db) {
  const hit = readCache(db, KEY.gdeltStrait);
  if (hit) return hit;
  const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  url.searchParams.set("query", '"Taiwan Strait" sourcelang:eng');
  url.searchParams.set("mode", "artlist");
  url.searchParams.set("maxrecords", "8");
  url.searchParams.set("format", "json");
  url.searchParams.set("sort", "datedesc");
  let body;
  try {
    body = await fetchJson(url);
  } catch {
    // Network failures and upstream outages need the same fallback as rate limits.
    return rssNews(db);
  }
  if (!body || typeof body !== "object" || !Array.isArray(body.articles)) return rssNews(db);
  const items = (body.articles || []).map((a) => ({
    id: a.url,
    title: a.title,
    source: a.domain || a.sourcecountry || "",
    seen: a.seendate || "",
    url: a.url,
  }));
  items.sort((a, b) => String(b.seen).localeCompare(String(a.seen)));
  const result = {
    ok: true,
    source: "GDELT",
    asOf: new Date().toISOString(),
    items,
  };
  writeCache(db, KEY.gdeltStrait, result, 15 * 60 * 1000);
  return result;
}

async function rssNews(db) {
  const xml = await fetchText("https://news.google.com/rss/search?q=Taiwan+Strait&hl=en-US&gl=US&ceid=US:en", {
    headers: { "User-Agent": "TradeSimpleIntel/0.1" },
  });
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((match) => {
    const block = match[1];
    const title = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1]?.trim() || "";
    const link = block.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() || title;
    const date = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]?.trim() || "";
    return { id: link, title, source: "Google News RSS", seen: date, url: link };
  });
  items.sort((a, b) => Date.parse(b.seen) - Date.parse(a.seen));
  const result = { ok: true, source: "Google News RSS", asOf: new Date().toISOString(), items };
  writeCache(db, KEY.gdeltStrait, result, 15 * 60 * 1000);
  return result;
}

export { aisSnapshot } from "./domain/maritime.mjs";

export { NAV_REGIONS as THEATERS } from "../shared/navRegions.mjs";
