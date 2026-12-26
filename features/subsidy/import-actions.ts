"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { beneficiaries } from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import {
  MAX_IMPORT_FILE_BYTES,
  parseBeneficiariesExcelBuffer,
  type ImportRowError,
} from "@/lib/export/import-warga";
import type { ActionResult } from "@/lib/format";
import {
  evaluateCrossKoperasiActiveConflict,
  isValidNoKk,
  resolveNoKkForSingleUpsert,
} from "./helpers";

export type ImportSampleRow = {
  nik: string;
  fullName: string;
  rtRw: string;
  category: "RUMAH_TANGGA" | "UMKM";
  noKkStatus: "valid_kk" | "ktp_only";
  action: "insert" | "upgrade" | "update";
};

export type ImportBeneficiariesSummary = {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateNikCount: number;
  willInsert: number;
  willUpgradeKtpToKk: number;
  willUpdate: number;
  willPreserveValidKk: number;
  sampleRows: ImportSampleRow[];
  errors: ImportRowError[];
};

const CHUNK_SIZE = 200;

/**
 * Parses and either previews (`dryRun = "true"`) or atomically imports
 * citizen rows from an `.xlsx` upload scoped to the caller's KDKMP.
 * Never logs NIK, No. KK, or uploaded file contents.
 */
