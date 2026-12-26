"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { adjustAiScanCreditsTx } from "@/db/operations";
import {
  appSettings,
  koperasis,
  koperasiInvites,
  koperasiMemberships,
  userProfiles,
} from "@/db/schema";
import {
  SIGNUP_CODE_SETTING_KEY,
  validateRegistrationCodeSetting,
} from "@/features/auth/signup-guards";
import { requireSuperadminAction } from "@/lib/auth/guards";
import {
  DEFAULT_ENABLED_MODULES,
  MODULE_KEYS,
  MODULE_META,
  type MembershipStatus,
  type ModuleKey,
  parseEnabledModules,
} from "@/lib/auth/modules";
import { auth } from "@/lib/auth/server";
import { type ActionResult, isValidUuid } from "@/lib/format";
import {
  APP_THEME_PRESETS,
  APP_THEME_SETTING_KEY,
  isValidAppTheme,
  type AppThemeKey,
} from "@/lib/theme";
import {
  isValidKoperasiRole,
  validateCreateUserInput,
  validateCreditAdjustmentInput,
  validateKoperasiInput,
} from "./helpers";

type NeonAuthErrorLike = {
  code?: unknown;
  status?: unknown;
  message?: unknown;
};

type NeonAuthAdminClient = {
  createUser: (args: {
    email: string;
    password: string;
    name: string;
    role: "user";
  }) => Promise<{
    data: { user?: { id?: string | null } | null } | null;
    error: NeonAuthErrorLike | null;
  }>;
  setUserPassword: (args: {
    userId: string;
    newPassword: string;
  }) => Promise<{
    data: { status?: boolean } | null;
    error: NeonAuthErrorLike | null;
  }>;
  banUser: (args: {
    userId: string;
    banReason?: string;
  }) => Promise<{
    data: { user?: { id?: string | null } | null } | null;
    error: NeonAuthErrorLike | null;
  }>;
  unbanUser: (args: {
    userId: string;
  }) => Promise<{
    data: { user?: { id?: string | null } | null } | null;
    error: NeonAuthErrorLike | null;
  }>;
  revokeUserSessions: (args: {
    userId: string;
  }) => Promise<{
    data: { success?: boolean } | null;
    error: NeonAuthErrorLike | null;
  }>;
  removeUser: (args: {
    userId: string;
  }) => Promise<{
    data: { success?: boolean } | null;
    error: NeonAuthErrorLike | null;
  }>;
};

// @neon/auth@0.9.0 mounts API_ENDPOINTS.admin at runtime in createAuthServer,
// but leaves auth.admin typed as `unknown` in NeonAuthServer.
function getAuthAdmin(): NeonAuthAdminClient {
  return auth.admin as NeonAuthAdminClient;
}

const ADMIN_PERMISSION_ERROR_MESSAGE =
  "Akses Admin Neon Auth ditolak. Tandai akun Superadmin ini sebagai 'admin' di Neon Console (Auth → Users → Make admin).";
const NETWORK_AUTH_ERROR_MESSAGE =
  "Gagal terhubung ke server autentikasi. Coba beberapa saat lagi.";

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseBooleanFlag(raw: string): boolean | null {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
}

