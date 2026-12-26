"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { koperasis, salesReports } from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { isModuleEnabled } from "@/lib/auth/modules";
import type { ActionResult } from "@/lib/format";
import {
  MASKED_WEBHOOK_SECRET,
  MAX_SALES_BASE64_LENGTH,
  buildSalesProofFileName,
  getMonthFolderFromDate,
  isSalesProofKind,
  isValidGasWebAppUrl,
  isValidIsoDate,
  isValidProofLinkUrl,
  isValidYearMonth,
  validateSalesReportInput,
} from "./helpers";
import {
  getSalesDriveConfigSummary,
  listSalesReportsForKoperasi,
  mapRowToSalesReportItem,
} from "./queries";
import type {
  ListSalesReportsResult,
  SalesDriveConfigSummary,
  SalesReportItem,
  TestSalesDriveResult,
  UploadSalesProofResult,
} from "./types";

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function isGoogleLoginHtml(text: string, finalUrl: string): boolean {
  if (finalUrl.includes("accounts.google.com")) {
    return true;
  }
  const lower = text.toLowerCase();
  return (
    lower.includes("accounts.google.com/servicelogin") ||
    lower.includes("sign in - google accounts") ||
    lower.includes("masuk - akun google")
  );
}

function sanitizeGasErrorMessage(raw: unknown): string {
  if (typeof raw !== "string") {
    return "Google Apps Script gagal memproses unggahan bukti.";
  }
  const cleaned = raw.replaceAll(/[\r\n\t]+/g, " ").trim().slice(0, 220);
  if (!cleaned) {
    return "Google Apps Script gagal memproses unggahan bukti.";
  }
  return cleaned;
}

/**
 * Saves per-koperasi GAS Web App URL and Secret Token.
 * Preserves existing secret when the secret input is left blank.
 * Never returns the raw secret to the client.
 */
