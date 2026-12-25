import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDateRangeBoundsIso,
  buildLpjCsvContent,
  buildMonthRangeBoundsIso,
  buildSevenDaySlots,
  buildTempNoKk,
  formatRupiah,
  getTimezoneOffsetHours,
  isValidNoKk,
  normalizeCommodityCode,
  parseIdentityTextPaste,
  parseRtRwParts,
  resolveEffectiveQuota,
  resolveMaxQuota,
  resolveMonthlyQuota,
  resolveNoKkForSingleUpsert,
  sanitizeBeneficiaryAddress,
  sanitizeBeneficiaryNib,
  sanitizeCsvCell,
  toTimezoneDateKey,
  validateBeneficiaryInput,
  validateFamilyBulkInput,
} from "./helpers.ts";
import type { SubsidyTransactionItem } from "./types.ts";

describe("isValidNoKk & buildTempNoKk", () => {
  it("accepts official 16-digit KK numbers", () => {
    assert.equal(isValidNoKk("6305041234567890"), true);
  });

  it("rejects null, empty, TEMP-*, 00000*, and non-16-digit strings", () => {
    assert.equal(isValidNoKk(null), false);
    assert.equal(isValidNoKk(""), false);
    assert.equal(isValidNoKk("TEMP-12345678901"), false);
    assert.equal(isValidNoKk("0000012345678901"), false);
    assert.equal(isValidNoKk("630504123456"), false);
    assert.equal(isValidNoKk("630504123456789A"), false);
  });

  it("builds 16-digit 00000-prefixed temp KK from NIK", () => {
    const temp = buildTempNoKk("6305041234567890");
    assert.equal(temp, "0000041234567890");
    assert.equal(temp.length, 16);
    assert.equal(isValidNoKk(temp), false);
  });
});

describe("resolveNoKkForSingleUpsert", () => {
  it("upgrades KTP-only record to official KK", () => {
    const result = resolveNoKkForSingleUpsert({
      nik: "6305041234567890",
      incomingNoKk: "6305049999888877",
      existingNoKk: "0000041234567890",
    });
    assert.deepEqual(result, {
      storedNoKk: "6305049999888877",
      upgradedFromKtpOnly: true,
      preservedExistingValidKk: false,
    });
  });

  it("preserves existing official KK when incoming is empty", () => {
    const result = resolveNoKkForSingleUpsert({
      nik: "6305041234567890",
      incomingNoKk: "",
      existingNoKk: "6305049999888877",
    });
    assert.deepEqual(result, {
      storedNoKk: "6305049999888877",
      upgradedFromKtpOnly: false,
      preservedExistingValidKk: true,
    });
  });

  it("creates temp KK when neither incoming nor existing is official", () => {
    const result = resolveNoKkForSingleUpsert({
      nik: "6305041234567890",
      incomingNoKk: "",
      existingNoKk: null,
    });
    assert.deepEqual(result, {
      storedNoKk: "0000041234567890",
      upgradedFromKtpOnly: false,
      preservedExistingValidKk: false,
    });
  });
});

describe("resolveMaxQuota, normalizeCommodityCode & formatRupiah", () => {
  it("resolves quota by beneficiary category with fallback", () => {
    assert.equal(
      resolveMaxQuota("RUMAH_TANGGA", { rtMaxQuota: 2, umkmMaxQuota: 5 }, 1),
      2,
    );
    assert.equal(
      resolveMaxQuota("UMKM", { rtMaxQuota: 2, umkmMaxQuota: 5 }, 1),
      5,
    );
    assert.equal(resolveMaxQuota("RUMAH_TANGGA", null, 3), 3);
    assert.equal(resolveMaxQuota("UMKM", { rtMaxQuota: 1, umkmMaxQuota: 0 }, 2), 2);
  });

  it("normalizes commodity codes safely", () => {
    assert.equal(normalizeCommodityCode("Gas LPG 3 Kg!"), "GAS_LPG_3_KG");
    assert.equal(normalizeCommodityCode("  pupuk-npk 50kg  "), "PUPUK_NPK_50KG");
    assert.ok(normalizeCommodityCode("A".repeat(60)).length <= 40);
  });

  it("formats Rupiah values cleanly", () => {
    assert.equal(formatRupiah(18500), "Rp 18.500");
    assert.equal(formatRupiah(0), "Rp 0");
    assert.equal(formatRupiah(-5000), "-Rp 5.000");
  });
});