function isModuleKey(raw: string): raw is ModuleKey {
  return (MODULE_KEYS as readonly string[]).includes(raw);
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

function getErrorCode(error: NeonAuthErrorLike): string {
  return typeof error.code === "string" ? error.code : "";
}

function getErrorStatus(error: NeonAuthErrorLike): number {
  return typeof error.status === "number" ? error.status : 0;
}

function getErrorMessageLower(error: NeonAuthErrorLike): string {
  return typeof error.message === "string" ? error.message.toLowerCase() : "";
}

function isNetworkAuthError(error: NeonAuthErrorLike): boolean {
  const code = getErrorCode(error);
  const status = getErrorStatus(error);
  return (
    code.startsWith("NETWORK_") ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function isAuthAdminPermissionError(error: NeonAuthErrorLike): boolean {
  const status = getErrorStatus(error);
  const code = getErrorCode(error).toUpperCase();
  const msg = getErrorMessageLower(error);
  return (
    status === 403 ||
    code.includes("FORBIDDEN") ||
    code.includes("NOT_ALLOWED") ||
    msg.includes("not allowed") ||
    msg.includes("forbidden") ||
    msg.includes("permission")
  );
}

function mapAuthAdminError(
  error: NeonAuthErrorLike,
  fallbackMessage: string,
): string {
  if (isNetworkAuthError(error)) {
    return NETWORK_AUTH_ERROR_MESSAGE;
  }

  if (isAuthAdminPermissionError(error)) {
    return ADMIN_PERMISSION_ERROR_MESSAGE;
  }

  const status = getErrorStatus(error);
  const code = getErrorCode(error).toUpperCase();
  const msg = getErrorMessageLower(error);

  if (status === 401 || code.includes("SESSION_EXPIRED") || code === "BAD_JWT") {
    return "Sesi autentikasi berakhir atau tidak memiliki izin admin. Silakan masuk ulang.";
  }

  if (
    status === 409 ||
    code.includes("USER_ALREADY_EXISTS") ||
    code.includes("EMAIL_EXISTS") ||
    msg.includes("already exists") ||
    msg.includes("already registered") ||
    msg.includes("use another email")
  ) {
    return "Email ini sudah terdaftar di sistem autentikasi. Gunakan menu Antrian Pending atau Pindah KDKMP.";
  }

  if (code.includes("WEAK_PASSWORD") || code.includes("PASSWORD_TOO_SHORT")) {
    return "Password minimal 8 karakter dan memenuhi syarat keamanan.";
  }

  if (code.includes("PASSWORD_TOO_LONG")) {
    return "Password maksimal 128 karakter.";
  }

  if (code.includes("USER_NOT_FOUND") || status === 404) {
    return "Akun pengguna tidak ditemukan di server autentikasi.";
  }

  if (status === 429 || code.includes("RATE_LIMIT")) {
    return "Terlalu banyak permintaan. Tunggu beberapa saat lalu coba lagi.";
  }

  return fallbackMessage;
}

class ActionTxError extends Error {
  readonly userMessage: string;
  constructor(userMessage: string) {
    super("ACTION_TX_REJECTED");
    this.userMessage = userMessage;
  }
}

/**
 * Creates a new KDKMP tenant with Phase 1 default modules (`dokumen` on).
 */
export async function createKoperasiAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; slug: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const validated = validateKoperasiInput({
    name: readFormString(formData, "name"),
    slug: readFormString(formData, "slug"),
    address: readFormString(formData, "address"),
    logoUrl: readFormString(formData, "logoUrl"),
    timezone: readFormString(formData, "timezone"),
  });

  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  try {
    const [created] = await db
      .insert(koperasis)
      .values({
        name: validated.data.name,
        slug: validated.data.slug,
        address: validated.data.address,
        logoUrl: validated.data.logoUrl,
        timezone: validated.data.timezone,
        isActive: true,
        enabledModules: DEFAULT_ENABLED_MODULES,
      })
      .returning({ id: koperasis.id, slug: koperasis.slug });

    if (!created) {
      return {
        success: false,
        message: "Gagal menambahkan KDKMP baru.",
        data: null,
      };
    }

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");
    revalidatePath("/superadmin/kredit-ai");

    return {
      success: true,
      message: `KDKMP "${validated.data.name}" berhasil ditambahkan.`,
      data: created,
    };
  } catch (err) {
    const pgCode = getPgErrorCode(err);
    if (pgCode === "23505") {
      return {
        success: false,
        message: "Slug KDKMP sudah digunakan. Pilih slug lain.",
        data: null,
      };
    }
    if (pgCode === "23514") {
      return {
        success: false,
        message: "Data KDKMP tidak memenuhi format yang diizinkan.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat menambahkan KDKMP.",
      data: null,
    };
  }
}

/**
 * Updates an existing KDKMP profile (name, slug, address, logoUrl, timezone).
 */
export async function updateKoperasiAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; slug: string; previousSlug: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const koperasiId = readFormString(formData, "koperasiId").trim();
  if (!isValidUuid(koperasiId)) {
    return {
      success: false,
      message: "ID KDKMP tidak valid.",
      data: null,
    };
  }

  const validated = validateKoperasiInput({
    name: readFormString(formData, "name"),
    slug: readFormString(formData, "slug"),
    address: readFormString(formData, "address"),
    logoUrl: readFormString(formData, "logoUrl"),
    timezone: readFormString(formData, "timezone"),
  });

  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: koperasis.id, slug: koperasis.slug })
        .from(koperasis)
        .where(eq(koperasis.id, koperasiId))
        .for("update");

      if (!existing) {
        throw new ActionTxError("KDKMP tidak ditemukan.");
      }

      const [updated] = await tx
        .update(koperasis)
        .set({
          name: validated.data.name,
          slug: validated.data.slug,
          address: validated.data.address,
          logoUrl: validated.data.logoUrl,
          timezone: validated.data.timezone,
          updatedAt: new Date(),
        })
        .where(eq(koperasis.id, koperasiId))
        .returning({ id: koperasis.id, slug: koperasis.slug });

      if (!updated) {
        throw new ActionTxError("Gagal memperbarui profil KDKMP.");
      }

      return {
        id: updated.id,
        slug: updated.slug,
        previousSlug: existing.slug,
      };
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");
    revalidatePath("/superadmin/kredit-ai");
    revalidatePath(`/k/${result.slug}`, "layout");
    if (result.previousSlug !== result.slug) {
      revalidatePath(`/k/${result.previousSlug}`, "layout");
    }

    return {
      success: true,
      message: `Profil "${validated.data.name}" berhasil diperbarui.`,
      data: result,
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    const pgCode = getPgErrorCode(err);
    if (pgCode === "23505") {
      return {
        success: false,
        message: "Slug KDKMP sudah digunakan. Pilih slug lain.",
        data: null,
      };
    }
    if (pgCode === "23514") {
      return {
        success: false,
        message: "Data profil KDKMP tidak memenuhi format yang diizinkan.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat memperbarui profil KDKMP.",
      data: null,
    };
  }
}

/**
 * Toggles a single module switch on a KDKMP tenant atomically.
 */
export async function toggleKoperasiModuleAction(
  formData: FormData,
): Promise<ActionResult<{ moduleKey: ModuleKey; enabled: boolean }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const koperasiId = readFormString(formData, "koperasiId").trim();
  const moduleKeyRaw = readFormString(formData, "moduleKey").trim();
  const enabled = parseBooleanFlag(readFormString(formData, "enabled").trim());

  if (!isValidUuid(koperasiId)) {
    return { success: false, message: "ID KDKMP tidak valid.", data: null };
  }
  if (!isModuleKey(moduleKeyRaw)) {
    return { success: false, message: "Modul tidak dikenali.", data: null };
  }
  if (enabled === null) {
    return {
      success: false,
      message: "Nilai saklar modul tidak valid.",
      data: null,
    };
  }

  try {
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: koperasis.id,
          slug: koperasis.slug,
          enabledModules: koperasis.enabledModules,
        })
        .from(koperasis)
        .where(eq(koperasis.id, koperasiId))
        .for("update");

      if (!row) {
        throw new ActionTxError("KDKMP tidak ditemukan.");
      }

      const nextModules = {
        ...parseEnabledModules(row.enabledModules),
        [moduleKeyRaw]: enabled,
      };

      await tx
        .update(koperasis)
        .set({
          enabledModules: nextModules,
          updatedAt: new Date(),
        })
        .where(eq(koperasis.id, koperasiId));

      return { slug: row.slug };
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/kredit-ai");
    revalidatePath(`/k/${updated.slug}`, "layout");

    const label = MODULE_META[moduleKeyRaw].label;
    return {
      success: true,
      message: `Modul ${label} ${enabled ? "diaktifkan" : "dinonaktifkan"}.`,
      data: { moduleKey: moduleKeyRaw, enabled },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    return {
      success: false,
      message: "Gagal mengubah status modul KDKMP.",
      data: null,
    };
  }
}

