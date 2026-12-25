import type {
  BeneficiaryCategory,
  KoperasiTimezone,
  MapSyncStatus,
  SubsidyTransactionItem,
  SubsidyTrendDay,
} from "./types.ts";

const ID_DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const ID_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
const ID_FULL_MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Returns true iff `noKk` is a valid 16-digit official KK number (not `00000*` or `TEMP-*`). */
export function isValidNoKk(noKk: string | null | undefined): noKk is string {
  if (!noKk) return false;
  const trimmed = noKk.trim();
  if (
    !trimmed ||
    trimmed.toUpperCase().startsWith("TEMP-") ||
    trimmed.startsWith("00000")
  ) {
    return false;
  }
  return /^\d{16}$/.test(trimmed);
}

/** Builds a 16-digit KTP-only placeholder (`00000` + last 11 digits of NIK). */
export function buildTempNoKk(nik: string): string {
  const digits = nik.replace(/\D/g, "");
  return `00000${digits.slice(-11).padStart(11, "0")}`;
}

/**
 * Resolves the stored `no_kk` during single-citizen upsert:
 * - If incoming is a valid official 16-digit KK, use it (flagging upgrade when existing was KTP-only).
 * - Otherwise preserve existing official 16-digit KK if present.
 * - Otherwise store the `00000*` KTP-only placeholder.
 */
export function resolveNoKkForSingleUpsert(input: {
  nik: string;
  incomingNoKk: string;
  existingNoKk: string | null | undefined;
}): {
  storedNoKk: string;
  upgradedFromKtpOnly: boolean;
  preservedExistingValidKk: boolean;
} {
  if (isValidNoKk(input.incomingNoKk)) {
    const upgradedFromKtpOnly =
      input.existingNoKk !== undefined &&
      input.existingNoKk !== null &&
      !isValidNoKk(input.existingNoKk);
    return {
      storedNoKk: input.incomingNoKk.trim(),
      upgradedFromKtpOnly,
      preservedExistingValidKk: false,
    };
  }

  if (isValidNoKk(input.existingNoKk)) {
    return {
      storedNoKk: input.existingNoKk.trim(),
      upgradedFromKtpOnly: false,
      preservedExistingValidKk: true,
    };
  }

  return {
    storedNoKk: buildTempNoKk(input.nik),
    upgradedFromKtpOnly: false,
    preservedExistingValidKk: false,
  };
}

/** Computes the max quota for a beneficiary category and commodity. */
export function resolveMaxQuota(
  category: BeneficiaryCategory,
  commodity: { rtMaxQuota: number | null; umkmMaxQuota: number | null } | null,
  fallbackWeeklyQuota: number,
): number {
  const fallback = Math.max(1, Number.isFinite(fallbackWeeklyQuota) ? Math.floor(fallbackWeeklyQuota) : 1);
  if (category === "UMKM") {
    const umkmMax = commodity?.umkmMaxQuota;
    return typeof umkmMax === "number" && umkmMax > 0 ? umkmMax : fallback;
  }
  const rtMax = commodity?.rtMaxQuota;
  return typeof rtMax === "number" && rtMax > 0 ? rtMax : fallback;
}

/** Resolves the configured monthly quota for a beneficiary category, or `null` when unlimited/unset. */
export function resolveMonthlyQuota(
  category: BeneficiaryCategory,
  commodity: { rtMonthlyQuota: number | null; umkmMonthlyQuota: number | null } | null,
): number | null {
  if (!commodity) {
    return null;
  }
  const raw =
    category === "UMKM" ? commodity.umkmMonthlyQuota : commodity.rtMonthlyQuota;
  return typeof raw === "number" && raw > 0 ? raw : null;
}

