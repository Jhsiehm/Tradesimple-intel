import {
  ACCOUNT_PREFS_KEY,
  cleanAccountPreferences,
  type AccountPreferences,
} from "../../shared/accountPreferences.mjs";
export function readPreferences(): AccountPreferences {
  try {
    return cleanAccountPreferences(JSON.parse(localStorage.getItem(ACCOUNT_PREFS_KEY) || "{}"));
  } catch {
    return cleanAccountPreferences(null);
  }
}
export function applyPreferences(preferences = readPreferences()) {
  const root = document.documentElement;
  root.dataset.accountText = preferences.text;
  root.dataset.accountDensity = preferences.density;
  root.dataset.accountMotion = preferences.motion;
  root.dataset.accountContrast = preferences.contrast;
  root.dataset.accountAccent = preferences.accent;
  const scale = preferences.text === "larger" ? 1.25 : preferences.text === "large" ? 1.12 : 1;
  for (const [name, size] of Object.entries({ page: 24, panel: 16, body: 14, ui: 13, prose: 15, meta: 12, code: 13 }))
    root.style.setProperty(`--text-${name}`, `${size * scale}px`);
}
export function savePreferences(value: AccountPreferences) {
  const clean = cleanAccountPreferences(value);
  localStorage.setItem(ACCOUNT_PREFS_KEY, JSON.stringify(clean));
  applyPreferences(clean);
  window.dispatchEvent(new Event("intel:account-preferences"));
}
export function prepareAccountStart() {
  const prefs = readPreferences();
  applyPreferences(prefs);
  if (!location.hash) {
    localStorage.removeItem("intel:account:start-view");
    if (prefs.start === "research" || prefs.start === "week")
      history.replaceState(null, "", location.pathname + location.search + "#" + prefs.start);
    else localStorage.setItem("intel:account:start-view", prefs.start);
  }
}
