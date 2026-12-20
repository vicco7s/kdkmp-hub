"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, ilike, inArray, isNull, like, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  recordCollectorSaleTx,
  recordJelantahDepositTx,
  redeemJelantahRewardTx,
  voidJelantahEntryTx,
} from "@/db/jelantah-operations";
import {
  beneficiaries,
  jelantahCollectorSales,
  jelantahLedger,
  jelantahRewardItems,
  jelantahSettings,
} from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { type ActionResult, isValidUuid } from "@/lib/format";
import { MAX_COLLECTOR_SALE_LITERS, MAX_DEPOSIT_LITERS, parseLitersInput } from "./helpers";
import type {
  JelantahMemberResult,
  JelantahRewardItem,
  JelantahSettingsData,
} from "./types";

function failFromGuard(response: ActionResult<null>): {
  success: false;
  message: string;
  data: null;
} {
  return { success: false, message: response.message, data: null };
}

function getFormString(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function revalidateJelantahPaths(slug: string): void {
  revalidatePath(`/k/${slug}/jelantah`);
  revalidatePath(`/desa/${slug}`);
}

/**
 * Searches active citizens inside the caller's KDKMP with their live Jelantah point balance.
 */
export async function searchJelantahMembersAction(
  formData: FormData,
): Promise<ActionResult<JelantahMemberResult[]>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const rawQuery = getFormString(formData, "query");
  const cleanSearch = rawQuery.replace(/[%_]/g, "").trim();
  const digitsOnly = rawQuery.replace(/\D/g, "");

  if (rawQuery.length < 2 || (!cleanSearch && digitsOnly.length < 2)) {
    return {
      success: true,
      message: "Masukkan minimal 2 karakter nama atau digit NIK.",
      data: [],
    };
  }

  const koperasiId = access.ctx.koperasi.id;
  const searchFilter =
    digitsOnly.length >= 2 && cleanSearch !== digitsOnly
      ? or(
          ilike(beneficiaries.fullName, `%${cleanSearch}%`),
          like(beneficiaries.nik, `%${digitsOnly}%`),
        )
      : digitsOnly.length >= 2
        ? like(beneficiaries.nik, `%${digitsOnly}%`)
        : ilike(beneficiaries.fullName, `%${cleanSearch}%`);

  const matched = await db
    .select({
      id: beneficiaries.id,
      fullName: beneficiaries.fullName,
      nik: beneficiaries.nik,
      rtRw: beneficiaries.rtRw,
      category: beneficiaries.category,
    })
    .from(beneficiaries)
    .where(
      and(
        eq(beneficiaries.koperasiId, koperasiId),
        eq(beneficiaries.isActive, true),
        searchFilter,
      ),
    )
    .orderBy(asc(beneficiaries.fullName))
    .limit(10);

  if (matched.length === 0) {
    return { success: true, message: "Warga tidak ditemukan.", data: [] };
  }

  const ids = matched.map((row) => row.id);
  const balanceRows = await db
    .select({
      beneficiaryId: jelantahLedger.beneficiaryId,
      balance: sql<number>`COALESCE(SUM(${jelantahLedger.points}), 0)::integer`,
    })
    .from(jelantahLedger)
    .where(
      and(
        eq(jelantahLedger.koperasiId, koperasiId),
        inArray(jelantahLedger.beneficiaryId, ids),
        isNull(jelantahLedger.voidedAt),
      ),
    )
    .groupBy(jelantahLedger.beneficiaryId);

  const balanceMap = new Map(
    balanceRows.map((row) => [row.beneficiaryId, Math.max(0, Number(row.balance))]),
  );

  return {
    success: true,
    message: "Pencarian nasabah selesai.",
    data: matched.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      nik: row.nik,
      nikLastFour: row.nik.slice(-4),
      rtRw: row.rtRw,
      category: row.category,
      pointBalance: balanceMap.get(row.id) ?? 0,
    })),
  };
}

/**
 * Records a used-cooking-oil deposit atomically.
 */