describe("timezone helpers (WIB / WITA / WIT)", () => {
  it("maps exact hour offsets", () => {
    assert.equal(getTimezoneOffsetHours("Asia/Jakarta"), 7);
    assert.equal(getTimezoneOffsetHours("Asia/Makassar"), 8);
    assert.equal(getTimezoneOffsetHours("Asia/Jayapura"), 9);
  });

  it("computes different date keys around midnight UTC boundaries", () => {
    // 2026-12-20T16:30:00Z is:
    // - 23:30 WIB (Dec 20)
    // - 00:30 WITA (Dec 21)
    // - 01:30 WIT (Dec 21)
    const sample = new Date("2026-12-20T16:30:00.000Z");
    assert.equal(toTimezoneDateKey(sample, "Asia/Jakarta"), "2026-12-20");
    assert.equal(toTimezoneDateKey(sample, "Asia/Makassar"), "2026-12-21");
    assert.equal(toTimezoneDateKey(sample, "Asia/Jayapura"), "2026-12-21");
  });

  it("builds 7 consecutive slots ending on todayKey in WITA", () => {
    const sample = new Date("2026-12-20T16:30:00.000Z");
    const result = buildSevenDaySlots("Asia/Makassar", sample);
    assert.equal(result.slots.length, 7);
    assert.equal(result.todayKey, "2026-12-21");
    assert.equal(result.slots[0]?.dateKey, "2026-12-15");
    assert.equal(result.slots[6]?.dateKey, "2026-12-21");
    assert.equal(result.sevenDaysStartIso, "2026-12-14T16:00:00.000Z");
    assert.equal(result.todayEndIso, "2026-12-21T16:00:00.000Z");
  });

  it("converts date-only filter ranges using KDKMP timezone", () => {
    const boundsWib = buildDateRangeBoundsIso(
      "2026-12-20",
      "2026-12-20",
      "Asia/Jakarta",
    );
    assert.equal(boundsWib.startIso, "2026-12-19T17:00:00.000Z");
    assert.equal(boundsWib.endIso, "2026-12-20T16:59:59.999Z");

    const invalid = buildDateRangeBoundsIso("bad", "", "Asia/Makassar");
    assert.deepEqual(invalid, { startIso: null, endIso: null });
  });
});

