import type {
  CreditEntryType,
  KoperasiRole,
  KoperasiTimezone,
} from "../../lib/auth/modules.ts";
import {
  isValidEmail,
  isValidSlug,
  isValidUuid,
  normalizeEmail,
  slugifyKoperasiName,
  validateLogoUrl,
} from "../../lib/format.ts";

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

export const VALID_TIMEZONES: readonly KoperasiTimezone[] = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
] as const;

export const MANUAL_CREDIT_ENTRY_TYPES: readonly Exclude<
  CreditEntryType,
  "SCAN_USAGE"
>[] = ["TOPUP", "ADJUSTMENT", "REFUND"] as const;

export type ManualCreditEntryType =
  (typeof MANUAL_CREDIT_ENTRY_TYPES)[number];

const INTEGER_REGEX = /^[+-]?\d+$/;
const MAX_CREDIT_DELTA_ABS = 1_000_000;
const MAX_CREDIT_BALANCE = 2_000_000_000;

export function isValidTimezone(raw: string): raw is KoperasiTimezone {
  return (VALID_TIMEZONES as readonly string[]).includes(raw);
}

export function isValidKoperasiRole(raw: string): raw is KoperasiRole {
  return raw === "ADMIN" || raw === "PEGAWAI";
}

export function isManualCreditEntryType(
  raw: string,
): raw is ManualCreditEntryType {
  return (MANUAL_CREDIT_ENTRY_TYPES as readonly string[]).includes(raw);
}

export type KoperasiInputRaw = {
  name: string;
  slug?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  timezone: string;
};

export type ValidatedKoperasiInput = {
  name: string;
  slug: string;
  address: string;
  logoUrl: string | null;
  timezone: KoperasiTimezone;
};

/**
 * Validates KDKMP profile fields for create and edit forms.
 */
export function validateKoperasiInput(
  raw: KoperasiInputRaw,
): ValidationResult<ValidatedKoperasiInput> {
  const name = raw.name.trim();
  if (name.length < 2) {
    return {
      ok: false,
      message: "Nama KDKMP minimal 2 karakter.",
    };
  }
  if (name.length > 120) {
    return {
      ok: false,
      message: "Nama KDKMP maksimal 120 karakter.",
    };
  }

  const providedSlug = typeof raw.slug === "string" ? raw.slug.trim() : "";
  const slug =
    providedSlug.length > 0 ? providedSlug : slugifyKoperasiName(name);
  if (!isValidSlug(slug)) {
    return {
      ok: false,
      message:
        "Slug KDKMP tidak valid. Gunakan huruf kecil, angka, dan tanda hubung (2–60 karakter).",
    };
  }

  const address = typeof raw.address === "string" ? raw.address.trim() : "";
  if (address.length > 300) {
    return {
      ok: false,
      message: "Alamat KDKMP maksimal 300 karakter.",
    };
  }

  const logoResult = validateLogoUrl(raw.logoUrl);
  if (!logoResult.ok) {
    return {
      ok: false,
      message: logoResult.message,
    };
  }

  const timezone = raw.timezone.trim();
  if (!isValidTimezone(timezone)) {
    return {
      ok: false,
      message: "Zona waktu tidak valid. Pilih WIB, WITA, atau WIT.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      slug,
      address,
      logoUrl: logoResult.value,
      timezone,
    },
  };
}

export type CreditAdjustmentInputRaw = {
  currentBalance: number;
  deltaRaw: string;
  entryType: string;
  note: string;
};

export type ValidatedCreditAdjustmentInput = {
  delta: number;
  entryType: ManualCreditEntryType;
  note: string;
};

/**
 * Validates a manual AI Scan credit ledger adjustment against balance and sign invariants.
 */
