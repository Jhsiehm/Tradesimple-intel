import test from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_DEFAULTS, cleanAccountPreferences } from "../shared/accountPreferences.mjs";
test("invalid or older preferences fall back to usable defaults", () => {
  assert.deepEqual(cleanAccountPreferences(null), ACCOUNT_DEFAULTS);
  assert.deepEqual(cleanAccountPreferences({ text: "tiny", start: "unknown", extra: "ignored" }), ACCOUNT_DEFAULTS);
});
test("accessibility and feed preferences persist with bounded free text", () => {
  const value = cleanAccountPreferences({
    text: "larger",
    motion: "reduce",
    contrast: "high",
    feedFocus: "markets",
    muteWords: "a".repeat(700),
  });
  assert.equal(value.text, "larger");
  assert.equal(value.motion, "reduce");
  assert.equal(value.contrast, "high");
  assert.equal(value.feedFocus, "markets");
  assert.equal(value.muteWords.length, 500);
});
