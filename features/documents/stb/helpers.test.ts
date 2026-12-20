import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_STB_CONDITION,
  MAX_STB_QUANTITY,
  buildStbPrintPageTitle,
  computePrintRowCount,
  escapeLikePattern,
  formatStbDateIndonesian,
  formatStbNumber,
  formatStbQuantity,
  getDefaultDateAndTimeForTimezone,
  getPrintSheetFrameClasses,
  hasStbItemOptionalDetails,
  hasStbOptionalSectionDetails,
  mapRowToStbDocument,
  matchesStbSearch,
  normalizeStbTime,
  parsePaperSize,
  parsePrintLayout,
  parseQuantityInput,
  sanitizeStbSearchQuery,
  shouldWarnHalfSheetOverflow,
  validateStbPayload,
} from "./helpers.ts";
import type { StbDocument } from "./types.ts";

const DEFAULT_RECEIVER = "KDKMP Desa Maju";
const KOP_ID = "01950000-0000-7000-8000-000000000001";
const DOC_ID = "01950000-0000-7000-8000-000000000101";

describe("parseQuantityInput", () => {
  it("parses integer, dot decimal, and Indonesian comma decimal strings rounded to 2 decimals", () => {
    assert.deepEqual(parseQuantityInput("20"), { ok: true, value: 20 });
    assert.deepEqual(parseQuantityInput("12,5"), { ok: true, value: 12.5 });
    assert.deepEqual(parseQuantityInput(" 2.75 "), { ok: true, value: 2.75 });
    assert.deepEqual(parseQuantityInput("1,256"), { ok: true, value: 1.26 });
    assert.deepEqual(parseQuantityInput(40), { ok: true, value: 40 });
  });

  it("rejects empty, zero, negative, non-numeric, and values above MAX_STB_QUANTITY", () => {
    assert.equal(parseQuantityInput("").ok, false);
    assert.equal(parseQuantityInput("0").ok, false);
    assert.equal(parseQuantityInput("-2").ok, false);
    assert.equal(parseQuantityInput("abc").ok, false);
    assert.equal(parseQuantityInput(String(MAX_STB_QUANTITY + 1)).ok, false);
  });
});

describe("formatStbQuantity", () => {
  it("formats whole numbers without decimals and decimals using Indonesian comma", () => {
    assert.equal(formatStbQuantity(20), "20");
    assert.equal(formatStbQuantity(12.5), "12,5");
    assert.equal(formatStbQuantity(1.25), "1,25");
    assert.equal(formatStbQuantity(Number.NaN), "0");
  });
});

describe("normalizeStbTime and getDefaultDateAndTimeForTimezone", () => {
  it("normalizes colon separator to dot separator", () => {
    assert.equal(normalizeStbTime("11:07"), "11.07");
    assert.equal(normalizeStbTime(" 08.30 "), "08.30");
    assert.equal(normalizeStbTime(""), "");
  });

  it("computes UTC midnight rollover across Asia/Jakarta (+7), Asia/Makassar (+8), and Asia/Jayapura (+9)", () => {
    // 2026-12-19 16:30 UTC -> WIB 23.30 (19 Des), WITA 00.30 (20 Des), WIT 01.30 (20 Des)
    const beforeJakartaMidnight = new Date("2026-12-19T16:30:00.000Z");
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Jakarta", beforeJakartaMidnight),
      { receivedDate: "2026-12-19", receivedTime: "23.30" },
    );
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Makassar", beforeJakartaMidnight),
      { receivedDate: "2026-12-20", receivedTime: "00.30" },
    );
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Jayapura", beforeJakartaMidnight),
      { receivedDate: "2026-12-20", receivedTime: "01.30" },
    );

    // 2026-12-19 15:15 UTC -> WIB 22.15 (19 Des), WITA 23.15 (19 Des), WIT 00.15 (20 Des)
    const beforeMakassarMidnight = new Date("2026-12-19T15:15:00.000Z");
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Jakarta", beforeMakassarMidnight),
      { receivedDate: "2026-12-19", receivedTime: "22.15" },
    );
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Makassar", beforeMakassarMidnight),
      { receivedDate: "2026-12-19", receivedTime: "23.15" },
    );
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Jayapura", beforeMakassarMidnight),
      { receivedDate: "2026-12-20", receivedTime: "00.15" },
    );

    // 2026-12-17 23:45 UTC -> all three rolled to 2026-12-18
    const lateUtc = new Date("2026-12-17T23:45:00.000Z");
    assert.deepEqual(getDefaultDateAndTimeForTimezone("Asia/Jakarta", lateUtc), {
      receivedDate: "2026-12-18",
      receivedTime: "06.45",
    });
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Makassar", lateUtc),
      { receivedDate: "2026-12-18", receivedTime: "07.45" },
    );
    assert.deepEqual(
      getDefaultDateAndTimeForTimezone("Asia/Jayapura", lateUtc),
      { receivedDate: "2026-12-18", receivedTime: "08.45" },
    );
  });
});