export async function recordJelantahDepositAction(
  formData: FormData,
): Promise<ActionResult<{ entryId: string; pointsAdded: number; newBalance: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const beneficiaryId = getFormString(formData, "beneficiaryId");
  if (!isValidUuid(beneficiaryId)) {
    return { success: false, message: "Data warga tidak valid.", data: null };
  }

  const parsedLiters = parseLitersInput(
    getFormString(formData, "liters"),
    MAX_DEPOSIT_LITERS,
  );
  if (!parsedLiters.ok) {
    return { success: false, message: parsedLiters.message, data: null };
  }

  try {
    const result = await db.transaction((tx) =>
      recordJelantahDepositTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        beneficiaryId,
        liters: parsedLiters.value,
        operatorUserId: access.ctx.user.userId,
        operatorEmail: access.ctx.user.email,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateJelantahPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Setoran ${parsedLiters.value.toLocaleString("id-ID")} L berhasil (+${result.pointsAdded.toLocaleString("id-ID")} poin). Saldo baru: ${result.newBalance.toLocaleString("id-ID")} poin.`,
      data: {
        entryId: result.entryId,
        pointsAdded: result.pointsAdded,
        newBalance: result.newBalance,
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal mencatat setoran minyak jelantah.",
      data: null,
    };
  }
}

/**
 * Redeems citizen Jelantah points for a reward item atomically.
 */
export async function redeemJelantahRewardAction(
  formData: FormData,
): Promise<ActionResult<{ entryId: string; pointsSpent: number; newBalance: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const beneficiaryId = getFormString(formData, "beneficiaryId");
  const rewardItemId = getFormString(formData, "rewardItemId");
  const quantity = Number(getFormString(formData, "quantity") || "1");

  if (!isValidUuid(beneficiaryId) || !isValidUuid(rewardItemId)) {
    return {
      success: false,
      message: "Data warga atau barang penukaran tidak valid.",
      data: null,
    };
  }

  try {
    const result = await db.transaction((tx) =>
      redeemJelantahRewardTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        beneficiaryId,
        rewardItemId,
        quantity,
        operatorUserId: access.ctx.user.userId,
        operatorEmail: access.ctx.user.email,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateJelantahPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Penukaran ${quantity}x ${result.rewardName} berhasil (-${result.pointsSpent.toLocaleString("id-ID")} poin). Sisa saldo: ${result.newBalance.toLocaleString("id-ID")} poin.`,
      data: {
        entryId: result.entryId,
        pointsSpent: result.pointsSpent,
        newBalance: result.newBalance,
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal memproses penukaran poin.",
      data: null,
    };
  }
}

/**
 * Soft-voids a Jelantah ledger entry atomically.
 */
export async function voidJelantahEntryAction(
  formData: FormData,
): Promise<ActionResult<{ entryId: string; newBalance: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const entryId = getFormString(formData, "entryId");
  const reason = getFormString(formData, "reason");
  if (!isValidUuid(entryId)) {
    return { success: false, message: "ID transaksi tidak valid.", data: null };
  }

  try {
    const result = await db.transaction((tx) =>
      voidJelantahEntryTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        entryId,
        actorEmail: access.ctx.user.email,
        reason,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateJelantahPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Transaksi berhasil dibatalkan. Saldo terkini warga: ${result.newBalance.toLocaleString("id-ID")} poin.`,
      data: { entryId: result.entryId, newBalance: result.newBalance },
    };
  } catch {
    return {
      success: false,
      message: "Gagal membatalkan transaksi jelantah.",
      data: null,
    };
  }
}

/**
 * Updates KDKMP Jelantah settings (`pointsPerLiter`, `minRedeemPoints`).
 * Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function updateJelantahSettingsAction(
  formData: FormData,
): Promise<ActionResult<JelantahSettingsData>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const pointsPerLiter = Number(getFormString(formData, "pointsPerLiter"));
  const minRedeemPoints = Number(getFormString(formData, "minRedeemPoints"));

  if (
    !Number.isSafeInteger(pointsPerLiter) ||
    pointsPerLiter <= 0 ||
    pointsPerLiter > 1_000_000
  ) {
    return {
      success: false,
      message: "Tarif poin per liter harus bilangan bulat lebih dari 0.",
      data: null,
    };
  }

  if (
    !Number.isSafeInteger(minRedeemPoints) ||
    minRedeemPoints < 0 ||
    minRedeemPoints > 10_000_000
  ) {
    return {
      success: false,
      message: "Batas minimal penukaran tidak valid.",
      data: null,
    };
  }

  const [updated] = await db
    .insert(jelantahSettings)
    .values({
      koperasiId: access.ctx.koperasi.id,
      pointsPerLiter,
      minRedeemPoints,
      updatedByEmail: access.ctx.user.email,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: jelantahSettings.koperasiId,
      set: {
        pointsPerLiter,
        minRedeemPoints,
        updatedByEmail: access.ctx.user.email,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      pointsPerLiter: jelantahSettings.pointsPerLiter,
      minRedeemPoints: jelantahSettings.minRedeemPoints,
      updatedAt: jelantahSettings.updatedAt,
      updatedByEmail: jelantahSettings.updatedByEmail,
    });

  if (!updated) {
    return {
      success: false,
      message: "Gagal memperbarui tarif Bank Jelantah.",
      data: null,
    };
  }

  revalidateJelantahPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message: "Tarif poin dan minimal penukaran berhasil diperbarui.",
    data: {
      pointsPerLiter: updated.pointsPerLiter,
      minRedeemPoints: updated.minRedeemPoints,
      updatedAt: updated.updatedAt.toISOString(),
      updatedByEmail: updated.updatedByEmail,
    },
  };
}

/**
 * Creates or updates a reward item in the KDKMP catalog.
 * Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function upsertJelantahRewardAction(
  formData: FormData,
): Promise<ActionResult<JelantahRewardItem>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const id = getFormString(formData, "id");
  const name = getFormString(formData, "name");
  const unit = getFormString(formData, "unit");
  const pointsCost = Number(getFormString(formData, "pointsCost"));
  const stock = Number(getFormString(formData, "stock") || "0");
  const isActive = getFormString(formData, "isActive") !== "false";

  if (!name || name.length > 80 || !unit || unit.length > 30) {
    return {
      success: false,
      message: "Nama barang dan satuan wajib diisi.",
      data: null,
    };
  }

  if (
    !Number.isSafeInteger(pointsCost) ||
    pointsCost <= 0 ||
    !Number.isSafeInteger(stock) ||
    stock < 0
  ) {
    return {
      success: false,
      message: "Harga poin (> 0) dan stok (>= 0) harus bilangan bulat.",
      data: null,
    };
  }

  const koperasiId = access.ctx.koperasi.id;

  if (id) {
    if (!isValidUuid(id)) {
      return { success: false, message: "ID barang tidak valid.", data: null };
    }
    const [updated] = await db
      .update(jelantahRewardItems)
      .set({
        name,
        unit,
        pointsCost,
        stock,
        isActive,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(jelantahRewardItems.id, id),
          eq(jelantahRewardItems.koperasiId, koperasiId),
        ),
      )
      .returning({
        id: jelantahRewardItems.id,
        name: jelantahRewardItems.name,
        unit: jelantahRewardItems.unit,
        pointsCost: jelantahRewardItems.pointsCost,
        stock: jelantahRewardItems.stock,
        isActive: jelantahRewardItems.isActive,
      });

    if (!updated) {
      return { success: false, message: "Barang tidak ditemukan.", data: null };
    }

    revalidateJelantahPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Barang "${updated.name}" berhasil diperbarui.`,
      data: updated,
    };
  }

  const [created] = await db
    .insert(jelantahRewardItems)
    .values({ koperasiId, name, unit, pointsCost, stock, isActive })
    .returning({
      id: jelantahRewardItems.id,
      name: jelantahRewardItems.name,
      unit: jelantahRewardItems.unit,
      pointsCost: jelantahRewardItems.pointsCost,
      stock: jelantahRewardItems.stock,
      isActive: jelantahRewardItems.isActive,
    });

  if (!created) {
    return { success: false, message: "Gagal menambahkan barang.", data: null };
  }

  revalidateJelantahPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message: `Barang "${created.name}" berhasil ditambahkan.`,
    data: created,
  };
}

