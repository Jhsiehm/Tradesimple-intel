import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./client";
import { SignIn } from "./SignIn";
import "./workspace.css";

type Message = { role: "user" | "assistant"; content: string };
type RecordRow = {
  id: string;
  kind: "conversation" | "watchlist" | "note";
  title: string;
  body: { messages?: Message[]; text?: string };
  updated_at: string;
};
export function CloudApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(location.hash.includes("type=recovery"));
  const [authError, setAuthError] = useState("");
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (active) {
        setSession(data.session);
        setReady(true);
        if (error) setAuthError(error.message);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      setReady(true);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  if (!ready)
    return (
      <div className="cloud-loading" role="status">
        Opening your workspace…
      </div>
    );
  if (authError)
    return (
      <div className="cloud-loading" role="alert">
        {authError}
        <button onClick={() => location.reload()}>Try again</button>
      </div>
    );
  if (!session || recovery) return <SignIn recovery={recovery} />;
  return <Workspace key={session.user.id} session={session} />;
}
function Workspace({ session }: { session: Session }) {
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [selected, setSelected] = useState<RecordRow | null>(null);
  const [kind, setKind] = useState<RecordRow["kind"]>("conversation");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    let active = true;
    supabase
      .from("account_records")
      .select("*")
      .in("kind", ["conversation", "watchlist", "note"])
      .order("updated_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError(error.message);
        else setRecords(data || []);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty || busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, busy]);
  const canLeave = () => !dirty || confirm("Discard your unsaved changes?");
  function open(record: RecordRow | null, nextKind = kind) {
    if (busy || !canLeave()) return;
    setSelected(record);
    setKind(record?.kind || nextKind);
    setTitle(record?.title || "");
    setText(record?.body.text || "");
    setMessages(record?.body.messages || []);
    setError("");
    setNotice("");
    setDirty(false);
  }
  async function persist(body: RecordRow["body"], recordTitle: string) {
    const payload = { user_id: session.user.id, kind, title: recordTitle.slice(0, 200), body };
    const query = selected
      ? supabase.from("account_records").update(payload).eq("id", selected.id)
      : supabase.from("account_records").insert(payload);
    const { data, error } = await query.select().single();
    if (error) throw error;
    setSelected(data);
    setRecords((current) => [data, ...current.filter((r) => r.id !== data.id)]);
    setDirty(false);
    setNotice("Saved to your account.");
    return data as RecordRow;
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await persist(
        kind === "conversation" ? { messages } : { text },
        title.trim() || (kind === "watchlist" ? "My watchlist" : "Research note"),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Your changes are still here.");
    } finally {
      setBusy(false);
    }
  }
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    const next: Message[] = [...messages, { role: "user", content: text.trim() }];
    setBusy(true);
    setError("");
    setNotice("");
    setMessages(next);
    setText("");
    setDirty(true);
    try {
      // Save the question before spending on a response.
      const questionRecord = await persist({ messages: next }, title.trim() || next[0].content.slice(0, 80));
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Your session expired. Sign in again.");
      const response = await fetch("/api/cloud/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ messages: next.slice(-12) }),
        signal: AbortSignal.timeout(55000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The research assistant is unavailable.");
      const completed: Message[] = [...next, { role: "assistant", content: result.answer }];
      setMessages(completed);
      setDirty(true);
      const { data: saved, error: saveError } = await supabase
        .from("account_records")
        .update({ body: { messages: completed } })
        .eq("id", questionRecord.id)
        .select()
        .single();
      if (saveError) throw saveError;
      setSelected(saved);
      setRecords((current) => [saved, ...current.filter((r) => r.id !== saved.id)]);
      setDirty(false);
      setNotice("Conversation saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The request failed. You can save the conversation and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!selected || !confirm(`Delete “${selected.title}”?`)) return;
    setBusy(true);
    setError("");
    const { error } = await supabase.from("account_records").delete().eq("id", selected.id);
    if (error) setError(error.message);
    else {
      setRecords((current) => current.filter((r) => r.id !== selected.id));
      setSelected(null);
      setTitle("");
      setText("");
      setMessages([]);
      setDirty(false);
    }
    setBusy(false);
  }
  async function signOut() {
    if (busy || !canLeave()) return;
    const { error } = await supabase.auth.signOut();
    if (error) setError(error.message);
  }
  return (
    <main className="cloud-workspace">
      <header>
        <a href="/">
          TradeSimple <span>Intel</span>
        </a>
        <span className="cloud-account">{session.user.email}</span>
        <button onClick={signOut} disabled={busy}>
          Sign out
        </button>
      </header>
      <aside>
        <h2>Your workspace</h2>
        <div className="cloud-new">
          {(["conversation", "watchlist", "note"] as const).map((k) => (
            <button key={k} disabled={busy} onClick={() => open(null, k)}>
              New {k}
            </button>
          ))}
        </div>
        <nav aria-label="Saved work">
          {loading ? (
            <p role="status">Loading saved work…</p>
          ) : records.length === 0 ? (
            <p>Your saved work will appear here.</p>
          ) : (
            records.map((r) => (
              <button
                key={r.id}
                aria-current={selected?.id === r.id ? "page" : undefined}
                onClick={() => open(r)}
                disabled={busy}
              >
                <span>{r.title}</span>
                <small>{r.kind}</small>
              </button>
            ))
          )}
        </nav>
      </aside>
      <section className="cloud-main">
        <p className="cloud-release">
          Cloud workspace preview · The full research terminal is still available locally. Live feeds and backtests are
          not connected here yet.
        </p>
        <div className="cloud-editor">
          <h1>
            {kind === "conversation"
              ? "Start with a question."
              : kind === "watchlist"
                ? "Keep companies in view."
                : "Keep your thinking together."}
          </h1>
          <p className="cloud-description">
            {kind === "conversation"
              ? "Explore ideas with AI. This preview uses model knowledge, without live market data or source lookups."
              : kind === "watchlist"
                ? "Save tickers and what you want to follow. Live alerts are not enabled in this preview."
                : "Save a hypothesis, source links, or a research outline to your private account."}
          </p>
          <label className="cloud-title">
            Title
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              maxLength={200}
              placeholder={kind === "conversation" ? "Optional conversation title" : "Give this a name"}
              disabled={busy}
            />
          </label>
          {kind === "conversation" && (
            <div className="cloud-messages" aria-live="polite">
              {messages.map((m, i) => (
                <article key={i} className={m.role}>
                  <strong>{m.role === "user" ? "You" : "Research assistant"}</strong>
                  <p>{m.content}</p>
                </article>
              ))}
              {busy && <p role="status">Working…</p>}
            </div>
          )}
          <form onSubmit={kind === "conversation" ? ask : save}>
            <label>
              {kind === "conversation"
                ? "Your question"
                : kind === "watchlist"
                  ? "Tickers and research notes"
                  : "Your note"}
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setDirty(true);
                }}
                required={kind !== "conversation" || !messages.length}
                maxLength={kind === "conversation" ? 6000 : 50000}
                rows={kind === "conversation" ? 3 : 12}
                disabled={busy}
                placeholder={
                  kind === "watchlist" ? "NVDA — follow semiconductor policy\nLMT — track federal contracts" : undefined
                }
              />
            </label>
            <div className="cloud-actions">
              <button className="cloud-primary" disabled={busy || (kind === "conversation" && !text.trim())}>
                {kind === "conversation" ? "Ask research assistant" : "Save to my account"}
              </button>
              {kind === "conversation" && messages.length > 0 && (
                <button type="button" disabled={busy} onClick={save}>
                  Save conversation
                </button>
              )}
              {selected && (
                <button type="button" disabled={busy} onClick={remove}>
                  Delete
                </button>
              )}
            </div>
          </form>
          {error && (
            <p className="account-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="account-message" role="status">
              {notice}
            </p>
          )}
          <p className="cloud-footnote">
            {kind === "conversation"
              ? "20 AI requests per account per UTC day. Prompts are sent to OpenRouter. AI can make mistakes; verify conclusions."
              : "Only your signed-in account can read or change this saved work."}
          </p>
        </div>
      </section>
    </main>
  );
}
