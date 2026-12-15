import { STARTUP_GROUPS } from "./startup.mjs";
/** The first twenty IDs preserve the reference network's satellite indices. */
export const ORBITAL_SERVICES = [
  ["geo", "GEO", "Geographic mask", "dish"],
  ["snap", "WORK", "Research workspace", "core"],
  ["hq", "REG", "Company registry", "block"],
  ["join", "APP", "Terminal interfaces", "core"],
  ["agencies", "CONG", "Congress", "block"],
  ["districts", "MAP", "Maps and geography", "block"],
  ["sites", "SITE", "Curated sites", "block"],
  ["supply", "SUP", "Supply chain", "block"],
  ["choke", "SEA", "Maritime lanes", "block"],
  ["news", "NEWS", "Global headlines", "probe"],
  ["social", "SOC", "Social feeds and your connection", "probe"],
  ["markets", "MKT", "Market quotes", "relay"],
  ["imagery", "GIBS", "Satellite imagery", "sat"],
  ["ais", "AIS", "Worldwide ship positions", "sat"],
  ["air", "ADSB", "Aircraft positions", "sat"],
  ["house", "PTR", "Today and disclosures", "relay"],
  ["sec", "SEC", "Insider and fund filings", "relay"],
  ["contracts", "USA", "Federal contracts", "relay"],
  ["lda", "LDA", "Lobbying filings", "probe"],
  ["fec", "FEC", "Campaign finance", "probe"],
  ["calendar", "CAL", "Earnings and macro calendar", "relay"],
  ["macro", "MAC", "Macro, currencies and crypto", "relay"],
  ["weather", "WX", "Weather hazards", "sat"],
  ["ai", "AI", "Research assistant configuration", "core"],
];
/** group or [group, route IDs]. Route states take precedence over group summaries. */
export const ORBITAL_TARGETS = {
  snap: ["research"],
  hq: ["maps", "hq"],
  join: ["interface"],
  agencies: ["congress"],
  districts: ["maps"],
  sites: ["maps", "sites"],
  supply: ["markets", "markets.supply"],
  choke: ["maps", "earth.lanes"],
  news: ["news", "news"],
  social: ["news", "news.x"],
  markets: ["markets", "markets.board", "markets.globals"],
  imagery: ["maps", "earth.imagery", "earth.live"],
  ais: ["ships"],
  air: ["maps", "air"],
  house: ["today"],
  sec: ["markets", "markets.insiders", "markets.whales", "markets.shorts", "markets.positions"],
  contracts: ["contracts"],
  lda: ["calendar", "calendar.lobbying"],
  fec: ["calendar", "calendar.pacs"],
  calendar: ["calendar", "calendar.earnings", "calendar.macro"],
  macro: ["macro"],
  weather: ["maps", "weather.hazards"],
  ai: ["research", "ask"],
};
const order = ["error", "loading", "pending", "waiting", "ready"];
function worst(statuses) {
  return order.find((status) => statuses.includes(status)) || "waiting";
}
export function orbitalStartupStates(checks) {
  return Object.entries(ORBITAL_TARGETS).map(([id, [groupId, ...routes]]) => {
    const group = checks.find((check) => check.id === groupId);
    let statuses = [group?.status || "waiting"];
    if (routes.length && group?.feeds?.length) {
      statuses = routes.map((route) => {
        const matches = group.feeds.filter((feed) => feed.id === route);
        return matches.length ? worst(matches.map((feed) => feed.status)) : "waiting";
      });
    }
    if (id === "social") statuses.push(checks.find((check) => check.id === "personal-x")?.status || "waiting");
    const status = worst(statuses);
    return {
      id,
      state:
        status === "ready" ? "synced" : status === "error" ? "failed" : status === "waiting" ? "pending" : "acquiring",
    };
  });
}
/** Only measured checks authorize entry. No elapsed-time, graphics, or URL input. */
export function terminalStartupReady(enabled, checks) {
  const required = ["interface", ...STARTUP_GROUPS.map((group) => group.id), "ships", "personal-x"];
  return (
    enabled &&
    required.every((id) => checks.some((check) => check.id === id && check.status === "ready")) &&
    checks.every((check) => check.status === "ready")
  );
}