/** Computes remaining batch quota, remaining monthly quota, effective remaining quota, and limiting factor. */
export function resolveEffectiveQuota(input: {
  maxBatchQuota: number;
  usedInBatch: number;
  maxMonthlyQuota: number | null;
  usedInMonth: number;
}): {
  remainingBatch: number;
  remainingMonth: number | null;
  effectiveRemaining: number;
  limitedBy: "batch" | "month" | "none";
} {
  const remainingBatch = Math.max(0, input.maxBatchQuota - input.usedInBatch);
  const remainingMonth =
    input.maxMonthlyQuota !== null && input.maxMonthlyQuota > 0
      ? Math.max(0, input.maxMonthlyQuota - input.usedInMonth)
      : null;
  const effectiveRemaining =
    remainingMonth === null
      ? remainingBatch
      : Math.min(remainingBatch, remainingMonth);

  let limitedBy: "batch" | "month" | "none";
  if (
    remainingMonth !== null &&
    ((remainingBatch === 0 && remainingMonth === 0) ||
      remainingMonth < remainingBatch)
  ) {
    limitedBy = "month";
  } else if (remainingMonth === null || remainingBatch < remainingMonth) {
    limitedBy = "batch";
  } else {
    limitedBy = "none";
  }

  return {
    remainingBatch,
    remainingMonth,
    effectiveRemaining,
    limitedBy,
  };
}

/**
 * Evaluates official 16-digit KK requirement and Mode 1 MAP Pertamina companion gate
 * before decrementing stock or recording a subsidy transaction.
 */
export function evaluateMapAndKkGate(input: {
  requireOfficialKk: boolean;
  hasValidKk: boolean;
  enableMapCompanion: boolean;
  isRegisteredMap: boolean;
  mapAction?: "SYNCED" | "PENDING";
  mapConfirmed?: boolean;
}):
  | { ok: true; mapSyncStatus: MapSyncStatus; shouldMarkRegisteredMap: boolean }
  | { ok: false; message: string } {
  if (input.requireOfficialKk && !input.hasValidKk) {
    return {
      ok: false,
      message:
        "Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu.",
    };
  }

  if (!input.enableMapCompanion) {
    return {
      ok: true,
      mapSyncStatus: "NOT_REQUIRED",
      shouldMarkRegisteredMap: false,
    };
  }

  if (!input.isRegisteredMap) {
    if (input.mapConfirmed !== true) {
      return {
        ok: false,
        message:
          "Warga belum terdaftar di MAP Pertamina. Untuk transaksi pertama (Mode 1), daftarkan dan catat warga di MAP Pertamina terlebih dahulu lalu centang konfirmasi.",
      };
    }

    return {
      ok: true,
      mapSyncStatus: "SYNCED",
      shouldMarkRegisteredMap: true,
    };
  }

  return {
    ok: true,
    mapSyncStatus: input.mapAction === "PENDING" ? "PENDING" : "SYNCED",
    shouldMarkRegisteredMap: false,
  };
}

/**
 * Checks whether assigning an official 16-digit `no_kk` would attach a citizen
 * to an existing family's KK without explicit operator confirmation.
 */
export function evaluateDuplicateKkConflict(input: {
  incomingNoKk: string;
  existingMembers: readonly { id: string; fullName: string }[];
  selfId?: string;
  selfNoKk?: string | null;
  confirmJoinExistingKk: boolean;
}):
  | { ok: true }
  | {
      ok: false;
      code: "DUPLICATE_KK_CONFIRM_REQUIRED";
      existingMembers: string[];
      message: string;
    } {
  if (!isValidNoKk(input.incomingNoKk) || input.confirmJoinExistingKk) {
    return { ok: true };
  }

  if (
    isValidNoKk(input.selfNoKk) &&
    input.incomingNoKk.trim() === input.selfNoKk.trim()
  ) {
    return { ok: true };
  }

  const others = input.existingMembers.filter((m) => m.id !== input.selfId);
  if (others.length === 0) {
    return { ok: true };
  }

  const memberNames = others.map((m) => m.fullName);
  const preview = memberNames.slice(0, 3).join(", ");
  const extra =
    memberNames.length > 3 ? ` (+${memberNames.length - 3} lainnya)` : "";

  return {
    ok: false,
    code: "DUPLICATE_KK_CONFIRM_REQUIRED",
    existingMembers: memberNames,
    message: `Nomor KK ini sudah terdaftar atas nama ${preview}${extra}. Pastikan warga memang anggota satu KK sebelum melanjutkan.`,
  };
}

