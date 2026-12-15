// Builds the orbital boot screen's data from the registries in data/: the network of entities and recorded links,
// simplified congressional district outlines, and a 720 × 360 land raster from Natural Earth (via world-atlas).
// Every link comes from a field in data/*.json and carries that field or filing as its basis; nothing is inferred.
// Usage: node scripts/orbital-assets.mjs   (rerun after the registries change; outputs are committed)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "src", "boot", "orbital", "assets");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, "data", f), "utf8"));

const tick = read("tickers.json");
const hq = read("hq.json").items;
const ag = read("agencies.json").items;
const sites = read("sites.json");
const ch = read("chokepoints.json");
const places = read("places.json");
const sc = read("supplychain.json");
const whales = read("whales.json");
const glob = read("globals.json");
const cd = read("geo/cd119.geojson").features;

/** Globe subsystems, in the order the scene lists them. */
export const SATS = [
  "geo",
  "snap",
  "hq",
  "join",
  "agencies",
  "districts",
  "sites",
  "supply",
  "choke",
  "news",
  "social",
  "markets",
  "imagery",
  "ais",
  "air",
  "house",
  "sec",
  "contracts",
  "lda",
  "fec",
];
const S = (s) => -(SATS.indexOf(s) + 1);
const place = Object.fromEntries(places.map((p) => [p.name, p]));
const SUFFIX = {
  TW: "Taiwan",
  KS: "South Korea",
  KQ: "South Korea",
  T: "Japan",
  HK: "Hong Kong",
  SZ: "China",
  SS: "China",
  L: "United Kingdom",
  PA: "France",
  DE: "Germany",
  AS: "Netherlands",
  SW: "Switzerland",
  TO: "Canada",
};
const tk = Object.fromEntries(tick.map((t) => [t.symbol, t]));
const hqs = Object.fromEntries(hq.map((h) => [h.symbol, h]));
const r4 = (x) => (x == null ? null : Math.round(x * 1e4) / 1e4);

const nodes = [];
const idx = new Map();
function add(key, label, name, kind, lat, lon, tier, attach = "", sector = "", note = "") {
  if (idx.has(key)) return idx.get(key);
  idx.set(key, nodes.length);
  nodes.push([label, name, kind, r4(lat), r4(lon), tier, attach, sector, note]);
  return idx.get(key);
}
function geoOf(sym) {
  const h = hqs[sym];
  if (h && h.lat != null) return [h.lat, h.lon, "company_hq", "Geocoded SEC business address"];
  const t = tk[sym];
  if (t && t.lat != null) return [t.lat, t.lon, "company_hq", "Registry coordinates (tickers.json)"];
  if (sym.includes(".")) {
    const c = SUFFIX[sym.split(".").pop()];
    const p = place[c];
    if (p) return [p.lat, p.lon, "company_country", `Country-level point for ${c} (by listing exchange)`];
  }
  return null;
}
const sectorOf = (sym) => tk[sym]?.sector || "";
const scName = {};
const scEntries = Object.entries(sc).filter(([k]) => !k.startsWith("_"));
for (const [, v] of scEntries)
  for (const s of [...(v.suppliers || []), ...(v.customers || [])]) scName[s.symbol] = s.name;
const nameOf = (sym) => tk[sym]?.name || hqs[sym]?.name || scName[sym] || sym;

// entities (tier 1): core tickers, supply-chain companies, agencies, sites, chokepoints, 13F filers
const core = tick.filter((t) => t.core);
for (const t of core) {
  const g = geoOf(t.symbol);
  if (g) add("t:" + t.symbol, t.symbol, t.name, g[2], g[0], g[1], 1, "", t.sector, g[3]);
}
const scSyms = new Set();
for (const [k, v] of scEntries) {
  scSyms.add(k);
  for (const s of [...(v.suppliers || []), ...(v.customers || [])]) scSyms.add(s.symbol);
  for (const seg of v.segments || []) for (const s of seg.inputs || []) scSyms.add(s);
}
for (const s of [...scSyms].sort()) {
  const g = geoOf(s);
  if (g) add("t:" + s, s, nameOf(s), g[2], g[0], g[1], 1, "", sectorOf(s), g[3]);
}
for (const a of ag)
  add(
    "a:" + a.short,
    a.short,
    a.name,
    "agency_hq",
    a.lat,
    a.lon,
    1,
    "",
    "",
    "Agency HQ building, not the contracting office",
  );
