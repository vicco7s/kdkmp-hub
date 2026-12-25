import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCanvasEncodeLadder,
  buildVisionOpenRouterRequestBody,
  checkVisionScanCooldown,
  classifyScannedIdentityDocument,
  extractJsonObject,
  IDENTITY_DOCUMENT_PROMPT,
  isValidBase64ImageDataUrl,
  KTP_KK_COMBINED_PROMPT,
  touchVisionScanCooldown,
  validateCreditAdjustmentSign,
} from "./vision-helpers.ts";

describe("validateCreditAdjustmentSign", () => {
  it("enforces SCAN_USAGE negative and TOPUP/REFUND positive signs", () => {
    assert.equal(validateCreditAdjustmentSign("SCAN_USAGE", -1).ok, true);
    assert.equal(validateCreditAdjustmentSign("SCAN_USAGE", 1).ok, false);
    assert.equal(validateCreditAdjustmentSign("TOPUP", 10).ok, true);
    assert.equal(validateCreditAdjustmentSign("TOPUP", -5).ok, false);
    assert.equal(validateCreditAdjustmentSign("REFUND", 1).ok, true);
    assert.equal(validateCreditAdjustmentSign("REFUND", -1).ok, false);
    assert.equal(validateCreditAdjustmentSign("ADJUSTMENT", -5).ok, true);
    assert.equal(validateCreditAdjustmentSign("ADJUSTMENT", 5).ok, true);
  });

  it("rejects zero, non-integer, and out-of-range deltas", () => {
    assert.equal(validateCreditAdjustmentSign("ADJUSTMENT", 0).ok, false);
    assert.equal(validateCreditAdjustmentSign("TOPUP", 1.5).ok, false);
    assert.equal(validateCreditAdjustmentSign("TOPUP", 1_000_001).ok, false);
    assert.equal(validateCreditAdjustmentSign("ADJUSTMENT", -1_000_001).ok, false);
  });
});

