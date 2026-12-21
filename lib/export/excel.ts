import ExcelJS from "exceljs";
import type { KoperasiTimezone } from "../auth/modules.ts";
import { TIMEZONE_LABELS } from "../auth/modules.ts";

const BRAND_HEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF991B1B" },
};

const SUMMARY_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF8FAFC" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

const RUPIAH_NUM_FMT = '"Rp "#,##0';

/**
 * Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * for text cells in both Microsoft Excel and Google Sheets.
 */
export function sanitizeExcelText(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = String(value);
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

function formatExcelDateTime(iso: string, timezone: KoperasiTimezone): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted} ${TIMEZONE_LABELS[timezone]}`;
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = BRAND_HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(
  row: ExcelJS.Row,
  colCount: number,
  options?: { textCols?: number[]; currencyCols?: number[] },
): void {
  const textSet = new Set(options?.textCols ?? []);
  const currencySet = new Set(options?.currencyCols ?? []);
  row.height = 20;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { size: 10, color: { argb: "FF0F172A" } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
    if (textSet.has(c)) {
      cell.numFmt = "@";
    } else if (currencySet.has(c)) {
      cell.numFmt = RUPIAH_NUM_FMT;
    }
  }
}

function autoFitColumns(sheet: ExcelJS.Worksheet, min = 12, max = 44): void {
  sheet.columns.forEach((column) => {
    let maxLen = min;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const value = cell.value;
      const str =
        value === null || value === undefined
          ? ""
          : typeof value === "object" && "result" in value
            ? String(value.result ?? "")
            : String(value);
      const longestLine = Math.max(...str.split(/\r?\n/).map((line) => line.length));
      if (longestLine + 3 > maxLen) {
        maxLen = longestLine + 3;
      }
    });
    column.width = Math.min(max, Math.max(min, maxLen));
  });
}

function toUint8Array(buffer: ExcelJS.Buffer): Uint8Array {
  return new Uint8Array(buffer);
}

/* -------------------------------------------------------------------------- */
/*                     1. Subsidy LPJ Multi-Sheet Workbook                    */
/* -------------------------------------------------------------------------- */

export type ExportSubsidyLpjRow = {
  createdAt: string;
  batchId: string;
  batchName: string;
  commodityName: string;
  fullName: string;
  nik: string;
  noKk: string | null;
  rtRw: string;
  category: "RUMAH_TANGGA" | "UMKM";
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  operatorEmail: string | null;
  voidedAt: string | null;
  voidReason: string | null;
};

export async function buildSubsidyLpjWorkbook(input: {
  koperasiName: string;
  timezone: KoperasiTimezone;
  rows: readonly ExportSubsidyLpjRow[];
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = sanitizeExcelText(input.koperasiName);
  wb.created = new Date();

  // Sheet 1: Ringkasan Batch
  const summarySheet = wb.addWorksheet("Ringkasan Batch");
  summarySheet.views = [{ state: "frozen", ySplit: 1 }];
  const sumHeaders = [
    "Batch",
    "Komoditas",
    "Satuan",
    "Transaksi Aktif",
    "Total Unit",
    "Total Pendapatan (Rp)",
  ];
  const sumHeaderRow = summarySheet.addRow(sumHeaders);
  styleHeaderRow(sumHeaderRow, sumHeaders.length);

  const grouped = new Map<
    string,
    {
      batchName: string;
      commodityName: string;
      unit: string;
      txCount: number;
      totalUnits: number;
      totalRevenue: number;
    }
  >();

  for (const row of input.rows) {
    if (row.voidedAt) continue;
    const key = row.batchId;
    const existing = grouped.get(key);
    if (existing) {
      existing.txCount += 1;
      existing.totalUnits += row.quantity;
      existing.totalRevenue += row.totalPrice;
    } else {
      grouped.set(key, {
        batchName: row.batchName,
        commodityName: row.commodityName,
        unit: row.unit,
        txCount: 1,
        totalUnits: row.quantity,
        totalRevenue: row.totalPrice,
      });
    }
  }

  for (const item of grouped.values()) {
    const r = summarySheet.addRow([
      sanitizeExcelText(item.batchName),
      sanitizeExcelText(item.commodityName),
      sanitizeExcelText(item.unit),
      item.txCount,
      item.totalUnits,
      item.totalRevenue,
    ]);
    styleDataRow(r, sumHeaders.length, { currencyCols: [6] });
  }
  summarySheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, grouped.size + 1), column: sumHeaders.length },
  };
  autoFitColumns(summarySheet);

  // Sheet 2: Detail Penyaluran
  const detailSheet = wb.addWorksheet("Detail Penyaluran");
  detailSheet.views = [{ state: "frozen", ySplit: 1 }];
  const detailHeaders = [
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
  const detailHeaderRow = detailSheet.addRow(detailHeaders);
  styleHeaderRow(detailHeaderRow, detailHeaders.length);

  for (const row of input.rows) {
    const r = detailSheet.addRow([
      formatExcelDateTime(row.createdAt, input.timezone),
      sanitizeExcelText(row.batchName),
      sanitizeExcelText(row.commodityName),
      sanitizeExcelText(row.fullName),
      sanitizeExcelText(row.nik),
      sanitizeExcelText(row.noKk ?? "KTP Saja"),
      sanitizeExcelText(row.rtRw),
      row.category === "UMKM" ? "UMKM" : "Rumah Tangga",
      row.quantity,
      sanitizeExcelText(row.unit),
      row.unitPrice,
      row.totalPrice,
      sanitizeExcelText(row.operatorEmail ?? ""),
      row.voidedAt ? "DIBATALKAN" : "SELESAI",
      sanitizeExcelText(row.voidReason ?? ""),
    ]);
    styleDataRow(r, detailHeaders.length, {
      textCols: [5, 6],
      currencyCols: [11, 12],
    });
  }
  detailSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, input.rows.length + 1), column: detailHeaders.length },
  };
  autoFitColumns(detailSheet);

  return toUint8Array(await wb.xlsx.writeBuffer());
}

/* -------------------------------------------------------------------------- */
/*                       2. Beneficiaries Data Workbook                       */
/* -------------------------------------------------------------------------- */

export type ExportBeneficiaryRow = {
  nik: string;
  noKk: string | null;
  hasValidKk: boolean;
  fullName: string;
  rtRw: string;
  category: "RUMAH_TANGGA" | "UMKM";
  weeklyQuota: number;
  isActive: boolean;
  createdAt: string;
};

export async function buildBeneficiariesWorkbook(input: {
  koperasiName: string;
  timezone: KoperasiTimezone;
  rows: readonly ExportBeneficiaryRow[];
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = sanitizeExcelText(input.koperasiName);
  wb.created = new Date();

  const sheet = wb.addWorksheet("Data Warga");
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const headers = [
    "NIK",
    "No. KK",
    "Status KK",
    "Nama Lengkap",
    "RT/RW",
    "Kategori",
    "Kuota Dasar",
    "Status",
    "Terdaftar",
  ];
  styleHeaderRow(sheet.addRow(headers), headers.length);

  for (const row of input.rows) {
    const r = sheet.addRow([
      sanitizeExcelText(row.nik),
      sanitizeExcelText(row.hasValidKk && row.noKk ? row.noKk : ""),
      row.hasValidKk ? "KK Terdaftar" : "KTP Saja",
      sanitizeExcelText(row.fullName),
      sanitizeExcelText(row.rtRw),
      row.category === "UMKM" ? "UMKM" : "Rumah Tangga",
      row.weeklyQuota,
      row.isActive ? "Aktif" : "Nonaktif",
      formatExcelDateTime(row.createdAt, input.timezone),
    ]);
    styleDataRow(r, headers.length, { textCols: [1, 2] });
  }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, input.rows.length + 1), column: headers.length },
  };
  autoFitColumns(sheet);

  return toUint8Array(await wb.xlsx.writeBuffer());
}

/* -------------------------------------------------------------------------- */
/*                     3. Bank Jelantah Multi-Sheet Workbook                  */
/* -------------------------------------------------------------------------- */

export type ExportJelantahLedgerRow = {
  createdAt: string;
  fullName: string;
  nikLastFour: string;
  entryType: "DEPOSIT" | "REDEEM";
  liters: number | null;
  rateSnapshot: number | null;
  rewardItemName: string | null;
  rewardQty: number | null;
  points: number;
  operatorEmail: string | null;
  voidedAt: string | null;
  voidReason: string | null;
};

export type ExportJelantahSaleRow = {
  createdAt: string;
  buyerName: string | null;
  liters: number;
  pricePerLiter: number;
  totalAmount: number;
  note: string | null;
  operatorEmail: string | null;
  voidedAt: string | null;
};

export async function buildJelantahWorkbook(input: {
  koperasiName: string;
  timezone: KoperasiTimezone;
  summary: {
    warehouseLiters: number;
    totalDepositedLiters: number;
    totalSoldLiters: number;
    circulatingPoints: number;
    collectorRevenue: number;
  };
  entries: readonly ExportJelantahLedgerRow[];
  sales: readonly ExportJelantahSaleRow[];
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = sanitizeExcelText(input.koperasiName);
  wb.created = new Date();

  // Sheet 1: Ringkasan & Mutasi
  const mutasiSheet = wb.addWorksheet("Ringkasan & Mutasi");
  const summaryRows: [string, number, string?][] = [
    ["Tangki Gudang (L)", input.summary.warehouseLiters],
    ["Total Terkumpul (L)", input.summary.totalDepositedLiters],
    ["Total Terjual (L)", input.summary.totalSoldLiters],
    ["Poin Beredar", input.summary.circulatingPoints],
    ["Kas Pengepul (Rp)", input.summary.collectorRevenue, RUPIAH_NUM_FMT],
  ];

  for (const [label, value, fmt] of summaryRows) {
    const r = mutasiSheet.addRow([label, value]);
    r.getCell(1).font = { bold: true, size: 10, color: { argb: "FF334155" } };
    r.getCell(1).fill = SUMMARY_FILL;
    r.getCell(1).border = THIN_BORDER;
    r.getCell(2).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    r.getCell(2).border = THIN_BORDER;
    if (fmt) r.getCell(2).numFmt = fmt;
  }

  mutasiSheet.addRow([]); // separator row 6
  const ledgerHeaders = [
    "Waktu",
    "Nama Warga",
    "NIK Akhir",
    "Jenis",
    "Liter",
    "Tarif/L",
    "Barang Hadiah",
    "Qty",
    "Poin",
    "Petugas",
    "Status",
    "Alasan Batal",
  ];
  styleHeaderRow(mutasiSheet.addRow(ledgerHeaders), ledgerHeaders.length);
  mutasiSheet.views = [{ state: "frozen", ySplit: 7 }];

  for (const entry of input.entries) {
    const r = mutasiSheet.addRow([
      formatExcelDateTime(entry.createdAt, input.timezone),
      sanitizeExcelText(entry.fullName),
      sanitizeExcelText(entry.nikLastFour),
      entry.entryType === "DEPOSIT" ? "SETORAN" : "TUKAR POIN",
      entry.liters ?? "",
      entry.rateSnapshot ?? "",
      sanitizeExcelText(entry.rewardItemName ?? ""),
      entry.rewardQty ?? "",
      entry.points,
      sanitizeExcelText(entry.operatorEmail ?? ""),
      entry.voidedAt ? "DIBATALKAN" : "SELESAI",
      sanitizeExcelText(entry.voidReason ?? ""),
    ]);
    styleDataRow(r, ledgerHeaders.length, { textCols: [3] });
  }
  mutasiSheet.autoFilter = {
    from: { row: 7, column: 1 },
    to: {
      row: Math.max(7, 7 + input.entries.length),
      column: ledgerHeaders.length,
    },
  };
  autoFitColumns(mutasiSheet);

  // Sheet 2: Penjualan Pengepul
  const salesSheet = wb.addWorksheet("Penjualan Pengepul");
  salesSheet.views = [{ state: "frozen", ySplit: 1 }];
  const salesHeaders = [
    "Waktu",
    "Pengepul",
    "Volume (L)",
    "Harga/L",
    "Total",
    "Catatan",
    "Petugas",
    "Status",
  ];
  styleHeaderRow(salesSheet.addRow(salesHeaders), salesHeaders.length);

  for (const sale of input.sales) {
    const r = salesSheet.addRow([
      formatExcelDateTime(sale.createdAt, input.timezone),
      sanitizeExcelText(sale.buyerName ?? "Pengepul"),
      sale.liters,
      sale.pricePerLiter,
      sale.totalAmount,
      sanitizeExcelText(sale.note ?? ""),
      sanitizeExcelText(sale.operatorEmail ?? ""),
      sale.voidedAt ? "DIBATALKAN" : "SELESAI",
    ]);
    styleDataRow(r, salesHeaders.length, { currencyCols: [4, 5] });
  }
  salesSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, input.sales.length + 1), column: salesHeaders.length },
  };
  autoFitColumns(salesSheet);

  return toUint8Array(await wb.xlsx.writeBuffer());
}

/* -------------------------------------------------------------------------- */
/*                         4. Arsip STB Excel Workbook                        */
/* -------------------------------------------------------------------------- */

export type ExportStbRow = {
  stbNumber: string;
  receivedDate: string;
  receivedTime: string;
  noDo: string;
  noPo: string;
  senderName: string;
  receiverName: string;
  items: readonly { itemName: string; quantity: number; unit: string }[];
  operatorEmail: string | null;
  voidedAt: string | null;
  voidReason: string | null;
};

export async function buildStbWorkbook(input: {
  koperasiName: string;
  timezone: KoperasiTimezone;
  rows: readonly ExportStbRow[];
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = sanitizeExcelText(input.koperasiName);
  wb.created = new Date();

  const sheet = wb.addWorksheet("Arsip STB");
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const headers = [
    "No. STB",
    "Tanggal Terima",
    "Jam",
    "No. DO",
    "No. PO",
    "Pengirim",
    "Penerima",
    "Jumlah Item",
    "Ringkasan Barang",
    "Petugas",
    "Status",
    "Alasan Batal",
  ];
  styleHeaderRow(sheet.addRow(headers), headers.length);

  for (const row of input.rows) {
    const summaryItems = row.items
      .map((item) => `${item.itemName} (${item.quantity} ${item.unit})`)
      .join("; ");
    const r = sheet.addRow([
      sanitizeExcelText(row.stbNumber),
      sanitizeExcelText(row.receivedDate),
      sanitizeExcelText(row.receivedTime),
      sanitizeExcelText(row.noDo),
      sanitizeExcelText(row.noPo),
      sanitizeExcelText(row.senderName),
      sanitizeExcelText(row.receiverName),
      row.items.length,
      sanitizeExcelText(summaryItems),
      sanitizeExcelText(row.operatorEmail ?? ""),
      row.voidedAt ? "VOID" : "AKTIF",
      sanitizeExcelText(row.voidReason ?? ""),
    ]);
    styleDataRow(r, headers.length, { textCols: [1, 4, 5] });
  }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, input.rows.length + 1), column: headers.length },
  };
  autoFitColumns(sheet);

  return toUint8Array(await wb.xlsx.writeBuffer());
}

/* -------------------------------------------------------------------------- */
/*                 5. Beneficiaries Import Template Workbook                  */
/* -------------------------------------------------------------------------- */

export async function buildBeneficiaryTemplateWorkbook(
  koperasiName: string,
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = sanitizeExcelText(koperasiName);
  wb.created = new Date();

  const sheet = wb.addWorksheet("Template Warga");
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const headers = [
    "NIK",
    "No. KK",
    "Nama Lengkap",
    "RT/RW",
    "Kategori",
    "Kuota Dasar",
  ];
  styleHeaderRow(sheet.addRow(headers), headers.length);

  const sampleRows: (string | number)[][] = [
    [
      "6305041234567890",
      "6305049999888877",
      "BUDI SANTOSO",
      "RT 001 / RW 002",
      "RUMAH_TANGGA",
      1,
    ],
    [
      "6305041234567891",
      "",
      "SITI AMINAH",
      "RT 002 / RW 001",
      "UMKM",
      3,
    ],
  ];

  for (const values of sampleRows) {
    const r = sheet.addRow(values);
    styleDataRow(r, headers.length, { textCols: [1, 2] });
  }
  autoFitColumns(sheet);

  const guide = wb.addWorksheet("Panduan");
  guide.addRow(["Panduan Pengisian Template Data Warga"]);
  guide.getRow(1).font = { bold: true, size: 12, color: { argb: "FF991B1B" } };
  guide.addRow([]);
  const tips = [
    ["1. NIK", "Wajib tepat 16 digit angka (format sel Teks agar tidak berubah jadi E+15)."],
    ["2. No. KK", "Opsional 16 digit angka. Kosongkan jika warga hanya mendaftar dengan KTP (status KTP Saja)."],
    ["3. Nama Lengkap", "Wajib diisi, maksimal 120 karakter."],
    ["4. RT/RW", "Wajib diisi, contoh: RT 001 / RW 002."],
    ["5. Kategori", "Isi RUMAH_TANGGA atau UMKM (default RUMAH_TANGGA)."],
    ["6. Kuota Dasar", "Angka bulat 1 sampai 100 (default 1)."],
    ["7. Batas Import", "Maksimal 2.000 baris per file .xlsx (ukuran maks. 2 MB)."],
    ["8. Baris Contoh", "Hapus atau ganti 2 baris contoh di sheet 'Template Warga' sebelum diunggah."],
  ];
  for (const [col, desc] of tips) {
    const r = guide.addRow([col, desc]);
    r.getCell(1).font = { bold: true, size: 10 };
    r.getCell(2).font = { size: 10 };
  }
  autoFitColumns(guide, 18, 72);

  return toUint8Array(await wb.xlsx.writeBuffer());
}
