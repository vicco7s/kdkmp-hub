import type { StbDocumentRow } from "../../../db/schema.ts";
import type { KoperasiTimezone } from "../../../lib/auth/modules.ts";
import type {
  StbDocument,
  StbItem,
  StbPaperSize,
  StbPayloadInput,
  StbPrintLayout,
  StbValidatedPayload,
} from "./types.ts";

export const DEFAULT_STB_CONDITION = "Baik";
export const MAX_STB_QUANTITY = 999999;
export const MAX_STB_ITEMS = 100;

export const STB_HALF_MIN_ROWS = 6;
export const STB_FULL_MIN_ROWS = 9;
export const STB_HALF_OVERFLOW_THRESHOLD = 8;

export const STB_UNIT_SUGGESTIONS: readonly string[] = [
  "sak",
  "karung",
  "kg",
  "ctn",
  "dus",
  "tabung",
  "liter",
  "pcs",
];

export const STB_CONDITION_SUGGESTIONS: readonly string[] = [
  "Baik",
  "Rusak Ringan",
  "Rusak Berat",
  "Kurang",
];

const TIMEZONE_OFFSET_HOURS: Record<KoperasiTimezone, number> = {
  "Asia/Jakarta": 7,
  "Asia/Makassar": 8,
  "Asia/Jayapura": 9,
};

const INDONESIAN_MONTHS = [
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

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a `YYYYMMDD` date key and daily sequence into `STB-YYYYMMDD-0001`.
 */
export function formatStbNumber(dateKey: string, seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `STB-${dateKey.trim()}-${String(safeSeq).padStart(4, "0")}`;
}

/**
 * Mengonversi input jumlah barang (mendukung angka, titik `.`, maupun koma `,` Indonesia)
 * dan membulatkan hingga 2 angka di belakang koma.
 */
export function parseQuantityInput(
  raw: string | number,
): { ok: true; value: number } | { ok: false; message: string } {
  const cleaned =
    typeof raw === "number"
      ? String(raw)
      : String(raw ?? "")
          .trim()
          .replace(",", ".");

  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return {
      ok: false,
      message: "Jumlah barang harus berupa angka lebih dari 0.",
    };
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      ok: false,
      message: "Jumlah barang harus lebih dari 0.",
    };
  }

  const rounded = Math.round(parsed * 100) / 100;
  if (rounded <= 0 || rounded > MAX_STB_QUANTITY) {
    return {
      ok: false,
      message: `Jumlah barang maksimal ${MAX_STB_QUANTITY}.`,
    };
  }

  return { ok: true, value: rounded };
}

/** Memformat jumlah barang untuk tampilan & cetakan (tanpa .00 pada bilangan bulat, desimal pakai koma). */
export function formatStbQuantity(qty: number): string {
  if (!Number.isFinite(qty)) return "0";
  const rounded = Math.round(qty * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return String(rounded).replace(".", ",");
}

/** Menormalkan input jam penerimaan (mengubah `HH:mm` menjadi `HH.mm`). */
export function normalizeStbTime(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/:/g, ".");
}

/**
 * Mengambil tanggal (`YYYY-MM-DD`) dan jam (`HH.mm`) default berdasarkan zona waktu KDKMP
 * (`Asia/Jakarta` +7, `Asia/Makassar` +8, `Asia/Jayapura` +9) tanpa bergantung pada zona waktu host.
 */