describe("isValidBase64ImageDataUrl & buildCanvasEncodeLadder", () => {
  it("accepts valid jpeg/png/webp data URLs and rejects invalid inputs", () => {
    assert.equal(
      isValidBase64ImageDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="),
      true,
    );
    assert.equal(
      isValidBase64ImageDataUrl("data:image/png;base64,iVBORw0KGgo="),
      true,
    );
    assert.equal(isValidBase64ImageDataUrl("https://example.com/ktp.jpg"), false);
    assert.equal(isValidBase64ImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
    assert.equal(isValidBase64ImageDataUrl(""), false);
  });

  it("keeps KK and KTP+KK at 1600px (higher than KTP) at step 0", () => {
    const ktp = buildCanvasEncodeLadder("ktp");
    const ktpKk = buildCanvasEncodeLadder("ktp_kk");
    const kk = buildCanvasEncodeLadder("kk");
    assert.equal(kk[0]?.maxDimension, 1600);
    assert.equal(ktpKk[0]?.maxDimension, 1600);
    assert.ok((ktpKk[0]?.maxDimension ?? 0) > (ktp[0]?.maxDimension ?? 0));
  });
});

describe("extractJsonObject", () => {
  it("parses raw JSON and markdown fenced JSON", () => {
    assert.deepEqual(extractJsonObject('{"doc_type":"KTP","nik":"123"}'), {
      doc_type: "KTP",
      nik: "123",
    });
    assert.deepEqual(
      extractJsonObject('```json\n{"doc_type":"KK","no_kk":"999"}\n```'),
      { doc_type: "KK", no_kk: "999" },
    );
    assert.throws(() => extractJsonObject("tidak ada json di sini"));
  });
});

describe("classifyScannedIdentityDocument", () => {
  it("enforces strict KTP separation and resolves existing NIK status", () => {
    const existing = new Map<string, string | null>([
      ["6305041111111111", "0000011111111111"],
      ["6305042222222222", "6305049999888877"],
    ]);

    const resNew = classifyScannedIdentityDocument({
      rawDocType: "KTP",
      rawNik: "6305040000000001",
      rawNoKk: "6305048888777766",
      rawFullName: "budi santoso",
      rawRtRw: "rt 001 / rw 002",
      rawAddress: "  JL.   RAYA DESA  NO. 5  ",
      rawFamilyMembers: [{ nik: "6305040000000001", full_name: "BUDI", hubungan: "Kepala" }],
      existingNoKkByNik: existing,
    });
    assert.equal(resNew.docType, "KTP");
    assert.equal(resNew.noKk, "");
    assert.equal(resNew.address, "JL. RAYA DESA NO. 5");
    assert.deepEqual(resNew.familyMembers, []);
    assert.equal(resNew.existingNikStatus, "new");

    const resKtpOnly = classifyScannedIdentityDocument({
      rawDocType: "KTP",
      rawNik: "6305041111111111",
      rawNoKk: "",
      rawFullName: "SITI",
      rawRtRw: "RT 002 / RW 001",
      rawFamilyMembers: [],
      existingNoKkByNik: existing,
    });
    assert.equal(resKtpOnly.existingNikStatus, "ktp_only");
    assert.equal(resKtpOnly.noKk, "");

    const resValidKk = classifyScannedIdentityDocument({
      rawDocType: "KTP",
      rawNik: "6305042222222222",
      rawNoKk: "",
      rawFullName: "AHMAD",
      rawRtRw: "RT 003 / RW 001",
      rawFamilyMembers: [],
      existingNoKkByNik: existing,
    });
    assert.equal(resValidKk.existingNikStatus, "valid_kk");
    assert.equal(resValidKk.noKk, "6305049999888877");
  });

  it("extracts concise KTP+KK fields with empty familyMembers and NIK status", () => {
    const existing = new Map<string, string | null>([
      ["6305047777777777", "0000077777777777"],
    ]);

    const res = classifyScannedIdentityDocument({
      scanType: "ktp_kk",
      rawDocType: "KTP_KK",
      rawNik: "6305047777777777",
      rawNoKk: "6305049999888877",
      rawFullName: "sri wahyuni",
      rawRtRw: "rt 003 / rw 002",
      rawAddress: "  JL. MERPATI  NO. 9 ",
      rawFamilyMembers: [
        { nik: "6305041111111111", full_name: "ANAK", hubungan: "Anak" },
      ],
      existingNoKkByNik: existing,
    });

    assert.equal(res.docType, "KTP_KK");
    assert.equal(res.noKk, "6305049999888877");
    assert.equal(res.nik, "6305047777777777");
    assert.equal(res.fullName, "SRI WAHYUNI");
    assert.equal(res.rtRw, "RT 003 / RW 002");
    assert.equal(res.address, "JL. MERPATI NO. 9");
    assert.deepEqual(res.familyMembers, []);
    assert.equal(res.existingNikStatus, "ktp_only");
  });

  it("sorts KK members and protects members belonging to another valid KK", () => {
    const existing = new Map<string, string | null>([
      ["6305040000000002", "0000000000000002"], // ktp_only -> upgrade, selected
      ["6305040000000003", "6305049999888877"], // same_kk -> selected
      ["6305040000000004", "6305045555444433"], // other_valid_kk -> NOT selected
    ]);

    const res = classifyScannedIdentityDocument({
      rawDocType: "KK",
      rawNik: "6305040000000001",
      rawNoKk: "6305049999888877",
      rawFullName: "KEPALA",
      rawRtRw: "RT 001 / RW 002",
      rawAddress: "DUSUN  MAKMUR   BLOK  B",
      rawFamilyMembers: [
        { nik: "6305040000000004", full_name: "ANAK LAIN", hubungan: "Anak" },
        { nik: "6305040000000002", full_name: "ISTRI", hubungan: "Istri" },
        { nik: "6305040000000001", full_name: "KEPALA", hubungan: "Kepala Keluarga" },
        { nik: "6305040000000003", full_name: "ANAK SAMA", hubungan: "Anak" },
      ],
      existingNoKkByNik: existing,
    });

    assert.equal(res.docType, "KK");
    assert.equal(res.address, "DUSUN MAKMUR BLOK B");
    assert.equal(res.familyMembers.length, 4);
    assert.equal(res.familyMembers[0]?.hubungan, "Kepala Keluarga");
    assert.equal(res.familyMembers[0]?.kkStatus, "new");
    assert.equal(res.familyMembers[0]?.defaultSelected, true);

    const istri = res.familyMembers.find((m) => m.nik === "6305040000000002");
    assert.equal(istri?.kkStatus, "ktp_only");
    assert.equal(istri?.defaultSelected, true);

    const same = res.familyMembers.find((m) => m.nik === "6305040000000003");
    assert.equal(same?.kkStatus, "same_kk");
    assert.equal(same?.defaultSelected, true);

    const other = res.familyMembers.find((m) => m.nik === "6305040000000004");
    assert.equal(other?.kkStatus, "other_valid_kk");
    assert.equal(other?.existingNoKkLastFour, "4433");
    assert.equal(other?.defaultSelected, false);
  });
});

describe("buildVisionOpenRouterRequestBody & cooldown", () => {
  it("always sets strict Zero Data Retention provider flags", () => {
    const ktpBody = buildVisionOpenRouterRequestBody({
      scanType: "ktp",
      base64Image: "data:image/jpeg;base64,AAAA",
      configuredModel: "qwen/qwen3-vl-30b-a3b-instruct",
    });
    assert.deepEqual(ktpBody.provider, { data_collection: "deny", zdr: true });
    assert.equal(ktpBody.max_tokens, 800);
    assert.equal(ktpBody.messages[0]?.content[1]?.image_url?.detail, "auto");

    const kkBody = buildVisionOpenRouterRequestBody({
      scanType: "kk",
      base64Image: "data:image/jpeg;base64,BBBB",
      configuredModel: "qwen/qwen3-vl-30b-a3b-instruct",
    });
    assert.deepEqual(kkBody.provider, { data_collection: "deny", zdr: true });
    assert.equal(kkBody.max_tokens, 1500);
    assert.equal(kkBody.messages[0]?.content[1]?.image_url?.detail, "high");
    assert.ok(Array.isArray(kkBody.models) && kkBody.models.length >= 2);
    const ktpKkBody = buildVisionOpenRouterRequestBody({
      scanType: "ktp_kk",
      base64Image: "data:image/jpeg;base64,CCCC",
      configuredModel: "qwen/qwen3-vl-30b-a3b-instruct",
    });
    assert.deepEqual(ktpKkBody.provider, { data_collection: "deny", zdr: true });
    assert.equal(ktpKkBody.max_tokens, 700);
    assert.equal(ktpKkBody.messages[0]?.content[1]?.image_url?.detail, "high");
    assert.ok(Array.isArray(ktpKkBody.models) && ktpKkBody.models.length >= 2);
    assert.ok(KTP_KK_COMBINED_PROMPT.includes("KARTU KELUARGA"));
    assert.ok(IDENTITY_DOCUMENT_PROMPT.includes('"address"'));
  });

  it("enforces cooldown window cleanly", () => {
    const map = new Map<string, number>();
    assert.deepEqual(checkVisionScanCooldown(map, "k1", 10_000, 5_000), {
      allowed: true,
      waitSeconds: 0,
    });
    touchVisionScanCooldown(map, "k1", 10_000);
    assert.deepEqual(checkVisionScanCooldown(map, "k1", 12_100, 5_000), {
      allowed: false,
      waitSeconds: 3,
    });
    assert.deepEqual(checkVisionScanCooldown(map, "k1", 15_000, 5_000), {
      allowed: true,
      waitSeconds: 0,
    });
  });
});
