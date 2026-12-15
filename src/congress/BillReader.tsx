import "./billReader.css";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

type Document = { url: string; type: string; date: string };
type TextResult = {
  ok: boolean;
  error?: string;
  documents?: Document[];
  selected?: Document;
  pages?: { number: number; text: string }[];
  searchable?: boolean;
  note?: string;
};

export function BillReader({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState("");
  const [result, setResult] = useState<TextResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState(0);
  const [mode, setMode] = useState("text");
  const reader = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    api<TextResult>(
      `/api/congress/bills/${encodeURIComponent(id)}/text${version ? `?version=${encodeURIComponent(version)}` : ""}`,
    )
      .then((value) => {
        if (active) {
          setResult(value);
          setMatch(0);
        }
      })
      .catch((error) => {
        if (active) setResult({ ok: false, error: error.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, open, version]);
  const term = query.trim().toLocaleLowerCase();
  let count = 0;
  const pages = (result?.pages || []).map((page) => {
    const parts = [];
    let start = 0;
    const lower = page.text.toLocaleLowerCase();
    if (term)
      for (let offset = lower.indexOf(term); offset !== -1; offset = lower.indexOf(term, start)) {
        parts.push(page.text.slice(start, offset));
        const index = count++;
        parts.push(
          <mark key={index} data-match={index} aria-current={match === index ? "true" : undefined}>
            {page.text.slice(offset, offset + term.length)}
          </mark>,
        );
        start = offset + term.length;
      }
    parts.push(page.text.slice(start));
    return (
      <section key={page.number}>
        <h4>Page {page.number}</h4>
        <p>{parts}</p>
      </section>
    );
  });
  useEffect(() => {
    reader.current?.querySelector(`[data-match="${match}"]`)?.scrollIntoView({ block: "nearest" });
  }, [match, query, result]);
  return (
    <section className="bill-reader">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close bill text" : "Read & search original bill text"}
      </button>
      {open && (
        <>
          <h3>Original legislation</h3>
          {!!result?.documents?.length && (
            <label>
              Text version
              <select value={version || result.selected?.url || ""} onChange={(e) => setVersion(e.target.value)}>
                {result.documents.map((d) => (
                  <option key={d.url} value={d.url}>
                    {d.type} · {d.date.slice(0, 10) || "Undated"}
                  </option>
                ))}
              </select>
            </label>
          )}
          {loading ? (
            <p role="status">Loading and parsing the original PDF…</p>
          ) : !result?.ok ? (
            <p role="alert">{result?.error || "Bill text unavailable."}</p>
          ) : (
            <>
              <div className="bill-reader-tools">
                <button aria-pressed={mode === "text"} onClick={() => setMode("text")}>
                  Searchable text
                </button>
                <button aria-pressed={mode === "pdf"} onClick={() => setMode("pdf")}>
                  Original PDF
                </button>
                <a href={result.selected?.url} target="_blank" rel="noreferrer">
                  Open source
                </a>
              </div>
              <label>
                Find keywords
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setMatch(0);
                    setMode("text");
                  }}
                  placeholder="Search this version…"
                />
              </label>
              <div className="bill-reader-tools">
                <span role="status">
                  {count
                    ? `${match + 1} of ${count} matches`
                    : term
                      ? "No matches"
                      : `${result.pages?.length || 0} pages`}
                </span>
                <button disabled={!count} onClick={() => setMatch((match - 1 + count) % count)}>
                  Previous
                </button>
                <button disabled={!count} onClick={() => setMatch((match + 1) % count)}>
                  Next
                </button>
              </div>
              {result.note && <p>{result.note}</p>}
              {result.searchable === false && (
                <p>This PDF has no extractable text. Read the original PDF below; keyword search requires OCR.</p>
              )}
              {mode === "pdf" ? (
                <iframe title="Original bill PDF" src={result.selected?.url} className="bill-reader-pdf" />
              ) : (
                <div className="bill-reader-pages" ref={reader} tabIndex={0} aria-label="Scrollable bill text">
                  {pages}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
