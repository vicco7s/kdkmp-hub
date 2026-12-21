import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MIN_SIGNUP_FORM_FILL_MS,
  normalizeRegistrationCode,
  normalizeRequestedKoperasiName,
  validateRegistrationCodeSetting,
  validateRequestedKoperasiName,
  verifySignUpAntiSpamChecks,
} from "./signup-guards.ts";

describe("requestedKoperasiName validation", () => {
  it("normalizes surrounding and internal whitespace", () => {
    assert.equal(
      normalizeRequestedKoperasiName("  KDKMP   Desa\tSuato  Baru "),
      "KDKMP Desa Suato Baru",
    );
  });

  it("rejects empty or 1-character names", () => {
    const empty = validateRequestedKoperasiName("   ");
    assert.equal(empty.ok, false);
    const short = validateRequestedKoperasiName("A");
    assert.equal(short.ok, false);
  });

  it("rejects names longer than 120 characters", () => {
    const long = validateRequestedKoperasiName("A".repeat(121));
    assert.equal(long.ok, false);
  });

  it("accepts valid KDKMP origin names", () => {
    const res = validateRequestedKoperasiName("  KDKMP   Suato Baru ");
    assert.deepEqual(res, { ok: true, value: "KDKMP Suato Baru" });
  });
});

describe("registration code validation", () => {
  it("normalizes to trimmed uppercase", () => {
    assert.equal(normalizeRegistrationCode("  kdkmp-2026 "), "KDKMP-2026");
  });

  it("allows empty string to disable registration code", () => {
    assert.deepEqual(validateRegistrationCodeSetting("   "), {
      ok: true,
      value: "",
    });
  });

  it("accepts valid alphanumeric, dash, and underscore codes", () => {
    assert.deepEqual(validateRegistrationCodeSetting("kdkmp_2026-tapin"), {
      ok: true,
      value: "KDKMP_2026-TAPIN",
    });
  });

  it("rejects too-short, too-long, or symbol-containing codes", () => {
    assert.equal(validateRegistrationCodeSetting("ab").ok, false);
    assert.equal(validateRegistrationCodeSetting("A".repeat(41)).ok, false);
    assert.equal(validateRegistrationCodeSetting("KODE SPASI").ok, false);
    assert.equal(validateRegistrationCodeSetting("KODE@2026").ok, false);
  });
});

describe("verifySignUpAntiSpamChecks", () => {
  const baseTime = 1_700_000_000_000;

  it("rejects when honeypot field is filled", () => {
    const res = verifySignUpAntiSpamChecks({
      honeypotValue: "https://spam.example",
      formRenderedAtRaw: String(baseTime - 10_000),
      nowMs: baseTime,
      submittedCode: "KDKMP-2026",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: false,
    });
    assert.equal(res.ok, false);
  });

  it("rejects submissions faster than MIN_SIGNUP_FORM_FILL_MS", () => {
    const res = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - (MIN_SIGNUP_FORM_FILL_MS - 100)),
      nowMs: baseTime,
      submittedCode: "KDKMP-2026",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: false,
    });
    assert.equal(res.ok, false);
  });

  it("accepts normal timing with matching code (case-insensitive)", () => {
    const res = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - 5_000),
      nowMs: baseTime,
      submittedCode: " kdkmp-2026 ",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: false,
    });
    assert.deepEqual(res, { ok: true });
  });

  it("rejects missing or mismatched registration code when no pending invite", () => {
    const missing = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - 5_000),
      nowMs: baseTime,
      submittedCode: "",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: false,
    });
    assert.equal(missing.ok, false);

    const wrong = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - 5_000),
      nowMs: baseTime,
      submittedCode: "SALAH-9999",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: false,
    });
    assert.equal(wrong.ok, false);
  });

  it("bypasses registration code check when email has a pending invite", () => {
    const res = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - 5_000),
      nowMs: baseTime,
      submittedCode: "",
      requiredCode: "KDKMP-2026",
      hasPendingInvite: true,
    });
    assert.deepEqual(res, { ok: true });
  });

  it("disables registration code check when requiredCode is empty", () => {
    const res = verifySignUpAntiSpamChecks({
      honeypotValue: "",
      formRenderedAtRaw: String(baseTime - 5_000),
      nowMs: baseTime,
      submittedCode: "",
      requiredCode: "",
      hasPendingInvite: false,
    });
    assert.deepEqual(res, { ok: true });
  });
});