/**
 * Activates or suspends an entire KDKMP tenant workspace.
 */
export async function toggleKoperasiActiveAction(
  formData: FormData,
): Promise<ActionResult<{ isActive: boolean }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const koperasiId = readFormString(formData, "koperasiId").trim();
  const isActive = parseBooleanFlag(
    readFormString(formData, "isActive").trim(),
  );

  if (!isValidUuid(koperasiId)) {
    return { success: false, message: "ID KDKMP tidak valid.", data: null };
  }
  if (isActive === null) {
    return {
      success: false,
      message: "Status aktif KDKMP tidak valid.",
      data: null,
    };
  }

  try {
    const [updated] = await db
      .update(koperasis)
      .set({
        isActive,
        updatedAt: new Date(),
      })
      .where(eq(koperasis.id, koperasiId))
      .returning({ slug: koperasis.slug, name: koperasis.name });

    if (!updated) {
      return { success: false, message: "KDKMP tidak ditemukan.", data: null };
    }

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");
    revalidatePath("/superadmin/kredit-ai");
    revalidatePath(`/k/${updated.slug}`, "layout");

    return {
      success: true,
      message: `KDKMP "${updated.name}" berhasil ${isActive ? "diaktifkan" : "dinonaktifkan"}.`,
      data: { isActive },
    };
  } catch {
    return {
      success: false,
      message: "Gagal memperbarui status aktif KDKMP.",
      data: null,
    };
  }
}

/**
 * Approves a pending user (no memberships yet) into a target active KDKMP.
 * Lock order: user_profiles FOR UPDATE -> koperasis -> koperasi_invites -> koperasi_memberships.
 */