function padRtRwDigits(raw: string): string {
  return raw ? raw.padStart(3, "0") : "";
}

/** Splits an Indonesian RT/RW string (e.g. `"RT 003 / RW 002"`, `"003/002"`, `"RT 3 RW 2"`) into zero-padded 3-digit parts. */
export function parseRtRwParts(
  rtRw: string | null | undefined,
): { rt: string; rw: string } {
  if (typeof rtRw !== "string") {
    return { rt: "", rw: "" };
  }
  const trimmed = rtRw.trim();
  if (!trimmed) {
    return { rt: "", rw: "" };
  }

  const rtMatch = trimmed.match(/\bRT[\s.:-]*(\d+)/i);
  const rwMatch = trimmed.match(/\bRW[\s.:-]*(\d+)/i);
  if (rtMatch || rwMatch) {
    return {
      rt: padRtRwDigits(rtMatch?.[1] ?? ""),
      rw: padRtRwDigits(rwMatch?.[1] ?? ""),
    };
  }

  const numericGroups = trimmed.match(/\d+/g) ?? [];
  return {
    rt: padRtRwDigits(numericGroups[0] ?? ""),
    rw: padRtRwDigits(numericGroups[1] ?? ""),
  };
}

/** Collapses repeated whitespace, trims, and caps beneficiary street/dusun address at 200 chars. */
export function sanitizeBeneficiaryAddress(
  raw: string | null | undefined,
): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw.replace(/\s+/g, " ").trim().slice(0, 200).trim();
}

/** Collapses repeated whitespace, trims, and caps beneficiary NIB at 40 chars. */
export function sanitizeBeneficiaryNib(raw: string | null | undefined): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw.replace(/\s+/g, " ").trim().slice(0, 40).trim();
}

/** Normalizes a commodity code to uppercase alphanumeric + underscore (max 40 chars). */
export function normalizeCommodityCode(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/g, "");
}

/** Formats an integer Rupiah amount as `Rp 18.500`. */
export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = new Intl.NumberFormat("id-ID").format(Math.abs(safe));
  return safe < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

/** Returns the UTC offset in whole hours for Indonesian KDKMP timezones. */
export function getTimezoneOffsetHours(tz: KoperasiTimezone): number {
  switch (tz) {
    case "Asia/Jakarta":
      return 7;
    case "Asia/Jayapura":
      return 9;
    case "Asia/Makassar":
    default:
      return 8;
  }
}

function getOffsetIsoSuffix(tz: KoperasiTimezone): string {
  const hours = getTimezoneOffsetHours(tz);
  return `+${String(hours).padStart(2, "0")}:00`;
}

