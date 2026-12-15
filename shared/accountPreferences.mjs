export const ACCOUNT_PREFS_KEY = "intel:account:preferences:v1";
export const ACCOUNT_DEFAULTS = Object.freeze({
  start: "research",
  text: "standard",
  density: "compact",
  motion: "system",
  contrast: "standard",
  accent: "brass",
  emblem: "compass",
  feedFocus: "all",
  muteWords: "",
});
const choices = {
  start: ["research", "week", "markets", "congress"],
  text: ["standard", "large", "larger"],
  density: ["compact", "comfortable"],
  motion: ["system", "reduce"],
  contrast: ["standard", "high"],
  accent: ["brass", "teal", "blue"],
  emblem: ["compass", "globe", "signal"],
  feedFocus: ["all", "world", "markets"],
};
export function cleanAccountPreferences(input) {
  const clean = Object.fromEntries(
    Object.entries(choices).map(([key, values]) => [
      key,
      values.includes(input?.[key]) ? input[key] : ACCOUNT_DEFAULTS[key],
    ]),
  );
  return { ...clean, muteWords: typeof input?.muteWords === "string" ? input.muteWords.slice(0, 500) : "" };
}
