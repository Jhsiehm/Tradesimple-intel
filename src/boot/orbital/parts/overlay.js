/* eslint-disable */
// OrbitalScene methods: Telemetry, reticles, annotations and the accessible status text.
export const overlay = {
  // ---------- DOM overlays: telemetry, reticles, annotations ----------
  setText(el, s) {
    if (el && el._t !== s) {
      el.textContent = s;
      el._t = s;
    }
  },
  decode(str, a) {
    if (a >= 1 || this.reduced) return str;
    const G = "░▒/\\:_-·",
      n = Math.floor(this.clamp((a - 0.15) / 0.75, 0, 1) * str.length),
      step = Math.floor(a * 10);
    let out = str.slice(0, n);
    for (let i = n; i < str.length; i++) out += str[i] === " " ? " " : G[(i * 7 + step * 3) % G.length];
    return out;
  },

  anchor(key) {
    const p = this.proj(this.keyWorld(key));
    if (!p || !p.vis) return null;
    let rad = 6;
    if (key[0] === "s") {
      const o = this.orb[+key.slice(2)];
      rad = Math.max(10, o.ext * Math.max(2, Math.round(3 * Math.sqrt(this.cam.zoom))) + 4);
    }
    return { x: p.x, y: p.y, rad: rad };
  },

  info(key) {
    const net = this.net;
    if (key === "path") {
      const p = this.focusPath,
        A = this.keyLabel(p.from),
        B = this.keyLabel(p.to);
      if (!p.steps.length)
        return {
          kicker: "No recorded path",
          color: "#C3A16B",
          name: A + " → " + B,
          rows: [
            ["Searched", "Up to 10 steps across " + net.edges.length.toLocaleString("en-US") + " recorded links"],
            ["Clear", "Escape, or select empty space"],
          ],
        };
      const rows = p.steps
        .slice(0, 8)
        .map((st, i) => [
          String(i + 1).padStart(2, "0"),
          this.keyLabel(st.from) +
            " → " +
            this.keyLabel(st.to) +
            " · " +
            (net.edges[st.k].basis || net.edges[st.k].type),
        ]);
      if (p.steps.length > 8) rows[7] = ["…", p.steps.length - 7 + " more steps"];
      return {
        kicker: "Recorded path · " + p.steps.length + " step" + (p.steps.length > 1 ? "s" : ""),
        color: "#70D6A5",
        name: A + " → " + B,
        rows: rows,
      };
    }
    const trace = this.state.sel === key ? [["Trace", "Select another point to trace a recorded path"]] : [];
    if (key[0] === "s") {
      const si = +key.slice(2),
        s = this.SV[si],
        r = this.rt[s.id],
        st = r.state;
      const color =
        st === "synced"
          ? r.flag
            ? "#C3A16B"
            : "#70D6A5"
          : st === "acquiring"
            ? "#B5F0D1"
            : st === "gap" || st === "failed"
              ? "#C3A16B"
              : "#7C827C";
      const rows = s.rows.slice();
      if (s.id === "geo")
        rows.push([
          "Loaded",
          r.ms !== undefined ? r.ms + " ms in this page" : st === "failed" ? "Failed" : "In progress",
        ]);
      if (!s.local) rows.push(["Basis", this.mode === "live" ? "Reported by the terminal" : "Replayed from snapshot"]);
      const nl = net ? net.satAdj[si].length : 0;
      rows.push(["Links", nl ? nl + " recorded" : s.id === "geo" ? "Land cells of the globe" : "None in the registry"]);
      return {
        kicker: s.code + " · " + this.stateWord(s.id),
        color: color,
        name: s.name,
        rows: rows.slice(0, 8 - trace.length).concat(trace),
      };
    }
    const o = net.N[+key.slice(2)],
      by = {};
    o.adj.forEach((k) => {
      const t = net.edges[k].type;
      by[t] = (by[t] || 0) + 1;
    });
    const sets = o.owners.map((i) => this.SV[i].code).join(" · ");
    const rows = [
      ["Placement", o.note],
      [
        "Links",
        Object.keys(by)
          .map((t) => this.typeWord(t, by[t]))
          .join(" · "),
      ],
    ];
    if (sets) rows.push(["Datasets", sets]);
    if (o.sector) rows.push(["Sector", o.sector]);
    const named = o.kind.indexOf("company") === 0 || o.kind === "record_hq";
    return {
      kicker: this.kindLabel(o.kind) + (named ? " · " + o.label : ""),
      color: "#8E948E",
      name: o.name,
      rows: rows.concat(trace),
    };
  },
  placeRet(el, a, k, on) {
    if (!el) return;
    if (!on || !a) {
      el.style.opacity = "0";
      return;
    }
    const r = Math.round(a.rad + 4 + 8 * (1 - k));
    el.style.width = el.style.height = r * 2 + "px";
    el.style.transform = "translate(" + Math.round(a.x - r) + "px," + Math.round(a.y - r) + "px)";
    el.style.opacity = String(0.4 + 0.6 * k);
  },

  placeDom(t) {
    const fk = this.focusKey,
      sel = this.state.sel;
    const k = this.reduced ? 1 : this.ease(this.clamp((performance.now() - this.retT0) / 280, 0, 1));
    const exiting = this.exitT0 !== null;
    this.placeRet(this.retSelEl, sel && !exiting ? this.anchor(sel) : null, 1, !!sel && !exiting);
    const hovK = fk === "path" ? this.focusPath.to : fk;
    this.placeRet(
      this.retHovEl,
      hovK && hovK !== sel && !exiting ? this.anchor(hovK) : null,
      k,
      !!hovK && hovK !== sel && this.focusMix > 0.05,
    );
    const el = this.telEl;
    if (!el) return;
    const ak = fk === "path" ? this.focusPath.from : fk;
    if (el.classList) el.classList.toggle("is-path", fk === "path");
    const a = ak && !this.drag && !this.pinch && !exiting ? this.anchor(ak) : null;
    let box = null;
    if (!a || this.focusMix < 0.03) {
      el.style.opacity = "0";
      if (this.leadEl) this.leadEl.style.opacity = "0";
    } else {
      if (fk !== this.telKey) {
        this.telKey = fk;
        this.telT0 = t;
      }
      const info = this.info(fk),
        kk = this.reduced ? 1 : this.clamp((t - this.telT0 - 60) / 280, 0, 1);
      this.setText(this.telKEl, info.kicker);
      if (this.telKEl) this.telKEl.style.color = info.color;
      this.setText(this.telNEl, this.decode(info.name, kk));
      for (let i = 0; i < this.rowEls.length; i++) {
        const row = this.rowEls[i];
        if (!row) continue;
        const d = info.rows[i];
        if (d && kk >= 0.4) {
          this.setText(row.children[0], d[0]);
          this.setText(row.children[1], d[1]);
          row.style.display = "";
        } else row.style.display = "none";
      }
      const W = this.cw,
        H = this.ch,
        w = el.offsetWidth || 240,
        h = el.offsetHeight || 80;
      let side = 1;
      if (fk === "path") {
        // open on the side away from the route, so the telemetry never covers what it describes
        let sx = 0,
          n = 0;
        this.focusPath.steps.forEach((st) => {
          const q = this.proj(this.keyWorld(st.to));
          if (q) {
            sx += q.x;
            n++;
          }
        });
        if (n && sx / n > a.x) side = -1;
      }
      let x = side > 0 ? a.x + a.rad + 26 : a.x - a.rad - 26 - w,
        right = side > 0;
      if (right && x + w > W - 12) {
        x = a.x - a.rad - 26 - w;
        right = false;
      } else if (!right && x < 12) {
        x = a.x + a.rad + 26;
        right = true;
      }
      x = this.clamp(x, 12, Math.max(12, W - w - 12));
      const y = this.clamp(a.y - 9, 12, Math.max(12, H - h - 60));
      el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
      el.style.opacity = String(this.focusMix);
      box = { l: x - 4, t: y - 4, r: x + w + 4, b: y + h + 4 };
      if (this.leadEl) {
        const x0 = right ? a.x + a.rad + 2 : x + w,
          x1 = right ? x : a.x - a.rad - 2;
        this.leadEl.style.width = Math.max(0, Math.round(x1 - x0)) + "px";
        this.leadEl.style.transform = "translate(" + Math.round(x0) + "px," + Math.round(a.y) + "px)";
        this.leadEl.style.opacity = String(this.focusMix * 0.9);
      }
    }
    // microscopic annotations across the neighbourhood (or along the path, in order)
    const placed = box ? [box] : [];
    let used = 0;
    const lab = (key) => (key[0] === "s" ? this.SV[+key.slice(2)].code : this.net.N[+key.slice(2)].label.toUpperCase());
    const fits = (p, text) => {
      if (!p || !p.vis || p.x < 8 || p.y < 14 || p.x > this.cw - 70 || p.y > this.ch - 50) return null;
      const w = text.length * 6 + 4,
        bx = { l: p.x + 4, t: p.y - 12, r: p.x + 6 + w, b: p.y };
      if (placed.some((q) => !(bx.r < q.l || bx.l > q.r || bx.b < q.t || bx.t > q.b))) return null;
      placed.push(bx);
      return bx;
    };
    if (this.annList.length && this.focusMix > 0.05 && this.net && !this.drag && !exiting) {
      for (let i = 0; i < this.annList.length && used < this.annEls.length; i++) {
        const key = this.annList[i],
          p = this.proj(this.keyWorld(key));
        const text = (fk === "path" ? String(i).padStart(2, "0") + " " : "") + lab(key);
        if (!fits(p, text)) continue;
        const el2 = this.annEls[used++];
        if (!el2) break;
        this.setText(el2, text);
        el2.style.transform = "translate(" + Math.round(p.x + 5) + "px," + Math.round(p.y - 11) + "px)";
        el2.style.opacity = String(this.focusMix * (key[0] === "s" || fk === "path" ? 0.95 : 0.8));
      }
    }
    for (let j = used; j < this.annEls.length; j++) if (this.annEls[j]) this.annEls[j].style.opacity = "0";
    // zoomed in: labels appear where records are landing right now (entities first, then records past 2×)
    let zu = 0;
    const zA = this.clamp((this.cam.zoom - 1.4) / 0.3, 0, 1) * (1 - this.focusMix);
    if (zA > 0.02 && this.net && !this.drag && !exiting) {
      const now = this.time,
        NT = this.nodeTex;
      if (t - this.zoomAt > 120) {
        this.zoomAt = t;
        const recs = this.cam.zoom >= 2,
          c = [];
        this.net.N.forEach((o) => {
          const h = NT[o.i * 4];
          if (h <= now && now - h < 1.1 && (o.tier === 1 || recs) && o.gateT >= 0) c.push([now - h, o.i]);
        });
        c.sort((x, y) => x[0] - y[0]);
        this.zoomList = c.slice(0, 80).map((x) => x[1]);
      }
      for (let i = 0; i < this.zoomList.length && zu < this.zoomEls.length; i++) {
        const o = this.net.N[this.zoomList[i]],
          p = this.proj(this.nodeWorld(o)),
          text = o.label.toUpperCase();
        if (!fits(p, text)) continue;
        const el3 = this.zoomEls[zu++];
        if (!el3) break;
        this.setText(el3, text);
        el3.style.transform = "translate(" + Math.round(p.x + 5) + "px," + Math.round(p.y - 11) + "px)";
        el3.style.opacity = String(zA * this.clamp(1 - (now - NT[o.i * 4]) / 1.1, 0, 1) * (o.tier === 1 ? 0.85 : 0.6));
      }
    }
    for (let j = zu; j < this.zoomEls.length; j++) if (this.zoomEls[j]) this.zoomEls[j].style.opacity = "0";
  },
  renderVals() {
    const s = this.state,
      SV = this.SV;
    let syn = 0,
      acq = 0,
      gap = 0,
      abs = 0,
      own = 0,
      essOk = 0,
      essN = 0;
    SV.forEach((v) => {
      const st = this.rt[v.id].state;
      if (st === "synced") syn++;
      else if (st === "acquiring") acq++;
      else if (st === "gap" || st === "failed") gap++;
      else if (st === "absent" && this.rt[v.id].flag === "owner") own++;
      else if (st === "absent") abs++;
      if (v.ess) {
        essN++;
        if (this.essOk(v.id)) essOk++;
      }
    });
    const parts = [];
    if (s.glFail) parts.push("Renderer unavailable");
    if (!s.ready) parts.push("Essential " + essOk + "/" + essN);
    parts.push(syn + "/" + SV.length + " synced");
    if (acq) parts.push(acq + " acquiring");
    if (gap) parts.push(gap + " gap");
    if (abs) parts.push(abs + (this.mode === "live" ? " not configured" : " not captured"));
    if (own) parts.push(own + " owner sign-in only");
    if (s.netOk && this.net)
      parts.push(
        this.net.N.length.toLocaleString("en-US") +
          " entities and records · " +
          this.net.edges.length.toLocaleString("en-US") +
          " recorded links",
      );
    const mode =
      this.mode === "live"
        ? this.rhythm === "intervals"
          ? "Live states · rhythm = real refresh intervals ×" + this.factor() + " (live stream is owner-only)"
          : "Live · rhythm from real polls"
        : "Replay · snapshot 19 Oct 2026 04:34 UTC · rhythm = real refresh intervals ×" + this.factor();
    const items = SV.map((v, i) => ({
      key: v.id,
      label: v.name + ", " + this.stateWord(v.id) + (this.net ? ", " + this.net.satAdj[i].length + " links" : ""),
      pressed: s.sel === "s:" + i ? "true" : "false",
      pick: this.cb("pk", v.id, () => this.select("s:" + i)),
      focus: this.cb("fo", v.id, () => {
        this.kfocus = i;
        this.retT0 = performance.now();
      }),
      blur: this.cb("bl", v.id, () => {
        if (this.kfocus === i) this.kfocus = null;
      }),
    }));
    return {
      setRoot: this.setRoot,
      setCanvas: this.setCanvas,
      setTel: this.setTel,
      setTelK: this.setTelK,
      setTelN: this.setTelN,
      setRetSel: this.setRetSel,
      setRetHov: this.setRetHov,
      setLead: this.setLead,
      onDown: this.onDown,
      rowPool: this.rowPool,
      annPool: this.annPool,
      zoomPool: this.zoomPool,
      items: items,
      onEnter: this.onEnter,
      line: mode + "  ·  " + parts.join(" · "),
      hintOn: s.hint,
      ready: s.ready,
      terminalUrl: this.props.terminalUrl ?? "https://tradesimple-intel.vercel.app/sign-in",
      status: s.status,
    };
  },
};
