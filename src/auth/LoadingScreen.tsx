import type { StartupCheck } from "../../shared/startup.mjs";
import mark from "../assets/tradesimple-mark.svg";
import "./loading.css";
const dots = Array.from({ length: 320 }, (_, i) => {
  const z = 1 - (2 * (i + 0.5)) / 320,
    theta = i * 2.39996323,
    r = Math.sqrt(1 - z * z);
  return { x: 160 + 124 * r * Math.cos(theta), y: 160 + 124 * z, opacity: 0.13 + (0.55 * (Math.sin(theta) + 1)) / 2 };
});
function Satellite({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="m11 14 7-7 7 7-7 7zM7 16l-5 5 5 5 5-5m9-9 5-5-5-5-5 5M8 24l-3 3m16-7 3 3m-6 0a7 7 0 0 1-7 7m7-10a10 10 0 0 1-10 10"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  );
}
export function LoadingScreen({
  phase = "Preparing your workspace",
  checks = [],
  busy = true,
  onRetry,
  onContinue,
  error = "",
}: {
  phase?: string;
  checks?: StartupCheck[];
  busy?: boolean;
  onRetry?: () => void;
  onContinue?: () => void;
  error?: string;
}) {
  const done = checks.filter((check) => check.status === "ready").length;
  const percent = checks.length ? Math.round((done / checks.length) * 100) : undefined;
  const failures = checks.filter((check) => check.status === "error" || check.status === "pending");
  return (
    <main className="terminal-loading" aria-labelledby="terminal-loading-title">
      <a className="loading-brand" href="/sign-in">
        <img src={mark} alt="" />
        TradeSimple <span>Intel</span>
      </a>
      <div className="loading-layout">
        <div className="loading-orbit" aria-hidden="true">
          <svg viewBox="0 0 320 320" className="loading-globe">
            <circle cx="160" cy="160" r="124" stroke="currentColor" strokeOpacity=".14" fill="none" />
            {dots.map((dot, i) => (
              <circle key={i} cx={dot.x} cy={dot.y} r="1" fill="currentColor" opacity={dot.opacity} />
            ))}
            <ellipse
              cx="160"
              cy="160"
              rx="154"
              ry="46"
              transform="rotate(-28 160 160)"
              stroke="currentColor"
              strokeOpacity=".25"
              strokeDasharray="2 5"
              fill="none"
            />
          </svg>
          <div className={busy ? "loading-satellite is-moving" : "loading-satellite"}>
            <Satellite />
          </div>
        </div>
        <section className="loading-content">
          <p className="loading-eyebrow">
            <Satellite /> Establishing connections
          </p>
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
            <ul className="loading-checks" aria-label="Terminal readiness">
              {checks.map((check) => (
                <li key={check.id} data-status={check.status}>
                  <Satellite />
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
              {onContinue && (
                <button type="button" className="loading-secondary" onClick={onContinue}>
                  Open with unavailable feeds
                </button>
              )}
            </div>
          )}
          <p className="loading-note">
            Preparing the starting feeds for every tab. Individual records and historical research load when requested.
          </p>
        </section>
      </div>
    </main>
  );
}
