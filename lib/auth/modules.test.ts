import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ENABLED_MODULES,
  MODULE_KEYS,
  MODULE_META,
  TIMEZONE_LABELS,
  isModuleEnabled,
  parseEnabledModules,
} from "./modules.ts";

describe("modules domain config", () => {
  it("defines all four expected module keys and default enabled switches", () => {
    assert.deepEqual(MODULE_KEYS, [
      "dokumen",
      "subsidi_warga",
      "bank_jelantah",
      "ai_scan",
      "ai_assistant",
      "sales_report",
    ]);
    assert.deepEqual(DEFAULT_ENABLED_MODULES, {
      dokumen: true,
      subsidi_warga: false,
      bank_jelantah: false,
      ai_scan: false,
      ai_assistant: false,
      sales_report: false,
    });
  });

  it("provides metadata for every module key and Indonesian timezone labels", () => {
    for (const key of MODULE_KEYS) {
      const meta = MODULE_META[key];
      assert.ok(meta.label.length > 0);
      assert.ok(meta.shortLabel.length > 0);
      assert.ok(meta.subtitle.length > 0);
      assert.ok(meta.phase === 1 || meta.phase === 2);
    }

    assert.equal(MODULE_META.dokumen.phase, 1);
    assert.equal(MODULE_META.dokumen.pathSegment, "dokumen");
    assert.equal(MODULE_META.subsidi_warga.phase, 2);
    assert.equal(MODULE_META.subsidi_warga.pathSegment, "subsidi");
    assert.equal(MODULE_META.bank_jelantah.phase, 2);
    assert.equal(MODULE_META.bank_jelantah.pathSegment, "jelantah");
    assert.equal(MODULE_META.ai_scan.phase, 2);
    assert.equal(MODULE_META.ai_scan.pathSegment, undefined);
    assert.equal(MODULE_META.ai_assistant.phase, 2);
    assert.equal(MODULE_META.ai_assistant.pathSegment, undefined);
    assert.equal(MODULE_META.sales_report.phase, 2);
    assert.equal(MODULE_META.sales_report.pathSegment, undefined);

    assert.deepEqual(TIMEZONE_LABELS, {
      "Asia/Jakarta": "WIB",
      "Asia/Makassar": "WITA",
      "Asia/Jayapura": "WIT",
    });
  });

  it("parses null, undefined, and non-object inputs into fresh default copies", () => {
    const fromNull = parseEnabledModules(null);
    const fromUndefined = parseEnabledModules(undefined);
    const fromString = parseEnabledModules("dokumen");
    const fromArray = parseEnabledModules(["dokumen"]);

    assert.deepEqual(fromNull, DEFAULT_ENABLED_MODULES);
    assert.deepEqual(fromUndefined, DEFAULT_ENABLED_MODULES);
    assert.deepEqual(fromString, DEFAULT_ENABLED_MODULES);
    assert.deepEqual(fromArray, DEFAULT_ENABLED_MODULES);

    fromNull.dokumen = false;
    assert.equal(DEFAULT_ENABLED_MODULES.dokumen, true);
  });

  it("preserves valid booleans and defaults missing or non-boolean keys", () => {
    const parsed = parseEnabledModules({
      dokumen: false,
      subsidi_warga: "yes",
      bank_jelantah: 1,
      extra_key: true,
    });

    assert.deepEqual(parsed, {
      dokumen: false,
      subsidi_warga: false,
      bank_jelantah: false,
      ai_scan: false,
      ai_assistant: false,
      sales_report: false,
    });
    assert.equal("extra_key" in parsed, false);

    const allOn = parseEnabledModules({
      dokumen: true,
      subsidi_warga: true,
      bank_jelantah: true,
      ai_scan: true,
      ai_assistant: true,
      sales_report: true,
    });
    assert.deepEqual(allOn, {
      dokumen: true,
      subsidi_warga: true,
      bank_jelantah: true,
      ai_scan: true,
      ai_assistant: true,
      sales_report: true,
    });
  });

  it("checks whether a module is enabled", () => {
    assert.equal(isModuleEnabled(DEFAULT_ENABLED_MODULES, "dokumen"), true);
    assert.equal(
      isModuleEnabled(DEFAULT_ENABLED_MODULES, "subsidi_warga"),
      false,
    );
    assert.equal(isModuleEnabled(DEFAULT_ENABLED_MODULES, "ai_scan"), false);
    assert.equal(
      isModuleEnabled(DEFAULT_ENABLED_MODULES, "ai_assistant"),
      false,
    );
    assert.equal(
      isModuleEnabled(DEFAULT_ENABLED_MODULES, "sales_report"),
      false,
    );
  });
});
