import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import {
  buildBeneficiariesWorkbook,
  buildJelantahWorkbook,
  buildStbWorkbook,
  buildSubsidyLpjWorkbook,
  sanitizeExcelText,
} from "./excel.ts";

async function loadWorkbook(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(ab);
  return wb;
}

describe("sanitizeExcelText", () => {
  it("neutralizes spreadsheet formula injection prefixes", () => {
    assert.equal(sanitizeExcelText("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
    assert.equal(sanitizeExcelText("+1+1"), "'+1+1");
    assert.equal(sanitizeExcelText("-100"), "'-100");
    assert.equal(sanitizeExcelText("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(sanitizeExcelText("\t=1"), "'\t=1");
    assert.equal(sanitizeExcelText("BUDI SANTOSO"), "BUDI SANTOSO");
    assert.equal(sanitizeExcelText(null), "");
  });
});

describe("Excel workbook builders", () => {
  it("builds multi-sheet Subsidy LPJ workbook with text-formatted NIK/No. KK", async () => {
    const bytes = await buildSubsidyLpjWorkbook({
      koperasiName: "KDKMP Test",
      timezone: "Asia/Makassar",
      rows: [
        {
          createdAt: "2026-12-20T04:00:00.000Z",
          batchId: "b-1",
          batchName: "LPG Des",
          commodityName: "Gas LPG 3 Kg",
          fullName: "=MALICIOUS",
          nik: "6305041234567890",
          noKk: "6305049999888877",
          rtRw: "RT 001 / RW 002",
          category: "RUMAH_TANGGA",
          quantity: 1,
          unit: "Tabung",
          unitPrice: 18500,
          totalPrice: 18500,
          operatorEmail: "admin@kdkmp.id",
          voidedAt: null,
          voidReason: null,
        },
      ],
    });

    assert.equal(bytes[0], 0x50); // 'P'
    assert.equal(bytes[1], 0x4b); // 'K'

    const wb = await loadWorkbook(bytes);
    assert.deepEqual(
      wb.worksheets.map((ws) => ws.name),
      ["Ringkasan Batch", "Detail Penyaluran"],
    );
    const detail = wb.getWorksheet("Detail Penyaluran");
    assert.equal(detail?.getRow(2).getCell(4).value, "'=MALICIOUS");
    assert.equal(detail?.getRow(2).getCell(5).value, "6305041234567890");
    assert.equal(detail?.getRow(2).getCell(5).numFmt, "@");
    assert.equal(detail?.getRow(2).getCell(6).value, "6305049999888877");
  });

  it("builds Beneficiaries workbook cleanly", async () => {
    const bytes = await buildBeneficiariesWorkbook({
      koperasiName: "KDKMP Test",
      timezone: "Asia/Makassar",
      rows: [
        {
          nik: "6305041234567890",
          noKk: null,
          hasValidKk: false,
          fullName: "SITI",
          rtRw: "RT 002",
          category: "UMKM",
          weeklyQuota: 3,
          isActive: true,
          createdAt: "2026-12-20T04:00:00.000Z",
        },
      ],
    });
    const wb = await loadWorkbook(bytes);
    const ws = wb.getWorksheet("Data Warga");
    assert.ok(ws);
    assert.equal(ws.getRow(2).getCell(1).value, "6305041234567890");
    assert.equal(ws.getRow(2).getCell(3).value, "KTP Saja");
  });

  it("builds multi-sheet Bank Jelantah workbook cleanly", async () => {
    const bytes = await buildJelantahWorkbook({
      koperasiName: "KDKMP Test",
      timezone: "Asia/Makassar",
      summary: {
        warehouseLiters: 12.5,
        totalDepositedLiters: 20,
        totalSoldLiters: 7.5,
        circulatingPoints: 50000,
        collectorRevenue: 45000,
      },
      entries: [
        {
          createdAt: "2026-12-20T04:00:00.000Z",
          fullName: "BUDI",
          nikLastFour: "7890",
          entryType: "DEPOSIT",
          liters: 2.5,
          rateSnapshot: 2500,
          rewardItemName: null,
          rewardQty: null,
          points: 6250,
          operatorEmail: "admin@kdkmp.id",
          voidedAt: null,
          voidReason: null,
        },
      ],
      sales: [
        {
          createdAt: "2026-12-20T05:00:00.000Z",
          buyerName: "CV Jelantah",
          liters: 7.5,
          pricePerLiter: 6000,
          totalAmount: 45000,
          note: "Angkut pagi",
          operatorEmail: "admin@kdkmp.id",
          voidedAt: null,
        },
      ],
    });
    const wb = await loadWorkbook(bytes);
    assert.deepEqual(
      wb.worksheets.map((ws) => ws.name),
      ["Ringkasan & Mutasi", "Penjualan Pengepul"],
    );
  });

  it("builds STB archive workbook cleanly", async () => {
    const bytes = await buildStbWorkbook({
      koperasiName: "KDKMP Test",
      timezone: "Asia/Makassar",
      rows: [
        {
          stbNumber: "STB-20261220-0001",
          receivedDate: "2026-12-20",
          receivedTime: "10.30",
          noDo: "DO-1",
          noPo: "PO-1",
          senderName: "PT Agrinas",
          receiverName: "KDKMP Test",
          items: [{ itemName: "Pupuk Urea", quantity: 10, unit: "Sak" }],
          operatorEmail: "admin@kdkmp.id",
          voidedAt: null,
          voidReason: null,
        },
      ],
    });
    const wb = await loadWorkbook(bytes);
    const ws = wb.getWorksheet("Arsip STB");
    assert.ok(ws);
    assert.equal(ws.getRow(2).getCell(1).value, "STB-20261220-0001");
    assert.equal(ws.getRow(2).getCell(9).value, "Pupuk Urea (10 Sak)");
  });
});
