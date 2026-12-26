import type { KoperasiTimezone } from "../../../lib/auth/modules.ts";

export const SALES_KETERANGAN_OPTIONS = [
  "Belum Di TF",
  "Transfer",
  "EDC/Qris",
] as const;

export type SalesKeterangan = (typeof SALES_KETERANGAN_OPTIONS)[number];

export const SALES_PROOF_KINDS = ["setoran", "struk", "edc"] as const;

export type SalesProofKind = (typeof SALES_PROOF_KINDS)[number];

export const SALES_PROOF_LABELS: Record<SalesProofKind, string> = {
  setoran: "Bukti Setoran",
  struk: "Bukti Struk",
  edc: "Bukti Slip EDC/QRIS",
};

export const MAX_SALES_INT = 2_147_483_647;
export const MAX_SALES_BASE64_LENGTH = 1_300_000;
export const MAX_PROOF_URL_LENGTH = 1000;
export const MAX_SALES_NOTE_LENGTH = 1000;
export const MASKED_WEBHOOK_SECRET = "••••••••••••••••••••••••••••••••";

const GAS_EXEC_PATH_PATTERN = /^\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

const INDONESIAN_MONTHS_SHORT = [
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
] as const;

export function calculateSalesTotals(
  tunai: number,
  nonTunai: number,
  transfer: number,
): { totalOmzet: number; selisih: number } {
  return {
    totalOmzet: tunai + nonTunai,
    selisih: tunai - transfer,
  };
}

function sanitizeTsvCell(value?: string | null): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.replaceAll(/[\t\r\n]+/g, " ").trim();
}

/**
 * Formats 3 Drive proof links as TSV (`setoran\tstruk\tedc`) so pasting into
 * column I of Google Sheets automatically fills columns I, J, and K.
 * Empty/null slots are always serialized as empty strings (never "null").
 */
export function formatThreeLinksTsv(
  buktiSetoranUrl?: string | null,
  buktiStrukUrl?: string | null,
  buktiEdcUrl?: string | null,
): string {
  return [
    sanitizeTsvCell(buktiSetoranUrl),
    sanitizeTsvCell(buktiStrukUrl),
    sanitizeTsvCell(buktiEdcUrl),
  ].join("\t");
}

export function isValidGasWebAppUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  return (
    parsed.protocol === "https:" &&
    parsed.hostname === "script.google.com" &&
    parsed.port === "" &&
    parsed.search === "" &&
    parsed.hash === "" &&
    GAS_EXEC_PATH_PATTERN.test(parsed.pathname)
  );
}

