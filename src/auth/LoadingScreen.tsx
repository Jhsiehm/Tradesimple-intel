import { Component, lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import type { StartupCheck } from "../../shared/startup.mjs";
import mark from "../assets/tradesimple-mark.svg";
import "./loading.css";
const OrbitalVisual = lazy(() => import("../boot/OrbitalVisual").then((module) => ({ default: module.OrbitalVisual })));
class VisualBoundary extends Component<{ children: ReactNode; onUnavailable: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onUnavailable();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
export function LoadingScreen({
  phase = "Preparing your workspace",
  checks = [],
  busy = true,
  onRetry,
  error = "",
}: {
  phase?: string;
  checks?: StartupCheck[];
  busy?: boolean;
  onRetry?: () => void;
  error?: string;
}) {
  const [graphicsFailed, setGraphicsFailed] = useState(false);
  const unavailable = useCallback(() => setGraphicsFailed(true), []);
  const done = checks.filter((check) => check.status === "ready").length;
  const percent = checks.length ? Math.round((done / checks.length) * 100) : undefined;
  const failures = checks.filter((check) => check.status === "error" || check.status === "pending");
  return (
    <main
      className={`terminal-loading${graphicsFailed ? " has-graphics-fallback" : ""}`}
      aria-labelledby="terminal-loading-title"
    >
      {!graphicsFailed && (
        <VisualBoundary onUnavailable={unavailable}>
          <Suspense fallback={null}>
            <OrbitalVisual checks={checks} onUnavailable={unavailable} />
          </Suspense>
        </VisualBoundary>
      )}
      <div className="loading-brand">
        <img src={mark} alt="" />
        TradeSimple <span>Intel</span>
      </div>
      <div className="loading-layout">
        <section className="loading-content">
          <h1 id="terminal-loading-title">Bringing your terminal online.</h1>
          <p className="loading-phase" role="status">
            {phase}
          </p>
          <div className="loading-progress-line">
            <progress
              aria-label="Terminal feeds ready"
              max={checks.length || 1}
              value={checks.length ? done : undefined}
            />
            <span>{percent === undefined ? "Connecting" : percent + "%"}</span>
          </div>
          {checks.length > 0 && (
            <details className="loading-feed-details" open={graphicsFailed || failures.length > 0 || undefined}>
              <summary>
                Feed readiness · {done} of {checks.length} ready
              </summary>
              <ul className="loading-checks" aria-label="Terminal readiness">
                {checks.map((check) => (
                  <li key={check.id} data-status={check.status}>
                    <span>{check.name}</span>
                    <span className="loading-check-status">
                      {check.status === "ready"
                        ? "Ready"
                        : check.status === "loading"
                          ? "Connecting"
                          : check.status === "waiting"
                            ? "Queued"
                            : check.status === "pending"
                              ? "Preparing"
                              : "Unavailable"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(error || failures.length > 0) && (
            <div className="loading-problems">
              <p role="alert">
                {error || "Some feeds need attention. The terminal will open automatically when every check is ready."}
              </p>
              {failures.map((check) => (
                <details key={check.id}>
                  <summary>{check.name}</summary>
                  <p>{check.message}</p>
                </details>
              ))}
            </div>
          )}
          {!busy && (error || failures.length > 0) && (
            <div className="loading-actions">
              {onRetry && (
                <button type="button" onClick={onRetry}>
                  Retry unavailable feeds
                </button>
              )}
            </div>
          )}
          <p className="loading-reference-note">
            Reference relationships · animated connections are visual context, not live events.
          </p>
          <p className="loading-note">
            {graphicsFailed
              ? "Graphics unavailable. Feed checks continue. "
              : "Drag to explore · scroll to zoom. Satellite states follow actual startup checks. "}
            Preparing the starting feeds for every tab. Individual records and historical research load when requested.
          </p>
        </section>
      </div>
    </main>
  );
}
