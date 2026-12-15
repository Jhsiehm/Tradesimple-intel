/* eslint-disable */
// OrbitalScene methods: Subsystems, satellite models and the relational network: what exists and how it is linked.
export const registry = {
  services() {
    // Order matches the compiled bundle's sats list. Rows come from the registries and the snapshot; nothing is invented.
    const S = (id, code, name, kind, o) =>
      Object.assign(
        {
          id: id,
          code: code,
          name: name,
          kind: kind,
          ess: false,
          local: false,
          rows: [],
          flag: null,
          replay: "synced",
        },
        o || {},
      );
    return [
      S("geo", "GEO", "Geographic mask", "dish", {
        ess: true,
        local: true,
        rows: [
          ["Source", "720 × 360 land raster, 0.5° cells"],
          ["Basis", "Measured in this page"],
        ],
      }),
      S("snap", "SNAP", "Snapshot manifest", "core", {
        ess: true,
        local: true,
        rows: [
          ["Taken", "2026-10-19 04:34 UTC"],
          ["Source", "gh-pages /snapshot manifest"],
          ["Basis", "Bundled with this page"],
        ],
      }),
      S("hq", "REG", "Company registry", "block", {
        ess: true,
        rows: [
          ["File", "data/hq.json"],
          ["Source", "SEC EDGAR addresses · Census geocoder"],
          ["As of", "2026-10-06 18:48 UTC"],
        ],
      }),
      S("join", "JOIN", "Ticker join table", "core", {
        ess: true,
        rows: [
          ["File", "data/tickers.json"],
          ["Holds", "1,500 tickers · 101 core"],
          ["Joins", "LDA clients · contract parents · PACs · districts"],
          ["As of", "2026-10-16 08:22 UTC"],
        ],
      }),
      S("agencies", "AGY", "Agency registry", "block", {
        ess: true,
        rows: [
          ["File", "data/agencies.json"],
          ["As of", "2026-10-08"],
          ["Placement", "HQ building, not the contracting office"],
        ],
      }),
      S("districts", "CD119", "District geography", "block", {
        rows: [
          ["File", "data/geo/cd119.geojson"],
          ["Source", "Census 119th Congress districts"],
          ["Placement", "Centroids, approximate"],
        ],
      }),
      S("sites", "SITE", "Curated sites", "block", {
        rows: [
          ["File", "data/sites.json"],
          ["Kind", "Curated from public filings"],
        ],
      }),
      S("supply", "SUP", "Supply chain", "block", {
        rows: [
          ["File", "data/supplychain.json"],
          ["Basis", "Each edge cites a filing or disclosure"],
          ["Amounts", "Not stored"],
        ],
      }),
      S("choke", "REF", "Maritime reference", "block", {
        rows: [
          ["File", "data/chokepoints.json"],
          ["Records", "None attached in this snapshot"],
        ],
      }),
      S("news", "RSS", "Headlines", "probe", {
        rows: [
          ["Route", "/api/news · publisher RSS"],
          ["Geotags", "data/places.json tag points"],
          ["Retrieved", "2026-10-19 02:46 UTC"],
          ["Timing", "Polled every 5 min"],
        ],
      }),
      S("social", "BSKY", "Outlet posts", "probe", {
        flag: "partial",
        rows: [
          ["Route", "/api/news/x · Bluesky AppView"],
          ["Retrieved", "2026-10-19 02:46 UTC"],
          ["X", "Not read · no API token"],
          ["Geotag", "None · posts are not geolocated"],
        ],
      }),
      S("markets", "MKT", "Quotes", "relay", {
        flag: "stale",
        rows: [
          ["Route", "/api/markets/globals · board"],
          ["Retrieved", "2026-10-19 02:46 UTC"],
          ["Board", "Stale · last fetch 2026-10-14 22:26 UTC"],
          ["Timing", "15 to 20 min delayed"],
        ],
      }),
      S("imagery", "GIBS", "Satellite imagery", "sat", {
        rows: [
          ["Route", "/api/earth/imagery · NASA GIBS"],
          ["Layer", "VIIRS NOAA-20 true color, 2026-10-18"],
          ["Timing", "Daily composite"],
        ],
      }),
      S("ais", "AIS", "Ship positions", "sat", {
        replay: "gap",
        rows: [
          ["Route", "/api/strait/ais · AISStream"],
          ["State", "Stream not held at capture"],
          ["Meaning", "Coverage gap, not empty water"],
        ],
      }),
      S("air", "ADSB", "Aircraft positions", "sat", {
        rows: [
          ["Route", "/api/air/theater/taiwan-strait"],
          ["Retrieved", "2026-10-19 02:47 UTC"],
          ["Held", "53 positions · 0 flagged military"],
          ["Timing", "Positions 1 to 60 s old"],
        ],
      }),
      S("house", "PTR", "House disclosures", "relay", {
        rows: [
          ["Route", "/api/markets/positions · House Clerk"],
          ["Observed", "2026-10-19 02:50 UTC"],
          ["Held", "Rep. Kevin Hern · LMT partial sale"],
          ["Timing", "Up to 45 days after the trade"],
        ],
      }),
      S("sec", "SEC", "Insider and fund filings", "relay", {
        rows: [
          ["Source", "SEC Form 4 · 13F · data/whales.json"],
          ["Observed", "2026-10-19 02:50 UTC"],
          ["Timing", "Form 4 in 2 business days · 13F in 45"],
        ],
      }),
      S("contracts", "USA", "Contract actions", "relay", {
        rows: [
          ["Route", "/api/contracts/feed · USAspending"],
          ["Observed", "2026-10-19 04:17 UTC"],
          ["Joins", "Parent recipients in tickers.json"],
          ["Timing", "Civilian in days · DoD about 90 days"],
        ],
      }),
      S("lda", "LDA", "Lobbying filings", "probe", {
        replay: "absent",
        rows: [
          ["Source", "Senate LDA filings"],
          ["State", "Not captured in this snapshot"],
          ["Joins", "Client names in tickers.json"],
        ],
      }),
      S("fec", "FEC", "Campaign finance", "probe", {
        replay: "absent",
        rows: [
          ["Source", "FEC filings"],
          ["State", "Not captured in this snapshot"],
          ["Joins", "PAC ids in tickers.json"],
        ],
      }),
    ].map((s) => this.withCadence(s));
  },

  // Real refresh intervals from the Tradesimple-intel server: live poller checks (shared/live.mjs LIVE_CHECKS)
  // and route cache lifetimes (writeCache TTLs). The scene plays them faster by one shared factor.
  withCadence(s) {
    const MIN = 60000,
      H = 3600000;
    const C = {
      sec: [30000, "Every 30 s · live poller, EDGAR Atom"],
      air: [30000, "Theater cached 30 s · server/air.mjs"],
      markets: [2 * MIN, "Board cached 2 min · server/globals.mjs"],
      news: [3 * MIN, "Every 3 min · live poller"],
      social: [3 * MIN, "Posts cached 3 min · server/news.mjs"],
      house: [15 * MIN, "Every 15 min · live poller"],
      supply: [30 * MIN, "Cached 30 min · server/supply.mjs"],
      contracts: [H, "Every hour · live poller"],
      lda: [H, "Every hour · live poller"],
      imagery: [3 * H, "Cached 3 h · server/earth.mjs"],
      fec: [24 * H, "Cached 1 day · corporate/pacs.mjs"],
    };
    const c = C[s.id];
    s.every = c ? c[0] : 0;
    if (!s.local) s.rows = s.rows.concat([["Cadence", c ? c[1] : "Static file · read at boot"]]);
    return s;
  },

  // ---------- voxel models and orbits ----------
  model(kind, h) {
    const r = this.rng(h ^ 0x9e3779b9),
      V = [],
      add = (x, y, z) => V.push([x, y, z]);
    if (kind === "core") {
      const n = 3;
      for (let x = -n; x <= n; x++)
        for (let y = -n; y <= n; y++)
          for (let z = -n; z <= n; z++) {
            const sh = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)),
              even = ((x + y + z) & 1) === 0;
            if ((sh === n && even) || (sh <= 1 && even)) add(x, y, z);
          }
    } else if (kind === "relay") {
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) add(x, y, z);
      add(0, 2, 0);
      add(0, 3, 0);
      add(2, 0, 0);
      add(-2, 0, 0);
      const L = 3 + Math.floor(r() * 3);
      for (let x = 3; x < 3 + L; x++)
        for (let z = -1; z <= 1; z++) {
          add(x, 0, z);
          add(-x, 0, z);
        }
    } else if (kind === "sat") {
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 2; y++)
          for (let z = -1; z <= 1; z++) if (Math.abs(x) === 1 || y === -1 || y === 2 || Math.abs(z) === 1) add(x, y, z);
      add(0, 3, 0);
      add(-1, 4, 0);
      add(1, 4, 0);
      add(0, 4, -1);
      add(0, 4, 1);
      const L = 4 + Math.floor(r() * 3);
      for (let z = 2; z < 2 + L; z++)
        for (let x = -1; x <= 1; x++)
          if (z % 2 === 0 || x === 0) {
            add(x, 0, z);
            add(x, 0, -z);
          }
    } else if (kind === "dish") {
      const seen = {};
      for (let a = 0; a < 24; a++) {
        const x = Math.round(3.4 * Math.cos((a / 24) * Math.PI * 2)),
          z = Math.round(3.4 * Math.sin((a / 24) * Math.PI * 2)),
          k = x + "," + z;
        if (!seen[k]) {
          seen[k] = 1;
          add(x, 1, z);
        }
      }
      for (let a = 0; a < 12; a++) {
        const x = Math.round(1.8 * Math.cos((a / 12) * Math.PI * 2)),
          z = Math.round(1.8 * Math.sin((a / 12) * Math.PI * 2)),
          k = "i" + x + "," + z;
        if (!seen[k]) {
          seen[k] = 1;
          add(x, 0, z);
        }
      }
      for (let y = -3; y <= 0; y++) add(0, y, 0);
      add(0, 3, 0);
      add(0, 4, 0);
    } else if (kind === "block") {
      const w = 2 + Math.floor(r() * 3),
        hh = 1 + Math.floor(r() * 3),
        d = 3 + Math.floor(r() * 3);
      for (let x = 0; x < w; x++)
        for (let y = 0; y < hh; y++)
          for (let z = 0; z < d; z++) {
            if (x === 0 || x === w - 1 || y === 0 || y === hh - 1 || z === 0 || z === d - 1)
              add(x * 1.5 - (w - 1) * 0.75, y * 1.5 - (hh - 1) * 0.75, z * 1.5 - (d - 1) * 0.75);
          }
    } else {
      add(0, 0, 0);
      add(1, 0, 0);
      add(-1, 0, 0);
      add(0, 1, 0);
      add(0, -1, 0);
      add(0, 0, 1);
      add(0, 0, -1);
      add(0, 0, 2);
      add(2, 0, 0);
      add(0, 2, 0);
    }
    return V;
  },

  buildOrbit(s, i, n) {
    const h = this.hashStr(s.id),
      r = this.rng(h),
      D = Math.PI / 180;
    const shells = [1.2, 1.31, 1.42];
    const vox = this.model(s.kind, h);
    let ext = 0,
      c0 = 0,
      best = 1e9;
    vox.forEach((v, k) => {
      const d2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      ext = Math.max(ext, Math.sqrt(d2));
      if (d2 < best) {
        best = d2;
        c0 = k;
      }
    });
    return {
      vox: vox,
      ext: ext,
      c0: c0,
      a: s.id === "snap" ? 1.48 : shells[i % 3] + r() * 0.05,
      inc: (r() * 2 - 1) * 58 * D,
      node: (((i * 53) % 360) + r() * 20) * D,
      phase: ((i * 137.508) % 360) * D,
      w: ((Math.PI * 2) / (110 + r() * 150)) * (s.id === "snap" ? 0.4 : 1),
      spin0: r() * Math.PI * 2,
      spinRate: (0.15 + r() * 0.35) * (r() < 0.5 ? -1 : 1),
      tx: r() * Math.PI,
      tz: r() * Math.PI,
    };
  },

  satPosJS(i, t) {
    const o = this.orb[i],
      th = o.phase + t * o.w;
    const x = Math.cos(th),
      y0 = Math.sin(th),
      y = y0 * Math.cos(o.inc),
      z = y0 * Math.sin(o.inc);
    const cn = Math.cos(o.node),
      sn = Math.sin(o.node);
    return [(x * cn - y * sn) * o.a, (x * sn + y * cn) * o.a, z * o.a];
  },
  geoVec(lat, lon, r) {
    const D = Math.PI / 180,
      cl = Math.cos(lat * D);
    r = r || 1;
    return [cl * Math.cos(lon * D) * r, cl * Math.sin(lon * D) * r, Math.sin(lat * D) * r];
  },

  // ---------- network ----------
  buildNetwork(j) {
    const nSat = this.SV.length,
      nodes = j.nodes,
      E = j.edges;
    const satOf = j.sats.map((id) => this.svIdx[id]);
    const attachCount = {};
    const N = nodes.map((n, i) => {
      const o = {
        i: i,
        label: n[0],
        name: n[1],
        kind: n[2],
        lat: n[3],
        lon: n[4],
        tier: n[5],
        attach: n[6],
        sector: n[7],
        note: n[8],
        spec: null,
        owners: [],
        adj: [],
        gateT: -1,
      };
      if (o.attach) {
        const si = this.svIdx[o.attach],
          k = (attachCount[si] = (attachCount[si] || 0) + 1);
        const g = 2.39996 * k,
          z = 1 - ((k % 24) + 0.5) / 12,
          rr = Math.sqrt(Math.max(0, 1 - z * z)),
          R = 0.045 + 0.012 * (k % 3);
        o.spec = [Math.cos(g) * rr * R, Math.sin(g) * rr * R, z * R, si];
      } else {
        const v = this.geoVec(o.lat, o.lon, o.tier === 1 ? 1.004 : 1.002);
        o.spec = [v[0], v[1], v[2], -1];
      }
      return o;
    });
    const GATE = { supply: "supply", site: "sites", district: "districts", adr: "markets" };
    const edges = E.map((e, k) => {
      const ea = e[0] < 0 ? { sat: satOf[-e[0] - 1] } : { node: e[0] },
        eb = e[1] < 0 ? { sat: satOf[-e[1] - 1] } : { node: e[1] };
      const gates = [];
      if (e[2] === "member" || e[2] === "pipeline") {
        if (ea.sat !== undefined) gates.push(ea.sat);
        if (eb.sat !== undefined) gates.push(eb.sat);
      } else gates.push(this.svIdx[GATE[e[2]]]);
      [ea, eb].forEach((x, side) => {
        const other = side ? ea : eb;
        if (x.node !== undefined) {
          N[x.node].adj.push(k);
          if (e[2] === "member" && other.sat !== undefined && N[x.node].owners.indexOf(other.sat) < 0)
            N[x.node].owners.push(other.sat);
        }
      });
      return { k: k, a: ea, b: eb, type: e[2], gates: gates };
    });
    N.forEach((o) => {
      if (!o.owners.length)
        o.adj.forEach((k) =>
          edges[k].gates.forEach((g) => {
            if (o.owners.indexOf(g) < 0) o.owners.push(g);
          }),
        );
    });
    const satAdj = [];
    for (let i = 0; i < nSat; i++) satAdj.push([]);
    edges.forEach((ed) => {
      if (ed.a.sat !== undefined) satAdj[ed.a.sat].push(ed.k);
      if (ed.b.sat !== undefined) satAdj[ed.b.sat].push(ed.k);
    });
    // emphasis clusters: each dataset, and each sector among entity-to-entity links
    const clusters = [];
    for (let i = 0; i < nSat; i++)
      if (satAdj[i].length > 3) clusters.push({ name: this.SV[i].code, edges: satAdj[i].slice(), sat: i, set: null });
    const bySec = {};
    edges.forEach((ed) =>
      [ed.a, ed.b].forEach((x) => {
        if (x.node !== undefined && N[x.node].sector && ed.type !== "member")
          (bySec[N[x.node].sector] || (bySec[N[x.node].sector] = [])).push(ed.k);
      }),
    );
    Object.keys(bySec).forEach((s) => {
      if (bySec[s].length > 3) clusters.push({ name: s, edges: bySec[s], sat: -1, set: null });
    });
    clusters.forEach((c) => {
      c.set = new Set(c.edges);
    });
    const bases = j.bases || [];
    edges.forEach((ed, k) => {
      ed.basis = bases[E[k][3]] || "";
    });
    N.forEach((o) => {
      if (o.spec[3] < 0) {
        const L = Math.hypot(o.spec[0], o.spec[1], o.spec[2]);
        o.dir = [o.spec[0] / L, o.spec[1] / L, o.spec[2] / L];
      }
    });
    // one rhythm group per polled subsystem; SEC splits into its 30 s filings check and 10 min 13F check
    const groups = [];
    this.SV.forEach((s, si) => {
      if (!s.every) return;
      const mem = satAdj[si].filter((k) => edges[k].type === "member");
      if (s.id === "sec") {
        const isFiler = (k) => {
          const ed = edges[k],
            x = ed.a.node !== undefined ? ed.a : ed.b;
          return x.node !== undefined && N[x.node].kind === "filer";
        };
        groups.push({ si: si, every: 30000, edges: mem.filter((k) => !isFiler(k)), next: -1, label: "filings" });
        groups.push({ si: si, every: 600000, edges: mem.filter(isFiler), next: -1, label: "13f" });
      } else groups.push({ si: si, every: s.every, edges: mem, next: -1, label: s.id });
    });
    // graph for path tracing
    const gAdj = {};
    const key = (x) => (x.sat !== undefined ? "s:" + x.sat : "n:" + x.node);
    edges.forEach((ed) => {
      const a = key(ed.a),
        b = key(ed.b);
      (gAdj[a] || (gAdj[a] = [])).push([ed.k, b]);
      (gAdj[b] || (gAdj[b] = [])).push([ed.k, a]);
    });
    this.net = { N: N, edges: edges, satAdj: satAdj, clusters: clusters, groups: groups, gAdj: gAdj, asOf: j.asOf };
  },

  // Lowest-cost chain of recorded links between two points. Entity-to-entity links are cheap; passing through a
  // whole dataset (two companies that both file with the SEC) costs more, so the path prefers specific relationships.
  findPath(from, to) {
    const W = { supply: 1, site: 1, adr: 1, district: 1.3, member: 2.6, pipeline: 3.2 };
    const net = this.net,
      dist = {},
      prev = {},
      done = {},
      hops = {};
    dist[from] = 0;
    hops[from] = 0;
    const open = [from];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
      const u = open.splice(bi, 1)[0];
      if (done[u]) continue;
      done[u] = 1;
      if (u === to) break;
      if (hops[u] >= 10) continue;
      (net.gAdj[u] || []).forEach((pr) => {
        const k = pr[0],
          v = pr[1],
          d =
            dist[u] +
            W[net.edges[k].type] +
            (v[0] === "s" && v !== to ? Math.log(Math.max(2, net.satAdj[+v.slice(2)].length)) : 0);
        if (!done[v] && (dist[v] === undefined || d < dist[v])) {
          dist[v] = d;
          prev[v] = [u, k];
          hops[v] = hops[u] + 1;
          open.push(v);
        }
      });
    }
    if (dist[to] === undefined) return { from: from, to: to, steps: [] };
    const steps = [];
    let c = to;
    while (c !== from) {
      const pv = prev[c];
      steps.unshift({ k: pv[1], from: pv[0], to: c });
      c = pv[0];
    }
    return { from: from, to: to, steps: steps };
  },
  keyLabel(k) {
    return k[0] === "s" ? this.SV[+k.slice(2)].code : this.net.N[+k.slice(2)].label;
  },
};