describe("formatStbNumber", () => {
  it("formats dateKey and sequence with 4-digit zero padding", () => {
    assert.equal(formatStbNumber("20261220", 1), "STB-20261220-0001");
    assert.equal(formatStbNumber("20261220", 42), "STB-20261220-0042");
    assert.equal(formatStbNumber("20261220", 12345), "STB-20261220-12345");
  });
});

describe("formatStbDateIndonesian", () => {
  it("formats ISO YYYY-MM-DD date to Indonesian month format without leading zero day", () => {
    assert.equal(formatStbDateIndonesian("2026-12-19"), "19 Desember 2026");
    assert.equal(formatStbDateIndonesian("2026-01-05"), "5 Januari 2026");
  });
});

describe("validateStbPayload", () => {
  it("accepts valid payload even when noDo and noPo are empty and applies default condition", () => {
    const res = validateStbPayload({
      noDo: "",
      noPo: "",
      receivedDate: "2026-12-19",
      receivedTime: "11:07",
      senderName: "PT. Sentralsari Primasentosa",
      senderAddress: "",
      receiverName: DEFAULT_RECEIVER,
      items: [
        {
          itemName: "Pupuk Urea",
          specification: "50 kg",
          quantity: "40",
          unit: "sak",
          condition: "",
          notes: "",
        },
      ],
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.receivedTime, "11.07");
      assert.equal(res.data.items[0]?.condition, DEFAULT_STB_CONDITION);
      assert.equal(res.data.items[0]?.quantity, 40);
    }
  });

  it("rejects missing required header fields, invalid calendar date, empty items array, or invalid item fields", () => {
    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-12-19",
        receivedTime: "11.00",
        senderName: "",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [{ itemName: "Pupuk", quantity: 10, unit: "sak" }],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "19-12-2026",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [{ itemName: "Pupuk", quantity: 10, unit: "sak" }],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-02-30",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [{ itemName: "Pupuk", quantity: 10, unit: "sak" }],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-12-19",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: "",
        items: [{ itemName: "Pupuk", quantity: 10, unit: "sak" }],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-12-19",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-12-19",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [{ itemName: "Pupuk", quantity: "0", unit: "sak" }],
      }).ok,
      false,
    );

    assert.equal(
      validateStbPayload({
        noDo: "",
        noPo: "",
        receivedDate: "2026-12-19",
        receivedTime: "11.00",
        senderName: "PT Pupuk",
        senderAddress: "",
        receiverName: DEFAULT_RECEIVER,
        items: [{ itemName: "Pupuk", quantity: 10, unit: "" }],
      }).ok,
      false,
    );
  });
});