/** Converts a Date into a `YYYY-MM-DD` date key in the specified KDKMP timezone. */
export function toTimezoneDateKey(date: Date, tz: KoperasiTimezone): string {
  const offsetMs = getTimezoneOffsetHours(tz) * 60 * 60 * 1000;
  const shifted = new Date(date.getTime() + offsetMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Builds the 7-day trend slots (oldest -> today) and UTC ISO bounds matching the KDKMP timezone.
 */
export function buildSevenDaySlots(
  tz: KoperasiTimezone,
  now: Date = new Date(),
): {
  todayKey: string;
  sevenDaysStartIso: string;
  todayEndIso: string;
  slots: SubsidyTrendDay[];
} {
  const offsetMs = getTimezoneOffsetHours(tz) * 60 * 60 * 1000;
  const localNow = new Date(now.getTime() + offsetMs);
  const year = localNow.getUTCFullYear();
  const month = localNow.getUTCMonth();
  const day = localNow.getUTCDate();

  const slots: SubsidyTrendDay[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const slotDate = new Date(Date.UTC(year, month, day - offset, 0, 0, 0, 0));
    const y = slotDate.getUTCFullYear();
    const m = String(slotDate.getUTCMonth() + 1).padStart(2, "0");
    const d = String(slotDate.getUTCDate()).padStart(2, "0");
    slots.push({
      dateKey: `${y}-${m}-${d}`,
      label: ID_DAY_NAMES[slotDate.getUTCDay()] ?? "",
      fullDateLabel: `${slotDate.getUTCDate()} ${ID_MONTH_NAMES[slotDate.getUTCMonth()] ?? ""}`,
      units: 0,
      revenue: 0,
    });
  }

  const startMs = Date.UTC(year, month, day - 6, 0, 0, 0, 0) - offsetMs;
  const endMs = Date.UTC(year, month, day + 1, 0, 0, 0, 0) - offsetMs;

  return {
    todayKey: slots[slots.length - 1]?.dateKey ?? toTimezoneDateKey(now, tz),
    sevenDaysStartIso: new Date(startMs).toISOString(),
    todayEndIso: new Date(endMs).toISOString(),
    slots,
  };
}

/**
 * Converts optional `YYYY-MM-DD` start/end dates into timezone-aware ISO bounds.
 */
export function buildDateRangeBoundsIso(
  startDate: string,
  endDate: string,
  tz: KoperasiTimezone,
): { startIso: string | null; endIso: string | null } {
  const suffix = getOffsetIsoSuffix(tz);
  const trimmedStart = startDate.trim();
  const trimmedEnd = endDate.trim();

  let startIso: string | null = null;
  if (ISO_DATE_ONLY_REGEX.test(trimmedStart)) {
    const d = new Date(`${trimmedStart}T00:00:00.000${suffix}`);
    if (!Number.isNaN(d.getTime())) {
      startIso = d.toISOString();
    }
  }

  let endIso: string | null = null;
  if (ISO_DATE_ONLY_REGEX.test(trimmedEnd)) {
    const d = new Date(`${trimmedEnd}T23:59:59.999${suffix}`);
    if (!Number.isNaN(d.getTime())) {
      endIso = d.toISOString();
    }
  }

  return { startIso, endIso };
}

/** Computes UTC ISO bounds `[monthStartIso, monthEndIso)` and Indonesian label for the current calendar month in `tz`. */
export function buildMonthRangeBoundsIso(
  tz: KoperasiTimezone,
  now: Date = new Date(),
): { monthStartIso: string; monthEndIso: string; monthLabel: string } {
  const offsetMs = getTimezoneOffsetHours(tz) * 60 * 60 * 1000;
  const localNow = new Date(now.getTime() + offsetMs);
  const year = localNow.getUTCFullYear();
  const monthIndex = localNow.getUTCMonth();

  const monthStartMs = Date.UTC(year, monthIndex, 1, 0, 0, 0, 0) - offsetMs;
  const monthEndMs = Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0) - offsetMs;

  return {
    monthStartIso: new Date(monthStartMs).toISOString(),
    monthEndIso: new Date(monthEndMs).toISOString(),
    monthLabel: `${ID_FULL_MONTH_NAMES[monthIndex] ?? ""} ${year}`,
  };
}

/**
 * Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * and escapes quotes/commas/newlines per RFC 4180.
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Formats an ISO timestamp for CSV export in the specified KDKMP timezone. */
function formatCsvDateTime(iso: string, tz: KoperasiTimezone): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** Builds a UTF-8 BOM CSV string for LPJ transaction reports. */
export function buildLpjCsvContent(
  rows: readonly SubsidyTransactionItem[],
  tz: KoperasiTimezone,
): string {
  const headers = [
    "Waktu",
    "Batch",
    "Komoditas",
    "Nama Warga",
    "NIK",
    "No. KK",
    "RT/RW",
    "Kategori",
    "Jumlah",
    "Satuan",
    "Harga Satuan",
    "Total",
    "Petugas",
    "Status",
    "Alasan Batal",
  ];

  const lines = [headers.map(sanitizeCsvCell).join(",")];

  for (const row of rows) {
    const status = row.voidedAt ? "DIBATALKAN" : "SELESAI";
    const values = [
      formatCsvDateTime(row.createdAt, tz),
      row.batchName,
      row.commodityName,
      row.fullName,
      `'${row.nik}`,
      row.noKk ? `'${row.noKk}` : "KTP Saja",
      row.rtRw,
      row.category === "UMKM" ? "UMKM" : "Rumah Tangga",
      row.quantity,
      row.unit,
      row.unitPrice,
      row.totalPrice,
      row.operatorEmail ?? "",
      status,
      row.voidReason ?? "",
    ];
    lines.push(values.map(sanitizeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

/** Validates single-beneficiary input fields. */
export function validateBeneficiaryInput(input: {
  nik: string;
  rawNoKk: string;
  fullName: string;
  rtRw: string;
  category: string;
  weeklyQuota: number;
}): { ok: true; category: BeneficiaryCategory } | { ok: false; message: string } {
  if (!/^\d{16}$/.test(input.nik)) {
    return {
      ok: false,
      message: "NIK wajib terdiri dari tepat 16 digit angka.",
    };
  }

  if (
    input.rawNoKk &&
    !input.rawNoKk.toUpperCase().startsWith("TEMP-") &&
    !input.rawNoKk.startsWith("00000") &&
    !/^\d{16}$/.test(input.rawNoKk)
  ) {
    return {
      ok: false,
      message:
        "Nomor KK wajib terdiri dari 16 digit angka (atau kosongkan jika hanya daftar pakai KTP).",
    };
  }

  if (!input.fullName || input.fullName.length > 120) {
    return {
      ok: false,
      message: "Nama lengkap wajib diisi (maksimal 120 karakter).",
    };
  }

  if (!input.rtRw || input.rtRw.length > 40) {
    return {
      ok: false,
      message: "RT/RW wajib diisi (maksimal 40 karakter).",
    };
  }

  if (input.category !== "RUMAH_TANGGA" && input.category !== "UMKM") {
    return {
      ok: false,
      message: "Kategori warga harus Rumah Tangga atau UMKM.",
    };
  }

  if (!Number.isSafeInteger(input.weeklyQuota) || input.weeklyQuota <= 0 || input.weeklyQuota > 100) {
    return {
      ok: false,
      message: "Kuota dasar mingguan harus bilangan bulat antara 1 sampai 100.",
    };
  }

  return { ok: true, category: input.category };
}

/** Validates bulk family registration header fields (rejecting temporary/placeholder KK). */
export function validateFamilyBulkInput(input: {
  noKk: string;
  rtRw: string;
  category: string;
  weeklyQuota: number;
}): { ok: true; category: BeneficiaryCategory } | { ok: false; message: string } {
  if (!isValidNoKk(input.noKk)) {
    return {
      ok: false,
      message:
        "Nomor KK wajib 16 digit angka resmi (bukan nomor sementara awalan 00000).",
    };
  }

  if (!input.rtRw || input.rtRw.length > 40) {
    return {
      ok: false,
      message: "RT/RW wajib diisi (maksimal 40 karakter).",
    };
  }

  if (input.category !== "RUMAH_TANGGA" && input.category !== "UMKM") {
    return {
      ok: false,
      message: "Kategori warga harus Rumah Tangga atau UMKM.",
    };
  }

  if (!Number.isSafeInteger(input.weeklyQuota) || input.weeklyQuota <= 0 || input.weeklyQuota > 100) {
    return {
      ok: false,
      message: "Kuota dasar mingguan harus bilangan bulat antara 1 sampai 100.",
    };
  }

  return { ok: true, category: input.category };
}

/**
 * Parses raw text copied from iOS Live Text, Android Google Lens, or Windows Snipping Tool
 * (0 AI credits) into structured citizen fields without failing on messy line breaks.
 */
export function parseIdentityTextPaste(rawText: string): {
  nik: string;
  noKk: string;
  fullName: string;
  rtRw: string;
  address: string;
} {
  const empty = { nik: "", noKk: "", fullName: "", rtRw: "", address: "" };
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    return empty;
  }

  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let noKk = "";
  const explicitNoKkMatch = rawText.match(
    /No\.?\s*KK\s*[:.]?\s*([0-9][0-9\s.-]{14,24}[0-9])/i,
  );
  if (explicitNoKkMatch?.[1]) {
    const candidate = explicitNoKkMatch[1].replace(/\D/g, "").slice(0, 16);
    if (isValidNoKk(candidate)) {
      noKk = candidate;
    }
  }

  if (!noKk) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? "";
      if (/KARTU\s+KELUARGA/i.test(line)) {
        const windowText = lines.slice(i, i + 3).join(" ");
        const kkHeaderMatch = windowText.match(
          /No\.?\s*[:.]?\s*([0-9][0-9\s.-]{14,24}[0-9])/i,
        );
        if (kkHeaderMatch?.[1]) {
          const candidate = kkHeaderMatch[1].replace(/\D/g, "").slice(0, 16);
          if (isValidNoKk(candidate)) {
            noKk = candidate;
            break;
          }
        }
      }
    }
  }

  let nik = "";
  const explicitNikMatch = rawText.match(
    /\bNIK\s*[:.]?\s*([0-9][0-9\s.-]{14,24}[0-9])/i,
  );
  if (explicitNikMatch?.[1]) {
    const candidate = explicitNikMatch[1].replace(/\D/g, "").slice(0, 16);
    if (/^\d{16}$/.test(candidate)) {
      nik = candidate;
    }
  }

  if (!nik) {
    const allSixteenMatches = rawText.match(/\b\d{16}\b/g) ?? [];
    const fallback = allSixteenMatches.find((num) => num !== noKk);
    if (fallback) {
      nik = fallback;
    }
  }

  let fullName = "";
  let fallbackKepalaName = "";
  let address = "";
  let rtRw = "";

  for (const line of lines) {
    if (!fullName) {
      const namaMatch = line.match(/^Nama\s*[:.]\s*(.+)$/i);
      if (namaMatch?.[1]) {
        fullName = namaMatch[1].replace(/\s+/g, " ").trim().toUpperCase().slice(0, 120);
      }
    }
    if (!fallbackKepalaName) {
      const kepalaMatch = line.match(/^Nama\s+Kepala\s+Keluarga\s*[:.]\s*(.+)$/i);
      if (kepalaMatch?.[1]) {
        fallbackKepalaName = kepalaMatch[1]
          .replace(/\s+/g, " ")
          .trim()
          .toUpperCase()
          .slice(0, 120);
      }
    }
    if (!address) {
      const addressMatch = line.match(/^Alamat\s*[:.]\s*(.+)$/i);
      if (addressMatch?.[1]) {
        address = sanitizeBeneficiaryAddress(addressMatch[1]);
      }
    }
    if (!rtRw) {
      const rtRwMatch = line.match(/^RT\s*[/\\-]?\s*RW\s*[:.]?\s*(.+)$/i);
      if (rtRwMatch?.[1]) {
        const cleanedRaw = rtRwMatch[1].replace(/\s+/g, " ").trim();
        const parts = parseRtRwParts(cleanedRaw);
        if (parts.rt && parts.rw) {
          rtRw = `RT ${parts.rt} / RW ${parts.rw}`;
        } else {
          rtRw = cleanedRaw.toUpperCase().slice(0, 40);
        }
      }
    }
  }

  return {
    nik,
    noKk,
    fullName: fullName || fallbackKepalaName,
    rtRw,
    address,
  };
}
