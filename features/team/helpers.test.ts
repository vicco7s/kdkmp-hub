import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ANTI_ENUMERATION_INVITE_ERROR,
  evaluateTeamInviteTarget,
  validateInvitePegawaiInput,
} from "./helpers.ts";

const KOP_A = "01950000-0000-7000-8000-000000000001";
const KOP_B = "01950000-0000-7000-8000-000000000002";
const USER_1 = "01950000-0000-7000-8000-000000000010";
const INVITE_1 = "01950000-0000-7000-8000-000000000020";

describe("team invite helpers", () => {
  describe("evaluateTeamInviteTarget (Spec §6.3)", () => {
    it("creates a pending invite for an unknown email with no pending invite", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: null,
        existingMemberships: [],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, { action: "CREATE_PENDING_INVITE" });
    });

    it("activates an existing /pending user (USER, active, zero memberships) immediately", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "ACTIVATE_IMMEDIATELY",
        userId: USER_1,
        existingSameKoperasiInviteId: null,
      });
    });

    it("activates an existing /pending user and reuses a pending invite in the same KDKMP", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [],
        existingPendingInvite: {
          id: INVITE_1,
          koperasiId: KOP_A,
        },
      });

      assert.deepEqual(decision, {
        action: "ACTIVATE_IMMEDIATELY",
        userId: USER_1,
        existingSameKoperasiInviteId: INVITE_1,
      });
    });

    it("rejects a DISABLED PEGAWAI in the same KDKMP with an explicit Aktifkan Kembali hint", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [
          {
            koperasiId: KOP_A,
            role: "PEGAWAI",
            status: "DISABLED",
          },
        ],
        existingPendingInvite: null,
      });

      assert.equal(decision.action, "REJECT_SAME_KOPERASI_DISABLED");
      if (decision.action === "REJECT_SAME_KOPERASI_DISABLED") {
        assert.match(decision.message, /Aktifkan Kembali/);
      }
    });

    it("rejects an ACTIVE PEGAWAI or ADMIN already in the same KDKMP", () => {
      for (const role of ["PEGAWAI", "ADMIN"] as const) {
        const decision = evaluateTeamInviteTarget({
          targetKoperasiId: KOP_A,
          existingProfile: {
            userId: USER_1,
            globalRole: "USER",
            isActive: true,
          },
          existingMemberships: [
            {
              koperasiId: KOP_A,
              role,
              status: "ACTIVE",
            },
          ],
          existingPendingInvite: null,
        });

        assert.equal(decision.action, "REJECT_ALREADY_MEMBER");
      }
    });

    it("rejects a duplicate pending invite in the same KDKMP when profile does not exist", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: null,
        existingMemberships: [],
        existingPendingInvite: {
          id: INVITE_1,
          koperasiId: KOP_A,
        },
      });

      assert.equal(decision.action, "REJECT_ALREADY_INVITED");
    });

    it("rejects SUPERADMIN email with the EXACT anti-enumeration message", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "SUPERADMIN",
          isActive: true,
        },
        existingMemberships: [],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message:
          "Email ini tidak dapat ditambahkan saat ini. Hubungi Superadmin jika perlu memindahkan akun dari KDKMP lain.",
      });
    });

    it("rejects ACTIVE member in another KDKMP with the EXACT anti-enumeration message", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [
          {
            koperasiId: KOP_B,
            role: "PEGAWAI",
            status: "ACTIVE",
          },
        ],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });

    it("rejects DISABLED member in another KDKMP with the EXACT anti-enumeration message", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [
          {
            koperasiId: KOP_B,
            role: "ADMIN",
            status: "DISABLED",
          },
        ],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });

    it("rejects PENDING invite in another KDKMP with the EXACT anti-enumeration message (unknown or /pending email)", () => {
      const decisionUnknown = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: null,
        existingMemberships: [],
        existingPendingInvite: {
          id: INVITE_1,
          koperasiId: KOP_B,
        },
      });
      assert.deepEqual(decisionUnknown, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });

      const decisionPendingUser = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [],
        existingPendingInvite: {
          id: INVITE_1,
          koperasiId: KOP_B,
        },
      });
      assert.deepEqual(decisionPendingUser, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });

    it("rejects globally banned user (isActive: false) with the EXACT anti-enumeration message", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: false,
        },
        existingMemberships: [],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });

    it("rejects DISABLED ADMIN in the same KDKMP with the EXACT anti-enumeration message", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [
          {
            koperasiId: KOP_A,
            role: "ADMIN",
            status: "DISABLED",
          },
        ],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });

    it("prioritizes cross-KDKMP anti-enumeration over same-KDKMP DISABLED PEGAWAI", () => {
      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: KOP_A,
        existingProfile: {
          userId: USER_1,
          globalRole: "USER",
          isActive: true,
        },
        existingMemberships: [
          {
            koperasiId: KOP_A,
            role: "PEGAWAI",
            status: "DISABLED",
          },
          {
            koperasiId: KOP_B,
            role: "PEGAWAI",
            status: "ACTIVE",
          },
        ],
        existingPendingInvite: null,
      });

      assert.deepEqual(decision, {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      });
    });
  });

  describe("validateInvitePegawaiInput", () => {
    it("normalizes email and trims optional fullName", () => {
      const result = validateInvitePegawaiInput({
        email: "  Budi.Santoso@Desa.ID  ",
        fullName: "  Budi Santoso  ",
      });

      assert.deepEqual(result, {
        ok: true,
        data: {
          email: "budi.santoso@desa.id",
          fullName: "Budi Santoso",
        },
      });
    });

    it("allows empty fullName", () => {
      const result = validateInvitePegawaiInput({
        email: "pegawai@desa.id",
        fullName: "   ",
      });

      assert.deepEqual(result, {
        ok: true,
        data: {
          email: "pegawai@desa.id",
          fullName: "",
        },
      });
    });

    it("rejects invalid email and overly long fullName", () => {
      assert.equal(
        validateInvitePegawaiInput({ email: "bukan-email", fullName: "" }).ok,
        false,
      );
      assert.equal(
        validateInvitePegawaiInput({
          email: "pegawai@desa.id",
          fullName: "A".repeat(121),
        }).ok,
        false,
      );
    });
  });
});
