# Orbital startup screen

The full-screen orbital network is the visual layer of the authenticated cloud terminal startup gate. It reuses PR #4's lazy-loaded Three.js scene, satellite models, interactions, and bundled reference relationships. It does not probe APIs independently or decide when to enter.

`TerminalGate` restores the signed-in account and its private workspace before `useTerminalStartup` preloads the tab interfaces and warms every group in `shared/startup.mjs`. Worldwide AIS and the user's X connection are checked separately. Individual route receipts drive the satellites through `shared/orbitalStartup.mjs`. All required checks must be ready before the terminal mounts. A disconnected optional X account needs no personal feed; a connected account's feed must answer.

There is no timer-based entry, Enter terminal link, URL opt-out, storage opt-out, or graphics-based bypass. Failures remain visible with a retry control. Pending sources retry automatically. WebGL initialization/context loss, graphics asset failures, lazy-load failures, or a stalled visual import switch to the same readable progress view while the startup gate continues. Reduced motion follows both the OS and account preference.

Satellite states are measured startup results. The bundled geographic relationships are reference topology, not current event claims; the screen labels them accordingly. No interval replay or live poll stream is used. The four added satellites cover calendar, macro, weather, and research-assistant configuration and do not invent links to entities.

The network, land mask, and district assets are imported from PR #4 (`d2208ad9`). The first twenty satellite IDs retain that asset's index ordering. The source asset generator remains available in that commit's `scripts/orbital-assets.mjs`.

## Validation

- Full suite: 1,318 tests passed, including `congress_feed takes a starting window…`. The integration baseline already pins that test's clock to October 9, 2026, so its fixed October fixtures do not age out.
- Browser fixture: one failed AIS check holds the screen at 92%; its satellite reports failed. All-ready receipts permit entry.
- Browser fallback fixture: WebGL unavailable plus `?boot=0` still holds at 58%; it opens only after all checks are ready.
- Desktop and 390 px mobile layouts checked. Verification fixtures are removed from release source.

The cloud baseline branch preserves the existing Supabase and Vercel implementation; this integration does not adopt PR #3's anonymous public-beta relay or replace account authentication.
