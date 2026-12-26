import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APP_THEME_KEYS,
  APP_THEME_PRESETS,
  DEFAULT_APP_THEME,
  isValidAppTheme,
  normalizeAppTheme,
} from "./theme.ts";

describe("app theme presets", () => {
  it("exposes all five theme presets with complete metadata", () => {
    assert.deepEqual(APP_THEME_KEYS, [
      "merah",
      "forest",
      "biru",
      "indigo",
      "kopi",
    ]);
    assert.equal(DEFAULT_APP_THEME, "merah");

    for (const key of APP_THEME_KEYS) {
      const preset = APP_THEME_PRESETS[key];
      assert.ok(preset.label.length > 0);
      assert.ok(preset.description.length > 0);
      assert.match(preset.swatchBrand, /^#[0-9A-Fa-f]{6}$/);
      assert.match(preset.swatchAccent, /^#[0-9A-Fa-f]{6}$/);
      assert.match(preset.swatchCanvas, /^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("validates theme keys and falls back safely to merah", () => {
    assert.equal(isValidAppTheme("merah"), true);
    assert.equal(isValidAppTheme("indigo"), true);
    assert.equal(isValidAppTheme("kopi"), true);
    assert.equal(isValidAppTheme("neon"), false);
    assert.equal(isValidAppTheme(""), false);

    assert.equal(normalizeAppTheme("  BIRU "), "biru");
    assert.equal(normalizeAppTheme("forest"), "forest");
    assert.equal(normalizeAppTheme("unknown"), "merah");
    assert.equal(normalizeAppTheme(null), "merah");
    assert.equal(normalizeAppTheme(undefined), "merah");
  });
});
