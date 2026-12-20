"use server";

import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { nextStbNumberTx } from "@/db/operations";
import { stbDocuments } from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { type ActionResult, isValidUuid } from "@/lib/format";
import {
  escapeLikePattern,
  mapRowToStbDocument,
  MAX_STB_ITEMS,
  sanitizeStbSearchQuery,
  validateStbPayload,
} from "./helpers";
import type {
  CreateStbResult,
  ListStbResult,
  StbPayloadItemInput,
} from "./types";

const MAX_STB_LIST_LIMIT = 50;
const MAX_STB_ITEMS_JSON_LENGTH = 100_000;
const MIN_VOID_REASON_LENGTH = 3;
const MAX_VOID_REASON_LENGTH = 500;

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseItemsFromFormData(
  rawJson: string,
): { ok: true; items: StbPayloadItemInput[] } | { ok: false; message: string } {
  if (rawJson.length > MAX_STB_ITEMS_JSON_LENGTH) {
    return {
      ok: false,
      message: "Data daftar barang terlalu besar.",
    };
  }

  if (!rawJson.trim()) {
    return { ok: false, message: "Tambahkan minimal 1 baris barang." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, message: "Format daftar barang tidak valid." };
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, message: "Format daftar barang tidak valid." };
  }

  if (parsed.length > MAX_STB_ITEMS) {
    return {
      ok: false,
      message: `Maksimal ${MAX_STB_ITEMS} baris barang dalam satu STB.`,
    };
  }

  const items: StbPayloadItemInput[] = parsed.map((entry) => {
    const rec =
      typeof entry === "object" && entry !== null
        ? (entry as Record<string, unknown>)
        : {};
    const rawQty = rec.quantity;
    return {
      itemName: typeof rec.itemName === "string" ? rec.itemName : "",
      specification:
        typeof rec.specification === "string" ? rec.specification : "",
      quantity:
        typeof rawQty === "number" || typeof rawQty === "string" ? rawQty : "",
      unit: typeof rec.unit === "string" ? rec.unit : "",
      condition: typeof rec.condition === "string" ? rec.condition : "",
      notes: typeof rec.notes === "string" ? rec.notes : "",
    };
  });

  return { ok: true, items };
}

/**
 * Lists STB documents strictly scoped to the caller's KDKMP (up to 50 newest),
 * with parameterized case-insensitive search and exact active/voided counts.
 */