describe("matchesStbSearch", () => {
  const sampleDoc: StbDocument = {
    id: DOC_ID,
    koperasiId: KOP_ID,
    stbNumber: "STB-20261219-0001",
    noDo: "DO-778",
    noPo: "P354871",
    receivedDate: "2026-12-19",
    receivedTime: "11.07",
    senderName: "PT. Sentralsari Primasentosa",
    senderAddress: "Sidoarjo",
    receiverName: DEFAULT_RECEIVER,
    items: [
      {
        itemName: "Pupuk Urea Subsidi",
        specification: "50 kg",
        quantity: 40,
        unit: "sak",
        condition: "Baik",
        notes: "",
      },
    ],
    createdByName: "",
    receivedByName: "",
    operatorEmail: "admin@kdkmp.id",
    updatedByEmail: null,
    createdAt: "2026-12-19T03:07:00.000Z",
    updatedAt: "2026-12-19T03:07:00.000Z",
    voidedAt: null,
    voidedByEmail: null,
    voidReason: null,
  };

  it("matches stbNumber, noDo, noPo, senderName, receiverName, and nested item fields case-insensitively", () => {
    assert.equal(matchesStbSearch(sampleDoc, ""), true);
    assert.equal(matchesStbSearch(sampleDoc, "0001"), true);
    assert.equal(matchesStbSearch(sampleDoc, "do-778"), true);
    assert.equal(matchesStbSearch(sampleDoc, "p354871"), true);
    assert.equal(matchesStbSearch(sampleDoc, "sentralsari"), true);
    assert.equal(matchesStbSearch(sampleDoc, "desa maju"), true);
    assert.equal(matchesStbSearch(sampleDoc, "pupuk urea"), true);
    assert.equal(matchesStbSearch(sampleDoc, "50 kg"), true);
    assert.equal(matchesStbSearch(sampleDoc, "tidak-ada"), false);
  });
});

describe("print layout helpers", () => {
  it("computes minimum rows for half2 and full layouts and warns above 8 items on half2", () => {
    assert.equal(computePrintRowCount(3, "half2"), 6);
    assert.equal(computePrintRowCount(8, "half2"), 8);
    assert.equal(computePrintRowCount(3, "full"), 9);
    assert.equal(computePrintRowCount(12, "full"), 12);

    assert.equal(shouldWarnHalfSheetOverflow(8, "half2"), false);
    assert.equal(shouldWarnHalfSheetOverflow(9, "half2"), true);
    assert.equal(shouldWarnHalfSheetOverflow(12, "full"), false);
  });

  it("builds PDF/print page title and parses paper/layout parameters safely", () => {
    assert.equal(
      buildStbPrintPageTitle("STB-20261217-0001", "PT. Sentralsari Primasentosa"),
      "STB-20261217-0001 - PT. Sentralsari Primasentosa",
    );
    assert.equal(parsePaperSize("f4"), "f4");
    assert.equal(parsePaperSize("unknown"), "a4");
    assert.equal(parsePaperSize(undefined), "a4");
    assert.equal(parsePrintLayout("full"), "full");
    assert.equal(parsePrintLayout("other"), "half2");
    assert.equal(parsePrintLayout(null), "half2");
  });
});

describe("mapRowToStbDocument", () => {
  it("maps Drizzle StbDocumentRow safely including timestamps and items array", () => {
    const createdAt = new Date("2026-12-17T03:07:00.000Z");
    const updatedAt = new Date("2026-12-17T04:00:00.000Z");
    const mapped = mapRowToStbDocument({
      id: DOC_ID,
      koperasiId: KOP_ID,
      stbNumber: "STB-20261217-0001",
      noDo: "DO-1",
      noPo: "PO-2",
      receivedDate: "2026-12-17",
      receivedTime: "11.07",
      senderName: "PT Pupuk",
      senderAddress: "Sidoarjo",
      receiverName: DEFAULT_RECEIVER,
      items: [
        {
          itemName: "Pupuk Urea",
          specification: "50 kg",
          quantity: 40,
          unit: "sak",
          condition: "Baik",
          notes: "",
        },
      ],
      createdByName: "Siti",
      receivedByName: "Budi",
      operatorUserId: null,
      operatorEmail: "admin@kdkmp.id",
      updatedByEmail: null,
      createdAt,
      updatedAt,
      voidedAt: null,
      voidedByEmail: null,
      voidReason: null,
    });

    assert.equal(mapped.koperasiId, KOP_ID);
    assert.equal(mapped.stbNumber, "STB-20261217-0001");
    assert.equal(mapped.senderName, "PT Pupuk");
    assert.equal(mapped.createdAt, "2026-12-17T03:07:00.000Z");
    assert.equal(mapped.updatedAt, "2026-12-17T04:00:00.000Z");
    assert.equal(mapped.voidedAt, null);
    assert.equal(mapped.items.length, 1);
    assert.equal(mapped.items[0]?.itemName, "Pupuk Urea");
  });
});

