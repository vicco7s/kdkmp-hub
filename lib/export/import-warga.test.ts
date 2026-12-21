import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { buildBeneficiaryTemplateWorkbook } from "./excel.ts";
import { parseBeneficiariesExcelBuffer } from "./import-warga.ts";

describe("parseBeneficiariesExcelBuffer", () => {
  it("round-trips the generated template workbook cleanly", async () => {
    const templateBytes = await buildBeneficiaryTemplateWorkbook("KDKMP Test");
    const result = await parseBeneficiariesExcelBuffer(templateBytes);

    assert.equal(result.totalRows, 2);
    assert.equal(result.errors.length, 0);
    assert.equal(result.duplicateNikCount, 0);
    assert.equal(result.validRows.length, 2);
    assert.equal(result.validRows[0]?.nik, "6305041234567890");
    assert.equal(result.validRows[0]?.category, "RUMAH_TANGGA");
    assert.equal(result.validRows[1]?.rawNoKk, "");
    assert.equal(result.validRows[1]?.category, "UMKM");
  });

  it("reports row errors, skips empty rows, and deduplicates repeated NIKs", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Warga");
    ws.addRow(["NIK", "No. KK", "Nama Lengkap", "RT/RW", "Kategori", "Kuota Dasar"]);
    ws.addRow(["6305041234567890", "", "BUDI LAMA", "RT 001", "RUMAH_TANGGA", 1]);
    ws.addRow(["", "", "", "", "", ""]); // empty row skipped
    ws.addRow(["123", "", "SALAH NIK", "RT 001", "RUMAH_TANGGA", 1]); // invalid NIK
    ws.addRow(["6305041234567892", "999", "SALAH KK", "RT 001", "RUMAH_TANGGA", 1]); // invalid KK
    ws.addRow(["6305041234567890", "6305049999888877", "BUDI BARU", "RT 001", "UMKM", 3]); // duplicate NIK keeps latest

    const buf = new Uint8Array(await wb.xlsx.writeBuffer());
    const result = await parseBeneficiariesExcelBuffer(buf);

    assert.equal(result.totalRows, 4);
    assert.equal(result.duplicateNikCount, 1);
    assert.equal(result.errors.length, 2);
    assert.equal(result.validRows.length, 1);
    assert.equal(result.validRows[0]?.fullName, "BUDI BARU");
    assert.equal(result.validRows[0]?.rawNoKk, "6305049999888877");
    assert.equal(result.validRows[0]?.category, "UMKM");
  });

  it("rejects non-ZIP payloads before ExcelJS parsing", async () => {
    const result = await parseBeneficiariesExcelBuffer(
      new TextEncoder().encode("not an xlsx archive"),
    );
    assert.equal(result.totalRows, 0);
    assert.equal(result.validRows.length, 0);
    assert.equal(result.errors.length, 1);
  });

  it("rejects forged zip-bomb headers before ExcelJS parsing", async () => {
    const buf = new Uint8Array(30 + 46 + 22);
    const view = new DataView(buf.buffer);
    buf[0] = 0x50;
    buf[1] = 0x4b;
    buf[2] = 0x03;
    buf[3] = 0x04;
    view.setUint32(30, 0x02014b50, true);
    view.setUint32(30 + 24, 100 * 1024 * 1024, true); // 100 MB claimed
    view.setUint32(30 + 46, 0x06054b50, true);
    view.setUint16(30 + 46 + 10, 1, true);
    view.setUint32(30 + 46 + 12, 46, true);
    view.setUint32(30 + 46 + 16, 30, true);

    const result = await parseBeneficiariesExcelBuffer(buf);
    assert.equal(result.totalRows, 0);
    assert.equal(result.validRows.length, 0);
    assert.equal(result.errors.length, 1);
  });
});
