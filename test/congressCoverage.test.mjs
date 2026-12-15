import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { matchDisclosureMember, TRADES_FROM } from "../server/domain/positions/congress.mjs";
import { billCollection, billPath, officialPdf, parseBillPdf } from "../server/domain/congress/billText.mjs";

test("historical filings never match a successor by district alone", () => {
  const people = [
    { first: "Jane", last: "Former", state: "CA", bioguide: "A" },
    { first: "John", last: "Current", state: "CA", bioguide: "B" },
  ];
  assert.equal(matchDisclosureMember(people, { first: "Jane", last: "Former", state: "CA" }).bioguide, "A");
  assert.equal(matchDisclosureMember(people, { first: "Unknown", last: "Missing", state: "CA" }), undefined);
  assert.equal(matchDisclosureMember([...people, { ...people[0], bioguide: "C" }], people[0]), undefined);
  assert.equal(TRADES_FROM, "2012-01-01");
});
test("bill actions paginate beyond the first response and surface failure", async () => {
  const calls = [];
  const rows = await billCollection(null, "/bill/119/hr/1/actions", "actions", async (_, path) => {
    calls.push(path);
    return {
      ok: true,
      body: { actions: [{ text: calls.length }], pagination: calls.length === 1 ? { next: "next" } : {} },
    };
  });
  assert.equal(rows.length, 2);
  assert.match(calls[1], /offset=250/);
  await assert.rejects(
    billCollection(null, "/bill", "actions", async () => ({ ok: false, missing: "CONGRESS_API_KEY" })),
    /CONGRESS_API_KEY/,
  );
});
test("reader accepts only bill identities and official HTTPS PDF addresses", () => {
  assert.equal(billPath("hr-119-1"), "/bill/119/hr/1");
  assert.throws(() => billPath("../../secret"));
  for (const url of [
    "http://www.congress.gov/a.pdf",
    "https://localhost/a.pdf",
    "https://www.congress.gov.evil.test/a.pdf",
    "https://u:p@www.congress.gov/a.pdf",
  ])
    assert.throws(() => officialPdf(url));
});
test("PDF reader extracts text with original page boundaries", async () => {
  const bytes = await fs.readFile(new URL("./fixtures/house-20035432.pdf", import.meta.url));
  const result = await parseBillPdf(bytes);
  assert.ok(result.searchable);
  assert.equal(result.totalPages, result.pages.length);
  assert.equal(result.pages[0].number, 1);
  assert.ok(result.pages.some((p) => /transaction|asset/i.test(p.text)));
});

import { parsePtr } from "../server/parsers/ptr.mjs";
test("House parser retains non-ticker assets without inventing equity symbols", () => {
  const rows = parsePtr(
    "US Treasury Note (91282CGJ4) [GS] P 03/24/2026 04/08/2026 $15,001 - $50,000\nJT Montego [OI] S 07/10/2025 11/01/2025 $15,001 - $50,000",
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].symbol, "");
  assert.equal(rows[0].assetIdentifier, "91282CGJ4");
  assert.equal(rows[1].symbol, "");
  assert.equal(rows[1].owner, "Joint");
  assert.match(rows[1].asset, /Montego/);
});
