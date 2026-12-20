"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  koperasis,
  koperasiInvites,
  koperasiMemberships,
  userProfiles,
} from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import type { MembershipStatus } from "@/lib/auth/modules";
import { type ActionResult, isValidUuid } from "@/lib/format";
import {
  ANTI_ENUMERATION_INVITE_ERROR,
  evaluateTeamInviteTarget,
  validateInvitePegawaiInput,
} from "./helpers";

class TeamActionTxError extends Error {
  readonly userMessage: string;

  constructor(userMessage: string) {
    super(userMessage);
    this.name = "TeamActionTxError";
    this.userMessage = userMessage;
  }
}

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function isMembershipStatus(raw: string): raw is MembershipStatus {
  return raw === "ACTIVE" || raw === "DISABLED";
}

function getPgErrorCode(err: unknown): string | null {
  if (typeof err !== "object" || err === null) {
    return null;
  }
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") {
    return record.code;
  }
  if (typeof record.cause === "object" && record.cause !== null) {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") {
      return causeCode;
    }
  }
  return null;
}

/**
 * Invites a Pegawai by email (or immediately activates an existing eligible `/pending` user).
 * Always assigns `role: "PEGAWAI"` and enforces mandatory cross-task lock order:
 *   `user_profiles FOR UPDATE` -> `koperasis` -> `koperasi_invites` -> `koperasi_memberships`.
 */
export async function invitePegawaiAction(
  formData: FormData,
): Promise<ActionResult<{ outcome: "INVITED" | "ACTIVATED" }>> {
  const requestedSlug = readFormString(formData, "requestedSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const validated = validateInvitePegawaiInput({
    email: readFormString(formData, "email"),
    fullName: readFormString(formData, "fullName"),
  });
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const { ctx } = guard;

  try {
    const outcome = await db.transaction(async (tx) => {
      // Lock 1: user_profiles FOR UPDATE (serializes concurrent mutations for this user when registered).
      const [existingProfile] = await tx
        .select({
          userId: userProfiles.userId,
          globalRole: userProfiles.globalRole,
          isActive: userProfiles.isActive,
        })
        .from(userProfiles)
        .where(eq(userProfiles.email, validated.data.email))
        .for("update");

      // Lock 2: koperasis FOR SHARE.
      const [lockedKoperasi] = await tx
        .select({
          id: koperasis.id,
          isActive: koperasis.isActive,
        })
        .from(koperasis)
        .where(eq(koperasis.id, ctx.koperasi.id))
        .for("share");

      if (!lockedKoperasi) {
        throw new TeamActionTxError("KDKMP tidak ditemukan.");
      }
      if (!lockedKoperasi.isActive) {
        throw new TeamActionTxError(
          "KDKMP sedang dinonaktifkan. Aktifkan terlebih dahulu sebelum menambahkan pegawai.",
        );
      }

      // Lock 3: koperasi_invites FOR UPDATE (scoped to matching PENDING email row if present).
      const [existingPendingInvite] = await tx
        .select({
          id: koperasiInvites.id,
          koperasiId: koperasiInvites.koperasiId,
        })
        .from(koperasiInvites)
        .where(
          and(
            eq(koperasiInvites.email, validated.data.email),
            eq(koperasiInvites.status, "PENDING"),
          ),
        )
        .for("update");

      // Non-locking MVCC read of memberships (serialized by Lock 1 when profile exists).
      const existingMemberships = existingProfile
        ? await tx
            .select({
              koperasiId: koperasiMemberships.koperasiId,
              role: koperasiMemberships.role,
              status: koperasiMemberships.status,
            })
            .from(koperasiMemberships)
            .where(eq(koperasiMemberships.userId, existingProfile.userId))
        : [];

      const decision = evaluateTeamInviteTarget({
        targetKoperasiId: lockedKoperasi.id,
        existingProfile: existingProfile ?? null,
        existingMemberships,
        existingPendingInvite: existingPendingInvite ?? null,
      });

      if (decision.action === "CREATE_PENDING_INVITE") {
        await tx.insert(koperasiInvites).values({
          koperasiId: lockedKoperasi.id,
          email: validated.data.email,
          fullName: validated.data.fullName,
          role: "PEGAWAI",
          status: "PENDING",
          invitedByUserId: ctx.user.userId,
        });
        return "INVITED" as const;
      }

      if (decision.action === "ACTIVATE_IMMEDIATELY") {
        const now = new Date();

        // Lock 3 write before Lock 4 write to preserve lock order.
        if (decision.existingSameKoperasiInviteId) {
          await tx
            .update(koperasiInvites)
            .set({
              status: "CLAIMED",
              claimedByUserId: decision.userId,
              claimedAt: now,
              ...(validated.data.fullName.length > 0
                ? { fullName: validated.data.fullName }
                : {}),
            })
            .where(
              and(
                eq(koperasiInvites.id, decision.existingSameKoperasiInviteId),
                eq(koperasiInvites.koperasiId, lockedKoperasi.id),
                eq(koperasiInvites.status, "PENDING"),
              ),
            );
        } else {
          await tx.insert(koperasiInvites).values({
            koperasiId: lockedKoperasi.id,
            email: validated.data.email,
            fullName: validated.data.fullName,
            role: "PEGAWAI",
            status: "CLAIMED",
            invitedByUserId: ctx.user.userId,
            claimedByUserId: decision.userId,
            claimedAt: now,
          });
        }

        // Lock 4: koperasi_memberships INSERT.
        await tx.insert(koperasiMemberships).values({
          koperasiId: lockedKoperasi.id,
          userId: decision.userId,
          role: "PEGAWAI",
          status: "ACTIVE",
          assignedByUserId: ctx.user.userId,
        });

        return "ACTIVATED" as const;
      }

      throw new TeamActionTxError(decision.message);
    });

    revalidatePath(`/k/${ctx.koperasi.slug}/tim`);
    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message:
        outcome === "ACTIVATED"
          ? `Akun ${validated.data.email} langsung diaktifkan sebagai Pegawai di ${ctx.koperasi.name}.`
          : `Undangan Pegawai untuk ${validated.data.email} berhasil dikirim. Akun otomatis aktif saat pemilik email mendaftar dan masuk.`,
      data: { outcome },
    };
  } catch (err) {
    if (err instanceof TeamActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: ANTI_ENUMERATION_INVITE_ERROR,
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat menambahkan pegawai.",
      data: null,
    };
  }
}

