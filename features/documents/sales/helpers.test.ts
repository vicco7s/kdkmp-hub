import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSalesProofFileName,
  calculateSalesTotals,
  formatThreeLinksTsv,
  getMonthDateBounds,
  getMonthFolderFromDate,
  isValidGasWebAppUrl,
  parseRupiahInput,
  validateSalesReportInput,
} from "./helpers.ts";

describe("sales report helpers", () => {
  it("calculates totalOmzet and selisih accurately including negative selisih", () => {
    assert.deepEqual(calculateSalesTotals(1_500_000, 350_000, 1_500_000), {
      totalOmzet: 1_850_000,
      selisih: 0,
    });
    assert.deepEqual(calculateSalesTotals(1_200_000, 200_000, 1_000_000), {
      totalOmzet: 1_400_000,
      selisih: 200_000,
    });
    assert.deepEqual(calculateSalesTotals(800_000, 100_000, 1_000_000), {
      totalOmzet: 900_000,
      selisih: -200_000,
    });
    assert.deepEqual(calculateSalesTotals(0, 0, 0), {
      totalOmzet: 0,
      selisih: 0,
    });
  });

  it("formats 3 proof links as TSV without emitting literal null strings", () => {
    assert.equal(
      formatThreeLinksTsv(
        "https://drive.google.com/a",
        "https://drive.google.com/b",
        "https://drive.google.com/c",
      ),
      "https://drive.google.com/a\thttps://drive.google.com/b\thttps://drive.google.com/c",
    );
    assert.equal(
      formatThreeLinksTsv(
        "https://drive.google.com/a",
        null,
        "https://drive.google.com/c",
      ),
      "https://drive.google.com/a\t\thttps://drive.google.com/c",
    );
    assert.equal(
      formatThreeLinksTsv(null, "  https://drive.google.com/b  ", undefined),
      "\thttps://drive.google.com/b\t",
    );
    const allEmpty = formatThreeLinksTsv(null, undefined, "   ");
    assert.equal(allEmpty, "\t\t");
    assert.equal(allEmpty.includes("null"), false);

    assert.equal(
      formatThreeLinksTsv(
        "https://drive.google.com/a\tbad",
        "https://drive.google.com/b\nbad",
        "https://drive.google.com/c\r\n",
      ),
      "https://drive.google.com/a bad\thttps://drive.google.com/b bad\thttps://drive.google.com/c",
    );
  });

  it("validates Google Apps Script Web App URL strictly", () => {
    assert.equal(
      isValidGasWebAppUrl(
        "https://script.google.com/macros/s/AKfycbx1234567890_abc-DEF/exec",
      ),
      true,
    );
    assert.equal(
      isValidGasWebAppUrl(
        "http://script.google.com/macros/s/AKfycbx1234567890_abc-DEF/exec",
      ),
      false,
    );
    assert.equal(
      isValidGasWebAppUrl(
        "https://script.google.com/macros/s/AKfycbx1234567890_abc-DEF/dev",
      ),
      false,
    );
    assert.equal(
      isValidGasWebAppUrl(
        "https://script.google.com/macros/s/AKfycbx1234567890_abc-DEF/exec?foo=bar",
      ),
      false,
    );
    assert.equal(
      isValidGasWebAppUrl(
        "https://evil.example.com/macros/s/AKfycbx1234567890_abc-DEF/exec",
      ),
      false,
    );
    assert.equal(isValidGasWebAppUrl(""), false);
  });

  it("builds file names, month folders, and exact month date bounds", () => {
    assert.equal(
      buildSalesProofFileName("2026-12-26", "setoran"),
      "2026-12-26_setoran.jpg",
    );
    assert.equal(getMonthFolderFromDate("2026-12-26"), "2026-12");
    assert.deepEqual(getMonthDateBounds("2024-02"), {
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    });
    assert.deepEqual(getMonthDateBounds("2026-02"), {
      startDate: "2026-02-01",
      endDate: "2026-02-28",
    });
    assert.equal(getMonthDateBounds("2026-13"), null);
  });

  it("parses Rupiah strings and validates full sales report input", () => {
    assert.equal(parseRupiahInput(""), 0);
    assert.equal(parseRupiahInput("Rp 1.250.000"), 1_250_000);
    assert.equal(parseRupiahInput("-5000"), null);
    assert.equal(parseRupiahInput("abc"), null);

    const valid = validateSalesReportInput({
      reportDate: "2026-12-26",
      tunai: "1.000.000",
      nonTunai: "250.000",
      transfer: "800.000",
      keterangan: "Belum Di TF",
      buktiSetoranUrl: "https://drive.google.com/file/d/abc/view",
      buktiStrukUrl: "",
      buktiEdcUrl: "  ",
      catatan: "  Setoran sebagian  ",
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.totalOmzet, 1_250_000);
      assert.equal(valid.data.selisih, 200_000);
      assert.equal(valid.data.buktiStrukUrl, null);
      assert.equal(valid.data.buktiEdcUrl, null);
      assert.equal(valid.data.catatan, "Setoran sebagian");
    }

    const badUrl = validateSalesReportInput({
      reportDate: "2026-12-26",
      tunai: "0",
      nonTunai: "0",
      transfer: "0",
      keterangan: "Transfer",
      buktiSetoranUrl: "http://insecure.example.com/file",
    });
    assert.equal(badUrl.ok, false);
  });
});