export async function importBeneficiariesExcelAction(
  formData: FormData,
): Promise<ActionResult<ImportBeneficiariesSummary>> {
  const rawSlug = formData.get("requestedSlug");
  const requestedSlug = typeof rawSlug === "string" ? rawSlug.trim() : "";
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) {
    return { success: false, message: access.response.message, data: null };
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return {
      success: false,
      message: "Pilih file Excel (.xlsx) terlebih dahulu.",
      data: null,
    };
  }

  if (!fileEntry.name.toLowerCase().endsWith(".xlsx")) {
    return {
      success: false,
      message: "Format file wajib .xlsx (unduh template terlebih dahulu).",
      data: null,
    };
  }

  if (fileEntry.size === 0 || fileEntry.size > MAX_IMPORT_FILE_BYTES) {
    return {
      success: false,
      message: "Ukuran file tidak valid (harus lebih dari 0 dan maksimal 2 MB).",
      data: null,
    };
  }

  const dryRun = formData.get("dryRun") === "true";
  const koperasiId = access.ctx.koperasi.id;

  try {
    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const parsed = await parseBeneficiariesExcelBuffer(bytes);

    if (parsed.validRows.length === 0) {
      return {
        success: false,
        message:
          parsed.errors[0]?.message ??
          "Tidak ada baris warga valid yang dapat diimpor.",
        data: null,
      };
    }

    const existingNoKkByNik = new Map<string, string | null>();
    const allNiks = parsed.validRows.map((row) => row.nik);
    const allOfficialNoKks = [
      ...new Set(
        parsed.validRows
          .map((row) => row.rawNoKk)
          .filter((kk): kk is string => isValidNoKk(kk)),
      ),
    ];
    for (let i = 0; i < allNiks.length; i += CHUNK_SIZE) {
      const nikChunk = allNiks.slice(i, i + CHUNK_SIZE);
      const existingRows = await db
        .select({
          nik: beneficiaries.nik,
          noKk: beneficiaries.noKk,
        })
        .from(beneficiaries)
        .where(
          and(
            eq(beneficiaries.koperasiId, koperasiId),
            inArray(beneficiaries.nik, nikChunk),
          ),
        );
      for (const row of existingRows) {
        existingNoKkByNik.set(row.nik, row.noKk);
      }
    }

    const crossKoperasiMatches: { nik: string; noKk: string }[] = [];
    for (let i = 0; i < allNiks.length; i += CHUNK_SIZE) {
      const nikChunk = allNiks.slice(i, i + CHUNK_SIZE);
      const rows = await db
        .select({ nik: beneficiaries.nik, noKk: beneficiaries.noKk })
        .from(beneficiaries)
        .where(
          and(
            ne(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.isActive, true),
            inArray(beneficiaries.nik, nikChunk),
          ),
        );
      crossKoperasiMatches.push(...rows);
    }
    for (let i = 0; i < allOfficialNoKks.length; i += CHUNK_SIZE) {
      const kkChunk = allOfficialNoKks.slice(i, i + CHUNK_SIZE);
      const rows = await db
        .select({ nik: beneficiaries.nik, noKk: beneficiaries.noKk })
        .from(beneficiaries)
        .where(
          and(
            ne(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.isActive, true),
            inArray(beneficiaries.noKk, kkChunk),
          ),
        );
      crossKoperasiMatches.push(...rows);
    }

    const importErrors: ImportRowError[] = [...parsed.errors];
    const allowedRows = parsed.validRows.filter((row) => {
      const check = evaluateCrossKoperasiActiveConflict({
        incomingNik: row.nik,
        incomingNoKk: row.rawNoKk,
        crossKoperasiActiveMatches: crossKoperasiMatches,
      });
      if (!check.ok) {
        importErrors.push({
          rowNumber: row.rowNumber,
          message:
            check.reason === "nik"
              ? "NIK sudah terdaftar aktif di KDKMP lain."
              : "Nomor KK sudah terdaftar aktif di KDKMP lain.",
        });
        return false;
      }
      return true;
    });

    if (allowedRows.length === 0) {
      return {
        success: false,
        message:
          importErrors[0]?.message ??
          "Semua baris konflik dengan warga aktif di KDKMP lain.",
        data: null,
      };
    }

    let willInsert = 0;
    let willUpgradeKtpToKk = 0;
    let willUpdate = 0;
    let willPreserveValidKk = 0;
    const sampleRows: ImportSampleRow[] = [];

    const preparedRows = allowedRows.map((row) => {
      const hasExisting = existingNoKkByNik.has(row.nik);
      const existingNoKk = existingNoKkByNik.get(row.nik) ?? null;
      const resolved = resolveNoKkForSingleUpsert({
        nik: row.nik,
        incomingNoKk: row.rawNoKk,
        existingNoKk,
      });

      let action: "insert" | "upgrade" | "update";
      if (!hasExisting) {
        willInsert += 1;
        action = "insert";
      } else if (resolved.upgradedFromKtpOnly) {
        willUpgradeKtpToKk += 1;
        action = "upgrade";
      } else {
        willUpdate += 1;
        action = "update";
      }

      if (resolved.preservedExistingValidKk) {
        willPreserveValidKk += 1;
      }

      if (sampleRows.length < 15) {
        sampleRows.push({
          nik: row.nik,
          fullName: row.fullName,
          rtRw: row.rtRw,
          category: row.category,
          noKkStatus: isValidNoKk(resolved.storedNoKk) ? "valid_kk" : "ktp_only",
          action,
        });
      }

      return {
        koperasiId,
        nik: row.nik,
        noKk: resolved.storedNoKk,
        fullName: row.fullName,
        rtRw: row.rtRw,
        category: row.category,
        weeklyQuota: row.weeklyQuota,
        isActive: true,
      };
    });

    const summary: ImportBeneficiariesSummary = {
      dryRun,
      totalRows: parsed.totalRows,
      validCount: allowedRows.length,
      invalidCount: importErrors.length,
      duplicateNikCount: parsed.duplicateNikCount,
      willInsert,
      willUpgradeKtpToKk,
      willUpdate,
      willPreserveValidKk,
      sampleRows,
      errors: importErrors.slice(0, 30),
    };

    if (dryRun) {
      return {
        success: true,
        message: `Pratinjau selesai: ${summary.validCount} baris valid siap diimpor.`,
        data: summary,
      };
    }

    await db.transaction(async (tx) => {
      for (let i = 0; i < preparedRows.length; i += CHUNK_SIZE) {
        const chunk = preparedRows.slice(i, i + CHUNK_SIZE);
        await tx
          .insert(beneficiaries)
          .values(chunk)
          .onConflictDoUpdate({
            target: [beneficiaries.koperasiId, beneficiaries.nik],
            set: {
              noKk: sql`excluded.no_kk`,
              fullName: sql`excluded.full_name`,
              rtRw: sql`excluded.rt_rw`,
              category: sql`excluded.category`,
              weeklyQuota: sql`excluded.weekly_quota`,
              isActive: true,
              updatedAt: sql`now()`,
            },
          });
      }
    });

    revalidatePath(`/k/${access.ctx.koperasi.slug}/subsidi`);
    revalidatePath(`/desa/${access.ctx.koperasi.slug}`);

    const parts: string[] = [];
    if (willInsert > 0) parts.push(`${willInsert} baru`);
    if (willUpgradeKtpToKk > 0) parts.push(`${willUpgradeKtpToKk} upgrade KTP→KK`);
    if (willUpdate > 0) parts.push(`${willUpdate} diperbarui`);

    return {
      success: true,
      message: `Import berhasil (${preparedRows.length} warga: ${parts.join(", ")}).`,
      data: summary,
    };
  } catch {
    return {
      success: false,
      message:
        "Gagal membaca atau mengimpor file Excel. Pastikan file berformat .xlsx yang valid.",
      data: null,
    };
  }
}
