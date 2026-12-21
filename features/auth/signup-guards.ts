import { createHash, timingSafeEqual } from "node:crypto";

export const SIGNUP_CODE_SETTING_KEY = "signup_registration_code";
export const MIN_SIGNUP_FORM_FILL_MS = 1500;

const REGISTRATION_CODE_REGEX = /^[A-Z0-9_-]{4,40}$/;

export function normalizeRequestedKoperasiName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function validateRequestedKoperasiName(
  raw: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const normalized = normalizeRequestedKoperasiName(raw);
  if (normalized.length < 2) {
    return {
      ok: false,
      message: "Asal KDKMP / Desa wajib diisi (minimal 2 karakter).",
    };
  }
  if (normalized.length > 120) {
    return {
      ok: false,
      message: "Asal KDKMP / Desa maksimal 120 karakter.",
    };
  }
  return { ok: true, value: normalized };
}

export function normalizeRegistrationCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function validateRegistrationCodeSetting(
  raw: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const normalized = normalizeRegistrationCode(raw);
  if (normalized.length === 0) {
    return { ok: true, value: "" };
  }
  if (!REGISTRATION_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      message:
        "Kode pendaftaran harus 4–40 karakter (huruf, angka, tanda hubung '-', atau garis bawah '_').",
    };
  }
  return { ok: true, value: normalized };
}

function digestsMatch(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left, "utf8").digest();
  const rightHash = createHash("sha256").update(right, "utf8").digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function verifySignUpAntiSpamChecks(opts: {
  honeypotValue: string;
  formRenderedAtRaw: string;
  nowMs: number;
  submittedCode: string;
  requiredCode: string;
  hasPendingInvite: boolean;
}): { ok: true } | { ok: false; message: string } {
  if (opts.honeypotValue.trim().length > 0) {
    return {
      ok: false,
      message:
        "Pendaftaran tidak dapat diproses. Silakan muat ulang halaman dan coba lagi.",
    };
  }

  const trimmedTime = opts.formRenderedAtRaw.trim();
  if (trimmedTime.length > 0) {
    const parsed = Number.parseInt(trimmedTime, 10);
    if (
      Number.isFinite(parsed) &&
      opts.nowMs >= parsed &&
      opts.nowMs - parsed < MIN_SIGNUP_FORM_FILL_MS
    ) {
      return {
        ok: false,
        message:
          "Pengisian formulir terlalu cepat. Mohon periksa kembali data Anda lalu coba lagi.",
      };
    }
  }

  const requiredNormalized = normalizeRegistrationCode(opts.requiredCode);
  if (requiredNormalized.length > 0 && !opts.hasPendingInvite) {
    const submittedNormalized = normalizeRegistrationCode(opts.submittedCode);
    if (
      submittedNormalized.length === 0 ||
      !digestsMatch(submittedNormalized, requiredNormalized)
    ) {
      return {
        ok: false,
        message:
          "Kode pendaftaran tidak valid. Hubungi Superadmin untuk mendapatkan kode akses.",
      };
    }
  }

  return { ok: true };
}
