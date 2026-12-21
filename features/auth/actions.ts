"use server";

import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { koperasiInvites, userProfiles } from "@/db/schema";
import {
  getResolvedAuthState,
  resolveAuthStateForSessionUser,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/guards";
import { auth } from "@/lib/auth/server";
import { type ActionResult, isValidEmail, normalizeEmail } from "@/lib/format";
import { extractClientIp } from "@/lib/security/helpers";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import {
  validateRequestedKoperasiName,
  verifySignUpAntiSpamChecks,
} from "./signup-guards";
import { getActiveSignupRegistrationCode } from "./signup-settings";

type NeonAuthErrorLike = {
  code?: unknown;
  status?: unknown;
  message?: unknown;
};

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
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

const NETWORK_ERROR_MESSAGE =
  "Gagal terhubung ke server autentikasi. Coba beberapa saat lagi.";
const RATE_LIMIT_MESSAGE =
  "Terlalu banyak percobaan. Silakan tunggu beberapa saat lalu coba lagi.";
const SUSPENDED_ACCOUNT_MESSAGE =
  "Akun Anda sedang dinonaktifkan — hubungi Superadmin.";

function mapSignInError(error: NeonAuthErrorLike): string {
  if (isNetworkAuthError(error)) {
    return NETWORK_ERROR_MESSAGE;
  }

  const code = getErrorCode(error);
  const status = getErrorStatus(error);
  const lowerMsg = getErrorMessageLower(error);

  if (code === "BANNED_USER" || lowerMsg.includes("banned")) {
    return SUSPENDED_ACCOUNT_MESSAGE;
  }

  if (code === "email_not_confirmed" || code === "EMAIL_NOT_VERIFIED") {
    return "Email Anda belum terverifikasi. Silakan periksa kotak masuk Anda.";
  }

  if (code === "over_request_rate_limit" || status === 429) {
    return RATE_LIMIT_MESSAGE;
  }

  if (
    code === "invalid_credentials" ||
    code === "INVALID_EMAIL_OR_PASSWORD" ||
    code === "INVALID_PASSWORD" ||
    code === "user_not_found" ||
    code === "USER_NOT_FOUND" ||
    status === 401
  ) {
    return "Email atau password salah.";
  }

  return "Tidak dapat masuk saat ini. Periksa kembali email dan password Anda.";
}

function mapSignUpError(error: NeonAuthErrorLike): string {
  if (isNetworkAuthError(error)) {
    return NETWORK_ERROR_MESSAGE;
  }

  const code = getErrorCode(error);
  const status = getErrorStatus(error);
  const lowerMsg = getErrorMessageLower(error);

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    code === "USER_ALREADY_EXISTS" ||
    code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    status === 409 ||
    lowerMsg.includes("already exists") ||
    lowerMsg.includes("already registered") ||
    lowerMsg.includes("use another email")
  ) {
    return "Email ini sudah terdaftar. Silakan masuk.";
  }

  if (code === "weak_password" || code === "PASSWORD_TOO_SHORT") {
    return "Password minimal 8 karakter dan memenuhi syarat keamanan.";
  }

  if (code === "PASSWORD_TOO_LONG") {
    return "Password maksimal 128 karakter.";
  }

  if (code === "email_address_invalid" || code === "INVALID_EMAIL") {
    return "Format email tidak valid.";
  }

  if (code === "over_request_rate_limit" || status === 429) {
    return RATE_LIMIT_MESSAGE;
  }

  return "Pendaftaran gagal. Periksa kembali data Anda dan coba beberapa saat lagi.";
}

