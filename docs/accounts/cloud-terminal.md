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

## Verification

`node --test test/cloudTerminal.test.mjs` checks process-to-process persistence and account separation. Existing auth and route smoke tests cover the original routing behavior. Supabase transactional tests assert RLS isolation, lease exclusion, path ownership and stale-revision refusal, then roll back the test accounts and rows.