export function validateCreditAdjustmentInput(
  raw: CreditAdjustmentInputRaw,
): ValidationResult<ValidatedCreditAdjustmentInput> {
  if (!Number.isInteger(raw.currentBalance) || raw.currentBalance < 0) {
    return {
      ok: false,
      message: "Saldo kredit saat ini tidak valid.",
    };
  }

  const entryType = raw.entryType.trim();
  if (!isManualCreditEntryType(entryType)) {
    return {
      ok: false,
      message: "Jenis transaksi kredit tidak valid. Pilih TOPUP, ADJUSTMENT, atau REFUND.",
    };
  }

  const deltaTrimmed = raw.deltaRaw.trim();
  if (!INTEGER_REGEX.test(deltaTrimmed)) {
    return {
      ok: false,
      message: "Jumlah kredit harus berupa bilangan bulat.",
    };
  }

  const delta = Number(deltaTrimmed);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    return {
      ok: false,
      message: "Jumlah kredit harus bilangan bulat dan tidak boleh 0.",
    };
  }

  if (Math.abs(delta) > MAX_CREDIT_DELTA_ABS) {
    return {
      ok: false,
      message: `Jumlah kredit maksimal ${MAX_CREDIT_DELTA_ABS.toLocaleString("id-ID")} per transaksi.`,
    };
  }

  if ((entryType === "TOPUP" || entryType === "REFUND") && delta < 0) {
    return {
      ok: false,
      message: `Transaksi ${entryType} harus bernilai positif.`,
    };
  }

  const nextBalance = raw.currentBalance + delta;
  if (nextBalance < 0) {
    return {
      ok: false,
      message: "Saldo kredit tidak mencukupi (tidak boleh kurang dari 0).",
    };
  }

  if (nextBalance > MAX_CREDIT_BALANCE) {
    return {
      ok: false,
      message: "Saldo kredit melebihi batas maksimum sistem.",
    };
  }

  const note = raw.note.trim();
  if (note.length < 3) {
    return {
      ok: false,
      message: "Catatan transaksi minimal 3 karakter.",
    };
  }

  if (note.length > 300) {
    return {
      ok: false,
      message: "Catatan transaksi maksimal 300 karakter.",
    };
  }

  return {
    ok: true,
    data: {
      delta,
      entryType,
      note,
    },
  };
}

export type CreateUserInputRaw = {
  name: string;
  email: string;
  password: string;
  koperasiId: string;
  role: string;
};

export type ValidatedCreateUserInput = {
  name: string;
  email: string;
  password: string;
  koperasiId: string;
  role: KoperasiRole;
};

/**
 * Validates input for Superadmin direct user creation (never allows SUPERADMIN role).
 */
export function validateCreateUserInput(
  raw: CreateUserInputRaw,
): ValidationResult<ValidatedCreateUserInput> {
  const name = raw.name.trim();
  if (name.length < 2) {
    return {
      ok: false,
      message: "Nama lengkap minimal 2 karakter.",
    };
  }
  if (name.length > 120) {
    return {
      ok: false,
      message: "Nama lengkap maksimal 120 karakter.",
    };
  }

  const email = normalizeEmail(raw.email);
  if (!isValidEmail(email)) {
    return {
      ok: false,
      message: "Masukkan alamat email yang valid.",
    };
  }

  if (raw.password.length < 8) {
    return {
      ok: false,
      message: "Password minimal 8 karakter.",
    };
  }
  if (raw.password.length > 128) {
    return {
      ok: false,
      message: "Password maksimal 128 karakter.",
    };
  }

  const koperasiId = raw.koperasiId.trim();
  if (!isValidUuid(koperasiId)) {
    return {
      ok: false,
      message: "Pilih KDKMP tujuan yang valid.",
    };
  }

  const role = raw.role.trim();
  if (!isValidKoperasiRole(role)) {
    return {
      ok: false,
      message: "Peran tidak valid. Pilih ADMIN atau PEGAWAI.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      email,
      password: raw.password,
      koperasiId,
      role,
    },
  };
}