describe("search sanitization, LIKE escaping, and mobile print frame classes", () => {
  it("trims and bounds search queries cleanly", () => {
    assert.equal(sanitizeStbSearchQuery("  pupuk  "), "pupuk");
    assert.equal(sanitizeStbSearchQuery("a".repeat(200)).length, 100);
  });

  it("escapes SQL LIKE wildcard characters so user input matches literally", () => {
    assert.equal(escapeLikePattern("50%"), "50\\%");
    assert.equal(escapeLikePattern("DO_1\\2"), "DO\\_1\\\\2");
    assert.equal(escapeLikePattern("pupuk"), "pupuk");
  });

  it("includes screen minimum widths with print:min-w-0 so mobile print previews never crush columns", () => {
    const halfA4 = getPrintSheetFrameClasses("a4", "half2");
    const fullF4 = getPrintSheetFrameClasses("f4", "full");
    assert.equal(halfA4.includes("min-w-[680px]"), true);
    assert.equal(halfA4.includes("print:min-w-0"), true);
    assert.equal(fullF4.includes("min-w-[920px]"), true);
    assert.equal(fullF4.includes("print:min-w-0"), true);
  });
});

describe("optional disclosure helpers", () => {
  it("detects non-default item optional details accurately", () => {
    assert.equal(
      hasStbItemOptionalDetails({
        specification: "",
        condition: "Baik",
        notes: "",
      }),
      false,
    );
    assert.equal(
      hasStbItemOptionalDetails({
        specification: "50 kg",
        condition: "Baik",
        notes: "",
      }),
      true,
    );
    assert.equal(
      hasStbItemOptionalDetails({
        specification: "",
        condition: "Rusak Ringan",
        notes: "",
      }),
      true,
    );
    assert.equal(
      hasStbItemOptionalDetails({
        specification: "",
        condition: "Baik",
        notes: "Segel utuh",
      }),
      true,
    );
  });

  it("detects non-default optional shipment/signer section details against tenant defaultReceiverName", () => {
    assert.equal(
      hasStbOptionalSectionDetails(
        {
          senderAddress: "",
          receiverName: "KDKMP Desa Maju",
          createdByName: "",
          receivedByName: "",
        },
        "KDKMP Desa Maju",
      ),
      false,
    );
    assert.equal(
      hasStbOptionalSectionDetails(
        {
          senderAddress: "",
          receiverName: "Gudang Cabang",
          createdByName: "",
          receivedByName: "",
        },
        "KDKMP Desa Maju",
      ),
      true,
    );
    assert.equal(
      hasStbOptionalSectionDetails(
        {
          senderAddress: "Sidoarjo",
          receiverName: "KDKMP Desa Maju",
          createdByName: "",
          receivedByName: "",
        },
        "KDKMP Desa Maju",
      ),
      true,
    );
    assert.equal(
      hasStbOptionalSectionDetails(
        {
          senderAddress: "",
          receiverName: "KDKMP Desa Maju",
          createdByName: "Siti",
          receivedByName: "",
        },
        "KDKMP Desa Maju",
      ),
      true,
    );
    assert.equal(
      hasStbOptionalSectionDetails(
        {
          senderAddress: "",
          receiverName: "KDKMP Desa Maju",
          createdByName: "",
          receivedByName: "Budi",
        },
        "KDKMP Desa Maju",
      ),
      true,
    );
  });
});
