import ExcelJS from "exceljs";
import { validateBeneficiaryInput } from "../../features/subsidy/helpers.ts";
import { validateZipArchiveSafety } from "../security/helpers.ts";

export const MAX_IMPORT_WARGA_ROWS = 2000;
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

export type ParsedImportBeneficiaryRow = {
  rowNumber: number;
  nik: string;
  rawNoKk: string;
  fullName: string;
  rtRw: string;
  category: "RUMAH_TANGGA" | "UMKM";
  weeklyQuota: number;
};

export type ImportRowError = {
  rowNumber: number;
  message: string;
};

export type ParseBeneficiariesResult = {
  validRows: ParsedImportBeneficiaryRow[];
  errors: ImportRowError[];
  totalRows: number;
  duplicateNikCount: number;
};

function cellValueToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("")
        .trim();
    }
    if ("result" in value && value.result !== undefined) {
      return cellValueToString(value.result as ExcelJS.CellValue);
    }
  }
  return String(value).trim();
}

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function detectColumns(headerRow: ExcelJS.Row): {
  nikCol: number;
  noKkCol: number;
  fullNameCol: number;
  rtRwCol: number;
  categoryCol: number;
  quotaCol: number;
} {
  let nikCol = -1;
  let noKkCol = -1;
  let fullNameCol = -1;
  let rtRwCol = -1;
  let categoryCol = -1;
  let quotaCol = -1;

  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = normalizeHeader(cellValueToString(cell.value));
    if (!key) return;
    if (nikCol < 0 && key.includes("nik")) {
      nikCol = colNumber;
    } else if (
      noKkCol < 0 &&
      (key === "kk" || key.includes("nokk") || key.includes("kartukeluarga"))
    ) {
      noKkCol = colNumber;
    } else if (
      fullNameCol < 0 &&
      (key.includes("nama") || key.includes("name"))
    ) {
      fullNameCol = colNumber;
    } else if (
      rtRwCol < 0 &&
      (key.includes("rtrw") || key === "rt" || key === "alamat")
    ) {
      rtRwCol = colNumber;
    } else if (
      categoryCol < 0 &&
      (key.includes("kategori") || key.includes("category"))
    ) {
      categoryCol = colNumber;
    } else if (
      quotaCol < 0 &&
      (key.includes("kuota") || key.includes("quota"))
    ) {
      quotaCol = colNumber;
    }
  });

  // Fall back to standard template column positions if headers are missing.
  return {
    nikCol: nikCol > 0 ? nikCol : 1,
    noKkCol: noKkCol > 0 ? noKkCol : 2,
    fullNameCol: fullNameCol > 0 ? fullNameCol : 3,
    rtRwCol: rtRwCol > 0 ? rtRwCol : 4,
    categoryCol: categoryCol > 0 ? categoryCol : 5,
    quotaCol: quotaCol > 0 ? quotaCol : 6,
  };
}

/**
 * Parses an uploaded `.xlsx` buffer into validated, deduplicated citizen rows.
 */
export async function parseBeneficiariesExcelBuffer(
  bytes: Uint8Array,
): Promise<ParseBeneficiariesResult> {
  const safety = validateZipArchiveSafety(bytes);
  if (!safety.ok) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, message: safety.message }],
      totalRows: 0,
      duplicateNikCount: 0,
    };
  }

  const wb = new ExcelJS.Workbook();
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(ab);

  const sheet = wb.worksheets[0];
  if (!sheet) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, message: "File Excel tidak memiliki sheet." }],
      totalRows: 0,
      duplicateNikCount: 0,
    };
  }

  const cols = detectColumns(sheet.getRow(1));
  const dedupedByNik = new Map<string, ParsedImportBeneficiaryRow>();
  const errors: ImportRowError[] = [];
  let totalRows = 0;
  let duplicateNikCount = 0;

  for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx += 1) {
    const row = sheet.getRow(rowIdx);
    const rawNik = cellValueToString(row.getCell(cols.nikCol).value);
    const rawNoKkRaw = cellValueToString(row.getCell(cols.noKkCol).value);
    const rawName = cellValueToString(row.getCell(cols.fullNameCol).value);
    const rawRtRw = cellValueToString(row.getCell(cols.rtRwCol).value);
    const rawCategory = cellValueToString(row.getCell(cols.categoryCol).value);
    const rawQuota = cellValueToString(row.getCell(cols.quotaCol).value);

    // Skip blank rows.
    if (!rawNik && !rawNoKkRaw && !rawName && !rawRtRw) {
      continue;
    }

    totalRows += 1;
    if (totalRows > MAX_IMPORT_WARGA_ROWS) {
      errors.push({
        rowNumber: rowIdx,
        message: `Melebihi batas maksimal ${MAX_IMPORT_WARGA_ROWS.toLocaleString("id-ID")} baris per unggahan.`,
      });
      break;
    }

    const nik = rawNik.replace(/\D/g, "");
    const rawNoKk = rawNoKkRaw.replace(/\D/g, "");
    const fullName = rawName.replace(/\s+/g, " ").trim().toUpperCase();
    const rtRw = rawRtRw.replace(/\s+/g, " ").trim().toUpperCase();
    const categoryInput = rawCategory.toUpperCase().includes("UMKM")
      ? "UMKM"
      : "RUMAH_TANGGA";
    const parsedQuota = rawQuota === "" ? 1 : Number(rawQuota);
    const weeklyQuota = Number.isSafeInteger(parsedQuota) ? parsedQuota : NaN;

    const validated = validateBeneficiaryInput({
      nik,
      rawNoKk,
      fullName,
      rtRw,
      category: categoryInput,
      weeklyQuota,
    });

    if (!validated.ok) {
      errors.push({ rowNumber: rowIdx, message: validated.message });
      continue;
    }

    if (dedupedByNik.has(nik)) {
      duplicateNikCount += 1;
    }

    dedupedByNik.set(nik, {
      rowNumber: rowIdx,
      nik,
      rawNoKk,
      fullName,
      rtRw,
      category: validated.category,
      weeklyQuota,
    });
  }

  return {
    validRows: [...dedupedByNik.values()],
    errors,
    totalRows,
    duplicateNikCount,
  };
}
