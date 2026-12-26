import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isOverflowTabActive,
  partitionBottomNavItems,
  resolveWorkspaceLandingPath,
} from "./navigation.ts";

describe("navigation helpers", () => {
  it("resolves workspace landing path with safe fallback to pengaturan", () => {
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: true,
        subsidi_warga: false,
        bank_jelantah: false,
        ai_scan: false,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/dokumen",
    );
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: false,
        subsidi_warga: true,
        bank_jelantah: false,
        ai_scan: false,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/subsidi",
    );
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: false,
        subsidi_warga: false,
        bank_jelantah: true,
        ai_scan: false,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/jelantah",
    );
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: false,
        subsidi_warga: false,
        bank_jelantah: false,
        ai_scan: false,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/pengaturan",
    );
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: false,
        subsidi_warga: false,
        bank_jelantah: false,
        ai_scan: true,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/pengaturan",
    );
    assert.equal(
      resolveWorkspaceLandingPath("suato-baru", {
        dokumen: true,
        subsidi_warga: true,
        bank_jelantah: true,
        ai_scan: true,
        ai_assistant: false,
        sales_report: false,
      }),
      "/k/suato-baru/dokumen",
    );
  });

  it("partitions bottom nav items for 5-slot mobile and 6-slot tablet bars", () => {
    const fiveItems = [
      { id: "1" },
      { id: "2" },
      { id: "3" },
      { id: "4" },
      { id: "5" },
    ];
    const sixItems = [...fiveItems, { id: "6" }];
    const sevenItems = [...sixItems, { id: "7" }];

    const mobileNoOverflow = partitionBottomNavItems(fiveItems, 5);
    assert.equal(mobileNoOverflow.directItems.length, 5);
    assert.equal(mobileNoOverflow.overflowItems.length, 0);
    assert.equal(mobileNoOverflow.hasOverflow, false);

    const mobileWithOverflow = partitionBottomNavItems(sixItems, 5);
    assert.deepEqual(
      mobileWithOverflow.directItems.map((i) => i.id),
      ["1", "2", "3", "4"],
    );
    assert.deepEqual(
      mobileWithOverflow.overflowItems.map((i) => i.id),
      ["5", "6"],
    );
    assert.equal(mobileWithOverflow.hasOverflow, true);

    const tabletNoOverflow = partitionBottomNavItems(sixItems, 6);
    assert.equal(tabletNoOverflow.directItems.length, 6);
    assert.equal(tabletNoOverflow.overflowItems.length, 0);
    assert.equal(tabletNoOverflow.hasOverflow, false);

    const tabletWithOverflow = partitionBottomNavItems(sevenItems, 6);
    assert.deepEqual(
      tabletWithOverflow.directItems.map((i) => i.id),
      ["1", "2", "3", "4", "5"],
    );
    assert.deepEqual(
      tabletWithOverflow.overflowItems.map((i) => i.id),
      ["6", "7"],
    );
    assert.equal(tabletWithOverflow.hasOverflow, true);
  });

  it("detects whether an overflow tab is active", () => {
    const overflow = [{ id: "tim" }, { id: "pengaturan" }];
    assert.equal(isOverflowTabActive("tim", overflow), true);
    assert.equal(isOverflowTabActive("dokumen", overflow), false);
    assert.equal(isOverflowTabActive("tim", []), false);
  });
});