export function isValidProofLinkUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_PROOF_URL_LENGTH) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidIsoDate(raw: string): boolean {
  const match = ISO_DATE_PATTERN.exec(raw.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidYearMonth(raw: string): boolean {
  const match = YEAR_MONTH_PATTERN.exec(raw.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12;
}

export function getMonthDateBounds(
  yearMonth: string,
): { startDate: string; endDate: string } | null {
  if (!isValidYearMonth(yearMonth)) {
    return null;
  }
  const [yearStr, monthStr] = yearMonth.trim().split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${yearStr}-${monthStr}-01`,
    endDate: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function isSalesProofKind(raw: string): raw is SalesProofKind {
  return (SALES_PROOF_KINDS as readonly string[]).includes(raw);
}

export function isSalesKeterangan(raw: string): raw is SalesKeterangan {
  return (SALES_KETERANGAN_OPTIONS as readonly string[]).includes(raw);
}

export function getMonthFolderFromDate(reportDate: string): string {
  return reportDate.trim().slice(0, 7);
}

export function buildSalesProofFileName(
  reportDate: string,
  proofKind: SalesProofKind,
): string {
  return `${reportDate.trim()}_${proofKind}.jpg`;
}

/**
 * Parses Indonesian Rupiah string input (e.g. "Rp 1.250.000", "1250000", "")
 * into a safe non-negative integer. Returns null if negative, invalid, or overflow.
 */
export function parseRupiahInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  if (trimmed.startsWith("-")) {
    return null;
  }
  const normalized = trimmed.replaceAll(/^(?:rp\.?\s*)/gi, "").replaceAll(/[.\s,]/g, "");
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_SALES_INT) {
    return null;
  }
  return value;
}

export function formatRupiah(amount: number): string {
  const abs = Math.abs(Math.trunc(amount));
  const formatted = abs.toLocaleString("id-ID");
  return amount < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatSalesDateIndonesian(isoDate: string): string {
  const match = ISO_DATE_PATTERN.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = INDONESIAN_MONTHS_SHORT[monthIdx];
  if (!monthLabel) {
    return isoDate;
  }
  return `${day} ${monthLabel} ${year}`;
}

export function formatYearMonthIndonesian(yearMonth: string): string {
  const match = YEAR_MONTH_PATTERN.exec(yearMonth.trim());
  if (!match) {
    return yearMonth;
  }
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthLabel = INDONESIAN_MONTHS_SHORT[monthIdx];
  if (!monthLabel) {
    return yearMonth;
  }
  return `${monthLabel} ${year}`;
}

export function getTodayDateForTimezone(timezone: KoperasiTimezone): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export type SalesReportInput = {
  reportDate: string;
  tunai: string;
  nonTunai: string;
  transfer: string;
  keterangan: string;
  buktiSetoranUrl?: string;
  buktiStrukUrl?: string;
  buktiEdcUrl?: string;
  catatan?: string;
};

export type ValidatedSalesReportInput = {
  reportDate: string;
  tunai: number;
  nonTunai: number;
  transfer: number;
  totalOmzet: number;
  selisih: number;
  keterangan: SalesKeterangan;
  buktiSetoranUrl: string | null;
  buktiStrukUrl: string | null;
  buktiEdcUrl: string | null;
  catatan: string | null;
};

function normalizeOptionalProofUrl(
  raw: string | undefined,
  label: string,
): { ok: true; value: string | null } | { ok: false; message: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!isValidProofLinkUrl(trimmed)) {
    return {
      ok: false,
      message: `Link ${label} harus diawali https:// dan valid.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function validateSalesReportInput(
  input: SalesReportInput,
):
  | { ok: true; data: ValidatedSalesReportInput }
  | { ok: false; message: string } {
  const reportDate = input.reportDate.trim();
  if (!isValidIsoDate(reportDate)) {
    return {
      ok: false,
      message: "Tanggal laporan tidak valid (gunakan format YYYY-MM-DD).",
    };
  }

  const tunai = parseRupiahInput(input.tunai);
  if (tunai === null) {
    return {
      ok: false,
      message: "Nominal Tunai harus berupa angka bulat non-negatif yang valid.",
    };
  }

  const nonTunai = parseRupiahInput(input.nonTunai);
  if (nonTunai === null) {
    return {
      ok: false,
      message:
        "Nominal Non Tunai (EDC/QRIS) harus berupa angka bulat non-negatif yang valid.",
    };
  }

  const transfer = parseRupiahInput(input.transfer);
  if (transfer === null) {
    return {
      ok: false,
      message: "Nominal TF harus berupa angka bulat non-negatif yang valid.",
    };
  }

  if (tunai + nonTunai > MAX_SALES_INT) {
    return {
      ok: false,
      message: "Total Omzet melebihi batas maksimum angka yang didukung.",
    };
  }

  const keteranganRaw = input.keterangan.trim();
  if (!isSalesKeterangan(keteranganRaw)) {
    return {
      ok: false,
      message: "Pilih keterangan yang valid (Belum Di TF, Transfer, atau EDC/Qris).",
    };
  }

  const setoranRes = normalizeOptionalProofUrl(
    input.buktiSetoranUrl,
    SALES_PROOF_LABELS.setoran,
  );
  if (!setoranRes.ok) return setoranRes;

  const strukRes = normalizeOptionalProofUrl(
    input.buktiStrukUrl,
    SALES_PROOF_LABELS.struk,
  );
  if (!strukRes.ok) return strukRes;

  const edcRes = normalizeOptionalProofUrl(
    input.buktiEdcUrl,
    SALES_PROOF_LABELS.edc,
  );
  if (!edcRes.ok) return edcRes;

  const catatanTrimmed = (input.catatan ?? "").trim();
  if (catatanTrimmed.length > MAX_SALES_NOTE_LENGTH) {
    return {
      ok: false,
      message: `Catatan maksimal ${MAX_SALES_NOTE_LENGTH} karakter.`,
    };
  }

  const { totalOmzet, selisih } = calculateSalesTotals(
    tunai,
    nonTunai,
    transfer,
  );

  return {
    ok: true,
    data: {
      reportDate,
      tunai,
      nonTunai,
      transfer,
      totalOmzet,
      selisih,
      keterangan: keteranganRaw,
      buktiSetoranUrl: setoranRes.value,
      buktiStrukUrl: strukRes.value,
      buktiEdcUrl: edcRes.value,
      catatan: catatanTrimmed || null,
    },
  };
}

export const GAS_CODE_GS_TEMPLATE = `/**
 * Google Apps Script — Backup Bukti Laporan Sales KDKMP Hub
 *
 * Cara Deploy:
 * 1. Buat proyek baru di https://script.google.com
 * 2. Tempel kode ini, lalu isi ROOT_FOLDER_ID & SECRET_TOKEN
 * 3. Klik Deploy -> New deployment -> Web app
 * 4. Execute as: Me | Who has access: Anyone
 * 5. Salin Web App URL (/exec) ke halaman Pengaturan kdkmp-hub
 */
const ROOT_FOLDER_ID = "GANTI_DENGAN_ID_FOLDER_GOOGLE_DRIVE";
const SECRET_TOKEN = "GANTI_DENGAN_SECRET_TOKEN_YANG_SAMA";

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function getOrCreateSubfolder(parent, name) {
  const safeName = String(name || "umum")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 64) || "umum";
  const existing = parent.getFoldersByName(safeName);
  if (existing.hasNext()) {
    return existing.next();
  }
  return parent.createFolder(safeName);
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: "kdkmp-sales-drive",
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!SECRET_TOKEN || body.secret !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: "Secret token tidak valid." });
    }

    const root = DriveApp.getFolderById(ROOT_FOLDER_ID);
    const slugFolder = getOrCreateSubfolder(root, body.slug);
    const monthFolder = getOrCreateSubfolder(slugFolder, body.monthFolder);

    const mimeType = body.mimeType || "image/jpeg";
    const fileName = String(body.fileName || "bukti.jpg")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120);
    const bytes = Utilities.base64Decode(String(body.base64Data || ""));
    const blob = Utilities.newBlob(bytes, mimeType, fileName);

    const file = monthFolder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (_) {
      // Jika kebijakan organisasi membatasi sharing publik, file tetap tersimpan.
    }

    return jsonResponse({
      ok: true,
      fileId: file.getId(),
      url: file.getUrl(),
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? String(err.message) : "Gagal menyimpan file ke Drive.",
    });
  }
}`;
