/** Fixed, read-only landing feeds for every terminal section. Entity detail pages remain on demand. */
export const STARTUP_GROUPS = [
  {
    id: "research",
    name: "Research workspace",
    routes: [
      ["research.notebooks", "/api/research/notebooks"],
      ["research.datasets", "/api/research/datasets"],
      ["ask", "/api/ask"],
      ["watchlist.activity", "/api/watchlist/activity"],
      ["alerts", "/api/alerts"],
    ],
  },
  {
    id: "congress",
    name: "Congress · votes, bills & committees",
    routes: [
      ["congress.votes", "/api/congress/votes?chamber=house"],
      ["congress.votes", "/api/congress/votes?chamber=senate"],
      ["congress.bills", "/api/congress/bills"],
      ["congress.roster", "/api/congress/roster"],
      ["congress.committees", "/api/congress/committees"],
      ["congress.calendar", "/api/congress/calendar"],
    ],
  },
  {
    id: "markets",
    name: "Markets · quotes & disclosures",
    routes: [
      ["markets.board", "/api/markets/board"],
      ["markets.insiders", "/api/markets/insiders"],
      ["markets.whales", "/api/markets/whales"],
      ["markets.shorts", "/api/markets/shorts"],
      ["markets.positions", "/api/markets/positions"],
      ["markets.globals", "/api/markets/globals"],
      ["markets.supply", "/api/markets/supply"],
    ],
  },
  {
    id: "today",
    name: "Today · filings & leaderboards",
    routes: [
      ["congress.feed", "/api/congress/feed"],
      ["congress.leaders", "/api/congress/leaders"],
    ],
  },
  {
    id: "contracts",
    name: "Contracts · federal awards",
    routes: [
      ["contracts.feed", "/api/contracts/feed?sort=recent&days=30"],
      ["contracts.board", "/api/contracts/board"],
      ["contracts.dod", "/api/contracts/dod"],
    ],
  },
  {
    id: "calendar",
    name: "Calendar · macro, earnings & lobbying",
    routes: [
      ["calendar.earnings", "/api/calendar/earnings"],
      ["calendar.macro", "/api/calendar/macro"],
      ["calendar.lobbying", "/api/calendar/lobbying"],
      ["calendar.pacs", "/api/calendar/pacs"],
    ],
  },
  {
    id: "macro",
    name: "Macro · currencies & crypto",
    routes: [
      ["macro.strip", "/api/macro/strip"],
      ["macro.fomc", "/api/macro/fomc"],
      ["fx.board", "/api/fx/board"],
      ["crypto.board", "/api/crypto/board"],
    ],
  },
  {
    id: "news",
    name: "News · global wires & social",
    routes: [
      ["news", "/api/news"],
      ["news.x", "/api/news/x"],
    ],
  },
  {
    id: "maps",
    name: "Maps · districts, imagery & navigation",
    routes: [
      ["sites", "/api/sites"],
      ["hq", "/api/hq"],
      ["earth.imagery", "/api/earth/imagery"],
      ["earth.live", "/api/earth/live"],
      ["earth.lanes", "/api/earth/lanes"],
      ["weather.hazards", "/api/weather/hazards"],
      ["air", "/api/air?theater=world"],
    ],
  },
];
export function startupReceipt(body) {
  const missing = Array.isArray(body?.missing) ? body.missing.filter(Boolean).join(", ") : body?.missing || "";
  if (!body || body.ok === false || body.error || missing)
    return {
      status: "error",
      message: body?.error || (missing ? "Source data or configuration unavailable: " + missing : "Feed unavailable."),
    };
  if (body.building || body.pending || (body.progress?.total > 0 && Number(body.progress.done) < body.progress.total))
    return { status: "pending", message: "Source data is still being prepared." };
  if (body.stale || body.tokenMissing)
    return {
      status: "error",
      message: body.stale ? "Source returned stale data." : "Source authentication is not configured.",
    };
  const errors = Array.isArray(body.errors) ? body.errors.filter(Boolean) : [];
  return errors.length
    ? { status: "error", message: String(errors[0]).slice(0, 180) }
    : { status: "ready", message: "Ready" };
}
