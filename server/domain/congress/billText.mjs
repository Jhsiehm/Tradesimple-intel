import { extractText, getDocumentProxy } from "unpdf";
import { congressGet } from "../../feeds/congressGov.mjs";
import { fetchResponse } from "../../lib/http.mjs";
import { readCache, writeCache } from "../../lib/db.mjs";

export function billPath(id) {
  const m = /^(hr|s|hjres|sjres|hconres|sconres|hres|sres)-(\d{1,3})-(\d{1,6})$/.exec(String(id).toLowerCase());
  if (!m) throw new Error("Unknown bill id");
  return `/bill/${m[2]}/${m[1]}/${m[3]}`;
}

export async function billCollection(db, path, field, get = congressGet) {
  const items = [];
  for (let offset = 0; offset < 50000; offset += 250) {
    const res = await get(db, `${path}?limit=250&offset=${offset}`);
    if (!res.ok)
      throw new Error(
        res.missing ? `Configure ${res.missing} to load legislation` : res.error || "Congress.gov unavailable",
      );
    const page = res.body[field];
    if (!Array.isArray(page)) throw new Error(`Invalid Congress.gov ${field} response`);
    items.push(...page);
    if (!res.body.pagination?.next) return items;
    if (!page.length) throw new Error(`Incomplete ${field} pagination`);
  }
  throw new Error(`Congress.gov ${field} exceeds retrieval limit`);
}

export function officialPdf(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["www.congress.gov", "www.govinfo.gov"].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    !url.pathname.endsWith(".pdf")
  )
    throw new Error("Unsupported original document URL");
  return url;
}

export async function parseBillPdf(bytes) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  try {
    const { text, totalPages } = await extractText(pdf, { mergePages: false });
    const pages = text.map((text, i) => ({ number: i + 1, text }));
    return {
      pages,
      totalPages,
      searchable: pages.some((p) => p.text.trim()),
      note: pages.some((p) => !p.text.trim())
        ? "Some pages have no extractable text; consult the original PDF. OCR is not available."
        : "",
    };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function billText(db, id, version = "") {
  const versions = await billCollection(db, `${billPath(id)}/text`, "textVersions");
  const documents = versions.flatMap((v) =>
    (v.formats || []).filter((f) => f.type === "PDF").map((f) => ({ url: f.url, type: v.type, date: v.date || "" })),
  );
  documents.sort((a, b) => b.date.localeCompare(a.date));
  const selected = version ? documents.find((d) => d.url === version) : documents[0];
  if (!selected)
    return {
      ok: false,
      documents,
      error: version ? "Unknown bill text version" : "Congress.gov has not published a PDF for this bill.",
    };
  const url = officialPdf(selected.url);
  const key = `bill:pdf:v1:${url}`;
  let parsed = readCache(db, key);
  if (!parsed) {
    const res = await fetchResponse(url, { redirect: "error" }, 60000);
    if (!res.ok) throw new Error(`Original bill PDF returned HTTP ${res.status}`);
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > 25 * 1024 * 1024)
        throw new Error("Bill PDF exceeds the 25 MiB reader limit; open the original document.");
      chunks.push(chunk);
    }
    parsed = await parseBillPdf(Buffer.concat(chunks));
    writeCache(db, key, parsed, 24 * 60 * 60 * 1000);
  }
  return { ok: true, documents, selected, ...parsed };
}
