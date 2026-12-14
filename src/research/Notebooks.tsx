import { ActivityFeedback } from "./ActivityFeedback";
import { useEffect, useState } from "react";
import { read, write, message, type ExperimentSummary } from "./api";
type Evidence = {
  kind: string;
  id: string;
  title: string;
  runId: string;
  inputHash: string;
  source: string;
  phase: string;
};
type Followup = { text: string; due: string; done: boolean };
type Notebook = {
  id: string;
  revision: number;
  createdAt: string;
  title: string;
  hypothesis: string;
  conclusion: string;
  decision: string;
  status: string;
  tags: string[];
  evidence: Evidence[];
  followups: Followup[];
};
const states = ["draft", "promising", "inconclusive", "rejected", "needs-data"];
const blank = (): Notebook => ({
  id: "",
  revision: 0,
  createdAt: "",
  title: "",
  hypothesis: "",
  conclusion: "",
  decision: "",
  status: "draft",
  tags: [],
  evidence: [],
  followups: [],
});
export function Notebooks() {
  const [recovered] = useState<{ draft: Notebook; tags: string } | null>(() => {
    try {
      const x = JSON.parse(sessionStorage.getItem("tsi:notebook-draft") || "null");
      return x?.draft &&
        typeof x.tags === "string" &&
        Array.isArray(x.draft.evidence) &&
        Array.isArray(x.draft.followups)
        ? x
        : null;
    } catch {
      return null;
    }
  });
  const [items, setItems] = useState<Notebook[]>([]),
    [draft, setDraft] = useState<Notebook>(() => recovered?.draft || blank()),
    [history, setHistory] = useState<Notebook[]>([]);
  const [options, setOptions] = useState<{ kind: string; id: string; title: string }[]>([]),
    [attachment, setAttachment] = useState("");
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [tags, setTags] = useState(recovered?.tags || ""),
    [dirty, setDirty] = useState(!!recovered);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const refresh = async () => {
    const [n, e, p, stress, studies] = await Promise.all([
      read<{ items: Notebook[] }>("notebooks"),
      read<{ items: ExperimentSummary[] }>("experiments"),
      read<{ items: { id: string; title: string }[] }>("convergence"),
      read<{ items: { id: string; title: string; evaluated: boolean }[] }>("stress"),
      read<{ items: { id: string; title: string; evaluated: boolean }[] }>("event-studies"),
    ]);
    setItems(n.items);
    setOptions([
      ...e.items.map((x) => ({ kind: "experiment", id: x.id, title: x.title })),
      ...p.items.map((x) => ({ kind: "convergence", ...x })),
      ...stress.items.filter((x) => x.evaluated).map((x) => ({ kind: "stress", id: x.id, title: x.title })),
      ...studies.items.filter((x) => x.evaluated).map((x) => ({ kind: "event-study", id: x.id, title: x.title })),
    ]);
  };
  useEffect(() => {
    void refresh()
      .catch((e) => setError(message(e)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    try {
      if (dirty) sessionStorage.setItem("tsi:notebook-draft", JSON.stringify({ draft, tags }));
      else sessionStorage.removeItem("tsi:notebook-draft");
    } catch {
      /* Saving to the server remains available if browser storage is full. */
    }
  }, [draft, tags, dirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const change = (patch: Partial<Notebook>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setNotice("");
  };
  const replace = (n: Notebook, revisions: Notebook[] = []) => {
    setDraft(n);
    setTags(n.tags.join(", "));
    setHistory(revisions);
    setDirty(false);
    setError("");
    setNotice("");
    setAttachment("");
  };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const open = (id: string) =>
    act(async () => {
      const out = await read<{ notebook: Notebook; history: Notebook[] }>(`notebooks/${id}`);
      replace(out.notebook, out.history);
    });
  const save = () =>
    act(async () => {
      const out = await write<{ notebook: Notebook }>(draft.id ? `notebooks/${draft.id}` : "notebooks", {
        ...draft,
        baseRevision: draft.revision,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      replace(out.notebook, [out.notebook, ...history]);
      setNotice(`Saved revision ${out.notebook.revision}. Previous revisions remain available.`);
      await refresh();
    });
  const shown = items.filter(
    (n) =>
      (!filter || n.status === filter) &&
      [
        n.title,
        n.hypothesis,
        n.conclusion,
        n.decision,
        ...n.tags,
        ...n.evidence.map((e) => `${e.title} ${e.source}`),
        ...n.followups.map((f) => f.text),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <section className="research-content research-notebooks">
      <h2>Research notebooks</h2>
      <p>
        Connect hypotheses, evidence, conclusions, and next steps. Every save preserves a revision.{" "}
        {import.meta.env.VITE_CLOUD === "1"
          ? "Saved privately to your signed-in account."
          : "This local registry does not provide team identity or permissions."}
      </p>
      <div className="research-mapping">
        <label>
          Search findings
          <input
            aria-label="Search findings"
            value={query}
            placeholder="Ticker, source, hypothesis, conclusion"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Finding status
          <select aria-label="Finding status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All findings</option>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="research-actions">
        <button className="panels-btn" disabled={busy || dirty} onClick={() => replace(blank())}>
          New notebook
        </button>
        {dirty && (
          <button
            className="panels-btn"
            disabled={busy}
            onClick={() => (draft.id ? void open(draft.id) : replace(blank()))}
          >
            Discard unsaved edits
          </button>
        )}
      </div>
      <div className="research-actions">
        {draft.id && (
          <a className="panels-btn" href={`/api/research/notebooks/${draft.id}/export?revision=${draft.revision}`}>
            Export saved revision {draft.revision} and evidence
          </a>
        )}
        {draft.id && dirty && <p>Unsaved edits are excluded from the export.</p>}
      </div>
      <div className="research-list">
        {shown.map((n) => (
          <button className="research-item" key={n.id} disabled={busy || dirty} onClick={() => void open(n.id)}>
            <strong>{n.title}</strong>
            <span>
              {n.status} · revision {n.revision} · {n.followups.filter((f) => !f.done).length} open follow-ups
            </span>
            <span>{n.tags.join(" · ")}</span>
          </button>
        ))}
      </div>
      {!loading && !error && !shown.length && <p>No matching notebooks. Write a hypothesis below to start.</p>}
      {(busy || loading) && (
        <ActivityFeedback className="research-working">
          {loading ? "Loading notebooks and evidence…" : "Updating notebook records…"}
        </ActivityFeedback>
      )}
      {error && (
        <p role="alert" className="bt-note warn">
          {error}
        </p>
      )}
      {notice && <ActivityFeedback>{notice}</ActivityFeedback>}
      <fieldset className="research-form" disabled={busy}>
        <legend>
          {draft.id ? `Edit notebook · revision ${draft.revision}` : "New notebook"}
          {dirty ? " · unsaved" : ""}
        </legend>
        <label>
          Title
          <input value={draft.title} maxLength={200} onChange={(e) => change({ title: e.target.value })} />
        </label>
        <label>
          Hypothesis
          <textarea
            maxLength={4000}
            value={draft.hypothesis}
            onChange={(e) => change({ hypothesis: e.target.value })}
          />
        </label>
        <label>
          Ticker and topic tags (comma separated)
          <input
            value={tags}
            onChange={(e) => {
              setTags(e.target.value);
              setDirty(true);
            }}
          />
        </label>
        <label>
          Conclusion
          <textarea
            maxLength={12000}
            value={draft.conclusion}
            onChange={(e) => change({ conclusion: e.target.value })}
          />
        </label>
        <label>
          Decision rationale / what changed
          <textarea maxLength={4000} value={draft.decision} onChange={(e) => change({ decision: e.target.value })} />
        </label>
        <label>
          Classification
          <select value={draft.status} onChange={(e) => change({ status: e.target.value })}>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <details>
          <summary>Evidence · {draft.evidence.length} attachments</summary>
          <details>
            <summary>How evidence attachments stay frozen</summary>
            <p>
              Attach experiments, Convergence plans, evaluated stress tests or evaluated event studies. New attachments
              pin the current saved run. Existing attachments keep their original run when a plan is evaluated later. To
              cite a newer run, remove the attachment, save, then attach it again.
            </p>
          </details>
          <div className="research-actions">
            <select aria-label="Evidence to attach" value={attachment} onChange={(e) => setAttachment(e.target.value)}>
              <option value="">Choose saved evidence</option>
              {options
                .filter((o) => !draft.evidence.some((e) => e.id === o.id))
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.kind} · {o.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="panels-btn"
              disabled={!attachment || draft.evidence.length >= 30}
              onClick={() => {
                const o = options.find((o) => o.id === attachment);
                if (o)
                  change({
                    evidence: [
                      ...draft.evidence,
                      { ...o, runId: "", inputHash: "", source: "", phase: "Pins on save" },
                    ],
                  });
                setAttachment("");
              }}
            >
              Attach evidence
            </button>
          </div>
          {draft.evidence.map((e) => (
            <div key={e.id}>
              <strong>{e.title}</strong>
              <p>
                {e.phase} · {e.source}
              </p>
              {e.runId && <a href={`/api/research/runs/${e.runId}/export`}>Export exact evidence run</a>}
              <button
                type="button"
                className="panels-btn"
                onClick={() => change({ evidence: draft.evidence.filter((x) => x.id !== e.id) })}
              >
                Remove attachment: {e.title}
              </button>
            </div>
          ))}
        </details>
        <details>
          <summary>Follow-ups · {draft.followups.filter((f) => !f.done).length} open</summary>
          <p>Due dates are tracking fields; they do not schedule notifications.</p>
          {draft.followups.map((f, i) => (
            <div className="research-mapping" key={i}>
              <label>
                Task {i + 1}
                <input
                  maxLength={1000}
                  value={f.text}
                  onChange={(e) =>
                    change({ followups: draft.followups.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })
                  }
                />
              </label>
              <label>
                Due date {i + 1}
                <input
                  type="date"
                  value={f.due}
                  onChange={(e) =>
                    change({ followups: draft.followups.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)) })
                  }
                />
              </label>
              <label>
                Complete {i + 1}
                <input
                  type="checkbox"
                  checked={f.done}
                  onChange={(e) =>
                    change({
                      followups: draft.followups.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)),
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="panels-btn"
                onClick={() => change({ followups: draft.followups.filter((_, j) => j !== i) })}
              >
                Remove task {i + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="panels-btn"
            disabled={draft.followups.length >= 30}
            onClick={() => change({ followups: [...draft.followups, { text: "", due: "", done: false }] })}
          >
            Add follow-up
          </button>
        </details>
        <button className="bt-run" disabled={!draft.title.trim() || !dirty} onClick={() => void save()}>
          {busy ? "Saving…" : "Save new revision"}
        </button>
      </fieldset>
      {history.length > 0 && (
        <section>
          <h3>Decision history</h3>
          {history.map((n) => (
            <details key={n.revision}>
              <summary>
                Revision {n.revision} · {n.status} · {n.createdAt}
              </summary>
              <h4>{n.title}</h4>
              <a href={`/api/research/notebooks/${n.id}/export?revision=${n.revision}`}>
                Export revision {n.revision} and evidence
              </a>
              <p style={{ whiteSpace: "pre-wrap" }}>
                Hypothesis: {n.hypothesis}
                <br />
                Conclusion: {n.conclusion}
                <br />
                Decision: {n.decision}
              </p>
              <p>Tags: {n.tags.join(", ")}</p>
              {n.evidence.map((e) => (
                <p key={e.id}>
                  {e.title} · {e.phase} · <a href={`/api/research/runs/${e.runId}/export`}>Frozen evidence</a>
                </p>
              ))}
              {n.followups.map((f, i) => (
                <p key={i}>
                  {f.done ? "Complete" : "Open"} · {f.text} · {f.due || "No due date"}
                </p>
              ))}
            </details>
          ))}
        </section>
      )}
    </section>
  );
}
