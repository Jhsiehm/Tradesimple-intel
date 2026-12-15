/* eslint-disable */
// OrbitalScene methods: Camera, link scheduling (real feed cadence), paths, focus and the frame loop.
export const motion = {
  // ---------- sizing and camera ----------
  resize() {
    const g = this.root;
    if (!g || !this.renderer) return;
    const w = g.clientWidth,
      h = g.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(this.lowRes ? 1 : 2, Math.max(1, window.devicePixelRatio || 1));
    if (w === this.cw && h === this.ch && dpr === this.dpr) return;
    this.cw = w;
    this.ch = h;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const narrow = w < 760;
    this.baseR = narrow ? Math.min(h * 0.27, w * 0.32) : Math.min(h * 0.3, w * 0.25);
    this.focal = h / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.U.uPx.value = Math.max(1, Math.round(dpr));
    if (narrow !== this.state.narrow) this.setState({ narrow: narrow });
  },

  gridStep() {
    const d = this.props.density ?? "fine";
    const base = this.state.narrow ? 4 : 3;
    return d === "coarse" ? base + 2 : d === "medium" ? base + 1 : base;
  },

  flyTo(to, dur) {
    const from = { lon: this.cam.lon, lat: this.cam.lat, zoom: this.cam.zoom };
    const dl = ((to.lon - from.lon + 540) % 360) - 180;
    this.fly = {
      from: from,
      to: { lon: to.lon, lat: to.lat, zoom: to.zoom },
      dl: dl,
      t0: performance.now(),
      dur: dur || 850,
    };
    this.vel = { lon: 0, lat: 0 };
  },
  zoomBy(f) {
    this.flyTo({ lon: this.cam.lon, lat: this.cam.lat, zoom: this.clamp(this.cam.zoom * f, 0.6, 3.2) }, 280);
  },

  stepCamera(t, dt) {
    const c = this.cam;
    if (this.fly) {
      const f = this.fly,
        k = this.reduced ? 1 : this.clamp((t - f.t0) / f.dur, 0, 1),
        e = this.ease(k);
      c.lon = f.from.lon + f.dl * e;
      c.lat = f.from.lat + (f.to.lat - f.from.lat) * e;
      c.zoom = f.from.zoom + (f.to.zoom - f.from.zoom) * e;
      if (k >= 1) this.fly = null;
    } else if (!this.drag && !this.pinch) {
      if (Math.abs(this.vel.lon) > 1e-6 || Math.abs(this.vel.lat) > 1e-6) {
        c.lon += this.vel.lon * dt;
        c.lat += this.vel.lat * dt;
        const d = Math.pow(0.9, dt / 16);
        this.vel.lon *= d;
        this.vel.lat *= d;
      }
      // the planet turns slowly and steadily; the network around it does not wait for it
      if (!this.reduced && !this.state.sel && t - this.lastInteract > 4000)
        c.lon -= 0.0003 * dt * (this.focusKey ? 0.2 : 1);
    }
    c.lat = this.clamp(c.lat, -70, 70);
    c.zoom = this.clamp(c.zoom, 0.6, 3.2);
    c.lon = ((c.lon + 540) % 360) - 180;
  },

  updateView() {
    const D = Math.PI / 180,
      c = this.cam.lon * D,
      l = this.cam.lat * D,
      cc = Math.cos(c),
      sc = Math.sin(c),
      cl = Math.cos(l),
      sl = Math.sin(l);
    this.M = [-sc, cc, 0, -sl * cc, -sl * sc, cl, cl * cc, cl * sc, sl];
    const m = this.earth.matrix;
    m.set(
      this.M[0],
      this.M[1],
      this.M[2],
      0,
      this.M[3],
      this.M[4],
      this.M[5],
      0,
      this.M[6],
      this.M[7],
      this.M[8],
      0,
      0,
      0,
      0,
      1,
    );
    this.earth.matrixWorldNeedsUpdate = true;
    this.dist = Math.max(1.9, this.focal / (this.baseR * this.cam.zoom));
    this.camera.position.set(0, 0, this.dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  },

  // earth-frame point → screen position, with occlusion against the unit sphere
  proj(p) {
    if (!p || !this.M) return null;
    const M = this.M,
      x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
      y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
      z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
    const dz = this.dist - z;
    if (dz <= 0.05) return null;
    const sx = this.cw / 2 + (this.focal * x) / dz,
      sy = this.ch / 2 - (this.focal * y) / dz;
    const oz = z - this.dist,
      L = Math.sqrt(x * x + y * y + oz * oz),
      dzz = oz / L;
    const b = this.dist * dzz,
      disc = b * b - (this.dist * this.dist - 1);
    let vis = true;
    if (disc > 0) {
      const t1 = -b - Math.sqrt(disc);
      if (t1 > 0 && t1 < L - 0.003) vis = false;
    }
    return { x: sx, y: sy, z: z, vis: vis };
  },
  nodeWorld(o) {
    if (o.spec[3] < 0) return o.spec;
    const s = this.satPosJS(o.spec[3], this.orbT);
    return [s[0] + o.spec[0], s[1] + o.spec[1], s[2] + o.spec[2]];
  },
  keyWorld(key) {
    if (!key) return null;
    if (key[0] === "s") return this.satPosJS(+key.slice(2), this.orbT);
    return this.net ? this.nodeWorld(this.net.N[+key.slice(2)]) : null;
  },

  // ---------- scheduler: which recorded connections are lit right now ----------
  eligible(ed) {
    for (let i = 0; i < ed.gates.length; i++) if (!this.satSynced(ed.gates[i])) return false;
    return true;
  },

  activate(k, start, dur, emph, dir) {
    const ed = this.net.edges[k],
      T = this.edgeTex;
    if (dir === undefined) dir = Math.random() < 0.5 ? -1 : 1;
    T[k * 4] = start;
    T[k * 4 + 1] = dur;
    T[k * 4 + 2] = emph * dir;
    this.eEnd[k] = start + dur;
    this.active.push(k);
    const dest = dir > 0 ? ed.b : ed.a,
      src = dir > 0 ? ed.a : ed.b;
    if (dest.node !== undefined) this.nodeTex[dest.node * 4] = start + dur;
    if (src.node !== undefined && this.nodeTex[src.node * 4] < start) this.nodeTex[src.node * 4] = start;
    this.edgeDirty = this.nodeDirty = true;
    return dest;
  },
  // a subsystem's first delivery: many of its recorded links at once, starts staggered over ~140 ms
  burst(si, cap) {
    const list = this.net.satAdj[si],
      now = this.time,
      n = Math.min(cap, list.length);
    for (let j = 0; j < n; j++) {
      const k = list[Math.floor(Math.random() * list.length)];
      if (this.eEnd[k] > now || !this.eligible(this.net.edges[k]) || !this.edgeVisible(k)) continue;
      this.activate(
        k,
        now + Math.random() * 0.14,
        0.25 + Math.random() * 0.4,
        0.35 + Math.random() * 0.25,
        this.fromSat(k, si),
      );
    }
  },

  factor() {
    const a = this.props.activity ?? "high";
    return a === "low" ? 30 : a === "medium" ? 60 : 120;
  },
  period(g) {
    return (g.every / 1000 / this.factor()) * (this.reduced ? 4 : 1);
  },
  fromSat(k, si) {
    const ed = this.net.edges[k];
    return ed.a.sat === si ? 1 : -1;
  },

  // Only links on the side facing the viewer are lit, so every angle carries the same activity.
  endVisible(x) {
    if (!this.vdir) return true;
    if (x.sat !== undefined) return !!this.satVis[x.sat];
    const o = this.net.N[x.node];
    if (!o.dir) return !!this.satVis[o.spec[3]];
    const v = this.vdir;
    return o.dir[0] * v[0] + o.dir[1] * v[1] + o.dir[2] * v[2] > 0.06;
  },
  edgeVisible(k) {
    const ed = this.net.edges[k],
      va = this.endVisible(ed.a),
      vb = this.endVisible(ed.b);
    // a subsystem link shows whenever its ground end faces the viewer; depth hides the part behind the planet
    if (ed.a.sat !== undefined && ed.b.sat !== undefined) return va || vb;
    if (ed.a.sat !== undefined) return vb;
    if (ed.b.sat !== undefined) return va;
    return va || vb;
  },

  // One poll of a subsystem: each of its links it checks lights once, at a random moment inside the poll window.
  // A record landing on an entity then lights that entity's own recorded joins (a cascade), as the terminal resolves them.
  pulse(g, now, P, list) {
    const net = this.net,
      reduced = this.reduced;
    const win = Math.min(P * 0.9, 1.0),
      maxDur = reduced ? 4 : Math.max(0.16, Math.min(0.7, P * 0.85));
    const load = this.active.length / (reduced ? 90 : Math.max(60, this.target)),
      thin = load > 1 ? 1 / load : 1;
    const cascadeP = reduced ? 0 : this.clamp(0.6 / Math.max(0.4, load), 0.08, 0.75);
    const cap = reduced ? 90 : Math.max(60, this.target) * 1.15;
    (list || g.edges).forEach((k) => {
      if (this.active.length >= cap) return;
      if (this.eEnd[k] > now || Math.random() > thin || !this.eligible(net.edges[k]) || !this.edgeVisible(k)) return;
      const start = now + Math.random() * win,
        dur = reduced ? 3 + Math.random() * 2 : 0.15 + Math.pow(Math.random(), 1.4) * (maxDur - 0.15);
      const inC = this.clusters.some((c) => c.c.set.has(k));
      const dest = this.activate(
        k,
        start,
        dur,
        inC ? 0.42 + Math.random() * 0.3 : 0.2 + Math.random() * 0.2,
        this.fromSat(k, g.si),
      );
      if (dest.node === undefined || Math.random() > cascadeP) return;
      const adj = net.N[dest.node].adj,
        n = 1 + (Math.random() < 0.4 ? 1 : 0);
      for (let j = 0; j < n; j++) {
        const k2 = adj[Math.floor(Math.random() * adj.length)];
        if (k2 === k || this.eEnd[k2] > start + dur || !this.eligible(net.edges[k2]) || !this.edgeVisible(k2)) continue;
        const e2 = net.edges[k2];
        this.activate(
          k2,
          start + dur * 0.92,
          0.18 + Math.random() * 0.35,
          inC ? 0.4 : 0.24,
          e2.a.node === dest.node ? 1 : -1,
        );
      }
    });
  },
  schedule(now, dt) {
    const net = this.net;
    if (!net) return;
    this.active = this.active.filter((k) => this.eEnd[k] > now);
    const reduced = this.reduced;
    // emphasized clusters drift in and out, overlapping, never in step
    this.clusters = this.clusters.filter((c) => c.until > now);
    let guard = 0;
    while (this.clusters.length < (reduced ? 1 : 3) && net.clusters.length && guard++ < 12) {
      const c = net.clusters[Math.floor(Math.random() * net.clusters.length)];
      if (c.sat >= 0 && !this.satSynced(c.sat)) continue;
      this.clusters.push({ c: c, until: now + (reduced ? 8 : 1.4 + Math.random() * 2.6) });
    }
    if (this.path) {
      this.schedulePath(now);
      return;
    }
    const focusEdges = this.focusEdges;
    if (focusEdges && focusEdges.length) {
      let fa = 0;
      for (let i = 0; i < this.active.length; i++) if (this.edgeTex[this.active[i] * 4 + 3] > 0.5) fa++;
      const fTarget = Math.min(Math.ceil(focusEdges.length * 0.7), reduced ? 30 : 90);
      let fs = reduced ? Math.min(2, fTarget - fa) : Math.ceil(Math.max(0, fTarget - fa) * 0.3);
      for (let j = 0; j < fs * 3 && fs > 0; j++) {
        const k = focusEdges[Math.floor(Math.random() * focusEdges.length)];
        if (this.eEnd[k] > now) continue;
        this.activate(
          k,
          now + Math.random() * 0.08,
          reduced ? 3 + Math.random() * 2 : 0.3 + Math.random() * 0.4,
          0.3 + Math.random() * 0.3,
        );
        fs--;
      }
      return;
    }
    // replay plays each subsystem's real interval, compressed; live mode waits for real polls instead
    if (this.mode === "live" && this.rhythm !== "intervals") return;
    net.groups.forEach((g) => {
      if (g.next < 0 || !this.satSynced(g.si) || !g.edges.length) return;
      const P = this.period(g);
      if (now >= g.next) {
        this.pulse(g, now, P);
        g.next = now + P * (0.92 + Math.random() * 0.16);
      }
    });
  },

  schedulePath(now) {
    const p = this.path;
    if (!p.steps.length || now < this.pathNext) return;
    const step = this.reduced ? 0.6 : 0.34;
    p.steps.forEach((st, i) => {
      const ed = this.net.edges[st.k],
        forward = (ed.a.sat !== undefined ? "s:" + ed.a.sat : "n:" + ed.a.node) === st.from;
      this.eEnd[st.k] = 0;
      this.activate(st.k, now + i * step, this.reduced ? 4 : 0.62, 0.95, forward ? 1 : -1);
    });
    this.pathNext = now + p.steps.length * step + (this.reduced ? 4 : 1.1);
  },
  // ---------- focus neighbourhoods ----------
  setFocus(key) {
    if (key === this.focusKey) return;
    const net = this.net,
      T = this.edgeTex,
      NT = this.nodeTex;
    if (net && T && this.flagged) {
      this.flagged.e.forEach((k) => {
        T[k * 4 + 3] = 0;
      });
      this.flagged.n.forEach((i) => {
        NT[i * 4 + 1] = 0;
      });
    }
    this.flagged = null;
    this.focusEdges = null;
    this.focusKey = key;
    this.annList = [];
    this.satFocus = new Array(this.SV.length).fill(0);
    this.retT0 = performance.now();
    if (!key || !net || !T) {
      this.edgeDirty = this.nodeDirty = true;
      if (this.U) this.U.uFn.value = 0;
      return;
    }
    let edges, selfKeys;
    if (key === "path") {
      this.focusPath = this.path;
      edges = this.path.steps.map((st) => st.k);
      selfKeys = [this.path.from, this.path.to];
    } else if (key[0] === "s") {
      edges = net.satAdj[+key.slice(2)];
      selfKeys = [key];
    } else {
      edges = net.N[+key.slice(2)].adj;
      selfKeys = [key];
    }
    selfKeys.forEach((kk) => {
      if (kk[0] === "s") this.satFocus[+kk.slice(2)] = 2;
      else NT[+kk.slice(2) * 4 + 1] = 2;
    });
    const ns = selfKeys.filter((kk) => kk[0] === "n").map((kk) => +kk.slice(2));
    edges.forEach((k) => {
      T[k * 4 + 3] = key === "path" ? 2 : 1;
      const ed = net.edges[k];
      [ed.a, ed.b].forEach((x) => {
        if (x.sat !== undefined) {
          if (!this.satFocus[x.sat]) this.satFocus[x.sat] = 1;
        } else if (NT[x.node * 4 + 1] < 1.5) {
          NT[x.node * 4 + 1] = 1;
          ns.push(x.node);
        }
      });
    });
    this.flagged = { e: edges.slice(), n: ns };
    this.focusEdges = edges.slice();
    // annotation candidates: the path in order, or subsystems first, then entities, then records
    const seen = {},
      ann = [];
    if (key === "path") {
      ann.push(this.path.from);
      this.path.steps.forEach((st) => ann.push(st.to));
    } else {
      edges.forEach((k) => {
        const ed = net.edges[k];
        [ed.a, ed.b].forEach((x) => {
          const kk = x.sat !== undefined ? "s:" + x.sat : "n:" + x.node;
          if (kk !== key && !seen[kk]) {
            seen[kk] = 1;
            ann.push(kk);
          }
        });
      });
      ann.sort((a, b) => this.annRank(a) - this.annRank(b));
    }
    this.annList = ann.slice(0, 60);
    // the globe brightens around up to 16 geographic points of the neighbourhood
    const fv = [];
    selfKeys.concat(ann).forEach((kk) => {
      if (fv.length < 16 && kk[0] === "n") {
        const o = net.N[+kk.slice(2)];
        if (o.dir) fv.push(o.dir);
      }
    });
    fv.forEach((v, i) => this.U.uFv.value[i].set(v[0], v[1], v[2]));
    this.U.uFn.value = fv.length;
    this.edgeDirty = this.nodeDirty = true;
  },
  annRank(k) {
    if (k[0] === "s") return 0;
    return this.net.N[+k.slice(2)].tier;
  },

  // ---------- frame ----------
  frame(t) {
    if (this.t0 === null) this.t0 = t;
    const dt = Math.min(50, this.lastT ? t - this.lastT : 16);
    this.lastT = t;
    if (typeof document !== "undefined" && document.hidden) return;
    if (!this.renderer) return;
    if (!this.cw) this.resize();
    if (!this.cw) return;
    this.time = (t - this.t0) / 1000;
    this.orbT = this.reduced ? 0 : this.time;
    this.stepServices(t);
    this.stepCamera(t, dt);
    const exitK = this.exitT0 === null ? 0 : this.reduced ? 1 : this.ease(this.clamp((t - this.exitT0) / 900, 0, 1));
    if (exitK > 0) this.cam.zoom = this.exitZoom + (3.2 - this.exitZoom) * exitK;
    this.updateView();
    this.vdir = [this.M[6], this.M[7], this.M[8]];
    for (let i = 0; i < this.SV.length; i++) {
      const p = this.proj(this.satPosJS(i, this.orbT));
      this.satVis[i] = !!(p && p.vis);
    }

    // adaptive density: hold frame time near 16 ms by trading active connections, then resolution
    this.emaDt = this.emaDt * 0.95 + dt * 0.05;
    if (this.emaDt > 24) this.target = Math.max(120, this.target - 4);
    else if (this.emaDt < 17.5) this.target = Math.min(this.state.narrow ? 260 : 480, this.target + 2);
    if (this.emaDt > 34 && !this.lowRes && t - this.t0 > 4000) {
      this.lowRes = true;
      this.cw = 0;
      this.resize();
    }

    const fk = this.path
      ? "path"
      : this.hoverKey || (this.kfocus !== null ? "s:" + this.kfocus : null) || this.state.sel || null;
    if (fk !== this.focusKey && (fk || this.focusMix < 0.02)) this.setFocus(fk);
    const ft = fk ? 1 : 0;
    this.focusMix += (ft - this.focusMix) * Math.min(1, dt / (ft ? 200 : 850));
    if (this.reduced) this.focusMix = ft;

    if (this.cam.zoom > 1.45 && !this.outlines && !this.outlineLoading) this.loadOutlines();

    const U = this.U,
      now = this.time;
    U.uTime.value = now;
    U.uOrbT.value = this.orbT;
    U.uFocusMix.value = this.focusMix;
    U.uExit.value = exitK;
    U.uIntro.value = (this.reduced ? 1 : this.clamp((t - this.t0 - 150) / 700, 0, 1)) * (1 - exitK);
    const g = this.rt.geo;
    U.uLandK.value = U.uHasMask.value ? (this.reduced ? 1 : this.clamp((t - g.t) / 900, 0, 1)) : 0;
    U.uStep.value = this.gridStep() * this.dpr;
    U.uMark.value = Math.max(1, Math.round(this.dpr));
    const geoSel = this.focusKey === "s:" + this.svIdx.geo;
    U.uGeoSel.value = geoSel ? 1 : 0;
    U.uDim.value = 1 - (geoSel ? 0 : 0.45) * this.focusMix;
    U.uDist.value = this.dist;
    U.uVox.value = Math.max(2, Math.round(3 * Math.sqrt(this.cam.zoom))) / (this.focal / this.dist);
    U.uPackets.value = this.reduced ? 0 : 1;
    const zk = this.clamp((this.cam.zoom - 1.7) / 0.7, 0, 1);
    U.uOut.value = zk * 0.3 * (1 - exitK);
    const fNode = this.focusKey && this.focusKey[0] === "n" ? +this.focusKey.slice(2) : -1;
    U.uOutFocus.value = fNode;
    U.uOutFocusA.value = fNode >= 0 && this.net && this.net.N[fNode].kind === "district" ? this.focusMix * 0.8 : 0;
    const codes = { pending: 0, acquiring: 1, synced: 2, gap: 3, failed: 3, absent: 4 };
    this.SV.forEach((s, i) => {
      const r = this.rt[s.id];
      U.uSatS.value[i].set(
        codes[r.state] || 0,
        (r.t - this.t0) / 1000,
        isFinite(r.dur) ? (r.dur || 0) / 1000 : 0,
        r.flag ? 1 : 0,
      );
      U.uSatF.value[i].set(this.satFocus ? this.satFocus[i] : 0, this.state.sel === "s:" + i ? 1 : 0, 0, 0);
    });
    if (this.net) {
      if (exitK < 0.3) this.schedule(now, dt);
      if (this.edgeDirty) {
        this.edgeTexObj.needsUpdate = true;
        this.edgeDirty = false;
      }
      if (this.nodeDirty) {
        this.nodeTexObj.needsUpdate = true;
        this.nodeDirty = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.placeDom(t);
  },
};