/**
 * Revokes a PENDING invite strictly scoped to the caller's KDKMP.
 */
export async function revokeInviteAction(
  formData: FormData,
): Promise<ActionResult<{ inviteId: string }>> {
  const requestedSlug = readFormString(formData, "requestedSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const inviteId = readFormString(formData, "inviteId").trim();
  if (!isValidUuid(inviteId)) {
    return {
      success: false,
      message: "ID undangan tidak valid.",
      data: null,
    };
  }

  const { ctx } = guard;

  try {
    const [revoked] = await db
      .update(koperasiInvites)
      .set({ status: "REVOKED" })
      .where(
        and(
          eq(koperasiInvites.id, inviteId),
          eq(koperasiInvites.koperasiId, ctx.koperasi.id),
          eq(koperasiInvites.status, "PENDING"),
        ),
      )
      .returning({
        id: koperasiInvites.id,
        email: koperasiInvites.email,
      });

    if (!revoked) {
      return {
        success: false,
        message: "Undangan tidak ditemukan atau sudah tidak menunggu.",
        data: null,
      };
    }

    revalidatePath(`/k/${ctx.koperasi.slug}/tim`);
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Undangan untuk ${revoked.email} berhasil dibatalkan.`,
      data: { inviteId: revoked.id },
    };
  } catch {
    return {
      success: false,
      message: "Terjadi kesalahan saat membatalkan undangan.",
      data: null,
    };
  }
}

/**
 * Toggles a `PEGAWAI` membership between `ACTIVE` and `DISABLED` strictly inside the caller's KDKMP.
 * Never modifies `ADMIN`, `user_profiles.is_active`, or Neon Auth `banUser`.
 * Mandatory cross-task lock order:
 *   `user_profiles FOR UPDATE` -> `koperasis` -> `koperasi_invites` -> `koperasi_memberships`.
 */
export async function togglePegawaiMembershipAction(
  formData: FormData,
): Promise<ActionResult<{ membershipId: string; status: MembershipStatus }>> {
  const requestedSlug = readFormString(formData, "requestedSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const membershipId = readFormString(formData, "membershipId").trim();
  const statusRaw = readFormString(formData, "status").trim();

  if (!isValidUuid(membershipId)) {
    return {
      success: false,
      message: "ID keanggotaan tidak valid.",
      data: null,
    };
  }
  if (!isMembershipStatus(statusRaw)) {
    return {
      success: false,
      message: "Status keanggotaan tidak valid.",
      data: null,
    };
  }

  const { ctx } = guard;

  try {
    const result = await db.transaction(async (tx) => {
      // Non-locking MVCC read scoped strictly to this KDKMP and role PEGAWAI.
      const [target] = await tx
        .select({
          id: koperasiMemberships.id,
          userId: koperasiMemberships.userId,
        })
        .from(koperasiMemberships)
        .where(
          and(
            eq(koperasiMemberships.id, membershipId),
            eq(koperasiMemberships.koperasiId, ctx.koperasi.id),
            eq(koperasiMemberships.role, "PEGAWAI"),
          ),
        )
        .limit(1);

      if (!target) {
        throw new TeamActionTxError(
          "Data pegawai tidak ditemukan atau tidak dapat diubah.",
        );
      }

      // Lock 1: user_profiles FOR UPDATE.
      const [lockedUser] = await tx
        .select({
          userId: userProfiles.userId,
          email: userProfiles.email,
          globalRole: userProfiles.globalRole,
          isActive: userProfiles.isActive,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, target.userId))
        .for("update");

      if (!lockedUser || lockedUser.globalRole === "SUPERADMIN") {
        throw new TeamActionTxError(
          "Data pegawai tidak ditemukan atau tidak dapat diubah.",
        );
      }

      if (statusRaw === "ACTIVE" && !lockedUser.isActive) {
        throw new TeamActionTxError(
          "Akun pengguna ini sedang diblokir oleh Superadmin dan tidak dapat diaktifkan.",
        );
      }

      // Lock 2: koperasis FOR SHARE.
      const [lockedKoperasi] = await tx
        .select({
          id: koperasis.id,
          isActive: koperasis.isActive,
        })
        .from(koperasis)
        .where(eq(koperasis.id, ctx.koperasi.id))
        .for("share");

      if (!lockedKoperasi) {
        throw new TeamActionTxError("KDKMP tidak ditemukan.");
      }

      if (statusRaw === "ACTIVE" && !lockedKoperasi.isActive) {
        throw new TeamActionTxError(
          "KDKMP sedang dinonaktifkan. Hubungi Superadmin untuk mengaktifkan kembali.",
        );
      }

      if (statusRaw === "ACTIVE") {
        // Non-locking MVCC check: never reactivate across tenants or overwrite another KDKMP membership.
        const [otherMembership] = await tx
          .select({ id: koperasiMemberships.id })
          .from(koperasiMemberships)
          .where(
            and(
              eq(koperasiMemberships.userId, lockedUser.userId),
              ne(koperasiMemberships.koperasiId, lockedKoperasi.id),
            ),
          )
          .limit(1);

        if (otherMembership) {
          throw new TeamActionTxError(ANTI_ENUMERATION_INVITE_ERROR);
        }

        // Lock 3: koperasi_invites FOR UPDATE (reject other-KDKMP invite, revoke stale same-KDKMP invite).
        const pendingInvites = await tx
          .select({
            id: koperasiInvites.id,
            koperasiId: koperasiInvites.koperasiId,
          })
          .from(koperasiInvites)
          .where(
            and(
              eq(koperasiInvites.email, lockedUser.email),
              eq(koperasiInvites.status, "PENDING"),
            ),
          )
          .for("update");

        if (
          pendingInvites.some((invite) => invite.koperasiId !== lockedKoperasi.id)
        ) {
          throw new TeamActionTxError(ANTI_ENUMERATION_INVITE_ERROR);
        }

        if (pendingInvites.length > 0) {
          await tx
            .update(koperasiInvites)
            .set({ status: "REVOKED" })
            .where(
              and(
                eq(koperasiInvites.email, lockedUser.email),
                eq(koperasiInvites.koperasiId, lockedKoperasi.id),
                eq(koperasiInvites.status, "PENDING"),
              ),
            );
        }
      }

      // Lock 4: koperasi_memberships UPDATE strictly scoped to this KDKMP and role PEGAWAI.
      const [updated] = await tx
        .update(koperasiMemberships)
        .set({
          status: statusRaw,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(koperasiMemberships.id, membershipId),
            eq(koperasiMemberships.koperasiId, lockedKoperasi.id),
            eq(koperasiMemberships.role, "PEGAWAI"),
          ),
        )
        .returning({
          id: koperasiMemberships.id,
          status: koperasiMemberships.status,
        });

      if (!updated) {
        throw new TeamActionTxError(
          "Data pegawai tidak ditemukan atau tidak dapat diubah.",
        );
      }

      return updated;
    });

    revalidatePath(`/k/${ctx.koperasi.slug}/tim`);
    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message:
        result.status === "ACTIVE"
          ? "Akses pegawai berhasil diaktifkan kembali."
          : "Akses pegawai berhasil dinonaktifkan.",
      data: { membershipId: result.id, status: result.status },
    };
  } catch (err) {
    if (err instanceof TeamActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: ANTI_ENUMERATION_INVITE_ERROR,
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat mengubah status pegawai.",
      data: null,
    };
  }
}