for (const s of sites)
  add("s:" + s.id, s.symbol, s.name, "facility", s.lat, s.lon, 1, "", sectorOf(s.symbol), "Curated site coordinates");
for (const c of ch)
  add("c:" + c.id, c.name, c.name, "reference", c.lat, c.lon, 1, "", "", "Reference point from the chokepoint list");
for (const w of whales)
  add(
    "w:" + w.cik,
    w.name.split(" ")[0],
    w.name,
    "filer",
    null,
    null,
    1,
    "sec",
    "",
    "13F filer, grouped with its dataset; no location stored",
  );

// records (tier 2): other geocoded companies, district centroids, headline tag points
for (const h of hq)
  if (!idx.has("t:" + h.symbol) && h.lat != null)
    add(
      "t:" + h.symbol,
      h.symbol,
      h.name,
      "record_hq",
      h.lat,
      h.lon,
      2,
      "",
      sectorOf(h.symbol),
      "Geocoded SEC business address",
    );

const FIPS = {
  "01": "AL",
  "02": "AK",
  "04": "AZ",
  "05": "AR",
  "06": "CA",
  "08": "CO",
  "09": "CT",
  10: "DE",
  11: "DC",
  12: "FL",
  13: "GA",
  15: "HI",
  16: "ID",
  17: "IL",
  18: "IN",
  19: "IA",
  20: "KS",
  21: "KY",
  22: "LA",
  23: "ME",
  24: "MD",
  25: "MA",
  26: "MI",
  27: "MN",
  28: "MS",
  29: "MO",
  30: "MT",
  31: "NE",
  32: "NV",
  33: "NH",
  34: "NJ",
  35: "NM",
  36: "NY",
  37: "NC",
  38: "ND",
  39: "OH",
  40: "OK",
  41: "OR",
  42: "PA",
  44: "RI",
  45: "SC",
  46: "SD",
  47: "TN",
  48: "TX",
  49: "UT",
  50: "VT",
  51: "VA",
  53: "WA",
  54: "WV",
  55: "WI",
  56: "WY",
  72: "PR",
  60: "AS",
  66: "GU",
  69: "MP",
  78: "VI",
};
const polysOf = (g) => (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]);
function centroid(g) {
  let best = null;
  for (const poly of polysOf(g)) {
    const ring = poly[0];
    let a = 0,
      cx = 0,
      cy = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i],
        [x1, y1] = ring[i + 1],
        c = x0 * y1 - x1 * y0;
      a += c;
      cx += (x0 + x1) * c;
      cy += (y0 + y1) * c;
    }
    if (!a) continue;
    a /= 2;
    const c = [cx / (6 * a), cy / (6 * a), Math.abs(a)];
    if (!best || c[2] > best[2]) best = c;
  }
  return best;
}
const districtLabel = (p, single) => {
  const st = FIPS[p.STATE] || p.STATE,
    n = p.CD119;
  return single && ["00", "98"].includes(n)
    ? st + "-AL"
    : st + "-" + (["00", "98"].includes(n) ? "AL" : /^\d+$/.test(n) ? String(Number(n)) : n);
};
const byState = {};
for (const f of cd) if (f.properties.CD119 !== "ZZ") (byState[f.properties.STATE] ||= []).push(f);
for (const list of Object.values(byState))
  for (const f of list) {
    const c = centroid(f.geometry);
    if (!c) continue;
    const lab = districtLabel(f.properties, list.length === 1);
    add("d:" + lab, lab, lab, "district", c[1], c[0], 2, "", "", "District centroid (Census 119th Congress)");
  }
for (const p of places)
  add("p:" + p.name, p.name, p.name, "place", p.lat, p.lon, 2, "", "", "News tag point, not where events happened");
const did = (lab) =>
  !lab ? null : (idx.get("d:" + lab) ?? (lab.endsWith("-0") ? idx.get("d:" + lab.slice(0, -2) + "-AL") : null) ?? null);
const nid = (k) => idx.get(k) ?? null;

