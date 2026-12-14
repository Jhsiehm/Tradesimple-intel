# Cloud terminal

The Vercel build opens the original terminal behind Supabase Auth. `/api/*` routes are executed by `api/terminal.mjs`, using the existing route table and calculation engines.

## Data ownership

Each request validates its bearer token with Supabase Auth. Browser conversations, watchlists and preferences are hydrated before importing App and saved under the account through RLS. An account-specific local outbox retains unsynced writes. Local owner's unscoped browser keys are never loaded by a cloud session.

Each terminal request runs in an isolated Node process with fresh module globals and its account's own pair of SQLite databases. Versioned compressed checkpoints live in a private Supabase Storage bucket. A Postgres lease serializes mutations, and compare-and-swap protects checkpoints against concurrent reads overwriting newer research. Public feed caches are also account-specific in this first cloud implementation. The original developer SQLite files are excluded from deployments.

## Runtime differences

- Requests run for at most 240 seconds inside a 300-second Vercel function. Narrow large research jobs if they exceed that budget.
- Continuous background pollers and timed research schedules remain off. Feed panels fetch on demand; manual task runs remain routed to the original engine. A durable scheduled runner remains future work.
- Existing feed harvesters may return partial progress and resume from checkpointed source caches on subsequent polls.
- Per-request imports are limited to 3 MiB; compressed account checkpoints to 64 MiB. This is a transitional storage adapter, not a large-dataset Postgres migration.
- AI responses are buffered while the request's research checkpoint saves; server-side tools and citations still use the original engine. Daily AI quotas are enforced in Supabase before starting a question.
- Old simplified-workspace records remain in `account_records`; the terminal uses its own account state. No local owner data is imported automatically.

## Startup and maritime coverage

After sign-in, the satellite loading screen restores private state, downloads every main tab interface, and warms the fixed read-only starting feeds in `shared/startup.mjs`. Progress counts completed checks. Incomplete harvests retry automatically; failed feeds remain visible with a retry control. The terminal opens automatically only when every check is ready. There is no bypass: the full-window screen remains until every check is ready. Entity detail pages, historical computations, AI generations, and map tiles for unvisited areas remain on demand.

The Vercel AIS endpoint uses a shared, authenticated-read Supabase snapshot rather than opening one connection per user. Collection uses a global bounding box, includes Class A, Class B and long-range position messages, and retains the newest position per MMSI for at most 20 minutes. A server-only writer credential and leased database functions protect cache updates. Ocean and sea presets filter this shared feed, including regions across the date line. World views cap displayed points with geographic sampling; responses report the full matching count.

AIS collection is bounded and demand-driven, not continuous satellite coverage. Receiver gaps and non-broadcasting vessels remain unobservable. AISStream has announced shutdown on December 31, 2026 UTC; a successor provider is required for continued service after that date. An unsuccessful connection must be displayed as unavailable and must not pass startup readiness.

## Verification

`node --test test/cloudTerminal.test.mjs` checks process-to-process persistence and account separation. Existing auth and route smoke tests cover the original routing behavior. Supabase transactional tests assert RLS isolation, lease exclusion, path ownership and stale-revision refusal, then roll back the test accounts and rows.
