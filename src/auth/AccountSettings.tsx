import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./client";
import { AccountIcon } from "./AccountIcons";
import { api } from "../lib/api";
import { readPreferences, savePreferences } from "./preferences";
import type { AccountPreferences } from "../../shared/accountPreferences.mjs";
import "./settings.css";
const sections = [
  ["profile", "Your profile", "profile"],
  ["workspace", "Workspace", "workspace"],
  ["accessibility", "Accessibility", "accessibility"],
  ["feeds", "Feeds & connections", "signal"],
  ["security", "Sign-in & security", "security"],
] as const;
type Section = (typeof sections)[number][0];
export function AccountSettings() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [section, setSection] = useState<Section>("profile");
  const [name, setName] = useState("");
  const [preferences, setPreferences] = useState<AccountPreferences>(readPreferences);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [xConnection, setXConnection] = useState<{ configured: boolean; connected: boolean; username: string } | null>(
    null,
  );
  async function loadXStatus() {
    try {
      setXConnection(await api("/api/connections/x"));
    } catch {
      setXConnection(null);
    }
  }
  useEffect(() => {
    const result = new URLSearchParams(location.search).get("x_connection");
    if (!result) return;
    setSection("feeds");
    dialog.current?.showModal();
    if (result === "connected") setMessage("X connected. Your following timeline is available in News.");
    else setError("X could not connect. Please try again.");
    void loadXStatus();
    const url = new URL(location.href);
    url.searchParams.delete("x_connection");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);
  async function connectX() {
    if (dirty && !confirm("Continue to X and discard your unsaved settings?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await api<{ url: string }>("/api/connections/x/start", { method: "POST" });
      const destination = new URL(response.url);
      if (destination.origin !== "https://x.com" || destination.pathname !== "/i/oauth2/authorize")
        throw Error("The X authorization address is invalid.");
      location.assign(destination.href);
    } catch (error) {
      setError(error instanceof Error ? error.message : "X could not connect.");
      setBusy(false);
    }
  }
  async function disconnectX() {
    setBusy(true);
    setError("");
    try {
      await api("/api/connections/x/disconnect", { method: "DELETE" });
      await loadXStatus();
      window.dispatchEvent(new Event("intel:x-connection"));
      setMessage("X disconnected. Your saved TradeSimple research is still available.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "X could not disconnect.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setName(data.user?.user_metadata?.display_name || "");
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
    return () => subscription.unsubscribe();
  }, []);
  function open() {
    void loadXStatus();
    setPreferences(readPreferences());
    setName(user?.user_metadata?.display_name || "");
    setError("");
    setMessage("");
    setDirty(false);
    dialog.current?.showModal();
  }
  function close() {
    if (busy) return;
    if (dirty && !confirm("Discard your unsaved settings?")) return;
    dialog.current?.close();
    trigger.current?.focus();
  }
  function update<K extends keyof AccountPreferences>(key: K, value: AccountPreferences[K]) {
    setPreferences((p) => ({ ...p, [key]: value }));
    setDirty(true);
    setMessage("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const trimmed = name.trim();
      if (trimmed.length > 80) throw Error("Use a display name with 80 characters or fewer.");
      if (trimmed !== (user?.user_metadata?.display_name || "")) {
        const { data, error } = await supabase.auth.updateUser({ data: { display_name: trimmed } });
        if (error) throw error;
        setUser(data.user);
      }
      savePreferences(preferences);
      setDirty(false);
      setMessage("Settings saved. Workspace preferences sync to your account.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Settings could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function resetPassword() {
    if (!user?.email) return;
    setBusy(true);
    setError("");
    setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: `${location.origin}/sign-in`,
    });
    if (error) setError(error.message);
    else setMessage("Password reset link sent. Check your inbox.");
    setBusy(false);
  }
  async function signOut() {
    if (dirty && !confirm("Sign out and discard your unsaved settings?")) return;
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setError(error.message);
      setBusy(false);
    } else location.assign("/sign-in");
  }
  const displayName = user?.user_metadata?.display_name || "Your account";
  return (
    <>
      <button
        ref={trigger}
        className="account-settings-trigger"
        onClick={open}
        aria-label={`Account settings for ${displayName}`}
        aria-haspopup="dialog"
        title="Account settings"
      >
        <AccountIcon name={preferences.emblem} />
        <span className="account-trigger-name">{user?.user_metadata?.display_name || "Account"}</span>
      </button>
      <dialog
        ref={dialog}
        className="account-settings"
        aria-labelledby="account-settings-title"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="settings-header">
          <div>
            <h2 id="account-settings-title">Make it yours.</h2>
            <p>Your account. Your way of researching.</p>
          </div>
          <button
            className="settings-icon-button"
            type="button"
            onClick={close}
            aria-label="Close account settings"
            disabled={busy}
          >
            <AccountIcon name="close" />
          </button>
        </div>
        <div className="settings-layout">
          <nav aria-label="Account settings sections">
            {sections.map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                aria-current={section === key ? "page" : undefined}
                onClick={() => {
                  setSection(key);
                  setError("");
                  setMessage("");
                }}
              >
                <AccountIcon name={icon} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <form onSubmit={save} className="settings-content">
            {section === "profile" && (
              <section aria-labelledby="profile-heading">
                <h3 id="profile-heading">Your profile</h3>
                <p>A familiar name and a small mark of your own.</p>
                <label htmlFor="account-display-name">
                  Display name
                  <input
                    id="account-display-name"
                    autoComplete="nickname"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setDirty(true);
                    }}
                    maxLength={80}
                    placeholder="What should we call you?"
                    disabled={busy}
                  />
                </label>
                <p className="settings-help">Used in your account menu. Your research remains private.</p>
                <fieldset>
                  <legend>Account emblem</legend>
                  <div className="settings-emblems">
                    {(["compass", "globe", "signal"] as const).map((emblem) => (
                      <label key={emblem}>
                        <input
                          type="radio"
                          name="account-emblem"
                          value={emblem}
                          checked={preferences.emblem === emblem}
                          onChange={() => update("emblem", emblem)}
                        />
                        <AccountIcon name={emblem} size={28} />
                        <span>{emblem === "compass" ? "Compass" : emblem === "globe" ? "Globe" : "Signal"}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </section>
            )}
            {section === "workspace" && (
              <section aria-labelledby="workspace-heading">
                <h3 id="workspace-heading">Your starting point</h3>
                <p>Set the rhythm of your workspace.</p>
                <label htmlFor="account-start">
                  Open on sign-in
                  <select
                    id="account-start"
                    value={preferences.start}
                    onChange={(e) => update("start", e.target.value as AccountPreferences["start"])}
                  >
                    <option value="research">Research</option>
                    <option value="week">Today</option>
                    <option value="markets">Markets</option>
                    <option value="congress">Congress</option>
                  </select>
                </label>
                <p className="settings-help">Applies the next time you open the terminal without a direct link.</p>
                <label htmlFor="account-density">
                  Information density
                  <select
                    id="account-density"
                    value={preferences.density}
                    onChange={(e) => update("density", e.target.value as AccountPreferences["density"])}
                  >
                    <option value="compact">Compact — more information in view</option>
                    <option value="comfortable">Comfortable — more room between rows</option>
                  </select>
                </label>
                <fieldset>
                  <legend>Workspace accent</legend>
                  <div className="settings-accents">
                    {(["brass", "teal", "blue"] as const).map((accent) => (
                      <label key={accent}>
                        <input
                          type="radio"
                          name="account-accent"
                          checked={preferences.accent === accent}
                          onChange={() => update("accent", accent)}
                        />
                        <span className={`settings-swatch swatch-${accent}`} aria-hidden="true" />
                        <span>{accent[0].toUpperCase() + accent.slice(1)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </section>
            )}
            {section === "accessibility" && (
              <section aria-labelledby="accessibility-heading">
                <h3 id="accessibility-heading">A clearer view</h3>
                <p>Adjust reading comfort and motion. Keyboard focus remains visible throughout the terminal.</p>
                <label htmlFor="account-text">
                  Reading size
                  <select
                    id="account-text"
                    value={preferences.text}
                    onChange={(e) => update("text", e.target.value as AccountPreferences["text"])}
                  >
                    <option value="standard">Standard</option>
                    <option value="large">Large · 112%</option>
                    <option value="larger">Larger · 125%</option>
                  </select>
                </label>
                <p className="settings-help">
                  Adjusts interface text that uses the shared type scale. Browser zoom can enlarge the entire page.
                </p>
                <label htmlFor="account-motion">
                  Motion
                  <select
                    id="account-motion"
                    value={preferences.motion}
                    onChange={(e) => update("motion", e.target.value as AccountPreferences["motion"])}
                  >
                    <option value="system">Follow device preference</option>
                    <option value="reduce">Reduce animations</option>
                  </select>
                </label>
                <label htmlFor="account-contrast">
                  Contrast
                  <select
                    id="account-contrast"
                    value={preferences.contrast}
                    onChange={(e) => update("contrast", e.target.value as AccountPreferences["contrast"])}
                  >
                    <option value="standard">Standard terminal palette</option>
                    <option value="high">Stronger text and control boundaries</option>
                  </select>
                </label>
                <div className="settings-shortcuts">
                  <h4>Keyboard shortcuts</h4>
                  <dl>
                    <div>
                      <dt>Find a destination</dt>
                      <dd>
                        <kbd>Ctrl / ⌘</kbd> + <kbd>K</kbd>
                      </dd>
                    </div>
                    <div>
                      <dt>Close a panel</dt>
                      <dd>
                        <kbd>Esc</kbd>
                      </dd>
                    </div>
                    <div>
                      <dt>Move between controls</dt>
                      <dd>
                        <kbd>Tab</kbd>
                      </dd>
                    </div>
                  </dl>
                </div>
              </section>
            )}
            {section === "feeds" && (
              <section aria-labelledby="feeds-heading">
                <h3 id="feeds-heading">Your view of the news</h3>
                <p>Shape the stories shown in your News board.</p>
                <label htmlFor="account-feed-focus">
                  Default news focus
                  <select
                    id="account-feed-focus"
                    value={preferences.feedFocus}
                    onChange={(e) => update("feedFocus", e.target.value as AccountPreferences["feedFocus"])}
                  >
                    <option value="all">All available stories</option>
                    <option value="world">World news</option>
                    <option value="markets">Market news</option>
                  </select>
                </label>
                <p className="settings-help">
                  Used when News is set to All. You can still choose another desk in the terminal.
                </p>
                <label htmlFor="account-mute">
                  Muted words or phrases
                  <textarea
                    id="account-mute"
                    rows={3}
                    maxLength={500}
                    value={preferences.muteWords}
                    onChange={(e) => update("muteWords", e.target.value)}
                    placeholder="Separate words or phrases with commas"
                    aria-describedby="account-mute-help"
                  />
                </label>
                <p id="account-mute-help" className="settings-help">
                  Hide matching headlines, source names, and summaries. Up to 20 phrases. Filters apply only to your
                  News view.
                </p>
                <div className="settings-connection">
                  <h4>X / Twitter</h4>
                  <p>
                    {xConnection?.connected
                      ? "Connected as @" + xConnection.username + ". Your following timeline appears in News."
                      : xConnection?.configured
                        ? "Connect your X account to read your chronological following timeline in News."
                        : "X connections are currently unavailable. Your public social-news sources remain available."}
                  </p>
                  <p>
                    Read-only access. TradeSimple cannot publish posts. Your timeline is cached privately for three
                    minutes, with up to 20 refreshes per UTC day. X API charges use TradeSimple’s developer credits.
                  </p>
                  <button
                    type="button"
                    disabled={busy || !xConnection?.configured}
                    onClick={xConnection?.connected ? disconnectX : connectX}
                  >
                    {busy ? "Working…" : xConnection?.connected ? "Disconnect X" : "Connect X account"}
                  </button>
                </div>
              </section>
            )}
            {section === "security" && (
              <section aria-labelledby="security-heading">
                <h3 id="security-heading">Sign-in & security</h3>
                <p>Your saved work belongs to this account.</p>
                <dl className="settings-account-details">
                  <div>
                    <dt>Email address</dt>
                    <dd>{user?.email || "Loading account…"}</dd>
                  </div>
                  <div>
                    <dt>Email verification</dt>
                    <dd>{user?.email_confirmed_at ? "Verified" : "Not yet verified"}</dd>
                  </div>
                </dl>
                <div className="settings-security-action">
                  <div>
                    <h4>Password</h4>
                    <p>Receive a secure link to choose a new password.</p>
                  </div>
                  <button type="button" onClick={resetPassword} disabled={busy || !user?.email}>
                    Send reset link
                  </button>
                </div>
                <div className="settings-security-action">
                  <div>
                    <h4>Sign out</h4>
                    <p>End this browser’s session.</p>
                  </div>
                  <button type="button" onClick={signOut} disabled={busy}>
                    <AccountIcon name="exit" size={16} /> Sign out
                  </button>
                </div>
              </section>
            )}
            <div className="settings-feedback" aria-live="polite">
              {error && (
                <p role="alert" className="settings-error">
                  {error}
                </p>
              )}
              {message && <p role="status">{message}</p>}
            </div>
            <footer className="settings-footer">
              <span>{dirty ? "Unsaved changes" : "Saved to your account"}</span>
              <button className="settings-save" type="submit" disabled={busy || !dirty}>
                {busy ? "Saving…" : "Save settings"}
              </button>
            </footer>
          </form>
        </div>
      </dialog>
    </>
  );
}