// recorded links, each with the field or filing that records it
const seen = new Set();
const edges = [];
const bases = [];
const baseIdx = new Map();
function edge(a, b, type, basis = "") {
  if (a == null || b == null || a === b) return;
  const k = `${Math.min(a, b)}|${Math.max(a, b)}|${type}`;
  if (seen.has(k)) return;
  seen.add(k);
  if (!baseIdx.has(basis)) baseIdx.set(basis, bases.push(basis) - 1);
  edges.push([a, b, type, baseIdx.get(basis)]);
}
for (const [k, v] of scEntries) {
  const a = nid("t:" + k);
  for (const s of v.suppliers || []) edge(nid("t:" + s.symbol), a, "supply", `${s.what || ""} · ${s.basis || ""}`);
  for (const s of v.customers || []) edge(a, nid("t:" + s.symbol), "supply", `${s.what || ""} · ${s.basis || ""}`);
  for (const seg of v.segments || [])
    for (const s of seg.inputs || [])
      edge(nid("t:" + s), a, "supply", `Input to the ${seg.name} segment · data/supplychain.json`);
}
for (const s of sites) {
  edge(nid("t:" + s.symbol), nid("s:" + s.id), "site", `Curated site of ${s.symbol} · data/sites.json`);
  edge(nid("s:" + s.id), did(s.district), "district", `Site located in ${s.district} · data/sites.json`);
}
for (const h of hq)
  edge(
    nid("t:" + h.symbol),
    did(h.district),
    "district",
    `HQ address geocoded to ${h.district} · Census 119th districts`,
  );
for (const t of core)
  for (const d of t.districts || [])
    edge(nid("t:" + t.symbol), did(d), "district", `District listed for ${t.symbol} · data/tickers.json`);
for (const a of glob.adrs)
  edge(nid("t:" + a.adr), nid("t:" + a.local), "adr", `ADR of ${a.local} at ratio ${a.ratio} · data/globals.json`);
for (const h of hq)
  if (idx.has("t:" + h.symbol))
    edge(S("hq"), nid("t:" + h.symbol), "member", "SEC business address on file · data/hq.json");
for (const t of core) {
  const i = nid("t:" + t.symbol);
  if (i == null) continue;
  edge(S("join"), i, "member", "Core ticker · data/tickers.json");
  edge(S("markets"), i, "member", "On the quote board as a core ticker");
  edge(S("sec"), i, "member", `Files with the SEC as CIK ${t.cik}`);
  if (t.ldaClients.length) edge(S("lda"), i, "member", `LDA client name: ${t.ldaClients[0]}`);
  if (t.contractParents.length)
    edge(S("contracts"), i, "member", `USAspending parent recipient: ${t.contractParents[0].name}`);
  if (t.pacs.length) edge(S("fec"), i, "member", `FEC committee ${t.pacs[0]}`);
}
for (const a of ag) {
  edge(S("agencies"), nid("a:" + a.short), "member", "HQ building · data/agencies.json");
  edge(S("contracts"), nid("a:" + a.short), "member", "Awarding agency for contract actions");
}
for (const s of sites) edge(S("sites"), nid("s:" + s.id), "member", "Row in data/sites.json");
for (const s of scSyms)
  if (idx.has("t:" + s)) edge(S("supply"), nid("t:" + s), "member", "Named in data/supplychain.json");
for (const c of ch) edge(S("choke"), nid("c:" + c.id), "member", "Reference point · data/chokepoints.json");
edge(S("air"), nid("c:taiwan"), "member", "Center of the Taiwan Strait aircraft theater");
for (const [k, i] of idx) {
  if (k.startsWith("d:")) edge(S("districts"), i, "member", "District in data/geo/cd119.geojson");
  if (k.startsWith("p:")) edge(S("news"), i, "member", "Headline tag point · data/places.json");
  if (k.startsWith("w:")) edge(S("sec"), i, "member", "13F filer · data/whales.json");
}
for (const a of glob.adrs)
  if (idx.has("t:" + a.local)) edge(S("markets"), nid("t:" + a.local), "member", `Local line quoted for ADR ${a.adr}`);
const PIPE = [
  ["join", "contracts", "contractParents joins tickers to USAspending recipients"],
  ["join", "lda", "ldaClients joins tickers to LDA clients"],
  ["join", "fec", "pacs joins tickers to FEC committees"],
  ["join", "districts", "districts field joins tickers to CD119"],
  ["hq", "districts", "HQ addresses geocoded to districts"],
  ["hq", "join", "Same CIK and symbol"],
  ["agencies", "contracts", "Awarding-agency HQ lookup"],
  ["sites", "supply", "Sites keyed by supply-chain symbol"],
];
for (const [a, b, t] of PIPE) edge(S(a), S(b), "pipeline", t);

