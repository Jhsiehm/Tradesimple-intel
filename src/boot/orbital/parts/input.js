/* eslint-disable */
// OrbitalScene methods: Pointer, wheel and keyboard handling, hover and selection.
export const input = {
  // ---------- input ----------
  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (this.cw / (r.width || 1)),
      y: (e.clientY - r.top) * (this.ch / (r.height || 1)),
    };
  },

  hit(p) {
    if (!this.M) return null;
    let best = null,
      bd = 1e9;
    for (let i = 0; i < this.SV.length; i++) {
      const a = this.anchor("s:" + i);
      if (!a) continue;
      const r = Math.max(this.state.narrow ? 22 : 14, a.rad * 0.8),
        d = (a.x - p.x) * (a.x - p.x) + (a.y - p.y) * (a.y - p.y);
      if (d < r * r && d < bd) {
        bd = d;
        best = "s:" + i;
      }
    }
    if (best || !this.net) return best;
    const N = this.net.N,
      R1 = this.state.narrow ? 16 : 8,
      R2 = this.state.narrow ? 12 : 5;
    let b1 = R1 * R1,
      b2 = R2 * R2,
      n1 = null,
      n2 = null;
    for (let i = 0; i < N.length; i++) {
      const o = N[i];
      if (o.gateT < 0 || o.gateT > this.time) continue;
      const q = this.proj(this.nodeWorld(o));
      if (!q || !q.vis) continue;
      const d = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y);
      if (o.tier === 1) {
        if (d < b1) {
          b1 = d;
          n1 = "n:" + i;
        }
      } else if (d < b2) {
        b2 = d;
        n2 = "n:" + i;
      }
    }
    return n1 || n2;
  },

  setHover(key) {
    if (key !== this.hoverKey) this.hoverKey = key;
  },
  touched() {
    this.lastInteract = performance.now();
    if (this.state.hint) this.setState({ hint: false });
  },

  handleDown(e) {
    if (!this.canvas) return;
    const p = this.local(e);
    this.ptrs[e.pointerId] = p;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    this.fly = null;
    this.vel = { lon: 0, lat: 0 };
    const ids = Object.keys(this.ptrs);
    if (ids.length >= 2) {
      const a = this.ptrs[ids[0]],
        b = this.ptrs[ids[1]];
      this.pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: this.cam.zoom };
      this.drag = null;
      this.setHover(null);
    } else {
      this.drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, t: performance.now(), moved: false };
      this.canvas.style.cursor = "grabbing";
    }
    this.touched();
  },

  handleMove(e) {
    if (!this.canvas) return;
    const p = this.local(e);
    if (this.ptrs[e.pointerId]) this.ptrs[e.pointerId] = p;
    if (this.pinch) {
      const ids = Object.keys(this.ptrs);
      if (ids.length >= 2) {
        const a = this.ptrs[ids[0]],
          b = this.ptrs[ids[1]];
        this.cam.zoom = this.clamp((this.pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d0, 0.6, 3.2);
      }
      this.lastInteract = performance.now();
      return;
    }
    if (this.drag) {
      const dx = p.x - this.drag.x,
        dy = p.y - this.drag.y;
      if (Math.abs(p.x - this.drag.sx) + Math.abs(p.y - this.drag.sy) > 5) {
        this.drag.moved = true;
        this.setHover(null);
      }
      const k = 180 / Math.PI / (this.baseR * this.cam.zoom),
        now = performance.now(),
        dtm = Math.max(8, now - this.drag.t);
      this.cam.lon -= dx * k;
      this.cam.lat = this.clamp(this.cam.lat + dy * k, -70, 70);
      this.vel = { lon: ((-dx * k) / dtm) * 0.9, lat: ((dy * k) / dtm) * 0.9 };
      this.drag.x = p.x;
      this.drag.y = p.y;
      this.drag.t = now;
      this.lastInteract = now;
      return;
    }
    const key = e.target === this.canvas ? this.hit(p) : null;
    this.setHover(key);
    this.canvas.style.cursor = key ? "pointer" : "grab";
  },

  handleUp(e) {
    const had = !!this.ptrs[e.pointerId];
    delete this.ptrs[e.pointerId];
    if (this.pinch) {
      if (Object.keys(this.ptrs).length < 2) this.pinch = null;
      this.drag = null;
      return;
    }
    if (!this.drag || !had) return;
    const d = this.drag;
    this.drag = null;
    const now = performance.now();
    if (now - d.t > 90) this.vel = { lon: 0, lat: 0 };
    this.lastInteract = now;
    if (this.canvas) this.canvas.style.cursor = "grab";
    if (d.moved || !this.canvas || e.type === "pointercancel") return;
    this.vel = { lon: 0, lat: 0 };
    const key = this.hit(this.local(e));
    if (key) this.select(key);
    else this.clearSel();
  },

  select(key, noPath) {
    const cur = this.state.sel;
    if (cur && cur !== key && !noPath && this.net) {
      // a second point: trace the recorded chain between them
      this.path = this.findPath(cur, key);
      this.pathNext = 0;
      const n = this.path.steps.length;
      this.setState({
        rev: this.state.rev + 1,
        status: n
          ? "Recorded path from " + this.keyLabel(cur) + " to " + this.keyLabel(key) + ", " + n + " steps."
          : "No recorded path between " + this.keyLabel(cur) + " and " + this.keyLabel(key) + ".",
      });
      this.touched();
      return;
    }
    this.path = null;
    let name,
      extra = "";
    if (key[0] === "s") {
      const si = +key.slice(2),
        s = this.SV[si];
      name = s.name + ", " + this.stateWord(s.id);
      extra = this.net ? " " + this.net.satAdj[si].length + " recorded links." : "";
    } else {
      const o = this.net.N[+key.slice(2)];
      name = o.name;
      extra = " " + o.adj.length + " recorded links.";
      if (o.dir) this.flyTo({ lon: o.lon, lat: this.clamp(o.lat, -55, 55), zoom: this.cam.zoom }, 900);
    }
    this.setState({ sel: key, status: name + " selected." + extra + " Select another point to trace a path." });
    this.touched();
  },
  clearSel() {
    if (this.state.sel || this.path) {
      this.path = null;
      this.setState({ sel: null, status: "Returned to the ambient network." });
    }
  },
  onWheel(e) {
    e.preventDefault();
    this.fly = null;
    this.cam.zoom = this.clamp(this.cam.zoom * Math.exp(-e.deltaY * 0.0015), 0.6, 3.2);
    this.touched();
  },

  onCanvasKey(e) {
    const k = e.key;
    let used = true;
    if (k === "ArrowLeft") this.flyTo({ lon: this.cam.lon - 8, lat: this.cam.lat, zoom: this.cam.zoom }, 250);
    else if (k === "ArrowRight") this.flyTo({ lon: this.cam.lon + 8, lat: this.cam.lat, zoom: this.cam.zoom }, 250);
    else if (k === "ArrowUp")
      this.flyTo({ lon: this.cam.lon, lat: this.clamp(this.cam.lat + 6, -70, 70), zoom: this.cam.zoom }, 250);
    else if (k === "ArrowDown")
      this.flyTo({ lon: this.cam.lon, lat: this.clamp(this.cam.lat - 6, -70, 70), zoom: this.cam.zoom }, 250);
    else if (k === "+" || k === "=") this.zoomBy(1.25);
    else if (k === "-" || k === "_") this.zoomBy(1 / 1.25);
    else if (k === "Home" || k === "0") this.flyTo(this.home, 600);
    else if (k === "n" || k === "N" || k === "p" || k === "P" || k === "]" || k === "[") {
      const n = this.SV.length,
        back = k === "p" || k === "P" || k === "[";
      this.cycle = (((this.cycle + (back ? -1 : 1)) % n) + n) % n;
      this.select("s:" + this.cycle, true);
    } else if (k === "Enter" && this.hoverKey) this.select(this.hoverKey);
    else used = false;
    if (used) {
      e.preventDefault();
      this.touched();
    }
  },

  onRootKey(e) {
    if (e.key !== "Escape" || (!this.state.sel && !this.path)) return;
    e.preventDefault();
    if (this.path) {
      this.path = null;
      this.setState({ rev: this.state.rev + 1, status: "Path cleared." });
    } else this.clearSel();
  },
};
