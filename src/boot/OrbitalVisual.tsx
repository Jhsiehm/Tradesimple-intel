import { useEffect, useRef } from "react";
import type { StartupCheck } from "../../shared/startup.mjs";
import { orbitalStartupStates } from "../../shared/orbitalStartup.mjs";
import type { OrbitalScene } from "./orbital/scene.js";
import land from "./orbital/assets/land.bin?url";
import network from "./orbital/assets/network.json?url";
import districts from "./orbital/assets/districts.bin?url";
import "./orbital/orbital.css";

/** Presentation only. TerminalGate owns readiness; renderer failure cannot open the app. */
export function OrbitalVisual({ checks, onUnavailable }: { checks: StartupCheck[]; onUnavailable: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<OrbitalScene | null>(null);
  const latest = useRef(checks);
  latest.current = checks;
  useEffect(() => {
    let active = true;
    let current: OrbitalScene | null = null;
    const sync = () => {
      if (!current) return;
      for (const state of orbitalStartupStates(latest.current))
        current.onBridge({ type: "tradesimple:service", ...state });
    };
    import("./orbital/scene.js")
      .then(({ OrbitalScene }) => {
        if (!active || !host.current) return;
        current = new OrbitalScene({
          assets: { land, network, districts },
          source: "live",
          onState: ({ glFail }) => {
            if (active && glFail) onUnavailable();
          },
        });
        scene.current = current;
        current.mount(host.current);
        sync();
      })
      .catch(() => {
        if (active) onUnavailable();
      });
    // Graphics are optional. A stalled asset import falls back without changing feed readiness.
    const timer = window.setTimeout(() => {
      if (active && !scene.current) onUnavailable();
    }, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
      current?.dispose();
      scene.current = null;
    };
  }, [onUnavailable]);
  useEffect(() => {
    for (const state of orbitalStartupStates(checks))
      scene.current?.onBridge({ type: "tradesimple:service", ...state });
  }, [checks]);
  return <div ref={host} className="loading-orbital-visual" aria-label="Interactive orbital feed visualization" />;
}