// district outlines: Douglas–Peucker at 0.02°, outer rings only, int16 (deg × 100), tagged with the district node
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a],
      [bx, by] = pts[b];
    const dx = bx - ax,
      dy = by - ay,
      L = Math.hypot(dx, dy) || 1e-12;
    let best = -1,
      bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L;
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
// a closed ring starts and ends on the same point, so split it at the point farthest from the start first
function simplifyRing(ring, tol) {
  let far = 0,
    fd = -1;
  ring.forEach(([x, y], i) => {
    const d = Math.hypot(x - ring[0][0], y - ring[0][1]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  });
  return simplify(ring.slice(0, far + 1), tol).concat(simplify(ring.slice(far), tol).slice(1));
}
const ringArea = (r) =>
  Math.abs(
    r.reduce((s, [x, y], i) => {
      const [x1, y1] = r[(i + 1) % r.length];
      return s + x * y1 - x1 * y;
    }, 0) / 2,
  );
const outline = [];
for (const list of Object.values(byState))
  for (const f of list) {
    const lab = districtLabel(f.properties, list.length === 1);
    const ni = idx.get("d:" + lab) ?? -1;
    for (const poly of polysOf(f.geometry)) {
      if (ringArea(poly[0]) < 0.0004) continue;
      const r = simplifyRing(poly[0], 0.02);
      if (r.length < 4) continue;
      outline.push(ni, r.length);
      for (const [x, y] of r) outline.push(Math.round(y * 100), Math.round(x * 100));
    }
  }

// land raster: 720 × 360 cells of 0.5°, row 0 at 90°N, one bit per cell (MSB first); even-odd scanline fill
const topo = JSON.parse(fs.readFileSync(path.join(root, "node_modules", "world-atlas", "land-50m.json"), "utf8"));
const land = feature(topo, topo.objects.land);
const bits = new Uint8Array((720 * 360) / 8);
// rings are unwrapped to continuous longitudes (so a coast crossing 180° stays one shape); a ring that circles a pole
// (Antarctica) is closed along that pole. Filled cells wrap back into 0–719.
function unwrap(ring) {
  const outRing = [ring[0].slice()];
  for (let i = 1; i < ring.length; i++) {
    let x = ring[i][0];
    const prev = outRing[i - 1][0];
    while (x - prev > 180) x -= 360;
    while (x - prev < -180) x += 360;
    outRing.push([x, ring[i][1]]);
  }
  const first = outRing[0],
    last = outRing[outRing.length - 1];
  if (Math.abs(last[0] - first[0]) > 180) {
    const pole = outRing.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90;
    outRing.push([last[0], pole], [first[0], pole], first.slice());
  }
  return outRing;
}
for (const f of land.features ?? [land])
  for (const rawPoly of polysOf(f.geometry)) {
    const poly = rawPoly.map(unwrap);
    for (let row = 0; row < 360; row++) {
      const lat = 90 - (row + 0.5) * 0.5,
        xs = [];
      for (const ring of poly)
        for (let i = 0; i < ring.length - 1; i++) {
          const [x0, y0] = ring[i],
            [x1, y1] = ring[i + 1];
          if (y0 > lat !== y1 > lat) xs.push(x0 + ((lat - y0) * (x1 - x0)) / (y1 - y0));
        }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let col = Math.ceil((xs[k] + 180) * 2 - 0.5); col <= Math.floor((xs[k + 1] + 180) * 2 - 0.5); col++) {
          const i = row * 720 + (((col % 720) + 720) % 720);
          bits[i >> 3] ^= 1 << (7 - (i & 7));
        }
    }
  }

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(out, "network.json"),
  JSON.stringify({ source: "data/*.json, scripts/orbital-assets.mjs", sats: SATS, nodes, edges, bases }),
);
fs.writeFileSync(path.join(out, "districts.bin"), Buffer.from(new Int16Array(outline).buffer));
fs.writeFileSync(path.join(out, "land.bin"), bits);
const types = edges.reduce((m, e) => ((m[e[2]] = (m[e[2]] || 0) + 1), m), {});
let landCells = 0;
for (const b of bits) for (let k = 0; k < 8; k++) landCells += (b >> k) & 1;
console.log(
  `orbital assets: ${nodes.length} nodes (${nodes.filter((n) => n[5] === 1).length} entities), ${edges.length} links ${JSON.stringify(types)}, ` +
    `${outline.length * 2} bytes of district outlines, land ${((landCells / (720 * 360)) * 100).toFixed(1)}% of cells`,
);
