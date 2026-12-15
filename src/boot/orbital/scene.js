/* eslint-disable */
// Generated from the Claude design canvas "TradeSimple Intel · Orbital Intelligence Environment" (Main.dc.html),
// with a small DOM layer in place of the canvas runtime. Keep the two in step when changing behaviour.
import { registry } from "./parts/registry.js";
import { lifecycle } from "./parts/lifecycle.js";
import { gl } from "./parts/gl.js";
import { motion } from "./parts/motion.js";
import { overlay } from "./parts/overlay.js";
import { input } from "./parts/input.js";

/** Minimal stand-in for the design canvas component base: props, state, setState, batched DOM sync. */
class SceneBase {
  constructor(props) {
    this.props = props || {};
    this.state = {};
  }
  setState(patch) {
    Object.assign(this.state, patch);
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this.dom) this.sync();
    });
  }
}

const el = (tag, cls, parent, attrs) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
};

export class OrbitalScene extends SceneBase {
  // TradeSimple Intel · relational network (Three.js, custom shaders). Shared with the Claude design canvas.
  // Every node and connection comes from the Tradesimple-intel repo registries (data/*.json), compiled into one
  // uploaded bundle. Which connections are lit at a moment is a visual schedule; the connections themselves are recorded.
  // Subsystem states: local ones are measured in this page; the rest replay the 19 Oct 2026 snapshot's retrieval order,
  // or, with source = live, follow reports sent as
  //   window.postMessage({ type: 'tradesimple:service', id, state })  or a 'tradesimple:service' CustomEvent.
  //   state: pending | acquiring | synced | stale | partial | gap | failed | absent
  constructor(props) {
    super(props);
    this.reduced =
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;
    this.MASK = props.assets.land;
    this.NET = props.assets.network;
    this.DIST = props.assets.districts;
    this.SV = this.services().map((s) => Object.assign(s, (props.overrides || {})[s.id] || {}));
    this.svById = {};
    this.svIdx = {};
    this.SV.forEach((s, i) => {
      this.svById[s.id] = s;
      this.svIdx[s.id] = i;
    });
    this.rt = {};
    this.SV.forEach((s) => {
      this.rt[s.id] = { state: "pending", t: 0 };
    });
    this.orb = this.SV.map((s, i) => this.buildOrbit(s, i, this.SV.length));
    this.home = { lon: -40, lat: 22, zoom: 1 };
    this.cam = { lon: -40, lat: 22, zoom: 1 };
    this.vel = { lon: 0, lat: 0 };
    this.fly = null;
    this.drag = null;
    this.pinch = null;
    this.ptrs = {};
    this.lastInteract = -1e9;
    this.timers = [];
    this.mode = "replay";
    this._cb = {};
    this.cycle = -1;
    this.hoverKey = null;
    this.kfocus = null;
    this.focusKey = null;
    this.focusMix = 0;
    this.satFocus = null;
    this.telKey = null;
    this.telT0 = 0;
    this.retT0 = 0;
    this.net = null;
    this.t0 = null;
    this.lastT = 0;
    this.time = 0;
    this.orbT = 0;
    this.emaDt = 16;
    this.target = 360;
    this.nextBurst = 1.5;
    this.clusters = [];
    this.active = [];
    this.annList = [];
    this.rowEls = [];
    this.rowPool = [];
    for (let i = 0; i < 9; i++) {
      const k = i;
      this.rowPool.push({
        key: k,
        ref: (el) => {
          this.rowEls[k] = el;
        },
      });
    }
    this.annEls = [];
    this.annPool = [];
    for (let i = 0; i < 18; i++) {
      const k = i;
      this.annPool.push({
        key: k,
        ref: (el) => {
          this.annEls[k] = el;
        },
      });
    }
    this.zoomEls = [];
    this.zoomPool = [];
    this.zoomList = [];
    this.zoomAt = 0;
    for (let i = 0; i < 24; i++) {
      const k = i;
      this.zoomPool.push({
        key: k,
        ref: (el) => {
          this.zoomEls[k] = el;
        },
      });
    }
    this.path = null;
    this.pathNext = 0;
    this.exitT0 = null;
    this.outlines = null;
    this.outlineLoading = false;
    this.satVis = [];
    this.livePulses = 0;
    this.rhythm = null;
    this.state = {
      sel: null,
      rev: 0,
      ready: false,
      hint: true,
      narrow: false,
      status: "",
      glFail: false,
      netOk: false,
    };

    this.setRoot = (el) => {
      this.root = el;
      if (el && !el._ox) {
        el._ox = 1;
        el.addEventListener("keydown", (e) => this.onRootKey(e));
        if (typeof ResizeObserver !== "undefined") {
          this.ro = new ResizeObserver(() => this.resize());
          this.ro.observe(el);
        }
      }
    };
    this.setCanvas = (el) => {
      this.canvas = el;
      if (el && !el._ox) {
        el._ox = 1;
        el.tabIndex = 0;
        el.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
        el.addEventListener("keydown", (e) => this.onCanvasKey(e));
        el.addEventListener("pointerleave", () => {
          if (!this.drag) this.setHover(null);
        });
      }
    };
    this.setTel = (el) => {
      this.telEl = el;
    };
    this.setTelK = (el) => {
      this.telKEl = el;
    };
    this.setTelN = (el) => {
      this.telNEl = el;
    };
    this.setRetSel = (el) => {
      this.retSelEl = el;
    };
    this.setRetHov = (el) => {
      this.retHovEl = el;
    };
    this.setLead = (el) => {
      this.leadEl = el;
    };
    this.onDown = (e) => this.handleDown(e);
    this.onEnter = () => {
      if (typeof this.props.onEnter === "function") this.props.onEnter();
      else this.handoff(true);
    };
  }

