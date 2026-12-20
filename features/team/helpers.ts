import type {
  GlobalRole,
  KoperasiRole,
  MembershipStatus,
} from "../../lib/auth/modules.ts";
import { isValidEmail, normalizeEmail } from "../../lib/format.ts";

export const ANTI_ENUMERATION_INVITE_ERROR =
  "Email ini tidak dapat ditambahkan saat ini. Hubungi Superadmin jika perlu memindahkan akun dari KDKMP lain.";

export type TeamInviteTargetInput = {
  targetKoperasiId: string;
  existingProfile: {
    userId: string;
    globalRole: GlobalRole;
    isActive: boolean;
  } | null;
  existingMemberships: readonly {
    koperasiId: string;
    role: KoperasiRole;
    status: MembershipStatus;
  }[];
  existingPendingInvite: {
    id: string;
    koperasiId: string;
  } | null;
};

export type TeamInviteDecision =
  | { action: "CREATE_PENDING_INVITE" }
  | {
      action: "ACTIVATE_IMMEDIATELY";
      userId: string;
      existingSameKoperasiInviteId: string | null;
    }
  | { action: "REJECT_SAME_KOPERASI_DISABLED"; message: string }
  | { action: "REJECT_ALREADY_MEMBER"; message: string }
  | { action: "REJECT_ALREADY_INVITED"; message: string }
  | { action: "REJECT_GENERIC"; message: string };

/**
 * Pure Spec §6.3 evaluator determining how a KDKMP Admin's team invite request
 * should be handled while preventing cross-tenant account enumeration.
 */
export function evaluateTeamInviteTarget(
  input: TeamInviteTargetInput,
): TeamInviteDecision {
  const {
    targetKoperasiId,
    existingProfile,
    existingMemberships,
    existingPendingInvite,
  } = input;

  // Check cross-tenant pending invite first so no state leaks across villages.
  if (
    existingPendingInvite &&
    existingPendingInvite.koperasiId !== targetKoperasiId
  ) {
    return {
      action: "REJECT_GENERIC",
      message: ANTI_ENUMERATION_INVITE_ERROR,
    };
  }

  // Also reject any cross-tenant membership (ACTIVE or DISABLED) generically.
  if (
    existingMemberships.some(
      (membership) => membership.koperasiId !== targetKoperasiId,
    )
  ) {
    return {
      action: "REJECT_GENERIC",
      message: ANTI_ENUMERATION_INVITE_ERROR,
    };
  }

  if (existingProfile) {
    if (
      existingProfile.globalRole === "SUPERADMIN" ||
      !existingProfile.isActive
    ) {
      return {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      };
    }

    const sameKoperasiMembership = existingMemberships.find(
      (membership) => membership.koperasiId === targetKoperasiId,
    );

    if (sameKoperasiMembership) {
      if (sameKoperasiMembership.status === "ACTIVE") {
        return {
          action: "REJECT_ALREADY_MEMBER",
          message: "Pengguna ini sudah menjadi anggota aktif di KDKMP ini.",
        };
      }

      if (sameKoperasiMembership.role === "PEGAWAI") {
        return {
          action: "REJECT_SAME_KOPERASI_DISABLED",
          message:
            "Pegawai ini sudah terdaftar namun sedang dinonaktifkan. Klik Aktifkan Kembali pada daftar anggota untuk mengaktifkan ulang.",
        };
      }

      // Disabled ADMIN accounts cannot be reactivated by village Admins.
      return {
        action: "REJECT_GENERIC",
        message: ANTI_ENUMERATION_INVITE_ERROR,
      };
    }

    return {
      action: "ACTIVATE_IMMEDIATELY",
      userId: existingProfile.userId,
      existingSameKoperasiInviteId:
        existingPendingInvite &&
        existingPendingInvite.koperasiId === targetKoperasiId
          ? existingPendingInvite.id
          : null,
    };
  }

  if (
    existingPendingInvite &&
    existingPendingInvite.koperasiId === targetKoperasiId
  ) {
    return {
      action: "REJECT_ALREADY_INVITED",
      message: "Email ini sudah memiliki undangan yang menunggu di KDKMP ini.",
    };
  }

  return { action: "CREATE_PENDING_INVITE" };
}

export type InvitePegawaiInputRaw = {
  email: string;
  fullName?: string | null;
};

export type ValidatedInvitePegawaiInput = {
  email: string;
  fullName: string;
};

/**
 * Validates and normalizes the village Admin invite form input.
 */
export function validateInvitePegawaiInput(
  raw: InvitePegawaiInputRaw,
):
  | { ok: true; data: ValidatedInvitePegawaiInput }
  | { ok: false; message: string } {
  const email = normalizeEmail(raw.email);
  if (!isValidEmail(email)) {
    return {
      ok: false,
      message: "Masukkan alamat email pegawai yang valid.",
    };
  }

  const fullName = typeof raw.fullName === "string" ? raw.fullName.trim() : "";
  if (fullName.length > 120) {
    return {
      ok: false,
      message: "Nama lengkap maksimal 120 karakter.",
    };
  }

  return {
    ok: true,
    data: { email, fullName },
  };
}
