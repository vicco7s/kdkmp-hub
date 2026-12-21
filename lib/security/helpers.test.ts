import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import {
  extractClientIp,
  maskNikForPublic,
  resolveCanonicalAppOrigin,
  validateZipArchiveSafety,
} from "./helpers.ts";

function fakeHeaders(map: Record<string, string>): Pick<Headers, "get"> {
  const lower = new Map(
    Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    get: (name: string) => lower.get(name.toLowerCase()) ?? null,
  };
}

function buildSyntheticZip(uncompressedSize: number, entries = 1): Uint8Array {
  const cdEntrySize = 46;
  const cdSize = cdEntrySize * entries;
  const localHeaderSize = 30;
  const cdOffset = localHeaderSize;
  const eocdSize = 22;
  const totalLen = localHeaderSize + cdSize + eocdSize;

  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);

  // Local file header PK\x03\x04
  buf[0] = 0x50;
  buf[1] = 0x4b;
  buf[2] = 0x03;
  buf[3] = 0x04;

  // Central directory headers
  for (let i = 0; i < entries; i += 1) {
    const off = cdOffset + i * cdEntrySize;
    view.setUint32(off, 0x02014b50, true);
    view.setUint32(off + 24, uncompressedSize, true);
    view.setUint16(off + 28, 0, true); // nameLen
    view.setUint16(off + 30, 0, true); // extraLen
    view.setUint16(off + 32, 0, true); // commentLen
  }

  // End of Central Directory
  const eocdOff = cdOffset + cdSize;
  view.setUint32(eocdOff, 0x06054b50, true);
  view.setUint16(eocdOff + 10, entries, true);
  view.setUint32(eocdOff + 12, cdSize, true);
  view.setUint32(eocdOff + 16, cdOffset, true);

  return buf;
}

describe("extractClientIp", () => {
  it("prefers trusted proxy headers over x-forwarded-for", () => {
    const hdrs = fakeHeaders({
      "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
      "cf-connecting-ip": "198.51.100.2",
      "x-real-ip": "192.0.2.5",
      "x-forwarded-for": "1.1.1.1, 2.2.2.2",
    });
    assert.equal(extractClientIp(hdrs), "203.0.113.10");
  });

  it("uses the last x-forwarded-for entry to resist client spoofing", () => {
    const hdrs = fakeHeaders({
      "x-forwarded-for": "1.2.3.4, 203.0.113.99",
    });
    assert.equal(extractClientIp(hdrs), "203.0.113.99");
  });

  it("sanitizes unexpected characters and falls back cleanly", () => {
    assert.equal(extractClientIp(fakeHeaders({})), "anon-client");
    assert.equal(
      extractClientIp(fakeHeaders({ "x-real-ip": "203.0.113.5;drop" })),
      "203.0.113.5",
    );
  });
});

describe("maskNikForPublic", () => {
  it("masks the first 12 digits and keeps last 4 digits", () => {
    assert.equal(maskNikForPublic("6305041234567890"), "••••••••••••7890");
    assert.equal(maskNikForPublic("6305-0412-3456-7890"), "••••••••••••7890");
  });

  it("fully masks malformed values", () => {
    assert.equal(maskNikForPublic("12345"), "••••••••••••");
  });
});

describe("resolveCanonicalAppOrigin", () => {
  it("prefers valid NEXT_PUBLIC_APP_URL in both dev and prod", () => {
    assert.equal(
      resolveCanonicalAppOrigin({
        envAppUrl: "https://hub.kdkmp.desa.id/some/path",
        hostHeader: "evil.example",
        protoHeader: "http",
        isProduction: true,
      }),
      "https://hub.kdkmp.desa.id",
    );
  });

  it("ignores host header in production when env URL is missing", () => {
    assert.equal(
      resolveCanonicalAppOrigin({
        envAppUrl: undefined,
        hostHeader: "phishing.example",
        protoHeader: "https",
        isProduction: true,
      }),
      "https://localhost",
    );
  });

  it("allows safe localhost host header in development", () => {
    assert.equal(
      resolveCanonicalAppOrigin({
        envAppUrl: "",
        hostHeader: "localhost:3000",
        protoHeader: null,
        isProduction: false,
      }),
      "http://localhost:3000",
    );
  });
});

describe("validateZipArchiveSafety", () => {
  it("accepts a real ExcelJS workbook archive", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Data").addRow(["NIK", "Nama"]);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const result = validateZipArchiveSafety(bytes);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.ok(result.entryCount > 0);
      assert.ok(result.totalUncompressedBytes > 0);
    }
  });

  it("rejects non-ZIP bytes", () => {
    const result = validateZipArchiveSafety(new TextEncoder().encode("not a zip"));
    assert.equal(result.ok, false);
  });

  it("rejects forged oversized uncompressedSize (zip bomb)", () => {
    const bomb = buildSyntheticZip(50 * 1024 * 1024, 1);
    const result = validateZipArchiveSafety(bomb);
    assert.equal(result.ok, false);
  });

  it("rejects archives exceeding max entry count", () => {
    const manyEntries = buildSyntheticZip(100, 205);
    const result = validateZipArchiveSafety(manyEntries);
    assert.equal(result.ok, false);
  });
});