describe("CSV sanitization & LPJ export", () => {
  it("neutralizes formula injection and escapes quotes/commas", () => {
    assert.equal(sanitizeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
    assert.equal(sanitizeCsvCell("+1+1"), "'+1+1");
    assert.equal(sanitizeCsvCell("-100"), "'-100");
    assert.equal(sanitizeCsvCell("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(sanitizeCsvCell('Budi, "Pak"'), '"Budi, ""Pak"""');
    assert.equal(sanitizeCsvCell(null), "");
  });

  it("builds UTF-8 BOM CSV with safe rows", () => {
    const sampleRow: SubsidyTransactionItem = {
      id: "tx-1",
      batchId: "b-1",
      batchName: "LPG Desember",
      commodityName: "Gas LPG 3 Kg",
      commodityCode: "LPG_3KG",
      unit: "Tabung",
      beneficiaryId: "ben-1",
      fullName: "=MALICIOUS",
      nik: "6305041234567890",
      noKk: "6305049999888877",
      rtRw: "RT 001 / RW 002",
      category: "RUMAH_TANGGA",
      quantity: 1,
      unitPrice: 18500,
      totalPrice: 18500,
      operatorEmail: "petugas@kdkmp.id",
      mapSyncStatus: "PENDING",
      mapSyncedAt: null,
      mapSyncedByEmail: null,
      voidedAt: null,
      voidedByEmail: null,
      voidReason: null,
      createdAt: "2026-12-20T04:00:00.000Z",
    };
    const csv = buildLpjCsvContent([sampleRow], "Asia/Makassar");
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("'=MALICIOUS"));
    assert.ok(csv.includes("'6305041234567890"));
    assert.ok(csv.includes("SELESAI"));
  });
});

describe("beneficiary & family validation", () => {
  it("validates single beneficiary payloads", () => {
    assert.equal(
      validateBeneficiaryInput({
        nik: "6305041234567890",
        rawNoKk: "",
        fullName: "BUDI SANTOSO",
        rtRw: "RT 001 / RW 002",
        category: "RUMAH_TANGGA",
        weeklyQuota: 1,
      }).ok,
      true,
    );
    assert.equal(
      validateBeneficiaryInput({
        nik: "123",
        rawNoKk: "",
        fullName: "BUDI",
        rtRw: "RT 001",
        category: "RUMAH_TANGGA",
        weeklyQuota: 1,
      }).ok,
      false,
    );
  });

  it("rejects placeholder KK in bulk family registration", () => {
    assert.equal(
      validateFamilyBulkInput({
        noKk: "0000041234567890",
        rtRw: "RT 001 / RW 002",
        category: "RUMAH_TANGGA",
        weeklyQuota: 1,
      }).ok,
      false,
    );
    assert.equal(
      validateFamilyBulkInput({
        noKk: "6305049999888877",
        rtRw: "RT 001 / RW 002",
        category: "UMKM",
        weeklyQuota: 3,
      }).ok,
      true,
    );
  });
});

describe("parseRtRwParts", () => {
  it("parses standard and messy Indonesian RT/RW formats into 3-digit parts", () => {
    assert.deepEqual(parseRtRwParts("RT 003 / RW 002"), { rt: "003", rw: "002" });
    assert.deepEqual(parseRtRwParts("003/002"), { rt: "003", rw: "002" });
    assert.deepEqual(parseRtRwParts("RT 3 RW 2"), { rt: "003", rw: "002" });
    assert.deepEqual(parseRtRwParts("RT.01/RW.05"), { rt: "001", rw: "005" });
    assert.deepEqual(parseRtRwParts("03"), { rt: "003", rw: "" });
    assert.deepEqual(parseRtRwParts(""), { rt: "", rw: "" });
    assert.deepEqual(parseRtRwParts(null), { rt: "", rw: "" });
  });
});

describe("buildMonthRangeBoundsIso", () => {
  it("computes cross-midnight month boundaries accurately across WIB, WITA, and WIT", () => {
    const sample = new Date("2026-01-31T16:30:00.000Z");

    const wib = buildMonthRangeBoundsIso("Asia/Jakarta", sample);
    assert.equal(wib.monthStartIso, "2025-12-31T17:00:00.000Z");
    assert.equal(wib.monthEndIso, "2026-01-31T17:00:00.000Z");
    assert.equal(wib.monthLabel, "Januari 2026");

    const wita = buildMonthRangeBoundsIso("Asia/Makassar", sample);
    assert.equal(wita.monthStartIso, "2026-01-31T16:00:00.000Z");
    assert.equal(wita.monthEndIso, "2026-02-28T16:00:00.000Z");
    assert.equal(wita.monthLabel, "Februari 2026");

    const wit = buildMonthRangeBoundsIso("Asia/Jayapura", sample);
    assert.equal(wit.monthStartIso, "2026-01-31T15:00:00.000Z");
    assert.equal(wit.monthEndIso, "2026-02-28T15:00:00.000Z");
    assert.equal(wit.monthLabel, "Februari 2026");
  });

  it("handles leap year February and year rollover accurately", () => {
    const leapFeb = buildMonthRangeBoundsIso(
      "Asia/Jakarta",
      new Date("2028-02-15T05:00:00.000Z"),
    );
    assert.equal(leapFeb.monthStartIso, "2028-01-31T17:00:00.000Z");
    assert.equal(leapFeb.monthEndIso, "2028-02-29T17:00:00.000Z");
    assert.equal(leapFeb.monthLabel, "Februari 2028");

    const decRollover = buildMonthRangeBoundsIso(
      "Asia/Makassar",
      new Date("2026-12-20T05:00:00.000Z"),
    );
    assert.equal(decRollover.monthStartIso, "2026-11-30T16:00:00.000Z");
    assert.equal(decRollover.monthEndIso, "2026-12-31T16:00:00.000Z");
    assert.equal(decRollover.monthLabel, "Desember 2026");
  });
});

describe("resolveMonthlyQuota & resolveEffectiveQuota", () => {
  it("resolves monthly quota by category and returns null when commodity or quota is unset", () => {
    assert.equal(
      resolveMonthlyQuota("RUMAH_TANGGA", { rtMonthlyQuota: 4, umkmMonthlyQuota: 12 }),
      4,
    );
    assert.equal(
      resolveMonthlyQuota("UMKM", { rtMonthlyQuota: 4, umkmMonthlyQuota: 12 }),
      12,
    );
    assert.equal(resolveMonthlyQuota("RUMAH_TANGGA", null), null);
    assert.equal(
      resolveMonthlyQuota("RUMAH_TANGGA", { rtMonthlyQuota: 0, umkmMonthlyQuota: 10 }),
      null,
    );
    assert.equal(
      resolveMonthlyQuota("UMKM", { rtMonthlyQuota: 4, umkmMonthlyQuota: null }),
      null,
    );
  });

  it("computes effective remaining quota and limiting factor across batch and month", () => {
    assert.deepEqual(
      resolveEffectiveQuota({
        maxBatchQuota: 2,
        usedInBatch: 0,
        maxMonthlyQuota: 4,
        usedInMonth: 3,
      }),
      {
        remainingBatch: 2,
        remainingMonth: 1,
        effectiveRemaining: 1,
        limitedBy: "month",
      },
    );

    assert.deepEqual(
      resolveEffectiveQuota({
        maxBatchQuota: 1,
        usedInBatch: 0,
        maxMonthlyQuota: 4,
        usedInMonth: 1,
      }),
      {
        remainingBatch: 1,
        remainingMonth: 3,
        effectiveRemaining: 1,
        limitedBy: "batch",
      },
    );

    assert.deepEqual(
      resolveEffectiveQuota({
        maxBatchQuota: 2,
        usedInBatch: 0,
        maxMonthlyQuota: null,
        usedInMonth: 10,
      }),
      {
        remainingBatch: 2,
        remainingMonth: null,
        effectiveRemaining: 2,
        limitedBy: "batch",
      },
    );
  });
});

describe("sanitizeBeneficiaryAddress & sanitizeBeneficiaryNib", () => {
  it("collapses whitespace, trims, and caps length for address and NIB", () => {
    assert.equal(
      sanitizeBeneficiaryAddress("  JL.   MERDEKA   NO. 10  "),
      "JL. MERDEKA NO. 10",
    );
    assert.equal(sanitizeBeneficiaryAddress(null), "");
    assert.equal(sanitizeBeneficiaryAddress("A".repeat(250)).length, 200);

    assert.equal(sanitizeBeneficiaryNib("  9120001234567  "), "9120001234567");
    assert.equal(sanitizeBeneficiaryNib(undefined), "");
    assert.equal(sanitizeBeneficiaryNib("9".repeat(60)).length, 40);
  });
});

describe("parseIdentityTextPaste", () => {
  it("parses combined KTP + KK text in either KTP-first or KK-first order", () => {
    const ktpFirst = parseIdentityTextPaste(`
      NIK : 6305041234567890
      Nama : BUDI SANTOSO
      Alamat : JL. RAYA DESA NO. 12
      RT/RW : 003 / 002
      KARTU KELUARGA
      No. 6305 1222 1107 0048
      Nama Kepala Keluarga : MUKANI
    `);
    assert.deepEqual(ktpFirst, {
      nik: "6305041234567890",
      noKk: "6305122211070048",
      fullName: "BUDI SANTOSO",
      rtRw: "RT 003 / RW 002",
      address: "JL. RAYA DESA NO. 12",
    });

    const kkFirst = parseIdentityTextPaste(`
      KARTU KELUARGA
      No. 6305122211070048
      Nama Kepala Keluarga : MUKANI
      NIK : 6305041234567891
      Nama : SRI WAHYUNI
      Alamat : DUSUN MAKMUR
      RT/RW : 1/4
    `);
    assert.deepEqual(kkFirst, {
      nik: "6305041234567891",
      noKk: "6305122211070048",
      fullName: "SRI WAHYUNI",
      rtRw: "RT 001 / RW 004",
      address: "DUSUN MAKMUR",
    });
  });

  it("handles KTP-only, KK-only, and empty/garbage text cleanly", () => {
    assert.deepEqual(
      parseIdentityTextPaste(`
        NIK : 6305049999888877
        Nama : AHMAD
        Alamat : BLOK C
        RT/RW : 002/001
      `),
      {
        nik: "6305049999888877",
        noKk: "",
        fullName: "AHMAD",
        rtRw: "RT 002 / RW 001",
        address: "BLOK C",
      },
    );

    assert.deepEqual(
      parseIdentityTextPaste("KARTU KELUARGA\nNo. 6305 1222 1107 0048"),
      {
        nik: "",
        noKk: "6305122211070048",
        fullName: "",
        rtRw: "",
        address: "",
      },
    );

    assert.deepEqual(parseIdentityTextPaste("teks acak tanpa data"), {
      nik: "",
      noKk: "",
      fullName: "",
      rtRw: "",
      address: "",
    });
  });
});