  cb(ns, key, fn) {
    const k = ns + ":" + key;
    if (!this._cb[k]) this._cb[k] = fn;
    return this._cb[k];
  }
  clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  ease(k) {
    return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  }
  hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  componentDidMount() {
    this.mode = (this.props.source ?? "replay") === "live" ? "live" : "replay";
    this.onMsg = (e) => this.onBridge(e && e.data);
    this.onEvt = (e) => this.onBridge(Object.assign({ type: e.type }, e && e.detail));
    window.addEventListener("message", this.onMsg);
    ["tradesimple:service", "tradesimple:pulse", "tradesimple:alert", "tradesimple:handoff"].forEach((t) =>
      document.addEventListener(t, this.onEvt),
    );
    this.onMove = (e) => this.handleMove(e);
    this.onUp = (e) => this.handleUp(e);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    this.onWinResize = () => this.resize();
    window.addEventListener("resize", this.onWinResize);

    let tries = 0;
    const boot = () => {
      if (!this.canvas || !this.root) {
        if (tries++ < 100) {
          this.timers.push(setTimeout(boot, 50));
          return;
        }
        this.setState({ glFail: true, status: "Renderer failed to load." });
        return;
      }
      try {
        this.initGL();
      } catch (err) {
        console.error(err);
        this.setState({ glFail: true, status: "WebGL 2 is unavailable in this browser." });
        return;
      }
      const g0 = performance.now();
      this.setSvc("geo", "acquiring", { dur: Infinity });
      fetch(this.MASK)
        .then((r) => {
          if (!r.ok) throw new Error("land " + r.status);
          return r.arrayBuffer();
        })
        .then((buf) => {
          const bits = new Uint8Array(buf),
            px = new Uint8Array(720 * 360);
          for (let i = 0; i < px.length; i++) px[i] = ((bits[i >> 3] >> (7 - (i & 7))) & 1) * 255;
          this.maskTex.image.data.set(px);
          this.maskTex.needsUpdate = true;
          this.U.uHasMask.value = 1;
          this.setSvc("geo", "synced", { ms: Math.round(performance.now() - g0) });
        })
        .catch(() => this.setSvc("geo", "failed"));
      this.timers.push(setTimeout(() => this.acquire("snap", "synced"), 250));
      fetch(this.NET)
        .then((r) => {
          if (!r.ok) throw new Error("net " + r.status);
          return r.json();
        })
        .then((j) => {
          this.buildNetwork(j);
          this.buildNetworkGL();
          this.setState({ netOk: true });
          this.SV.forEach((s, i) => {
            if (this.rt[s.id].state === "synced") this.onSynced(i);
          });
          if (this.mode === "replay") this.startReplay();
        })
        .catch((err) => {
          console.error(err);
          this.setState({ status: "Network registry failed to load." });
        });
      const loop = (t) => {
        try {
          this.frame(t);
        } catch (err) {
          if (!this._errLogged) {
            this._errLogged = 1;
            console.error(err);
          }
        }
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    };
    boot();
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.raf);
    this.timers.forEach((x) => clearTimeout(x));
    window.removeEventListener("message", this.onMsg);
    ["tradesimple:service", "tradesimple:pulse", "tradesimple:alert", "tradesimple:handoff"].forEach((t) =>
      document.removeEventListener(t, this.onEvt),
    );
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    window.removeEventListener("resize", this.onWinResize);
    if (this.ro) this.ro.disconnect();
    if (this.renderer) this.renderer.dispose();
  }