export async function listStbDocumentsAction(
  formData: FormData,
): Promise<ActionResult<ListStbResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "dokumen",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const { ctx } = guard;
  const query = sanitizeStbSearchQuery(readFormString(formData, "q"));
  const includeVoid = readFormString(formData, "includeVoid") === "true";

  const conditions: SQL[] = [eq(stbDocuments.koperasiId, ctx.koperasi.id)];
  if (!includeVoid) {
    conditions.push(isNull(stbDocuments.voidedAt));
  }
  if (query.length > 0) {
    const pattern = `%${escapeLikePattern(query)}%`;
    const searchCondition = or(
      sql`${stbDocuments.stbNumber} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${stbDocuments.noDo} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${stbDocuments.noPo} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${stbDocuments.senderName} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${stbDocuments.receiverName} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${stbDocuments.items}::text ILIKE ${pattern} ESCAPE '\\'`,
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  try {
    const [rows, countsRows] = await Promise.all([
      db
        .select()
        .from(stbDocuments)
        .where(and(...conditions))
        .orderBy(desc(stbDocuments.receivedDate), desc(stbDocuments.createdAt))
        .limit(MAX_STB_LIST_LIMIT),
      db
        .select({
          totalActive: sql<number>`count(*) filter (where ${stbDocuments.voidedAt} is null)::int`,
          totalVoided: sql<number>`count(*) filter (where ${stbDocuments.voidedAt} is not null)::int`,
        })
        .from(stbDocuments)
        .where(eq(stbDocuments.koperasiId, ctx.koperasi.id)),
    ]);

    const counts = countsRows[0];
    return {
      success: true,
      message: "Arsip STB berhasil dimuat.",
      data: {
        items: rows.map(mapRowToStbDocument),
        totalActive: Number(counts?.totalActive ?? 0),
        totalVoided: Number(counts?.totalVoided ?? 0),
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal memuat arsip Surat Terima Barang. Silakan coba lagi.",
      data: null,
    };
  }
}

/**
 * Creates a new STB document inside a transaction with per-tenant daily sequence numbering.
 * Accessible to PEGAWAI, ADMIN, and SUPERADMIN when the `dokumen` module is enabled.
 */
export async function createStbDocumentAction(
  formData: FormData,
): Promise<ActionResult<CreateStbResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "dokumen",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const parsedItems = parseItemsFromFormData(
    readFormString(formData, "itemsJson"),
  );
  if (!parsedItems.ok) {
    return { success: false, message: parsedItems.message, data: null };
  }

  const validated = validateStbPayload({
    noDo: readFormString(formData, "noDo"),
    noPo: readFormString(formData, "noPo"),
    receivedDate: readFormString(formData, "receivedDate"),
    receivedTime: readFormString(formData, "receivedTime"),
    senderName: readFormString(formData, "senderName"),
    senderAddress: readFormString(formData, "senderAddress"),
    receiverName: readFormString(formData, "receiverName"),
    createdByName: readFormString(formData, "createdByName"),
    receivedByName: readFormString(formData, "receivedByName"),
    items: parsedItems.items,
  });
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const { ctx } = guard;

  try {
    const created = await db.transaction(async (tx) => {
      const stbNumber = await nextStbNumberTx(
        tx,
        ctx.koperasi.id,
        validated.data.receivedDate,
      );

      const [row] = await tx
        .insert(stbDocuments)
        .values({
          koperasiId: ctx.koperasi.id,
          stbNumber,
          noDo: validated.data.noDo,
          noPo: validated.data.noPo,
          receivedDate: validated.data.receivedDate,
          receivedTime: validated.data.receivedTime,
          senderName: validated.data.senderName,
          senderAddress: validated.data.senderAddress,
          receiverName: validated.data.receiverName,
          items: validated.data.items,
          createdByName: validated.data.createdByName,
          receivedByName: validated.data.receivedByName,
          operatorUserId: ctx.user.userId,
          operatorEmail: ctx.user.email,
        })
        .returning({
          id: stbDocuments.id,
          stbNumber: stbDocuments.stbNumber,
        });

      if (!row) {
        throw new Error("Gagal menyimpan dokumen STB.");
      }

      return row;
    });

    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen`);

    return {
      success: true,
      message: `STB ${created.stbNumber} berhasil disimpan.`,
      data: {
        id: created.id,
        stbNumber: created.stbNumber,
      },
    };
  } catch {
    return {
      success: false,
      message: "Terjadi kesalahan saat menyimpan Surat Terima Barang.",
      data: null,
    };
  }
}

/**
 * Updates an active (non-voided) STB document strictly within the caller's KDKMP.
 * Preserves the original `stb_number`. Requires ADMIN or SUPERADMIN role.
 */
export async function updateStbDocumentAction(
  formData: FormData,
): Promise<ActionResult<CreateStbResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "dokumen",
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const id = readFormString(formData, "id").trim();
  if (!isValidUuid(id)) {
    return {
      success: false,
      message: "ID dokumen STB tidak valid.",
      data: null,
    };
  }

  const parsedItems = parseItemsFromFormData(
    readFormString(formData, "itemsJson"),
  );
  if (!parsedItems.ok) {
    return { success: false, message: parsedItems.message, data: null };
  }

  const validated = validateStbPayload({
    noDo: readFormString(formData, "noDo"),
    noPo: readFormString(formData, "noPo"),
    receivedDate: readFormString(formData, "receivedDate"),
    receivedTime: readFormString(formData, "receivedTime"),
    senderName: readFormString(formData, "senderName"),
    senderAddress: readFormString(formData, "senderAddress"),
    receiverName: readFormString(formData, "receiverName"),
    createdByName: readFormString(formData, "createdByName"),
    receivedByName: readFormString(formData, "receivedByName"),
    items: parsedItems.items,
  });
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const { ctx } = guard;

  try {
    const [updated] = await db
      .update(stbDocuments)
      .set({
        noDo: validated.data.noDo,
        noPo: validated.data.noPo,
        receivedDate: validated.data.receivedDate,
        receivedTime: validated.data.receivedTime,
        senderName: validated.data.senderName,
        senderAddress: validated.data.senderAddress,
        receiverName: validated.data.receiverName,
        items: validated.data.items,
        createdByName: validated.data.createdByName,
        receivedByName: validated.data.receivedByName,
        updatedByEmail: ctx.user.email,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stbDocuments.id, id),
          eq(stbDocuments.koperasiId, ctx.koperasi.id),
          isNull(stbDocuments.voidedAt),
        ),
      )
      .returning({
        id: stbDocuments.id,
        stbNumber: stbDocuments.stbNumber,
      });

    if (!updated) {
      return {
        success: false,
        message: "Dokumen STB tidak ditemukan atau sudah dibatalkan (Void).",
        data: null,
      };
    }

    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen`);
    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen/stb/${updated.id}/print`);

    return {
      success: true,
      message: `STB ${updated.stbNumber} berhasil diperbarui.`,
      data: {
        id: updated.id,
        stbNumber: updated.stbNumber,
      },
    };
  } catch {
    return {
      success: false,
      message: "Terjadi kesalahan saat memperbarui Surat Terima Barang.",
      data: null,
    };
  }
}

/**
 * Voids (soft-cancels) an active STB document with a required reason (min 3 characters).
 * Requires ADMIN or SUPERADMIN role and strictly scopes by `koperasi_id`.
 */
export async function voidStbDocumentAction(
  formData: FormData,
): Promise<ActionResult<CreateStbResult>> {
  const requestedSlug = readFormString(formData, "koperasiSlug");
  const guard = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "dokumen",
    requiredRole: "ADMIN",
  });
  if (!guard.ok) {
    return { success: false, message: guard.response.message, data: null };
  }

  const id = readFormString(formData, "id").trim();
  if (!isValidUuid(id)) {
    return {
      success: false,
      message: "ID dokumen STB tidak valid.",
      data: null,
    };
  }

  const voidReason = readFormString(formData, "voidReason").trim();
  if (voidReason.length < MIN_VOID_REASON_LENGTH) {
    return {
      success: false,
      message: `Alasan pembatalan (Void) wajib diisi minimal ${MIN_VOID_REASON_LENGTH} karakter.`,
      data: null,
    };
  }
  if (voidReason.length > MAX_VOID_REASON_LENGTH) {
    return {
      success: false,
      message: `Alasan pembatalan maksimal ${MAX_VOID_REASON_LENGTH} karakter.`,
      data: null,
    };
  }

  const { ctx } = guard;

  try {
    const [voided] = await db
      .update(stbDocuments)
      .set({
        voidedAt: new Date(),
        voidedByEmail: ctx.user.email,
        voidReason,
        updatedByEmail: ctx.user.email,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stbDocuments.id, id),
          eq(stbDocuments.koperasiId, ctx.koperasi.id),
          isNull(stbDocuments.voidedAt),
        ),
      )
      .returning({
        id: stbDocuments.id,
        stbNumber: stbDocuments.stbNumber,
      });

    if (!voided) {
      return {
        success: false,
        message: "Dokumen STB tidak ditemukan atau sudah dibatalkan sebelumnya.",
        data: null,
      };
    }

    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen`);
    revalidatePath(`/k/${ctx.koperasi.slug}/dokumen/stb/${voided.id}/print`);

    return {
      success: true,
      message: `STB ${voided.stbNumber} berhasil dibatalkan (Void).`,
      data: {
        id: voided.id,
        stbNumber: voided.stbNumber,
      },
    };
  } catch {
    return {
      success: false,
      message: "Terjadi kesalahan saat membatalkan Surat Terima Barang.",
      data: null,
    };
  }
}
