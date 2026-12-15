# Congressional source coverage and bill reader

The Congress bill dossier includes **Read & search original bill text**. It retrieves published PDF versions from Congress.gov, extracts text with original page boundaries, and offers a scrollable reader, literal keyword highlights, previous/next matches, and an original-PDF view. Version selection searches that version only. PDFs without a text layer require OCR, which is not implemented. Downloads are restricted to official Congress.gov/GovInfo HTTPS PDF addresses and capped at 25 MiB. Original documents remain accessible through the source link if embedding or extraction is unavailable.

Bill detail now paginates actions, summaries, and text versions. The dossier displays all retrieved actions and the latest available summary; retrieval failures appear as coverage warnings. Roll-call discovery also paginates bill actions. The recent-bill list requests 250 bills rather than 25; this is a recent list, not a complete historical bill search.

## Trade coverage

The collector requests House annual indexes and Senate electronic reports beginning January 2012. It includes current and historical members in its identity registry, matches names rather than assigning a filing to a district's current occupant, and retains ambiguous filings under their original filing names. House parsing now retains non-ticker assets, including Treasury identifiers and private investments. Senate rows without tickers are retained too. These assets are not assigned guessed equity symbols.

The response exposes `coverage` with requested and actual earliest filing dates, matched members, registry size, unmatched transaction counts, and an explicit incomplete flag. `progress` distinguishes scanned reports, parse failures, and reports yielding no recognized transactions. Previously collected transactions are retained on a chamber-wide retrieval failure with `retainedAsOf` and a stale-source warning. This does not prove all members or all trades are covered. Some members have no reportable trades; missing results cannot establish that.

Parsed-file and aggregate cache versions changed so the next collection applies the corrected parser and identity logic. Full initial collection may take several minutes. The parser uses the existing unpdf dependency; no new runtime dependency is required.

## Verification on October 30, 2026

`node scripts/check-sources.mjs` checked 47 configured board/discovery routes and records results in `artifacts/source-audit/latest.json`. These are application-level checks and can include cached responses; an HTTP 200 is not a completeness or freshness guarantee.

- Senate votes returned HTTP 403. Senate eFD disclosure collection also returned HTTP 403, reported inside the trade feed's errors.
- One RSS provider, Bangkok Post, returned HTTP 503 while other news sources responded.
- H.R. 1 (119th Congress) returned six PDF versions; the enacted version extracted into 331 pages.
- The initial expanded House collection enumerated 5,972 electronic and 2,460 scanned reports. Before the non-ticker parser correction, it returned 28,639 transactions, earliest filing April 18, 2018, with 3,253 reports yielding no recognized rows. These are baseline audit figures, not a certification of corrected-parser coverage.
- Browser inspection was blocked by the in-app browser's localhost restriction. Type checking, production build, parser regression tests, and route tests provide automated validation; visual behavior still requires browser verification.

Congress.gov endpoint reference: https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/BillEndpoint.md