  // ---------- DOM layer (replaces the canvas template) ----------
  mount(container) {
    const root = el("div", "ox", container, { role: "region", "aria-label": "TradeSimple Intel relational network" });
    const canvas = el("canvas", "ox-canvas", root, {
      role: "application",
      "aria-label":
        "Globe, 20 subsystem satellites and the entities and records they link. Drag or use arrow keys to rotate, scroll or pinch, or press plus and minus, to zoom. Press N and P to step through subsystems, Escape to return to the ambient network. With something selected, select a second point to trace the recorded path between them.",
    });
    canvas.addEventListener("pointerdown", this.onDown);
    el("div", "ox-id", root, { "aria-hidden": "true" }).innerHTML = "TRADESIMPLE <span>INTEL</span>";
    this.annPool.forEach((a) => a.ref(el("div", "ox-ann", root, { "aria-hidden": "true" })));
    this.zoomPool.forEach((a) => a.ref(el("div", "ox-ann", root, { "aria-hidden": "true" })));
    const ret = (cls) => {
      const r = el("div", cls, root, { "aria-hidden": "true" });
      for (let i = 0; i < 4; i++) el("span", "", r);
      return r;
    };
    this.setRetSel(ret("ox-ret is-sel"));
    this.setRetHov(ret("ox-ret"));
    this.setLead(el("div", "ox-lead", root, { "aria-hidden": "true" }));
    const tel = el("div", "ox-tel", root, { "aria-hidden": "true" });
    this.setTel(tel);
    this.setTelK(el("div", "ox-tel-k", tel));
    this.setTelN(el("div", "ox-tel-n", tel));
    this.rowPool.forEach((r) => {
      const row = el("div", "ox-tel-r", tel);
      el("span", "", row);
      el("span", "", row);
      r.ref(row);
    });
    const list = el("ul", "ox-sr", root, { "aria-label": "Subsystems" });
    this.srButtons = this.SV.map(() => {
      const b = el("button", "", el("li", "", list), { type: "button" });
      return b;
    });
    const foot = el("div", "ox-foot", root);
    this.lineEl = el("span", "ox-line", foot);
    this.hintEl = el("span", "ox-hint", foot, { "aria-hidden": "true" });
    this.hintEl.textContent = "Drag · scroll · hover anything";
    this.enterEl = el("button", "ox-enter", foot, { type: "button" });
    this.enterEl.textContent = this.props.enterLabel || "Enter terminal";
    this.enterEl.addEventListener("click", this.onEnter);
    this.statusEl = el("p", "ox-status", root, { role: "status", "aria-live": "polite" });
    this.dom = root;
    this.setRoot(root);
    this.setCanvas(canvas);
    this.sync();
    this.componentDidMount();
    return this;
  }

  sync() {
    const v = this.renderVals();
    this.setText(this.lineEl, v.line);
    this.hintEl.style.display = v.hintOn ? "" : "none";
    this.enterEl.style.display = v.ready || this.props.forceEnter ? "" : "none";
    this.setText(this.statusEl, v.status);
    v.items.forEach((it, i) => {
      const b = this.srButtons[i];
      if (!b) return;
      b.setAttribute("aria-pressed", it.pressed);
      b.setAttribute("aria-label", it.label);
      this.setText(b, it.label);
      b.onclick = it.pick;
      b.onfocus = it.focus;
      b.onblur = it.blur;
    });
    if (typeof this.props.onState === "function")
      this.props.onState({ ready: v.ready, line: v.line, glFail: !!this.state.glFail });
  }

  /** Shows the enter control even before every essential service answers (used after a timeout). */
  allowEnter() {
    this.props.forceEnter = true;
    if (this.dom) this.sync();
  }

  dispose() {
    this.componentWillUnmount();
    if (this.dom) this.dom.remove();
    this.dom = null;
  }
}

Object.assign(OrbitalScene.prototype, registry, lifecycle, gl, motion, overlay, input);
