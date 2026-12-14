import { lazy, Suspense, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./client";
import { hydrateTerminalStorage, installTerminalFetch, terminalToken } from "./terminalSession";
import { prepareAccountStart } from "./preferences";
import { SignIn } from "./SignIn";
import { LoadingScreen } from "./LoadingScreen";
import { useTerminalStartup } from "./useTerminalStartup";
const Terminal = lazy(() => import("../App").then((m) => ({ default: m.App })));
installTerminalFetch();
export function TerminalGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(location.hash.includes("type=recovery"));
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        terminalToken(data.session?.access_token || "");
        setSession(data.session);
        setReady(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      terminalToken(next?.access_token || "");
      setSession(next);
      setReady(true);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  if (!ready) return <LoadingScreen phase="Verifying your session" />;
  if (!session || recovery) return <SignIn recovery={recovery} />;
  return <AccountTerminal key={session.user.id} userId={session.user.id} />;
}
function AccountTerminal({ userId }: { userId: string }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [continueWithGaps, setContinueWithGaps] = useState(false);
  const startup = useTerminalStartup(ready);
  useEffect(() => {
    let active = true;
    let release: (() => void) | undefined;
    hydrateTerminalStorage(userId)
      .then((stop) => {
        if (active) {
          release = stop;
          prepareAccountStart();
          setReady(true);
        } else stop();
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    const listener = (event: Event) => setSyncError((event as CustomEvent<string>).detail);
    window.addEventListener("intel:cloud-save", listener);
    return () => {
      active = false;
      release?.();
      window.removeEventListener("intel:cloud-save", listener);
    };
  }, [userId]);
  if (error)
    return (
      <LoadingScreen phase="Workspace needs attention" busy={false} error={error} onRetry={() => location.reload()} />
    );
  if (!ready) return <LoadingScreen phase="Restoring your saved research and account settings" />;
  if (!startup.ready && !continueWithGaps)
    return (
      <LoadingScreen
        phase={
          startup.busy
            ? startup.checks.find((row) => row.status === "loading")?.name || "Preparing all terminal tabs"
            : "Waiting for unavailable feeds"
        }
        checks={startup.checks}
        busy={startup.busy}
        onRetry={startup.retry}
        onContinue={() => setContinueWithGaps(true)}
      />
    );
  return (
    <>
      <Suspense fallback={<LoadingScreen phase="Opening the prepared terminal" />}>
        <Terminal />
      </Suspense>
      {syncError && (
        <div
          role="alert"
          style={{
            position: "fixed",
            bottom: 12,
            left: 12,
            right: 12,
            zIndex: 9999,
            padding: 12,
            background: "#301a1a",
            color: "#fff",
          }}
        >
          Account sync needs attention: {syncError} Retrying automatically.
        </div>
      )}
    </>
  );
}