function mapChangePasswordError(error: NeonAuthErrorLike): string {
  if (isNetworkAuthError(error)) {
    return NETWORK_ERROR_MESSAGE;
  }

  const code = getErrorCode(error);
  const status = getErrorStatus(error);
  const lowerMsg = getErrorMessageLower(error);

  if (
    code === "invalid_credentials" ||
    code === "INVALID_PASSWORD" ||
    lowerMsg.includes("invalid password") ||
    lowerMsg.includes("incorrect password")
  ) {
    return "Password saat ini salah.";
  }

  if (code === "weak_password" || code === "PASSWORD_TOO_SHORT") {
    return "Password baru minimal 8 karakter dan memenuhi syarat keamanan.";
  }

  if (code === "PASSWORD_TOO_LONG") {
    return "Password baru maksimal 128 karakter.";
  }

  if (
    code === "identity_not_found" ||
    code === "CREDENTIAL_ACCOUNT_NOT_FOUND"
  ) {
    return "Akun ini tidak mendukung perubahan password.";
  }

  if (
    code === "session_expired" ||
    code === "session_not_found" ||
    code === "bad_jwt" ||
    code === "INVALID_TOKEN" ||
    code === "SESSION_EXPIRED" ||
    status === 401
  ) {
    return "Sesi Anda telah berakhir. Silakan masuk kembali.";
  }

  if (code === "over_request_rate_limit" || status === 429) {
    return RATE_LIMIT_MESSAGE;
  }

  return "Gagal memperbarui password. Coba beberapa saat lagi.";
}

function mapSignOutError(error: NeonAuthErrorLike): string {
  if (isNetworkAuthError(error)) {
    return NETWORK_ERROR_MESSAGE;
  }

  return "Gagal keluar dari akun. Silakan coba beberapa saat lagi.";
}

const NEON_AUTH_SESSION_COOKIE_NAMES = [
  "__Secure-neon-auth.session_token",
  "__Secure-neon-auth.local.session_data",
  "__Secure-neon-auth.session_challenge",
] as const;

async function clearNeonAuthCookies(): Promise<void> {
  const cookieStore = await cookies();
  const namesToClear = new Set<string>(NEON_AUTH_SESSION_COOKIE_NAMES);
  for (const cookie of cookieStore.getAll()) {
    if (cookie.name.startsWith("__Secure-neon-auth")) {
      namesToClear.add(cookie.name);
    }
  }
  for (const name of namesToClear) {
    cookieStore.set({
      name,
      value: "",
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: true,
    });
  }
}

/**
 * Authenticates a user with email + password via Neon Auth and resolves the
 * exact post-login destination from fresh Postgres authorization state.
 */
export async function signInAction(
  formData: FormData,
): Promise<ActionResult<{ redirectTo: string }>> {
  const email = normalizeEmail(readFormString(formData, "email"));
  const password = readFormString(formData, "password");

  if (!isValidEmail(email)) {
    return {
      success: false,
      message: "Masukkan alamat email yang valid.",
      data: null,
    };
  }

  if (password.length === 0) {
    return {
      success: false,
      message: "Password wajib diisi.",
      data: null,
    };
  }

  let sessionUser: {
    id: string;
    email: string;
    name?: string | null;
    emailVerified?: boolean | null;
  } | null = null;

  try {
    const { data, error } = await auth.signIn.email({ email, password });
    if (error) {
      return {
        success: false,
        message: mapSignInError(error),
        data: null,
      };
    }
    sessionUser = data?.user ?? null;
  } catch {
    return {
      success: false,
      message: NETWORK_ERROR_MESSAGE,
      data: null,
    };
  }

  if (!sessionUser) {
    return {
      success: false,
      message: "Gagal memulai sesi setelah masuk. Silakan coba kembali.",
      data: null,
    };
  }

  try {
    const resolved = await resolveAuthStateForSessionUser(sessionUser);
    if (!resolved) {
      await clearNeonAuthCookies();
      return {
        success: false,
        message:
          "Profil akun tidak dapat dimuat. Hubungi Superadmin jika kendala berlanjut.",
        data: null,
      };
    }

    const redirectTo = await resolvePostAuthRedirectPath(resolved.decision);
    return {
      success: true,
      message: "Berhasil masuk.",
      data: { redirectTo },
    };
  } catch {
    await clearNeonAuthCookies();
    return {
      success: false,
      message:
        "Gagal memverifikasi status akun Anda. Coba beberapa saat lagi.",
      data: null,
    };
  }
}

