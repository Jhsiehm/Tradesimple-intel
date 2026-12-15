/* eslint-disable */
// OrbitalScene methods: Service states, replay and live bridge messages, and the handoff to the terminal.
export const lifecycle = {
  // ---------- service states ----------
  setSvc(id, state, extra) {
    const s = this.svById[id];
    if (!s) return;
    const now = performance.now(),
      prev = this.rt[id];
    this.rt[id] = Object.assign({ state: state, t: now, flag: null }, extra || {});
    if (state === "synced" && prev.state !== "synced") this.onSynced(this.svIdx[id]);
    let status = this.state.status;
    const ready = this.SV.every((v) => !v.ess || this.essOk(v.id));
    if (ready && !this.state.ready) {
      status = "Essential services operational. Terminal available.";
      this.tellHost("ready");
    }
    if (!ready && this.state.ready) this.tellHost("not-ready");
    if (!ready && this.state.ready) status = "An essential service is no longer synced. Terminal unavailable.";
    if (state === "failed" && s.ess) status = s.name + " failed to load.";
    this.setState({ rev: this.state.rev + 1, ready: ready, status: status });
  },

  // an essential that only the owner may read counts as answered: the server is up and enforcing access
  essOk(id) {
    const r = this.rt[id];
    return r.state === "synced" || (r.state === "absent" && r.flag === "owner");
  },

  acquire(id, next, flag) {
    this.setSvc(id, "acquiring", { dur: 650 + (this.hashStr(id) % 450), next: next, nextFlag: flag || null });
  },

  stepServices(t) {
    for (const s of this.SV) {
      const r = this.rt[s.id];
      if (r.state === "acquiring" && r.next && isFinite(r.dur) && t - r.t >= r.dur)
        this.setSvc(s.id, r.next, { flag: r.nextFlag });
    }
  },

  satSynced(i) {
    return this.rt[this.SV[i].id].state === "synced";
  },

  onSynced(si) {
    if (!this.net || !this.nodeTex) return;
    const now = this.time,
      N = this.net.N;
    // entities and records owned by this dataset accumulate into view, staggered
    N.forEach((o) => {
      if (o.gateT < 0 && o.owners.indexOf(si) >= 0) {
        o.gateT = now + (this.reduced ? 0 : 0.15 + ((this.hashStr(o.label + o.i) % 1000) / 1000) * 1.4);
        this.nodeTex[o.i * 4 + 2] = o.gateT;
      }
    });
    this.nodeDirty = true;
    // first delivery: the dataset hands its records out once, then settles into its real rhythm
    if (!this.reduced) this.burst(si, 60);
    this.net.groups.forEach((g) => {
      if (g.si === si) g.next = now + 0.4 + Math.random() * Math.min(2, this.period(g));
    });
  },
  startReplay() {
    this.SV.forEach((s) => {
      if (!s.local && s.replay === "absent") this.setSvc(s.id, "absent");
    });
    // Order follows the snapshot's recorded stamps: registry files at boot, then feeds by retrieval time
    // (news 02:46:39, posts 02:46:40, quotes and imagery 02:46:49, AIS 02:46:49 not held, aircraft 02:47:00,
    // disclosures and filings 02:50:58, contracts observed 04:17:48). Spacing is compressed, not to scale.
    const plan = [
      ["hq", 500],
      ["join", 650],
      ["agencies", 800],
      ["districts", 1000],
      ["sites", 1200],
      ["supply", 1400],
      ["choke", 1600],
      ["news", 2100],
      ["social", 2350],
      ["markets", 2650],
      ["imagery", 2850],
      ["ais", 3050],
      ["air", 3400],
      ["house", 3800],
      ["sec", 4000],
      ["contracts", 4600],
    ];
    plan.forEach((p) => {
      const s = this.svById[p[0]];
      this.timers.push(
        setTimeout(() => {
          if (this.mode === "replay") this.acquire(s.id, s.replay, s.flag);
        }, p[1]),
      );
    });
  },

  liveEvent(d) {
    if (!d || !this.svById[d.id]) return;
    const ok = { pending: 1, acquiring: 1, synced: 1, stale: 1, partial: 1, gap: 1, failed: 1, absent: 1, denied: 1 };
    if (!ok[d.state]) return;
    this.goLive();
    if (this.svById[d.id].local) return;
    if (d.state === "stale" || d.state === "partial") this.setSvc(d.id, "synced", { flag: d.state });
    else if (d.state === "acquiring") this.setSvc(d.id, "acquiring", { dur: Infinity });
    else if (d.state === "denied") this.setSvc(d.id, "absent", { flag: "owner" });
    else this.setSvc(d.id, d.state);
  },

  goLive() {
    if (this.mode === "live") return;
    this.mode = "live";
    this.timers.forEach((x) => clearTimeout(x));
    this.timers = [];
    this.SV.forEach((s) => {
      if (!s.local) this.rt[s.id] = { state: "pending", t: performance.now() };
    });
    this.setState({ rev: this.state.rev + 1 });
  },

  // A real poll finished (tradesimple:pulse) or a real detection arrived (tradesimple:alert): light it now.
  livePulse(d) {
    if (!this.net) return;
    const ALERT = {
      congress: "house",
      insiders: "sec",
      filings: "sec",
      stakes: "sec",
      whales: "sec",
      contracts: "contracts",
      lobbying: "lda",
      news: "news",
    };
    const id = d.id || ALERT[d.source];
    const si = this.svIdx[id];
    if (si === undefined) return;
    this.goLive();
    this.livePulses++;
    const now = this.time,
      net = this.net;
    if (d.type === "tradesimple:alert" && d.symbol) {
      const ni = net.N.findIndex((o) => o.label === String(d.symbol).toUpperCase());
      if (ni < 0) return;
      net.N[ni].adj.forEach((k, j) => {
        if (this.eEnd[k] <= now) this.activate(k, now + j * 0.04, 0.6, 0.9);
      });
      return;
    }
    const want =
      Array.isArray(d.symbols) && d.symbols.length ? new Set(d.symbols.map((x) => String(x).toUpperCase())) : null;
    net.groups.forEach((g) => {
      if (g.si !== si || (d.group && d.group !== g.label)) return;
      const ed = want
        ? g.edges.filter((k) => {
            const e = net.edges[k],
              x = e.a.node !== undefined ? e.a : e.b;
            return x.node !== undefined && want.has(net.N[x.node].label);
          })
        : g.edges;
      this.pulse(g, now, 1, ed);
    });
  },
  onBridge(d) {
    if (!d || typeof d.type !== "string") return;
    if (d.type === "tradesimple:service") this.liveEvent(d);
    else if (d.type === "tradesimple:pulse" || d.type === "tradesimple:alert") this.livePulse(d);
    else if (d.type === "tradesimple:handoff") this.handoff(false);
    else if (d.type === "tradesimple:rhythm") {
      this.rhythm = d.source === "intervals" ? "intervals" : null;
      this.setState({ rev: this.state.rev + 1 });
    }
  },

  // Leaving for the terminal: the network goes quiet, the camera closes in and the lattice dissolves.
  handoff(preview) {
    if (this.exitT0 !== null) return;
    this.exitT0 = performance.now();
    this.exitZoom = this.cam.zoom;
    this.setState({ status: "Opening the terminal." });
    this.timers.push(setTimeout(() => this.tellHost("handoff-complete"), this.reduced ? 50 : 1100));
    if (preview)
      this.timers.push(
        setTimeout(() => {
          this.exitT0 = null;
          this.cam.zoom = this.exitZoom;
        }, 2800),
      );
  },

  tellHost(event, extra) {
    if (typeof this.props.onHost === "function") {
      this.props.onHost(Object.assign({ event: event }, extra || {}));
      return;
    }
    try {
      if (window.parent && window.parent !== window)
        window.parent.postMessage(Object.assign({ type: "tradesimple:globe", event: event }, extra || {}), "*");
    } catch (err) {}
  },

  stateWord(id) {
    const r = this.rt[id],
      st = r.state;
    if (st === "synced")
      return r.flag === "stale" ? "synced, stale" : r.flag === "partial" ? "synced, partial" : "synced";
    if (st === "absent" && r.flag === "owner") return "owner sign-in only";
    return (
      {
        pending: "pending",
        acquiring: "acquiring",
        gap: "coverage gap",
        failed: "failed",
        absent: this.mode === "live" ? "not configured" : "not captured",
      }[st] || st
    );
  },
  kindLabel(k) {
    return (
      {
        company_hq: "Company HQ",
        company_country: "Company · country-level",
        agency_hq: "Agency HQ",
        facility: "Facility",
        reference: "Maritime reference",
        filer: "13F filer",
        record_hq: "Registry record",
        district: "District",
        place: "News tag point",
      }[k] || k
    );
  },
  typeWord(t, n) {
    const w =
      {
        member: "dataset",
        supply: "supply link",
        site: "site",
        district: "district",
        adr: "listing",
        pipeline: "pipeline",
      }[t] || t;
    return n + " " + w + (n > 1 ? "s" : "");
  },
};