export async function saveSalesDriveConfigAction(
  formData: FormData,
): Promise<ActionResult<SalesDriveConfigSummary>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  const webhookUrlRaw = readFormString(formData, "webhookUrl").trim();
  const webhookSecretRaw = readFormString(formData, "webhookSecret").trim();

  let nextWebhookUrl: string | null = null;
  if (webhookUrlRaw.length > 0) {
    if (!isValidGasWebAppUrl(webhookUrlRaw)) {
      return {
        success: false,
        message:
          "Web App URL tidak valid. Gunakan format https://script.google.com/macros/s/.../exec tanpa parameter tambahan.",
        data: null,
      };
    }
    nextWebhookUrl = webhookUrlRaw;
  }

  if (webhookSecretRaw.length > 0) {
    if (webhookSecretRaw.length < 16 || webhookSecretRaw.length > 256) {
      return {
        success: false,
        message: "Secret Token minimal 16 karakter dan maksimal 256 karakter.",
        data: null,
      };
    }
    if (/\s/.test(webhookSecretRaw)) {
      return {
        success: false,
        message: "Secret Token tidak boleh mengandung spasi.",
        data: null,
      };
    }
  }

  try {
    const updateValues: {
      salesDriveWebhookUrl: string | null;
      salesDriveWebhookSecret?: string;
      updatedAt: Date;
    } = {
      salesDriveWebhookUrl: nextWebhookUrl,
      updatedAt: new Date(),
    };

    if (webhookSecretRaw.length > 0) {
      updateValues.salesDriveWebhookSecret = webhookSecretRaw;
    }

    await db
      .update(koperasis)
      .set(updateValues)
      .where(eq(koperasis.id, ctx.koperasi.id));

    const summary = await getSalesDriveConfigSummary(ctx.koperasi.id);

    revalidatePath(`/k/${ctx.koperasi.slug}/pengaturan`);
    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen`);

    return {
      success: true,
      message:
        webhookSecretRaw.length > 0
          ? "Pengaturan Google Drive & Secret Token berhasil disimpan."
          : "Web App URL berhasil diperbarui. Secret Token lama tetap dipertahankan.",
      data: {
        ...summary,
        maskedSecret: summary.hasSecret ? MASKED_WEBHOOK_SECRET : "",
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menyimpan pengaturan Google Drive. Silakan coba lagi.",
      data: null,
    };
  }
}

/**
 * Tests connectivity to the koperasi's GAS Web App URL via server-side GET.
 */
export async function testSalesDriveConnectionAction(
  formData: FormData,
): Promise<ActionResult<TestSalesDriveResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  const submittedUrl = readFormString(formData, "webhookUrl").trim();

  let targetUrl = "";
  if (submittedUrl.length > 0) {
    if (!isValidGasWebAppUrl(submittedUrl)) {
      return {
        success: false,
        message:
          "Web App URL tidak valid. Gunakan format https://script.google.com/macros/s/.../exec.",
        data: null,
      };
    }
    targetUrl = submittedUrl;
  } else {
    const [row] = await db
      .select({ webhookUrl: koperasis.salesDriveWebhookUrl })
      .from(koperasis)
      .where(eq(koperasis.id, ctx.koperasi.id))
      .limit(1);
    targetUrl = row?.webhookUrl?.trim() ?? "";
  }

  if (!targetUrl || !isValidGasWebAppUrl(targetUrl)) {
    return {
      success: false,
      message:
        "Web App URL Google Apps Script belum diisi atau belum valid. Simpan URL terlebih dahulu.",
      data: null,
    };
  }

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });

    const responseText = await response.text();
    const finalUrl = response.url || "";

    if (
      response.status === 401 ||
      response.status === 403 ||
      isGoogleLoginHtml(responseText, finalUrl)
    ) {
      return {
        success: false,
        message:
          "Akses ke Google Apps Script ditolak. Pastikan saat Deploy dipilih Execute as: Me dan Who has access: Anyone (Siapa saja).",
        data: null,
      };
    }

    if (
      responseText.includes("Script function not found: doGet") ||
      responseText.includes("Fungsi skrip tidak ditemukan: doGet")
    ) {
      return {
        success: false,
        message:
          "Endpoint valid, tetapi fungsi doGet() belum ada di Code.gs. Tambahkan doGet() dari panduan lalu buat deployment baru.",
        data: null,
      };
    }

    if (!response.ok) {
      return {
        success: false,
        message: `Google Apps Script merespons dengan status HTTP ${response.status}. Periksa kembali URL deployment.`,
        data: null,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      return {
        success: false,
        message:
          "Respons dari Google Apps Script bukan JSON valid. Pastikan fungsi doGet() mengembalikan { ok: true }.",
        data: null,
      };
    }

    if (
      typeof parsed === "object" &&
      parsed !== null &&
      (parsed as { ok?: unknown }).ok === true
    ) {
      return {
        success: true,
        message: "Koneksi Google Drive (GAS) berhasil dan siap digunakan.",
        data: {
          connected: true,
          detail: "Respons { ok: true } diterima.",
        },
      };
    }

    return {
      success: false,
      message:
        "Google Apps Script merespons, tetapi belum mengembalikan status { ok: true }.",
      data: null,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return {
        success: false,
        message:
          "Koneksi ke Google Apps Script melewati batas waktu (15 detik). Silakan coba lagi.",
        data: null,
      };
    }
    return {
      success: false,
      message:
        "Tidak dapat menghubungi Google Apps Script saat ini. Periksa koneksi internet dan URL deployment.",
      data: null,
    };
  }
}

/**
 * Lists sales reports for the caller's koperasi, optionally filtered by YYYY-MM.
 */
export async function listSalesReportsAction(
  formData: FormData,
): Promise<ActionResult<ListSalesReportsResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  if (!isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")) {
    return {
      success: false,
      message: "Modul Dokumen & Surat sedang dinonaktifkan untuk KDKMP ini.",
      data: null,
    };
  }

  const monthRaw = readFormString(formData, "month").trim();
  if (monthRaw.length > 0 && !isValidYearMonth(monthRaw)) {
    return {
      success: false,
      message: "Filter bulan tidak valid (gunakan format YYYY-MM).",
      data: null,
    };
  }

  try {
    const result = await listSalesReportsForKoperasi(
      ctx.koperasi.id,
      monthRaw || undefined,
    );
    return {
      success: true,
      message: "Riwayat laporan sales berhasil dimuat.",
      data: result,
    };
  } catch {
    return {
      success: false,
      message: "Gagal memuat riwayat laporan sales. Silakan coba lagi.",
      data: null,
    };
  }
}

/**
 * Fetches a single daily sales report by date strictly within the caller's koperasi.
 */
export async function getSalesReportByDateAction(
  formData: FormData,
): Promise<ActionResult<SalesReportItem | null>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  if (!isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")) {
    return {
      success: false,
      message: "Modul Dokumen & Surat sedang dinonaktifkan untuk KDKMP ini.",
      data: null,
    };
  }

  const reportDate = readFormString(formData, "reportDate").trim();
  if (!isValidIsoDate(reportDate)) {
    return {
      success: false,
      message: "Tanggal laporan tidak valid.",
      data: null,
    };
  }

  try {
    const [row] = await db
      .select()
      .from(salesReports)
      .where(
        and(
          eq(salesReports.koperasiId, ctx.koperasi.id),
          eq(salesReports.reportDate, reportDate),
        ),
      )
      .limit(1);

    return {
      success: true,
      message: row
        ? "Data laporan tanggal terpilih dimuat untuk diedit."
        : "Belum ada laporan pada tanggal tersebut.",
      data: row ? mapRowToSalesReportItem(row) : null,
    };
  } catch {
    return {
      success: false,
      message: "Gagal memuat laporan tanggal terpilih.",
      data: null,
    };
  }
}

/**
 * Creates or updates a daily sales report keyed by (koperasi_id, report_date).
 * totalOmzet and selisih are always recomputed server-side.
 */
export async function upsertSalesReportAction(
  formData: FormData,
): Promise<ActionResult<SalesReportItem>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  if (!isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")) {
    return {
      success: false,
      message: "Modul Dokumen & Surat sedang dinonaktifkan untuk KDKMP ini.",
      data: null,
    };
  }

  const validated = validateSalesReportInput({
    reportDate: readFormString(formData, "reportDate"),
    tunai: readFormString(formData, "tunai"),
    nonTunai: readFormString(formData, "nonTunai"),
    transfer: readFormString(formData, "transfer"),
    keterangan: readFormString(formData, "keterangan"),
    buktiSetoranUrl: readFormString(formData, "buktiSetoranUrl"),
    buktiStrukUrl: readFormString(formData, "buktiStrukUrl"),
    buktiEdcUrl: readFormString(formData, "buktiEdcUrl"),
    catatan: readFormString(formData, "catatan"),
  });

  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const d = validated.data;

  try {
    const [saved] = await db
      .insert(salesReports)
      .values({
        koperasiId: ctx.koperasi.id,
        reportDate: d.reportDate,
        tunai: d.tunai,
        nonTunai: d.nonTunai,
        transfer: d.transfer,
        totalOmzet: d.totalOmzet,
        selisih: d.selisih,
        keterangan: d.keterangan,
        buktiSetoranUrl: d.buktiSetoranUrl,
        buktiStrukUrl: d.buktiStrukUrl,
        buktiEdcUrl: d.buktiEdcUrl,
        catatan: d.catatan,
        createdBy: ctx.user.userId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [salesReports.koperasiId, salesReports.reportDate],
        set: {
          tunai: d.tunai,
          nonTunai: d.nonTunai,
          transfer: d.transfer,
          totalOmzet: d.totalOmzet,
          selisih: d.selisih,
          keterangan: d.keterangan,
          buktiSetoranUrl: d.buktiSetoranUrl,
          buktiStrukUrl: d.buktiStrukUrl,
          buktiEdcUrl: d.buktiEdcUrl,
          catatan: d.catatan,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!saved) {
      return {
        success: false,
        message: "Gagal menyimpan laporan sales.",
        data: null,
      };
    }

    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen`);

    return {
      success: true,
      message: `Laporan sales tanggal ${d.reportDate} berhasil disimpan.`,
      data: mapRowToSalesReportItem(saved),
    };
  } catch {
    return {
      success: false,
      message: "Terjadi kesalahan saat menyimpan laporan sales.",
      data: null,
    };
  }
}

