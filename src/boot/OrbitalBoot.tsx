import { useEffect, useRef, useState } from "react";
import { DEMO } from "../lib/api";
import type { OrbitalScene } from "./orbital/scene.js";
import landUrl from "./orbital/assets/land.bin?url";
import networkUrl from "./orbital/assets/network.json?url";
import districtsUrl from "./orbital/assets/districts.bin?url";
import "./orbital/orbital.css";

const SEEN = "tsi.orbital.seen";
const OFF = "tsi.orbital";
/** After the essential services answer, enter on its own unless the visitor is exploring the globe. */
const AUTO_ENTER_MS = 2600;
const AUTO_ENTER_REPEAT_MS = 400;
/** If the essentials have not answered by then, offer the way in anyway. */
const ENTER_ANYWAY_MS = 12_000;

/** On by default. Off with ?boot=0, localStorage "tsi.orbital" = "off", or VITE_ORBITAL_BOOT=0 at build time. */
export function orbitalBootEnabled(): boolean {
  if (import.meta.env.VITE_ORBITAL_BOOT === "0") return false;
  try {
    const q = new URLSearchParams(window.location.search).get("boot");
    if (q === "0") return false;
    if (q === "1") return true;
    return window.localStorage.getItem(OFF) !== "off";
  } catch {
    return true;
  }
}

const read = (key: string) => {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * The orbital boot screen: covers the app while it loads, shows the terminal's services coming online from their
 * real states (shared/orbitalBridge.mjs), then hands off. The app mounts underneath in parallel, so the screen
 * never delays it beyond the essentials answering. Three.js and the network data load in their own chunk.
 */
export function OrbitalBoot() {
  const host = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"on" | "leaving" | "done">("on");

  useEffect(() => {
    const repeat = read(SEEN) === "1";
    let scene: OrbitalScene | null = null;
    let stopBridge: (() => void) | null = null;
    let cancelled = false;
    let interacted = false;
    let leaving = false;
    const timers: number[] = [];
    const node = host.current;

    const finish = () => {
      try {
        window.sessionStorage.setItem(SEEN, "1");
      } catch {
        /* private mode */
      }
      setPhase("leaving");
      timers.push(window.setTimeout(() => setPhase("done"), 320));
    };
    const leave = () => {
      if (leaving) return;
      leaving = true;
      if (scene) scene.onBridge({ type: "tradesimple:handoff" });
      else finish();
      // the scene answers handoff-complete; never strand the visitor if it does not
      timers.push(window.setTimeout(finish, 1600));
    };
    const onInteract = () => {
      interacted = true;
    };
    node?.addEventListener("pointerdown", onInteract);
    node?.addEventListener("wheel", onInteract, { passive: true });
    node?.addEventListener("keydown", onInteract);

    (async () => {
      const [{ OrbitalScene }, bridge] = await Promise.all([
        import("./orbital/scene.js"),
        import("../../shared/orbitalBridge.mjs"),
      ]);
      if (cancelled || !node) return;
      let readySeen = false;
      scene = new OrbitalScene({
        assets: { land: landUrl, network: networkUrl, districts: districtsUrl },
        source: DEMO ? "replay" : "live",
        overrides: DEMO
          ? undefined
          : {
              snap: {
                code: "APP",
                name: "Terminal app",
                rows: [
                  ["Source", "This page's bundle"],
                  ["Basis", "Measured in this page"],
                ],
              },
            },
        enterLabel: "Enter terminal",
        onEnter: leave,
        onHost: (e) => {
          if (e.event === "handoff-complete") finish();
        },
        onState: (s) => {
          if (s.glFail) return finish();
          if (s.ready && !readySeen) {
            readySeen = true;
            timers.push(
              window.setTimeout(
                () => {
                  if (!interacted) leave();
                },
                repeat ? AUTO_ENTER_REPEAT_MS : AUTO_ENTER_MS,
              ),
            );
          }
        },
      }).mount(node);
      timers.push(window.setTimeout(() => scene?.allowEnter(), ENTER_ANYWAY_MS));
      if (!DEMO) {
        const target = scene;
        stopBridge = bridge.connectGlobe({ postMessage: (m) => target.onBridge(m) }).stop;
      }
    })().catch((err) => {
      console.error("orbital boot", err);
      finish();
    });

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      node?.removeEventListener("pointerdown", onInteract);
      node?.removeEventListener("wheel", onInteract);
      node?.removeEventListener("keydown", onInteract);
      stopBridge?.();
      scene?.dispose();
    };
  }, []);

  if (phase === "done") return null;
  return (
    <div
      ref={host}
      className={`orbital-boot${phase === "leaving" ? " is-leaving" : ""}`}
      role="region"
      aria-busy={phase === "on"}
      aria-label="TradeSimple Intel is starting"
    />
  );
}
