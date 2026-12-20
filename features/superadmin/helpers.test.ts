import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  validateCreateUserInput,
  validateCreditAdjustmentInput,
  validateKoperasiInput,
} from "./helpers.ts";

describe("superadmin validation helpers", () => {
  describe("validateKoperasiInput", () => {
    it("accepts valid koperasi input and normalizes whitespace", () => {
      const result = validateKoperasiInput({
        name: "  KDKMP Suato Baru  ",
        slug: "suato-baru",
        address: "  Desa Suato Baru, Kec. Salam Babaris  ",
        logoUrl: "  https://cdn.example.com/logo.png  ",
        timezone: "Asia/Makassar",
      });

      assert.deepEqual(result, {
        ok: true,
        data: {
          name: "KDKMP Suato Baru",
          slug: "suato-baru",
          address: "Desa Suato Baru, Kec. Salam Babaris",
          logoUrl: "https://cdn.example.com/logo.png",
          timezone: "Asia/Makassar",
        },
      });
    });

    it("auto-generates slug when omitted and allows empty logoUrl", () => {
      const result = validateKoperasiInput({
        name: "KDKMP Harapan Jaya",
        slug: "",
        address: "",
        logoUrl: "",
        timezone: "Asia/Jakarta",
      });

      assert.deepEqual(result, {
        ok: true,
        data: {
          name: "KDKMP Harapan Jaya",
          slug: "kdkmp-harapan-jaya",
          address: "",
          logoUrl: null,
          timezone: "Asia/Jakarta",
        },
      });
    });

    it("accepts local /assets/ logo paths and Asia/Jayapura timezone", () => {
      const result = validateKoperasiInput({
        name: "KDKMP Jayapura Timur",
        slug: "jayapura-timur",
        address: "Kota Jayapura",
        logoUrl: "/assets/logo/kdkmp.png",
        timezone: "Asia/Jayapura",
      });

      assert.equal(result.ok, true);
      if (result.ok) {
        assert.equal(result.data.logoUrl, "/assets/logo/kdkmp.png");
        assert.equal(result.data.timezone, "Asia/Jayapura");
      }
    });

    it("rejects missing or too-short name", () => {
      assert.equal(
        validateKoperasiInput({
          name: " ",
          slug: "desa-uji",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
      assert.equal(
        validateKoperasiInput({
          name: "A",
          slug: "desa-uji",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
    });

    it("rejects invalid slug, invalid timezone, and unsafe logoUrl", () => {
      assert.equal(
        validateKoperasiInput({
          name: "KDKMP Uji",
          slug: "Suato Baru!",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
      assert.equal(
        validateKoperasiInput({
          name: "KDKMP Uji",
          slug: "a--b",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
      assert.equal(
        validateKoperasiInput({
          name: "KDKMP Uji",
          slug: "kdkmp-uji",
          timezone: "Asia/Singapore",
        }).ok,
        false,
      );
      assert.equal(
        validateKoperasiInput({
          name: "KDKMP Uji",
          slug: "kdkmp-uji",
          logoUrl: "javascript:alert(1)",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
      assert.equal(
        validateKoperasiInput({
          name: "KDKMP Uji",
          slug: "kdkmp-uji",
          logoUrl: "http://insecure.example.com/logo.png",
          timezone: "Asia/Makassar",
        }).ok,
        false,
      );
    });
  });

  describe("validateCreditAdjustmentInput", () => {
    it("enforces credit adjustment guards (Review Focus #5)", () => {
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "0",
          entryType: "TOPUP",
          note: "Top up",
        }).ok,
        false,
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "-60",
          entryType: "ADJUSTMENT",
          note: "Koreksi",
        }).ok,
        false,
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "100",
          entryType: "TOPUP",
          note: "ok",
        }).ok,
        false,
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "-10",
          entryType: "TOPUP",
          note: "Harus positif",
        }).ok,
        false,
      );
      assert.deepEqual(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "100",
          entryType: "TOPUP",
          note: "Transfer BCA",
        }),
        {
          ok: true,
          data: {
            delta: 100,
            entryType: "TOPUP",
            note: "Transfer BCA",
          },
        },
      );
    });

    it("handles negative ADJUSTMENT within balance, REFUND sign, decimals, and invalid entryType", () => {
      assert.deepEqual(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "-50",
          entryType: "ADJUSTMENT",
          note: "Koreksi saldo akhir bulan",
        }),
        {
          ok: true,
          data: {
            delta: -50,
            entryType: "ADJUSTMENT",
            note: "Koreksi saldo akhir bulan",
          },
        },
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "-5",
          entryType: "REFUND",
          note: "Pengembalian kredit",
        }).ok,
        false,
      );
      assert.deepEqual(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "15",
          entryType: "REFUND",
          note: "Refund scan gagal",
        }),
        {
          ok: true,
          data: {
            delta: 15,
            entryType: "REFUND",
            note: "Refund scan gagal",
          },
        },
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "10.5",
          entryType: "TOPUP",
          note: "Nilai desimal",
        }).ok,
        false,
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "10",
          entryType: "SCAN_USAGE",
          note: "Manual scan usage ditolak",
        }).ok,
        false,
      );
      assert.equal(
        validateCreditAdjustmentInput({
          currentBalance: 50,
          deltaRaw: "1000001",
          entryType: "TOPUP",
          note: "Terlalu besar",
        }).ok,
        false,
      );
    });
  });

  describe("validateCreateUserInput", () => {
    const validKoperasiId = "01950f40-1234-7abc-8def-0123456789ab";

    it("accepts valid ADMIN and PEGAWAI inputs and normalizes email", () => {
      const result = validateCreateUserInput({
        name: "  Budi Santoso  ",
        email: "  Budi@Desa.ID ",
        password: "password123",
        koperasiId: validKoperasiId,
        role: "ADMIN",
      });

      assert.deepEqual(result, {
        ok: true,
        data: {
          name: "Budi Santoso",
          email: "budi@desa.id",
          password: "password123",
          koperasiId: validKoperasiId,
          role: "ADMIN",
        },
      });

      const pegawaiResult = validateCreateUserInput({
        name: "Siti Aminah",
        email: "siti@desa.id",
        password: "Password!8",
        koperasiId: validKoperasiId,
        role: "PEGAWAI",
      });
      assert.equal(pegawaiResult.ok, true);
    });

    it("rejects short password, invalid email, missing name, invalid UUID, and SUPERADMIN role", () => {
      assert.equal(
        validateCreateUserInput({
          name: "Budi Santoso",
          email: "budi@desa.id",
          password: "short",
          koperasiId: validKoperasiId,
          role: "PEGAWAI",
        }).ok,
        false,
      );
      assert.equal(
        validateCreateUserInput({
          name: "Budi Santoso",
          email: "bukan-email",
          password: "password123",
          koperasiId: validKoperasiId,
          role: "PEGAWAI",
        }).ok,
        false,
      );
      assert.equal(
        validateCreateUserInput({
          name: "  ",
          email: "budi@desa.id",
          password: "password123",
          koperasiId: validKoperasiId,
          role: "PEGAWAI",
        }).ok,
        false,
      );
      assert.equal(
        validateCreateUserInput({
          name: "Budi Santoso",
          email: "budi@desa.id",
          password: "password123",
          koperasiId: "not-a-uuid",
          role: "PEGAWAI",
        }).ok,
        false,
      );
      assert.equal(
        validateCreateUserInput({
          name: "Budi Santoso",
          email: "budi@desa.id",
          password: "password123",
          koperasiId: validKoperasiId,
          role: "SUPERADMIN",
        }).ok,
        false,
      );
    });
  });
});