/**
 * Registers a new user via Neon Auth. Pending village invites matching the
 * normalized email are claimed atomically against fresh Postgres state.
 */
export async function signUpAction(
  formData: FormData,
): Promise<ActionResult<{ redirectTo: string }>> {
  const fullName = readFormString(formData, "name").trim();
  const requestedKoperasiRaw = readFormString(formData, "requestedKoperasiName");
  const email = normalizeEmail(readFormString(formData, "email"));
  const password = readFormString(formData, "password");
  const hasConfirmField = formData.has("confirmPassword");
  const confirmPassword = readFormString(formData, "confirmPassword");
  const honeypotValue = readFormString(formData, "website");
  const formRenderedAtRaw = readFormString(formData, "formRenderedAt");
  const submittedCode = readFormString(formData, "registrationCode");

  if (fullName.length < 2) {
    return {
      success: false,
      message: "Nama lengkap minimal 2 karakter.",
      data: null,
    };
  }

  if (fullName.length > 120) {
    return {
      success: false,
      message: "Nama lengkap maksimal 120 karakter.",
      data: null,
    };
  }

  const originValidation = validateRequestedKoperasiName(requestedKoperasiRaw);
  if (!originValidation.ok) {
    return {
      success: false,
      message: originValidation.message,
      data: null,
    };
  }
  const requestedKoperasiName = originValidation.value;

  if (!isValidEmail(email)) {
    return {
      success: false,
      message: "Masukkan alamat email yang valid.",
      data: null,
    };
  }

  if (password.length < 8) {
    return {
      success: false,
      message: "Password minimal 8 karakter.",
      data: null,
    };
  }

  if (password.length > 128) {
    return {
      success: false,
      message: "Password maksimal 128 karakter.",
      data: null,
    };
  }

  if (hasConfirmField && password !== confirmPassword) {
    return {
      success: false,
      message: "Konfirmasi password tidak cocok.",
      data: null,
    };
  }

  // Persistent IP rate limit before hitting Neon Auth.
  const requestHeaders = await headers();
  const clientIp = extractClientIp(requestHeaders);
  const rateLimit = await consumeRateLimit({
    key: `signup:ip:${clientIp}`,
    maxRequests: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return {
      success: false,
      message:
        "Terlalu banyak percobaan pendaftaran dari jaringan ini. Coba lagi nanti.",
      data: null,
    };
  }

  // Check pending invite & active registration code before creating account.
  const [[pendingInvite], signupCodeConfig] = await Promise.all([
    db
      .select({ id: koperasiInvites.id })
      .from(koperasiInvites)
      .where(
        and(
          eq(koperasiInvites.email, email),
          eq(koperasiInvites.status, "PENDING"),
        ),
      )
      .limit(1),
    getActiveSignupRegistrationCode(),
  ]);

  const antiSpamCheck = verifySignUpAntiSpamChecks({
    honeypotValue,
    formRenderedAtRaw,
    nowMs: Date.now(),
    submittedCode,
    requiredCode: signupCodeConfig.code,
    hasPendingInvite: Boolean(pendingInvite),
  });
  if (!antiSpamCheck.ok) {
    return {
      success: false,
      message: antiSpamCheck.message,
      data: null,
    };
  }

  let sessionUser: {
    id: string;
    email: string;
    name?: string | null;
    emailVerified?: boolean | null;
  } | null = null;
  let hasSessionToken = false;

  try {
    const { data, error } = await auth.signUp.email({
      name: fullName,
      email,
      password,
    });
    if (error) {
      return {
        success: false,
        message: mapSignUpError(error),
        data: null,
      };
    }
    sessionUser = data?.user ?? null;
    hasSessionToken = Boolean(data?.token);
  } catch {
    return {
      success: false,
      message: NETWORK_ERROR_MESSAGE,
      data: null,
    };
  }

  if (!sessionUser) {
    return {
      success: false,
      message: "Pendaftaran gagal diselesaikan. Silakan coba kembali.",
      data: null,
    };
  }

  // Persist requestedKoperasiName immediately (even when email verification is pending).
  try {
    await db
      .insert(userProfiles)
      .values({
        userId: sessionUser.id,
        email,
        fullName,
        requestedKoperasiName,
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          fullName,
          requestedKoperasiName,
          updatedAt: new Date(),
        },
      });
  } catch {
    // Do not leak DB errors; sign-up succeeded in Neon Auth.
  }

  if (!hasSessionToken) {
    return {
      success: true,
      message:
        "Akun berhasil dibuat. Silakan verifikasi email Anda terlebih dahulu lalu masuk.",
      data: { redirectTo: "/auth/sign-in" },
    };
  }

  try {
    const resolved = await resolveAuthStateForSessionUser(sessionUser);
    if (!resolved) {
      await clearNeonAuthCookies();
      return {
        success: false,
        message:
          "Akun berhasil dibuat, namun profil tidak dapat dimuat. Silakan coba masuk.",
        data: null,
      };
    }

    const redirectTo = await resolvePostAuthRedirectPath(resolved.decision);
    const message =
      resolved.decision.kind === "ACTIVE_MEMBER"
        ? "Akun berhasil dibuat dan terhubung ke KDKMP Anda."
        : "Akun berhasil dibuat.";

    return {
      success: true,
      message,
      data: { redirectTo },
    };
  } catch {
    await clearNeonAuthCookies();
    return {
      success: false,
      message:
        "Akun berhasil dibuat, namun gagal memuat status Anda. Silakan masuk kembali.",
      data: null,
    };
  }
}

