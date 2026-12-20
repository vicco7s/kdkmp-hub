import { z } from "zod";
import type { KoperasiTimezone } from "./auth/modules.ts";
import { TIMEZONE_LABELS } from "./auth/modules.ts";

export type ActionResult<T> =
  | { success: true; message: string; data: T }
  | { success: false; message: string; data: null };

const emailSchema = z.email();
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Trims surrounding whitespace and lowercases an email address.
 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Validates an email address after normalization.
 */
export function isValidEmail(raw: string): boolean {
  const normalized = normalizeEmail(raw);
  if (normalized.length === 0 || normalized.length > 254) {
    return false;
  }
  return emailSchema.safeParse(normalized).success;
}

/**
 * Converts a koperasi name into a URL-safe lowercase hyphenated slug (max 60 chars).
 */
export function slugifyKoperasiName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/**
 * Validates a koperasi slug: lowercase alphanumeric segments separated by single hyphens, 2-60 chars.
 */
export function isValidSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 60 && SLUG_REGEX.test(slug);
}

/**
 * Validates an optional logo URL, permitting only empty/null, local `/assets/...` paths, or `https://` URLs.
 */
export function validateLogoUrl(
  raw: string | null | undefined,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (raw == null) {
    return { ok: true, value: null };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }

  if (trimmed.length > 500) {
    return {
      ok: false,
      message: "URL logo terlalu panjang (maksimal 500 karakter).",
    };
  }

  if (/[\s\x00-\x1f\x7f<>\\]/.test(trimmed)) {
    return {
      ok: false,
      message: "URL logo mengandung karakter yang tidak diizinkan.",
    };
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      return {
        ok: false,
        message: "URL logo tidak boleh menggunakan skema //.",
      };
    }
    if (!trimmed.startsWith("/assets/") || trimmed.includes("..")) {
      return {
        ok: false,
        message: "Path logo lokal harus berada di bawah /assets/.",
      };
    }
    return { ok: true, value: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return {
        ok: false,
        message: "URL logo eksternal wajib menggunakan protokol https://.",
      };
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return {
        ok: false,
        message: "Format URL logo tidak valid.",
      };
    }
    return { ok: true, value: trimmed };
  } catch {
    return {
      ok: false,
      message:
        "Format URL logo tidak valid. Gunakan https://... atau /assets/...",
    };
  }
}

/**
 * Checks whether a string is a canonical 8-4-4-4-12 UUID (any version, including UUIDv7).
 */
export function isValidUuid(raw: string): boolean {
  return UUID_REGEX.test(raw);
}

/**
 * Formats an ISO timestamp for Indonesian UI display in the specified KDKMP timezone.
 */
export function formatDateTimeIndonesia(
  iso: string,
  timezone: KoperasiTimezone = "Asia/Makassar",
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);

  return `${formatted} ${TIMEZONE_LABELS[timezone]}`;
}
