import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatDateTimeIndonesia,
  isValidEmail,
  isValidSlug,
  isValidUuid,
  normalizeEmail,
  slugifyKoperasiName,
  validateLogoUrl,
} from "./format.ts";

describe("format and validator helpers", () => {
  it("normalizes and validates emails", () => {
    assert.equal(normalizeEmail("  Admin@Desa.ID "), "admin@desa.id");
    assert.equal(isValidEmail("admin@desa.id"), true);
    assert.equal(isValidEmail("  Ketua.Koperasi+01@desa.go.id "), true);

    assert.equal(isValidEmail(""), false);
    assert.equal(isValidEmail("not-an-email"), false);
    assert.equal(isValidEmail("admin@"), false);
    assert.equal(isValidEmail("@desa.id"), false);
    assert.equal(isValidEmail("admin desa@desa.id"), false);
  });

  it("slugifies koperasi names and validates slugs", () => {
    assert.equal(slugifyKoperasiName("KDKMP Suato Baru!"), "kdkmp-suato-baru");
    assert.equal(
      slugifyKoperasiName("  Koperasi   Desa --- Merah Putih 2026  "),
      "koperasi-desa-merah-putih-2026",
    );
    assert.equal(slugifyKoperasiName("Kafé Desa Élok"), "kafe-desa-elok");

    const longSlug = slugifyKoperasiName("a ".repeat(40));
    assert.ok(longSlug.length <= 60);
    assert.equal(longSlug.endsWith("-"), false);

    assert.equal(isValidSlug("suato-baru"), true);
    assert.equal(isValidSlug("ab"), true);
    assert.equal(isValidSlug("a".repeat(60)), true);

    assert.equal(isValidSlug("a"), false);
    assert.equal(isValidSlug("Suato"), false);
    assert.equal(isValidSlug("a--b"), false);
    assert.equal(isValidSlug("-abc"), false);
    assert.equal(isValidSlug("abc-"), false);
    assert.equal(isValidSlug("a_b"), false);
    assert.equal(isValidSlug("a".repeat(61)), false);
  });

  it("validates logo URLs safely against dangerous schemes", () => {
    assert.deepEqual(validateLogoUrl(""), { ok: true, value: null });
    assert.deepEqual(validateLogoUrl("   "), { ok: true, value: null });
    assert.deepEqual(validateLogoUrl(null), { ok: true, value: null });
    assert.deepEqual(validateLogoUrl(undefined), { ok: true, value: null });
    assert.deepEqual(validateLogoUrl("/assets/logo/kdkmp.png"), {
      ok: true,
      value: "/assets/logo/kdkmp.png",
    });
    assert.deepEqual(validateLogoUrl("  https://cdn.example.com/logo.png  "), {
      ok: true,
      value: "https://cdn.example.com/logo.png",
    });

    assert.equal(validateLogoUrl("javascript:alert(1)").ok, false);
    assert.equal(validateLogoUrl("data:image/svg+xml,<svg/>").ok, false);
    assert.equal(validateLogoUrl("http://insecure.example.com/a.png").ok, false);
    assert.equal(validateLogoUrl("//evil.example.com/a.png").ok, false);
    assert.equal(validateLogoUrl("/assets/../secret.png").ok, false);
    assert.equal(validateLogoUrl("/other/logo.png").ok, false);
  });

  it("validates UUID strings including UUIDv4 and UUIDv7", () => {
    assert.equal(isValidUuid("01950f40-1234-7abc-8def-0123456789ab"), true);
    assert.equal(isValidUuid("550e8400-e29b-41d4-a716-446655440000"), true);
    assert.equal(isValidUuid("not-a-uuid"), false);
    assert.equal(isValidUuid(""), false);
    assert.equal(isValidUuid("550e8400-e29b-41d4-a716-44665544000"), false);
  });

  it("formats ISO datetimes in Indonesian with timezone label", () => {
    const iso = "2026-12-20T01:30:00.000Z";
    const wita = formatDateTimeIndonesia(iso, "Asia/Makassar");
    const wib = formatDateTimeIndonesia(iso, "Asia/Jakarta");
    const wit = formatDateTimeIndonesia(iso, "Asia/Jayapura");
    const defaultTz = formatDateTimeIndonesia(iso);

    assert.match(wita, /WITA$/);
    assert.match(wib, /WIB$/);
    assert.match(wit, /WIT$/);
    assert.equal(defaultTz, wita);
    assert.match(wita, /20/);
    assert.match(wita, /2026/);
    assert.match(wita, /09[.:]30/);
    assert.match(wib, /08[.:]30/);
    assert.match(wit, /10[.:]30/);

    assert.equal(formatDateTimeIndonesia("invalid-date"), "-");
  });
});