/**
 * Signs out the current Neon Auth session and clears auth cookies.
 */
export async function signOutAction(): Promise<ActionResult<null>> {
  try {
    const { error } = await auth.signOut();
    if (error) {
      const code = getErrorCode(error);
      const status = getErrorStatus(error);
      if (
        status === 401 ||
        code === "session_expired" ||
        code === "session_not_found" ||
        code === "bad_jwt"
      ) {
        await clearNeonAuthCookies();
        return {
          success: true,
          message: "Anda telah keluar.",
          data: null,
        };
      }
      return {
        success: false,
        message: mapSignOutError(error),
        data: null,
      };
    }

    return {
      success: true,
      message: "Anda telah keluar.",
      data: null,
    };
  } catch {
    return {
      success: false,
      message: NETWORK_ERROR_MESSAGE,
      data: null,
    };
  }
}

/**
 * Changes the signed-in user's password via Neon Auth and revokes other sessions.
 */
export async function changePasswordAction(
  formData: FormData,
): Promise<ActionResult<null>> {
  let resolved;
  try {
    resolved = await getResolvedAuthState();
  } catch {
    return {
      success: false,
      message: "Gagal memverifikasi sesi Anda. Coba beberapa saat lagi.",
      data: null,
    };
  }

  if (!resolved) {
    return {
      success: false,
      message: "Sesi Anda telah berakhir. Silakan masuk kembali.",
      data: null,
    };
  }

  if (resolved.decision.kind === "SUSPENDED") {
    return {
      success: false,
      message: SUSPENDED_ACCOUNT_MESSAGE,
      data: null,
    };
  }

  const currentPassword = readFormString(formData, "currentPassword");
  const newPassword = readFormString(formData, "newPassword");
  const confirmPassword = readFormString(formData, "confirmPassword");

  if (currentPassword.length === 0) {
    return {
      success: false,
      message: "Password saat ini wajib diisi.",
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

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      message: "Konfirmasi password baru tidak cocok.",
      data: null,
    };
  }

  if (newPassword === currentPassword) {
    return {
      success: false,
      message: "Password baru harus berbeda dari password saat ini.",
      data: null,
    };
  }

  try {
    const { error } = await auth.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    if (error) {
      return {
        success: false,
        message: mapChangePasswordError(error),
        data: null,
      };
    }

    return {
      success: true,
      message:
        "Password berhasil diperbarui. Sesi di perangkat lain dikeluarkan (berlaku penuh maks. 1 menit).",
      data: null,
    };
  } catch {
    return {
      success: false,
      message: NETWORK_ERROR_MESSAGE,
      data: null,
    };
  }
}