/**
 * Uploads a client-compressed JPEG proof photo to the koperasi's Google Drive
 * via its configured GAS Web App endpoint. Never logs URLs, secrets, or image data.
 */
export async function uploadSalesProofAction(
  formData: FormData,
): Promise<ActionResult<UploadSalesProofResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "sales_report",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  if (!isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")) {
    return {
      success: false,
      message: "Modul Dokumen & Surat sedang dinonaktifkan untuk KDKMP ini.",
      data: null,
    };
  }

  const reportDate = readFormString(formData, "reportDate").trim();
  const proofKindRaw = readFormString(formData, "proofKind").trim();
  const mimeType = readFormString(formData, "mimeType").trim();
  const base64Data = readFormString(formData, "base64Data").trim();

  if (!isValidIsoDate(reportDate)) {
    return {
      success: false,
      message: "Pilih tanggal laporan yang valid sebelum mengunggah foto.",
      data: null,
    };
  }
  if (!isSalesProofKind(proofKindRaw)) {
    return {
      success: false,
      message: "Jenis bukti tidak dikenali.",
      data: null,
    };
  }
  if (mimeType !== "image/jpeg") {
    return {
      success: false,
      message: "Format foto harus JPEG hasil kompresi aplikasi.",
      data: null,
    };
  }
  if (
    !base64Data ||
    base64Data.length > MAX_SALES_BASE64_LENGTH ||
    !BASE64_PATTERN.test(base64Data)
  ) {
    return {
      success: false,
      message:
        "Ukuran atau format data foto tidak valid. Coba unggah ulang foto dengan resolusi lebih kecil.",
      data: null,
    };
  }

  try {
    const [config] = await db
      .select({
        slug: koperasis.slug,
        webhookUrl: koperasis.salesDriveWebhookUrl,
        webhookSecret: koperasis.salesDriveWebhookSecret,
      })
      .from(koperasis)
      .where(eq(koperasis.id, ctx.koperasi.id))
      .limit(1);

    const webhookUrl = config?.webhookUrl?.trim() ?? "";
    const webhookSecret = config?.webhookSecret?.trim() ?? "";

    if (!isValidGasWebAppUrl(webhookUrl) || !webhookSecret) {
      return {
        success: false,
        message:
          "Google Drive (GAS) belum dikonfigurasi oleh Admin di menu Pengaturan. Anda tetap bisa menempel link Drive secara manual.",
        data: null,
      };
    }

    const payload = {
      secret: webhookSecret,
      slug: config?.slug ?? ctx.koperasi.slug,
      monthFolder: getMonthFolderFromDate(reportDate),
      fileName: buildSalesProofFileName(reportDate, proofKindRaw),
      mimeType: "image/jpeg",
      base64Data,
    };

    const response = await fetch(webhookUrl, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });

    const responseText = await response.text();
    const finalUrl = response.url || "";

    if (
      response.status === 401 ||
      response.status === 403 ||
      isGoogleLoginHtml(responseText, finalUrl)
    ) {
      return {
        success: false,
        message:
          "Upload ditolak oleh Google Apps Script. Pastikan akses deploy diset ke Anyone (Siapa saja), atau tempel link Drive secara manual.",
        data: null,
      };
    }

    if (!response.ok) {
      return {
        success: false,
        message: `Server Google Apps Script merespons HTTP ${response.status}. Coba lagi atau tempel link Drive manual.`,
        data: null,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      return {
        success: false,
        message:
          "Respons Google Apps Script tidak dapat dibaca. Pastikan kode Code.gs sudah sesuai panduan.",
        data: null,
      };
    }

    const record =
      typeof parsed === "object" && parsed !== null
        ? (parsed as {
            ok?: unknown;
            fileId?: unknown;
            url?: unknown;
            error?: unknown;
          })
        : {};

    if (record.ok === true) {
      const url = typeof record.url === "string" ? record.url.trim() : "";
      const fileId =
        typeof record.fileId === "string" ? record.fileId.trim() : "";
      if (!isValidProofLinkUrl(url)) {
        return {
          success: false,
          message:
            "Upload selesai, tetapi link Google Drive yang dikembalikan tidak valid.",
          data: null,
        };
      }
      return {
        success: true,
        message: "Bukti berhasil diunggah ke Google Drive.",
        data: {
          fileId,
          url,
          proofKind: proofKindRaw,
        },
      };
    }

    return {
      success: false,
      message: sanitizeGasErrorMessage(record.error),
      data: null,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return {
        success: false,
        message:
          "Unggahan ke Google Drive melewati batas waktu (25 detik). Coba lagi atau tempel link Drive manual.",
        data: null,
      };
    }
    return {
      success: false,
      message:
        "Gagal mengunggah bukti ke Google Drive. Coba lagi atau tempel link Drive manual.",
      data: null,
    };
  }
}