export function getDefaultDateAndTimeForTimezone(
  timezone: KoperasiTimezone,
  now: Date = new Date(),
): {
  receivedDate: string;
  receivedTime: string;
} {
  const offsetHours = TIMEZONE_OFFSET_HOURS[timezone];
  const shifted = new Date(now.getTime() + offsetHours * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");

  return {
    receivedDate: `${year}-${month}-${day}`,
    receivedTime: `${hours}.${minutes}`,
  };
}

/** Memformat tanggal ISO `YYYY-MM-DD` menjadi format Indonesia (misal `19 Desember 2026`). */
export function formatStbDateIndonesian(isoDate: string): string {
  const trimmed = String(isoDate ?? "").trim();
  if (!ISO_DATE_PATTERN.test(trimmed)) return trimmed;

  const [yStr, mStr, dStr] = trimmed.split("-");
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const day = Number(dStr);
  const monthName = INDONESIAN_MONTHS[monthIndex];
  if (
    !monthName ||
    Number.isNaN(year) ||
    Number.isNaN(day) ||
    day < 1 ||
    day > 31
  ) {
    return trimmed;
  }

  return `${day} ${monthName} ${year}`;
}

function isValidIsoCalendarDate(isoDate: string): boolean {
  if (!ISO_DATE_PATTERN.test(isoDate)) return false;
  const [yStr, mStr, dStr] = isoDate.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/** Memvalidasi payload STB sebelum disimpan atau diperbarui di database. */
export function validateStbPayload(
  input: StbPayloadInput,
): { ok: true; data: StbValidatedPayload } | { ok: false; message: string } {
  const noDo = String(input.noDo ?? "").trim();
  const noPo = String(input.noPo ?? "").trim();
  const receivedDate = String(input.receivedDate ?? "").trim();
  const receivedTime = normalizeStbTime(input.receivedTime);
  const senderName = String(input.senderName ?? "").trim();
  const senderAddress = String(input.senderAddress ?? "").trim();
  const receiverName = String(input.receiverName ?? "").trim();
  const createdByName = String(input.createdByName ?? "").trim();
  const receivedByName = String(input.receivedByName ?? "").trim();

  if (!isValidIsoCalendarDate(receivedDate)) {
    return {
      ok: false,
      message: "Tanggal penerimaan wajib diisi dengan format yang valid.",
    };
  }

  if (!senderName) {
    return {
      ok: false,
      message: "Nama pengirim barang wajib diisi.",
    };
  }

  if (!receiverName) {
    return {
      ok: false,
      message: "Nama penerima barang wajib diisi.",
    };
  }

  if (
    noDo.length > 100 ||
    noPo.length > 100 ||
    receivedTime.length > 32 ||
    senderName.length > 200 ||
    senderAddress.length > 400 ||
    receiverName.length > 200 ||
    createdByName.length > 120 ||
    receivedByName.length > 120
  ) {
    return {
      ok: false,
      message: "Panjang teks informasi dokumen melebihi batas maksimal.",
    };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return {
      ok: false,
      message: "Tambahkan minimal 1 baris barang.",
    };
  }

  if (input.items.length > MAX_STB_ITEMS) {
    return {
      ok: false,
      message: `Maksimal ${MAX_STB_ITEMS} baris barang dalam satu STB.`,
    };
  }

  const normalizedItems: StbItem[] = [];
  for (let i = 0; i < input.items.length; i += 1) {
    const rawItem = input.items[i];
    const rowNumber = i + 1;
    const itemName = String(rawItem?.itemName ?? "").trim();
    const specification = String(rawItem?.specification ?? "").trim();
    const unit = String(rawItem?.unit ?? "").trim();
    const condition =
      String(rawItem?.condition ?? "").trim() || DEFAULT_STB_CONDITION;
    const notes = String(rawItem?.notes ?? "").trim();

    if (!itemName) {
      return {
        ok: false,
        message: `Nama barang pada baris ${rowNumber} wajib diisi.`,
      };
    }

    const parsedQty = parseQuantityInput(rawItem?.quantity ?? "");
    if (!parsedQty.ok) {
      return {
        ok: false,
        message: `Baris ${rowNumber}: ${parsedQty.message}`,
      };
    }

    if (!unit) {
      return {
        ok: false,
        message: `Satuan barang pada baris ${rowNumber} wajib diisi.`,
      };
    }

    if (
      itemName.length > 200 ||
      specification.length > 200 ||
      unit.length > 50 ||
      condition.length > 60 ||
      notes.length > 400
    ) {
      return {
        ok: false,
        message: `Baris ${rowNumber}: panjang teks melebihi batas maksimal.`,
      };
    }

    normalizedItems.push({
      itemName,
      specification,
      quantity: parsedQty.value,
      unit,
      condition,
      notes,
    });
  }

  return {
    ok: true,
    data: {
      noDo,
      noPo,
      receivedDate,
      receivedTime,
      senderName,
      senderAddress,
      receiverName,
      items: normalizedItems,
      createdByName,
      receivedByName,
    },
  };
}

/** Mencocokkan dokumen STB terhadap kata kunci pencarian (nomor STB, DO, PO, pengirim, penerima, atau barang). */
export function matchesStbSearch(doc: StbDocument, rawQuery: string): boolean {
  const query = String(rawQuery ?? "").trim().toLowerCase();
  if (!query) return true;

  if (
    doc.stbNumber.toLowerCase().includes(query) ||
    doc.noDo.toLowerCase().includes(query) ||
    doc.noPo.toLowerCase().includes(query) ||
    doc.senderName.toLowerCase().includes(query) ||
    doc.receiverName.toLowerCase().includes(query)
  ) {
    return true;
  }

  return doc.items.some(
    (item) =>
      item.itemName.toLowerCase().includes(query) ||
      item.specification.toLowerCase().includes(query) ||
      item.notes.toLowerCase().includes(query),
  );
}

/** Menghitung jumlah baris tabel cetak (menjaga proporsi minimum meski jumlah barang sedikit). */
export function computePrintRowCount(
  itemCount: number,
  layout: StbPrintLayout,
): number {
  const safeCount = Math.max(0, Math.floor(itemCount));
  const minRows = layout === "full" ? STB_FULL_MIN_ROWS : STB_HALF_MIN_ROWS;
  return Math.max(safeCount, minRows);
}

/** Menentukan apakah jumlah item berisiko meluber ke halaman ke-2 pada mode 1/2 lembar (2 rangkap). */
export function shouldWarnHalfSheetOverflow(
  itemCount: number,
  layout: StbPrintLayout,
): boolean {
  return layout === "half2" && itemCount > STB_HALF_OVERFLOW_THRESHOLD;
}

/** Membuat judul halaman cetak agar nama file hasil Save as PDF rapi. */
export function buildStbPrintPageTitle(
  stbNumber: string,
  senderName: string,
): string {
  const num = String(stbNumber ?? "").trim();
  const sender = String(senderName ?? "").trim();
  if (num && sender) return `${num} - ${sender}`;
  return num || sender || "Surat Terima Barang";
}

/** Mem-parsing parameter ukuran kertas (`a4` | `f4`) dengan fallback aman ke `a4`. */
export function parsePaperSize(raw: string | null | undefined): StbPaperSize {
  return String(raw ?? "").trim().toLowerCase() === "f4" ? "f4" : "a4";
}

/** Mem-parsing parameter tata letak cetak (`half2` | `full`) dengan fallback aman ke `half2`. */
export function parsePrintLayout(
  raw: string | null | undefined,
): StbPrintLayout {
  return String(raw ?? "").trim().toLowerCase() === "full" ? "full" : "half2";
}

/** Mengubah baris tabel `stb_documents` Drizzle menjadi objek domain `StbDocument`. */
export function mapRowToStbDocument(row: StbDocumentRow): StbDocument {
  const rawItems = Array.isArray(row.items) ? row.items : [];
  const items: StbItem[] = rawItems.map((item) => ({
    itemName: String(item?.itemName ?? ""),
    specification: String(item?.specification ?? ""),
    quantity: Number(item?.quantity ?? 0),
    unit: String(item?.unit ?? ""),
    condition: String(item?.condition ?? "") || DEFAULT_STB_CONDITION,
    notes: String(item?.notes ?? ""),
  }));

  return {
    id: row.id,
    koperasiId: row.koperasiId,
    stbNumber: row.stbNumber,
    noDo: row.noDo,
    noPo: row.noPo,
    receivedDate: row.receivedDate,
    receivedTime: row.receivedTime,
    senderName: row.senderName,
    senderAddress: row.senderAddress,
    receiverName: row.receiverName,
    items,
    createdByName: row.createdByName,
    receivedByName: row.receivedByName,
    operatorEmail: row.operatorEmail,
    updatedByEmail: row.updatedByEmail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidedByEmail: row.voidedByEmail,
    voidReason: row.voidReason,
  };
}

/** Menormalkan & membatasi panjang kata kunci pencarian STB (maks 100 karakter). */
export function sanitizeStbSearchQuery(raw: string): string {
  return String(raw ?? "").trim().slice(0, 100);
}

/** Meng-escape karakter wildcard SQL `LIKE`/`ILIKE` (`\`, `%`, `_`) agar pencarian bersifat literal. */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

/** Mengembalikan kelas lebar pratinjau cetak agar tabel tidak terjepit di HP namun tetap penuh saat dicetak. */
export function getPrintSheetFrameClasses(
  paper: StbPaperSize,
  layout: StbPrintLayout,
): string {
  if (layout === "full") {
    return paper === "f4"
      ? "min-w-[920px] max-w-[310mm] print:min-w-0"
      : "min-w-[920px] max-w-[277mm] print:min-w-0";
  }
  return paper === "f4"
    ? "min-w-[680px] max-w-[200mm] print:min-w-0"
    : "min-w-[680px] max-w-[194mm] print:min-w-0";
}

/** Mengecek apakah baris barang memuat data opsional atau kondisi non-default (untuk auto-expand saat Edit). */
export function hasStbItemOptionalDetails(item: {
  specification?: string;
  condition?: string;
  notes?: string;
}): boolean {
  const spec = String(item.specification ?? "").trim();
  const cond = String(item.condition ?? "").trim();
  const notes = String(item.notes ?? "").trim();
  return Boolean(spec || notes || (cond && cond !== DEFAULT_STB_CONDITION));
}

/** Mengecek apakah bagian alamat/penerima/penandatangan memuat data non-default (untuk auto-expand saat Edit). */
export function hasStbOptionalSectionDetails(
  doc: {
    senderAddress?: string;
    receiverName?: string;
    createdByName?: string;
    receivedByName?: string;
  },
  defaultReceiverName: string,
): boolean {
  const addr = String(doc.senderAddress ?? "").trim();
  const receiver = String(doc.receiverName ?? "").trim();
  const defaultReceiver = String(defaultReceiverName ?? "").trim();
  const createdBy = String(doc.createdByName ?? "").trim();
  const receivedBy = String(doc.receivedByName ?? "").trim();
  return Boolean(
    addr ||
      createdBy ||
      receivedBy ||
      (receiver && receiver !== defaultReceiver),
  );
}
