import { terminalStartupReady } from "../../shared/orbitalStartup.mjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { STARTUP_GROUPS, type StartupCheck, type StartupStatus, type StartupFeed } from "../../shared/startup.mjs";
import { api } from "../lib/api";
import { preloadTerminalModules } from "./preload";
const initial = (): StartupCheck[] => [
  { id: "interface", name: "Terminal interfaces", status: "waiting" },
  ...STARTUP_GROUPS.map((group) => ({ id: group.id, name: group.name, status: "waiting" as StartupStatus })),
  { id: "ships", name: "Navigation · worldwide AIS", status: "waiting" },
  { id: "personal-x", name: "Your social connection", status: "waiting" },
];
export function useTerminalStartup(enabled: boolean) {
  const [checks, setChecks] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const checksRef = useRef(checks);
  checksRef.current = checks;
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const update = (id: string, status: StartupStatus, message?: string, feeds?: StartupFeed[]) => {
      if (active) setChecks((rows) => rows.map((row) => (row.id === id ? { ...row, status, message, feeds } : row)));
    };
    const run = async () => {
      setBusy(true);
      const pending = checksRef.current.filter((row) => row.status !== "ready");
      for (const row of pending) {
        if (!active) break;
        update(row.id, "loading", "Connecting…");
        try {
          if (row.id === "interface") await preloadTerminalModules();
          else if (row.id === "ships") {
            const response = await api<{ ok: boolean; error?: string }>("/api/strait/ais?theater=world");
            if (!response.ok) throw Error(response.error || "AIS provider is unavailable.");
          } else if (row.id === "personal-x") {
            const connection = await api<{ connected: boolean }>("/api/connections/x");
            if (connection.connected) await api("/api/connections/x/feed");
          } else {
            const result = await api<{
              ready: boolean;
              checks: StartupFeed[];
            }>("/api/startup?group=" + encodeURIComponent(row.id));
            const failures = result.checks.filter((check) => check.status !== "ready");
            if (!result.ready) {
              update(
                row.id,
                failures.some((check) => check.status === "error") ? "error" : "pending",
                failures
                  .map((check) => (check.source || check.id.replaceAll(".", " · ")) + ": " + check.message)
                  .join(" · ")
                  .slice(0, 700),
                result.checks,
              );
              continue;
            }
            update(row.id, "ready", "Ready", result.checks);
            continue;
          }
          update(row.id, "ready", "Ready");
        } catch (error) {
          update(row.id, "error", error instanceof Error ? error.message : "Could not connect.");
        }
      }
      if (active) setBusy(false);
    };
    void run();
    return () => {
      active = false;
    };
  }, [enabled, attempt]);
  useEffect(() => {
    if (!enabled || busy || !checks.some((row) => row.status === "pending")) return;
    const timer = setTimeout(retry, 10000);
    return () => clearTimeout(timer);
  }, [enabled, busy, checks, retry]);
  return { checks, busy, retry, ready: terminalStartupReady(enabled, checks) };
}