/**
 * Atomically adjusts stock for a reward item. Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function adjustJelantahRewardStockAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; stock: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const itemId = getFormString(formData, "itemId");
  const delta = Number(getFormString(formData, "delta"));

  if (!isValidUuid(itemId) || !Number.isSafeInteger(delta) || delta === 0) {
    return {
      success: false,
      message: "Data penyesuaian stok tidak valid.",
      data: null,
    };
  }

  const [updated] = await db
    .update(jelantahRewardItems)
    .set({
      stock: sql`${jelantahRewardItems.stock} + ${delta}::integer`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(jelantahRewardItems.id, itemId),
        eq(jelantahRewardItems.koperasiId, access.ctx.koperasi.id),
        sql`${jelantahRewardItems.stock} + ${delta}::integer >= 0`,
      ),
    )
    .returning({
      id: jelantahRewardItems.id,
      stock: jelantahRewardItems.stock,
    });

  if (!updated) {
    return {
      success: false,
      message: "Stok tidak mencukupi atau barang tidak ditemukan.",
      data: null,
    };
  }

  revalidateJelantahPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message: `Stok diperbarui menjadi ${updated.stock}.`,
    data: updated,
  };
}

/**
 * Records a collector sale atomically. Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function recordCollectorSaleAction(
  formData: FormData,
): Promise<ActionResult<{ saleId: string; totalAmount: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const parsedLiters = parseLitersInput(
    getFormString(formData, "liters"),
    MAX_COLLECTOR_SALE_LITERS,
  );
  if (!parsedLiters.ok) {
    return { success: false, message: parsedLiters.message, data: null };
  }

  const pricePerLiter = Number(getFormString(formData, "pricePerLiter"));
  const buyerName = getFormString(formData, "buyerName").slice(0, 100);
  const note = getFormString(formData, "note").slice(0, 200);

  try {
    const result = await db.transaction((tx) =>
      recordCollectorSaleTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        liters: parsedLiters.value,
        pricePerLiter,
        buyerName,
        note,
        operatorUserId: access.ctx.user.userId,
        operatorEmail: access.ctx.user.email,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateJelantahPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Penjualan ${parsedLiters.value.toLocaleString("id-ID")} L tercatat (total Rp ${result.totalAmount.toLocaleString("id-ID")}). Sisa tangki: ${result.remainingWarehouseLiters.toLocaleString("id-ID")} L.`,
      data: { saleId: result.saleId, totalAmount: result.totalAmount },
    };
  } catch {
    return {
      success: false,
      message: "Gagal mencatat penjualan ke pengepul.",
      data: null,
    };
  }
}

/**
 * Soft-voids a collector sale. Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function voidCollectorSaleAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "bank_jelantah",
  });
  if (!access.ok) return failFromGuard(access.response);

  const saleId = getFormString(formData, "saleId");
  if (!isValidUuid(saleId)) {
    return { success: false, message: "ID penjualan tidak valid.", data: null };
  }

  const [updated] = await db
    .update(jelantahCollectorSales)
    .set({
      voidedAt: sql`now()`,
      voidedByEmail: access.ctx.user.email,
    })
    .where(
      and(
        eq(jelantahCollectorSales.id, saleId),
        eq(jelantahCollectorSales.koperasiId, access.ctx.koperasi.id),
        isNull(jelantahCollectorSales.voidedAt),
      ),
    )
    .returning({ id: jelantahCollectorSales.id });

  if (!updated) {
    return {
      success: false,
      message: "Data penjualan tidak ditemukan atau sudah dibatalkan.",
      data: null,
    };
  }

  revalidateJelantahPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message: "Catatan penjualan pengepul dibatalkan. Stok tangki telah dipulihkan.",
    data: { id: updated.id },
  };
}
