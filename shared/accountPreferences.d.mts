export type AccountPreferences = {
  start: "research" | "week" | "markets" | "congress";
  text: "standard" | "large" | "larger";
  density: "compact" | "comfortable";
  motion: "system" | "reduce";
  contrast: "standard" | "high";
  accent: "brass" | "teal" | "blue";
  emblem: "compass" | "globe" | "signal";
  feedFocus: "all" | "world" | "markets";
  muteWords: string;
};
export const ACCOUNT_PREFS_KEY: string;
export const ACCOUNT_DEFAULTS: Readonly<AccountPreferences>;
export function cleanAccountPreferences(input: unknown): AccountPreferences;