export async function approvePendingUserAction(
  formData: FormData,
): Promise<ActionResult<{ membershipId: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const userId = readFormString(formData, "userId").trim();
  const koperasiId = readFormString(formData, "koperasiId").trim();
  const role = readFormString(formData, "role").trim();

  if (!isValidUuid(userId)) {
    return { success: false, message: "ID pengguna tidak valid.", data: null };
  }
  if (!isValidUuid(koperasiId)) {
    return {
      success: false,
      message: "Pilih KDKMP tujuan yang valid.",
      data: null,
    };
  }
  if (!isValidKoperasiRole(role)) {
    return {
      success: false,
      message: "Peran tidak valid. Pilih ADMIN atau PEGAWAI.",
      data: null,
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Lock 1: user_profiles FOR UPDATE.
      const [lockedUser] = await tx
        .select({
          userId: userProfiles.userId,
          email: userProfiles.email,
          globalRole: userProfiles.globalRole,
          isActive: userProfiles.isActive,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .for("update");

      if (!lockedUser) {
        throw new ActionTxError("Pengguna tidak ditemukan.");
      }
      if (lockedUser.globalRole === "SUPERADMIN") {
        throw new ActionTxError(
          "Akun Superadmin tidak dapat ditambahkan sebagai anggota KDKMP.",
        );
      }
      if (!lockedUser.isActive) {
        throw new ActionTxError(
          "Akun pengguna sedang diblokir. Buka blokir terlebih dahulu sebelum menyetujui.",
        );
      }

      // Non-locking MVCC check: pending queue strictly excludes any user with memberships.
      const existingMembership = await tx
        .select({ id: koperasiMemberships.id })
        .from(koperasiMemberships)
        .where(eq(koperasiMemberships.userId, lockedUser.userId))
        .limit(1);

      if (existingMembership.length > 0) {
        throw new ActionTxError(
          "Pengguna ini sudah memiliki keanggotaan KDKMP. Gunakan menu Pindah KDKMP atau Aktifkan.",
        );
      }

      // Lock 2: koperasis FOR SHARE.
      const [targetKoperasi] = await tx
        .select({
          id: koperasis.id,
          name: koperasis.name,
          isActive: koperasis.isActive,
        })
        .from(koperasis)
        .where(eq(koperasis.id, koperasiId))
        .for("share");

      if (!targetKoperasi) {
        throw new ActionTxError("KDKMP tujuan tidak ditemukan.");
      }
      if (!targetKoperasi.isActive) {
        throw new ActionTxError(
          "KDKMP tujuan sedang dinonaktifkan. Aktifkan terlebih dahulu.",
        );
      }

      // Lock 3: koperasi_invites UPDATE (revoke stale pending invites for this email).
      await tx
        .update(koperasiInvites)
        .set({ status: "REVOKED" })
        .where(
          and(
            eq(koperasiInvites.email, lockedUser.email),
            eq(koperasiInvites.status, "PENDING"),
          ),
        );

      // Lock 4: koperasi_memberships INSERT.
      const [membership] = await tx
        .insert(koperasiMemberships)
        .values({
          koperasiId: targetKoperasi.id,
          userId: lockedUser.userId,
          role,
          status: "ACTIVE",
          assignedByUserId: guard.user.userId,
        })
        .returning({ id: koperasiMemberships.id });

      if (!membership) {
        throw new ActionTxError("Gagal menyimpan keanggotaan pengguna.");
      }

      return {
        membershipId: membership.id,
        koperasiName: targetKoperasi.name,
      };
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Pengguna berhasil diaktifkan di ${result.koperasiName}.`,
      data: { membershipId: result.membershipId },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: "Pengguna ini sudah memiliki keanggotaan KDKMP.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat menyetujui pengguna.",
      data: null,
    };
  }
}

/**
 * Directly provisions a village user in Neon Auth (always role: "user") and links
 * their profile + active membership atomically in Postgres.
 * Lock order: user_profiles FOR UPDATE -> koperasis -> koperasi_invites -> koperasi_memberships.
 */
export async function createManagedUserAction(
  formData: FormData,
): Promise<ActionResult<{ userId: string; membershipId: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const validated = validateCreateUserInput({
    name: readFormString(formData, "name"),
    email: readFormString(formData, "email"),
    password: readFormString(formData, "password"),
    koperasiId: readFormString(formData, "koperasiId"),
    role: readFormString(formData, "role"),
  });

  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  // Pre-validate DB state before creating an identity in Neon Auth to avoid orphan accounts.
  try {
    const [targetKoperasi] = await db
      .select({ id: koperasis.id, isActive: koperasis.isActive })
      .from(koperasis)
      .where(eq(koperasis.id, validated.data.koperasiId))
      .limit(1);

    if (!targetKoperasi) {
      return {
        success: false,
        message: "KDKMP tujuan tidak ditemukan.",
        data: null,
      };
    }
    if (!targetKoperasi.isActive) {
      return {
        success: false,
        message:
          "KDKMP tujuan sedang dinonaktifkan. Aktifkan terlebih dahulu.",
        data: null,
      };
    }

    const [existingProfile] = await db
      .select({ userId: userProfiles.userId })
      .from(userProfiles)
      .where(eq(userProfiles.email, validated.data.email))
      .limit(1);

    if (existingProfile) {
      return {
        success: false,
        message:
          "Email ini sudah terdaftar. Gunakan Antrian Pending atau menu Pindah KDKMP.",
        data: null,
      };
    }
  } catch {
    return {
      success: false,
      message: "Gagal memeriksa data KDKMP atau email pengguna.",
      data: null,
    };
  }

  let createdUserId = "";
  try {
    // Always assign Neon Auth role "user" — never "admin" — to village accounts.
    const { data, error } = await getAuthAdmin().createUser({
      email: validated.data.email,
      password: validated.data.password,
      name: validated.data.name,
      role: "user",
    });

    if (error) {
      return {
        success: false,
        message: mapAuthAdminError(
          error,
          "Gagal membuat akun pengguna di server autentikasi.",
        ),
        data: null,
      };
    }

    createdUserId = data?.user?.id ?? "";
  } catch {
    return {
      success: false,
      message: NETWORK_AUTH_ERROR_MESSAGE,
      data: null,
    };
  }

  if (!isValidUuid(createdUserId)) {
    return {
      success: false,
      message:
        "Server autentikasi tidak mengembalikan ID pengguna yang valid.",
      data: null,
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Ensure mirror row exists, then acquire Lock 1: user_profiles FOR UPDATE.
      await tx
        .insert(userProfiles)
        .values({
          userId: createdUserId,
          email: validated.data.email,
          fullName: validated.data.name,
          globalRole: "USER",
          isActive: true,
        })
        .onConflictDoNothing({ target: userProfiles.userId });

      const [lockedUser] = await tx
        .select({
          userId: userProfiles.userId,
          email: userProfiles.email,
          globalRole: userProfiles.globalRole,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, createdUserId))
        .for("update");

      if (!lockedUser || lockedUser.globalRole === "SUPERADMIN") {
        throw new ActionTxError(
          "Gagal mengaitkan profil pengguna dengan KDKMP.",
        );
      }

      const existingMembership = await tx
        .select({ id: koperasiMemberships.id })
        .from(koperasiMemberships)
        .where(eq(koperasiMemberships.userId, lockedUser.userId))
        .limit(1);

      if (existingMembership.length > 0) {
        throw new ActionTxError(
          "Pengguna ini sudah memiliki keanggotaan KDKMP.",
        );
      }

      // Lock 2: koperasis FOR SHARE.
      const [targetKoperasi] = await tx
        .select({
          id: koperasis.id,
          name: koperasis.name,
          isActive: koperasis.isActive,
        })
        .from(koperasis)
        .where(eq(koperasis.id, validated.data.koperasiId))
        .for("share");

      if (!targetKoperasi || !targetKoperasi.isActive) {
        throw new ActionTxError(
          "KDKMP tujuan tidak ditemukan atau sedang dinonaktifkan.",
        );
      }

      // Lock 3: koperasi_invites UPDATE.
      await tx
        .update(koperasiInvites)
        .set({ status: "REVOKED" })
        .where(
          and(
            eq(koperasiInvites.email, lockedUser.email),
            eq(koperasiInvites.status, "PENDING"),
          ),
        );

      // Lock 4: koperasi_memberships INSERT.
      const [membership] = await tx
        .insert(koperasiMemberships)
        .values({
          koperasiId: targetKoperasi.id,
          userId: lockedUser.userId,
          role: validated.data.role,
          status: "ACTIVE",
          assignedByUserId: guard.user.userId,
        })
        .returning({ id: koperasiMemberships.id });

      if (!membership) {
        throw new ActionTxError("Gagal menyimpan keanggotaan pengguna.");
      }

      return {
        userId: lockedUser.userId,
        membershipId: membership.id,
        koperasiName: targetKoperasi.name,
      };
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Akun "${validated.data.name}" berhasil dibuat dan diaktifkan di ${result.koperasiName}.`,
      data: { userId: result.userId, membershipId: result.membershipId },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return {
        success: false,
        message: `Akun autentikasi sudah dibuat, namun belum tertaut ke KDKMP: ${err.userMessage} Jika pengguna belum memiliki keanggotaan, ia akan muncul di Antrian Pending setelah masuk satu kali.`,
        data: null,
      };
    }
    return {
      success: false,
      message:
        "Akun autentikasi berhasil dibuat, namun gagal menautkan ke KDKMP. Hubungkan pengguna melalui Antrian Pending setelah ia masuk.",
      data: null,
    };
  }
}

/**
 * Updates a member's KDKMP role (`ADMIN` <-> `PEGAWAI`).
 * Lock order: user_profiles FOR UPDATE -> koperasis -> koperasi_memberships.
 */
export async function updateMembershipRoleAction(
  formData: FormData,
): Promise<ActionResult<{ membershipId: string; role: "ADMIN" | "PEGAWAI" }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const membershipId = readFormString(formData, "membershipId").trim();
  const role = readFormString(formData, "role").trim();

  if (!isValidUuid(membershipId)) {
    return {
      success: false,
      message: "ID keanggotaan tidak valid.",
      data: null,
    };
  }
  if (!isValidKoperasiRole(role)) {
    return {
      success: false,
      message: "Peran tidak valid. Pilih ADMIN atau PEGAWAI.",
      data: null,
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Non-locking read to discover lock targets in mandatory order.
      const [target] = await tx
        .select({
          id: koperasiMemberships.id,
          userId: koperasiMemberships.userId,
          koperasiId: koperasiMemberships.koperasiId,
        })
        .from(koperasiMemberships)
        .where(eq(koperasiMemberships.id, membershipId))
        .limit(1);

      if (!target) {
        throw new ActionTxError("Data keanggotaan tidak ditemukan.");
      }

      // Lock 1: user_profiles FOR UPDATE.
      const [lockedUser] = await tx
        .select({
          userId: userProfiles.userId,
          globalRole: userProfiles.globalRole,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, target.userId))
        .for("update");

      if (!lockedUser || lockedUser.globalRole === "SUPERADMIN") {
        throw new ActionTxError("Keanggotaan ini tidak dapat diubah.");
      }

      // Lock 2: koperasis FOR SHARE.
      const [lockedKoperasi] = await tx
        .select({ id: koperasis.id })
        .from(koperasis)
        .where(eq(koperasis.id, target.koperasiId))
        .for("share");

      if (!lockedKoperasi) {
        throw new ActionTxError("KDKMP tidak ditemukan.");
      }

      // Lock 4: koperasi_memberships UPDATE.
      const [updated] = await tx
        .update(koperasiMemberships)
        .set({
          role,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(koperasiMemberships.id, target.id),
            eq(koperasiMemberships.userId, lockedUser.userId),
            eq(koperasiMemberships.koperasiId, lockedKoperasi.id),
          ),
        )
        .returning({ id: koperasiMemberships.id, role: koperasiMemberships.role });

      if (!updated) {
        throw new ActionTxError("Gagal memperbarui peran anggota.");
      }

      return updated;
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Peran anggota berhasil diubah menjadi ${result.role === "ADMIN" ? "Admin KDKMP" : "Pegawai"}.`,
      data: { membershipId: result.id, role: result.role },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat memperbarui peran anggota.",
      data: null,
    };
  }
}

/**
 * Toggles a membership between `ACTIVE` and `DISABLED`.
 * Lock order: user_profiles FOR UPDATE -> koperasis -> koperasi_invites -> koperasi_memberships.
 */
export async function toggleMembershipStatusAction(
  formData: FormData,
): Promise<ActionResult<{ membershipId: string; status: MembershipStatus }>> {
  const guard = await requireSuperadminAction();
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

  try {
    const result = await db.transaction(async (tx) => {
      // Non-locking read to discover lock targets in mandatory order.
      const [target] = await tx
        .select({
          id: koperasiMemberships.id,
          userId: koperasiMemberships.userId,
          koperasiId: koperasiMemberships.koperasiId,
        })
        .from(koperasiMemberships)
        .where(eq(koperasiMemberships.id, membershipId))
        .limit(1);

      if (!target) {
        throw new ActionTxError("Data keanggotaan tidak ditemukan.");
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
        throw new ActionTxError("Keanggotaan ini tidak dapat diubah.");
      }
      if (statusRaw === "ACTIVE" && !lockedUser.isActive) {
        throw new ActionTxError(
          "Pengguna sedang diblokir global. Buka blokir akun terlebih dahulu sebelum mengaktifkan keanggotaan.",
        );
      }

      // Lock 2: koperasis FOR SHARE.
      const [lockedKoperasi] = await tx
        .select({ id: koperasis.id, isActive: koperasis.isActive })
        .from(koperasis)
        .where(eq(koperasis.id, target.koperasiId))
        .for("share");

      if (!lockedKoperasi) {
        throw new ActionTxError("KDKMP tidak ditemukan.");
      }
      if (statusRaw === "ACTIVE" && !lockedKoperasi.isActive) {
        throw new ActionTxError(
          "Aktifkan KDKMP terlebih dahulu sebelum mengaktifkan akses anggota.",
        );
      }

      // Lock 3: koperasi_invites UPDATE (when activating membership).
      if (statusRaw === "ACTIVE") {
        await tx
          .update(koperasiInvites)
          .set({ status: "REVOKED" })
          .where(
            and(
              eq(koperasiInvites.email, lockedUser.email),
              eq(koperasiInvites.status, "PENDING"),
            ),
          );
      }

      // Lock 4: koperasi_memberships UPDATE (ensure single ACTIVE membership invariant).
      if (statusRaw === "ACTIVE") {
        await tx
          .update(koperasiMemberships)
          .set({ status: "DISABLED", updatedAt: new Date() })
          .where(
            and(
              eq(koperasiMemberships.userId, lockedUser.userId),
              eq(koperasiMemberships.status, "ACTIVE"),
              ne(koperasiMemberships.id, target.id),
            ),
          );
      }

      const [updated] = await tx
        .update(koperasiMemberships)
        .set({
          status: statusRaw,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(koperasiMemberships.id, target.id),
            eq(koperasiMemberships.userId, lockedUser.userId),
            eq(koperasiMemberships.koperasiId, lockedKoperasi.id),
          ),
        )
        .returning({
          id: koperasiMemberships.id,
          status: koperasiMemberships.status,
        });

      if (!updated) {
        throw new ActionTxError("Gagal mengubah status keanggotaan.");
      }

      return updated;
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Akses anggota berhasil ${result.status === "ACTIVE" ? "diaktifkan" : "dinonaktifkan"}.`,
      data: { membershipId: result.id, status: result.status },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: "Pengguna ini sudah aktif di KDKMP lain. Muat ulang halaman.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat mengubah status keanggotaan.",
      data: null,
    };
  }
}

/**
 * Atomically transfers a user to a target KDKMP: disables existing ACTIVE memberships,
 * revokes PENDING invites for the user's email, and upserts the target membership ACTIVE.
 * Lock order: user_profiles FOR UPDATE -> koperasis -> koperasi_invites -> koperasi_memberships.
 */
export async function transferUserKoperasiAction(
  formData: FormData,
): Promise<ActionResult<{ membershipId: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const userId = readFormString(formData, "userId").trim();
  const targetKoperasiId = readFormString(formData, "targetKoperasiId").trim();
  const role = readFormString(formData, "role").trim();

  if (!isValidUuid(userId)) {
    return { success: false, message: "ID pengguna tidak valid.", data: null };
  }
  if (!isValidUuid(targetKoperasiId)) {
    return {
      success: false,
      message: "Pilih KDKMP tujuan yang valid.",
      data: null,
    };
  }
  if (!isValidKoperasiRole(role)) {
    return {
      success: false,
      message: "Peran tidak valid. Pilih ADMIN atau PEGAWAI.",
      data: null,
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Lock 1: user_profiles FOR UPDATE.
      const [lockedUser] = await tx
        .select({
          userId: userProfiles.userId,
          email: userProfiles.email,
          globalRole: userProfiles.globalRole,
          isActive: userProfiles.isActive,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .for("update");

      if (!lockedUser) {
        throw new ActionTxError("Pengguna tidak ditemukan.");
      }
      if (lockedUser.globalRole === "SUPERADMIN") {
        throw new ActionTxError(
          "Akun Superadmin tidak dapat dipindahkan ke KDKMP.",
        );
      }
      if (!lockedUser.isActive) {
        throw new ActionTxError(
          "Pengguna sedang diblokir global. Buka blokir akun terlebih dahulu sebelum memindahkan ke KDKMP lain.",
        );
      }

      // Lock 2: koperasis FOR SHARE.
      const [targetKoperasi] = await tx
        .select({
          id: koperasis.id,
          name: koperasis.name,
          isActive: koperasis.isActive,
        })
        .from(koperasis)
        .where(eq(koperasis.id, targetKoperasiId))
        .for("share");

      if (!targetKoperasi) {
        throw new ActionTxError("KDKMP tujuan tidak ditemukan.");
      }
      if (!targetKoperasi.isActive) {
        throw new ActionTxError(
          "KDKMP tujuan sedang dinonaktifkan. Aktifkan terlebih dahulu.",
        );
      }

      // Lock 3: koperasi_invites UPDATE (revoke pending invites for user's email).
      await tx
        .update(koperasiInvites)
        .set({ status: "REVOKED" })
        .where(
          and(
            eq(koperasiInvites.email, lockedUser.email),
            eq(koperasiInvites.status, "PENDING"),
          ),
        );

      // Lock 4: koperasi_memberships UPDATE existing ACTIVE -> DISABLED, then upsert target ACTIVE.
      await tx
        .update(koperasiMemberships)
        .set({
          status: "DISABLED",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(koperasiMemberships.userId, lockedUser.userId),
            eq(koperasiMemberships.status, "ACTIVE"),
          ),
        );

      const [membership] = await tx
        .insert(koperasiMemberships)
        .values({
          koperasiId: targetKoperasi.id,
          userId: lockedUser.userId,
          role,
          status: "ACTIVE",
          assignedByUserId: guard.user.userId,
        })
        .onConflictDoUpdate({
          target: [koperasiMemberships.koperasiId, koperasiMemberships.userId],
          set: {
            role,
            status: "ACTIVE",
            assignedByUserId: guard.user.userId,
            updatedAt: new Date(),
          },
        })
        .returning({ id: koperasiMemberships.id });

      if (!membership) {
        throw new ActionTxError("Gagal memindahkan pengguna ke KDKMP tujuan.");
      }

      return {
        membershipId: membership.id,
        koperasiName: targetKoperasi.name,
      };
    });

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: `Pengguna berhasil dipindahkan ke ${result.koperasiName}.`,
      data: { membershipId: result.membershipId },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: "Konflik keanggotaan aktif terdeteksi. Silakan coba kembali.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat memindahkan pengguna.",
      data: null,
    };
  }
}

/**
 * Resets a village user's password via Neon Auth Admin API and revokes active sessions.
 */
export async function resetUserPasswordAction(
  formData: FormData,
): Promise<ActionResult<null>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const userId = readFormString(formData, "userId").trim();
  const newPassword = readFormString(formData, "newPassword");
  const hasConfirm = formData.has("confirmPassword");
  const confirmPassword = readFormString(formData, "confirmPassword");

  if (!isValidUuid(userId)) {
    return { success: false, message: "ID pengguna tidak valid.", data: null };
  }
  if (userId === guard.user.userId) {
    return {
      success: false,
      message:
        "Gunakan tombol Ganti Password di panel samping untuk mengubah password Anda sendiri.",
      data: null,
    };
  }
  if (newPassword.length < 8) {
    return {
      success: false,
      message: "Password baru minimal 8 karakter.",
      data: null,
    };
  }
  if (newPassword.length > 128) {
    return {
      success: false,
      message: "Password baru maksimal 128 karakter.",
      data: null,
    };
  }
  if (hasConfirm && newPassword !== confirmPassword) {
    return {
      success: false,
      message: "Konfirmasi password baru tidak cocok.",
      data: null,
    };
  }

  try {
    const [targetUser] = await db
      .select({
        userId: userProfiles.userId,
        globalRole: userProfiles.globalRole,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    if (!targetUser) {
      return {
        success: false,
        message: "Pengguna tidak ditemukan.",
        data: null,
      };
    }
    if (targetUser.globalRole === "SUPERADMIN") {
      return {
        success: false,
        message:
          "Password akun Superadmin hanya dapat diubah oleh pemilik akun melalui menu Ganti Password.",
        data: null,
      };
    }
  } catch {
    return {
      success: false,
      message: "Gagal memverifikasi data pengguna.",
      data: null,
    };
  }

  try {
    const { error } = await getAuthAdmin().setUserPassword({
      userId,
      newPassword,
    });

    if (error) {
      return {
        success: false,
        message: mapAuthAdminError(
          error,
          "Gagal mereset password pengguna di server autentikasi.",
        ),
        data: null,
      };
    }
  } catch {
    return {
      success: false,
      message: NETWORK_AUTH_ERROR_MESSAGE,
      data: null,
    };
  }

  let sessionsRevoked = false;
  try {
    const { error: revokeError } = await getAuthAdmin().revokeUserSessions({
      userId,
    });
    sessionsRevoked = !revokeError;
  } catch {
    sessionsRevoked = false;
  }

  return {
    success: true,
    message: sessionsRevoked
      ? "Password berhasil direset dan sesi aktif dikeluarkan (berlaku penuh maks. 1 menit)."
      : "Password berhasil direset.",
    data: null,
  };
}

/**
 * Bans or unbans a village user in Neon Auth and mirrors `user_profiles.is_active`.
 * Rejects self-ban and Superadmin targets.
 */
export async function toggleUserBanAction(
  formData: FormData,
): Promise<ActionResult<{ userId: string; isActive: boolean }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const userId = readFormString(formData, "userId").trim();
  const targetIsActive = parseBooleanFlag(
    readFormString(formData, "isActive").trim(),
  );
  const banReason = readFormString(formData, "banReason").trim();

  if (!isValidUuid(userId)) {
    return { success: false, message: "ID pengguna tidak valid.", data: null };
  }
  if (targetIsActive === null) {
    return {
      success: false,
      message: "Nilai status akun tidak valid.",
      data: null,
    };
  }
  if (userId === guard.user.userId) {
    return {
      success: false,
      message: "Anda tidak dapat memblokir akun Superadmin Anda sendiri.",
      data: null,
    };
  }

  try {
    const [targetUser] = await db
      .select({
        userId: userProfiles.userId,
        globalRole: userProfiles.globalRole,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    if (!targetUser) {
      return {
        success: false,
        message: "Pengguna tidak ditemukan.",
        data: null,
      };
    }
    if (targetUser.globalRole === "SUPERADMIN") {
      return {
        success: false,
        message: "Akun Superadmin tidak dapat diblokir dari panel ini.",
        data: null,
      };
    }
  } catch {
    return {
      success: false,
      message: "Gagal memverifikasi data pengguna.",
      data: null,
    };
  }

  // Call Neon Auth Admin API first so permission errors never desync Postgres state.
  try {
    if (targetIsActive) {
      const { error } = await getAuthAdmin().unbanUser({ userId });
      if (error) {
        return {
          success: false,
          message: mapAuthAdminError(
            error,
            "Gagal membuka blokir pengguna di server autentikasi.",
          ),
          data: null,
        };
      }
    } else {
      const { error } = await getAuthAdmin().banUser({
        userId,
        banReason:
          banReason.length > 0
            ? banReason.slice(0, 200)
            : "Dinonaktifkan oleh Superadmin.",
      });
      if (error) {
        return {
          success: false,
          message: mapAuthAdminError(
            error,
            "Gagal memblokir pengguna di server autentikasi.",
          ),
          data: null,
        };
      }

      try {
        await getAuthAdmin().revokeUserSessions({ userId });
      } catch {
        // Better Auth banUser already revokes active sessions.
      }
    }
  } catch {
    return {
      success: false,
      message: NETWORK_AUTH_ERROR_MESSAGE,
      data: null,
    };
  }

  try {
    const [updated] = await db
      .update(userProfiles)
      .set({
        isActive: targetIsActive,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning({
        userId: userProfiles.userId,
        isActive: userProfiles.isActive,
      });

    if (!updated) {
      return {
        success: false,
        message:
          "Status di server autentikasi diperbarui, namun gagal menyinkronkan profil lokal. Silakan ulangi.",
        data: null,
      };
    }

    revalidatePath("/superadmin");
    revalidatePath("/superadmin/pengguna");

    return {
      success: true,
      message: updated.isActive
        ? "Blokir akun berhasil dibuka."
        : "Akun berhasil diblokir dan seluruh sesi aktif dikeluarkan.",
      data: updated,
    };
  } catch {
    return {
      success: false,
      message:
        "Status di server autentikasi diperbarui, namun gagal menyinkronkan profil lokal. Silakan ulangi.",
      data: null,
    };
  }
}

/**
 * Atomically adjusts a KDKMP's AI Scan credit balance and records an immutable ledger entry.
 */
export async function adjustAiScanCreditsAction(
  formData: FormData,
): Promise<ActionResult<{ balanceAfter: number; ledgerId: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const koperasiId = readFormString(formData, "koperasiId").trim();
  if (!isValidUuid(koperasiId)) {
    return {
      success: false,
      message: "Pilih KDKMP tujuan yang valid.",
      data: null,
    };
  }

  const deltaRaw = readFormString(formData, "delta");
  const entryTypeRaw = readFormString(formData, "entryType");
  const noteRaw = readFormString(formData, "note");

  try {
    const result = await db.transaction(async (tx) => {
      const [lockedKoperasi] = await tx
        .select({
          id: koperasis.id,
          name: koperasis.name,
          aiScanCredits: koperasis.aiScanCredits,
        })
        .from(koperasis)
        .where(eq(koperasis.id, koperasiId))
        .for("update");

      if (!lockedKoperasi) {
        throw new ActionTxError("KDKMP tidak ditemukan.");
      }

      const validated = validateCreditAdjustmentInput({
        currentBalance: lockedKoperasi.aiScanCredits,
        deltaRaw,
        entryType: entryTypeRaw,
        note: noteRaw,
      });

      if (!validated.ok) {
        throw new ActionTxError(validated.message);
      }

      const txResult = await adjustAiScanCreditsTx(tx, {
        koperasiId: lockedKoperasi.id,
        delta: validated.data.delta,
        entryType: validated.data.entryType,
        note: validated.data.note,
        actorUserId: guard.user.userId,
        actorEmail: guard.user.email,
      });

      if (!txResult.ok) {
        throw new ActionTxError(txResult.message);
      }

      return {
        balanceAfter: txResult.balanceAfter,
        ledgerId: txResult.ledgerId,
        koperasiName: lockedKoperasi.name,
        delta: validated.data.delta,
      };
    });

    revalidatePath("/superadmin/kredit-ai");
    revalidatePath("/superadmin");

    const deltaLabel =
      result.delta > 0 ? `+${result.delta}` : String(result.delta);
    return {
      success: true,
      message: `Kredit AI Scan ${result.koperasiName} (${deltaLabel}) berhasil dicatat. Saldo terbaru: ${result.balanceAfter.toLocaleString("id-ID")}.`,
      data: { balanceAfter: result.balanceAfter, ledgerId: result.ledgerId },
    };
  } catch (err) {
    if (err instanceof ActionTxError) {
      return { success: false, message: err.userMessage, data: null };
    }
    return {
      success: false,
      message: "Terjadi kesalahan saat memproses transaksi kredit AI Scan.",
      data: null,
    };
  }
}

export async function updateSignupRegistrationCodeAction(
  formData: FormData,
): Promise<ActionResult<{ code: string; source: "database" | "none" }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const rawCode = readFormString(formData, "code");
  const validated = validateRegistrationCodeSetting(rawCode);
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  try {
    await db
      .insert(appSettings)
      .values({
        key: SIGNUP_CODE_SETTING_KEY,
        value: validated.value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: validated.value,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/superadmin/pengguna");
    revalidatePath("/auth/sign-up");

    const source = validated.value.length > 0 ? "database" : "none";
    return {
      success: true,
      message:
        validated.value.length > 0
          ? `Kode pendaftaran aktif diperbarui menjadi ${validated.value}.`
          : "Kode pendaftaran dinonaktifkan. Pendaftaran mandiri terbuka (tetap dilindungi batas IP & honeypot).",
      data: { code: validated.value, source },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menyimpan kode pendaftaran. Silakan coba lagi.",
      data: null,
    };
  }
}

export async function rejectPendingUserAction(
  formData: FormData,
): Promise<ActionResult<{ userId: string }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const userId = readFormString(formData, "userId").trim();
  if (!isValidUuid(userId)) {
    return {
      success: false,
      message: "ID pengguna tidak valid.",
      data: null,
    };
  }

  try {
    const [target] = await db
      .select({
        userId: userProfiles.userId,
        globalRole: userProfiles.globalRole,
        fullName: userProfiles.fullName,
        email: userProfiles.email,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    if (!target || target.globalRole !== "USER") {
      return {
        success: false,
        message: "Akun pengguna tidak ditemukan atau tidak dapat ditolak.",
        data: null,
      };
    }

    const [existingMembership] = await db
      .select({ id: koperasiMemberships.id })
      .from(koperasiMemberships)
      .where(eq(koperasiMemberships.userId, userId))
      .limit(1);

    if (existingMembership) {
      return {
        success: false,
        message:
          "Akun ini sudah terhubung ke KDKMP. Gunakan tombol Blokir pada daftar anggota.",
        data: null,
      };
    }

    const [existingInvite] = await db
      .select({ id: koperasiInvites.id })
      .from(koperasiInvites)
      .where(eq(koperasiInvites.invitedByUserId, userId))
      .limit(1);

    if (existingInvite) {
      return {
        success: false,
        message:
          "Akun ini memiliki riwayat undangan tim dan tidak dapat dihapus permanen.",
        data: null,
      };
    }

    // 1. Delete from Neon Auth first so the user cannot sign in again and recreate user_profiles.
    try {
      const adminClient = getAuthAdmin();
      const { error: removeError } = await adminClient.removeUser({ userId });
      if (removeError) {
        const code = getErrorCode(removeError).toUpperCase();
        const status = getErrorStatus(removeError);
        const msg = getErrorMessageLower(removeError);
        const isNotFound =
          status === 404 ||
          code.includes("NOT_FOUND") ||
          msg.includes("not found");

        if (!isNotFound) {
          return {
            success: false,
            message: mapAuthAdminError(
              removeError,
              "Gagal menghapus akun dari layanan autentikasi. Coba beberapa saat lagi.",
            ),
            data: null,
          };
        }
      }
    } catch {
      return {
        success: false,
        message: NETWORK_AUTH_ERROR_MESSAGE,
        data: null,
      };
    }

    // 2. Delete from public.user_profiles.
    await db
      .delete(userProfiles)
      .where(
        and(
          eq(userProfiles.userId, userId),
          eq(userProfiles.globalRole, "USER"),
        ),
      );

    revalidatePath("/superadmin/pengguna");
    revalidatePath("/superadmin");

    return {
      success: true,
      message: `Akun ${target.fullName.trim() || target.email} berhasil ditolak dan dihapus permanen dari database.`,
      data: { userId },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menghapus akun pengguna. Coba lagi.",
      data: null,
    };
  }
}

/**
 * Updates the global application color theme preset stored in `app_settings`.
 */
export async function updateAppThemeAction(
  formData: FormData,
): Promise<ActionResult<{ theme: AppThemeKey }>> {
  const guard = await requireSuperadminAction();
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const rawTheme = readFormString(formData, "theme").trim().toLowerCase();
  if (!isValidAppTheme(rawTheme)) {
    return {
      success: false,
      message: "Pilihan tema warna tidak valid.",
      data: null,
    };
  }

  try {
    await db
      .insert(appSettings)
      .values({
        key: APP_THEME_SETTING_KEY,
        value: rawTheme,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: rawTheme,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/", "layout");

    return {
      success: true,
      message: `Tema aplikasi berhasil diubah ke ${APP_THEME_PRESETS[rawTheme].label}.`,
      data: { theme: rawTheme },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menyimpan tema aplikasi. Coba lagi.",
      data: null,
    };
  }
}
