import { useState, type FormEvent } from "react";
import { supabase } from "./client";
import globe from "./globe.html?raw";
import { readPreferences } from "./preferences";
import mark from "../assets/tradesimple-mark.svg";
import "./auth.css";

type Mode = "login" | "signup" | "reset";
export function SignIn({ recovery = false }: { recovery?: boolean }) {
  const [globeDocument] = useState(() =>
    globe.replace("/*ACCOUNT_MOTION*/false", String(readPreferences().motion === "reduce")),
  );
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const redirectTo = `${location.origin}/sign-in`;
      if (recovery) {
        const result = await supabase.auth.updateUser({ password });
        if (result.error) throw result.error;
        location.replace("/");
      } else if (mode === "reset") {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        if (result.error) throw result.error;
        setMessage("If an account matches this email, a password reset link is on its way.");
      } else if (mode === "signup") {
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (result.error) throw result.error;
        setMessage("Check your email to confirm your account before signing in.");
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function change(next: Mode) {
    setMode(next);
    setMessage("");
    setError("");
    setPassword("");
  }
  return (
    <main className="account-entry">
      <section className="account-form-side" aria-label="Your TradeSimple account">
        <a className="account-brand" href="/sign-in">
          <img src={mark} alt="" />
          <span>
            TradeSimple <span>Intel</span>
          </span>
        </a>
        <div className="account-form-wrap">
          <h1>
            {recovery
              ? "Choose a new password."
              : mode === "signup"
                ? "Your next discovery."
                : mode === "reset"
                  ? "Get back to your research."
                  : "Welcome back."}
          </h1>
          <p className="account-intro">
            {recovery
              ? "Use a unique password with at least 12 characters."
              : mode === "signup"
                ? "Create your account to keep conversations, watchlists, and notes together."
                : mode === "reset"
                  ? "We’ll send a link to reset your password."
                  : "Your research, connected."}
          </p>
          <form onSubmit={submit}>
            {!recovery && (
              <label>
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </label>
            )}
            {(recovery || mode !== "reset") && (
              <label>
                Password
                <span className="account-password">
                  <input
                    type={show ? "text" : "password"}
                    autoComplete={recovery || mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={recovery || mode === "signup" ? 12 : 1}
                    maxLength={256}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby={mode === "signup" ? "password-hint" : undefined}
                  />
                  <button
                    type="button"
                    aria-label={show ? "Hide password" : "Show password"}
                    onClick={() => setShow(!show)}
                  >
                    {show ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            )}
            {mode === "signup" && (
              <p className="account-hint" id="password-hint">
                Use at least 12 characters.
              </p>
            )}
            {!recovery && mode === "login" && (
              <button className="account-text-button account-forgot" type="button" onClick={() => change("reset")}>
                Forgot password?
              </button>
            )}
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="account-message" role="status">
                {message}
              </p>
            )}
            <button className="account-primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : recovery
                  ? "Save new password"
                  : mode === "signup"
                    ? "Create account"
                    : mode === "reset"
                      ? "Send reset link"
                      : "Sign in"}
            </button>
          </form>
          {!recovery && (
            <p className="account-switch">
              {mode === "login" ? "New to TradeSimple? " : "Already have an account? "}
              <button className="account-text-button" onClick={() => change(mode === "login" ? "signup" : "login")}>
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
          )}
        </div>
      </section>
      <section className="account-visual" aria-label="Interactive globe preview">
        <iframe
          title="Interactive research globe"
          srcDoc={globeDocument}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
        />
      </section>
    </main>
  );
}
