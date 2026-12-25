import { and, asc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import {
  buildMonthRangeBoundsIso,
  buildRollingSevenDayBoundsIso,
  computeCooldownNextAvailableLabel,
  evaluateMapAndKkGate,
  resolveEffectiveQuota,
  resolveMonthlyQuota,
} from "../features/subsidy/helpers.ts";
import type { KoperasiTimezone } from "../lib/auth/modules.ts";
import { db } from "./index.ts";
import type { DbTransaction } from "./operations.ts";
import {
  beneficiaries,
  commodities,
  type MapSyncStatus,
  type QuotaPeriod,
  stockBatches,
  subsidyTransactions,
} from "./schema.ts";

export type DefaultCommoditySeed = {
  code: string;
  name: string;
  unit: string;
  defaultPrice: number;
  rtMaxQuota: number;
  umkmMaxQuota: number;
  rtMonthlyQuota: number | null;
  umkmMonthlyQuota: number | null;
  quotaPeriod: QuotaPeriod;
  requireOfficialKk: boolean;
  enableMapCompanion: boolean;
};

export const DEFAULT_KOPERASI_COMMODITIES: readonly DefaultCommoditySeed[] = [
  {
    code: "LPG_3KG",
    name: "Gas LPG 3 Kg",
    unit: "Tabung",
    defaultPrice: 18500,
    rtMaxQuota: 1,
    umkmMaxQuota: 3,
    rtMonthlyQuota: 4,
    umkmMonthlyQuota: 16,
    quotaPeriod: "rolling_7d",
    requireOfficialKk: true,
    enableMapCompanion: true,
  },
  {
    code: "BERAS_SPHP",
    name: "Beras SPHP 5 Kg",
    unit: "Sak 5 Kg",
    defaultPrice: 62500,
    rtMaxQuota: 2,
    umkmMaxQuota: 4,
    rtMonthlyQuota: null,
    umkmMonthlyQuota: null,
    quotaPeriod: "rolling_7d",
    requireOfficialKk: false,
    enableMapCompanion: false,
  },
  {
    code: "MINYAK_GORENG",
    name: "Minyak Goreng 1 L",
    unit: "Liter",
    defaultPrice: 15700,
    rtMaxQuota: 2,
    umkmMaxQuota: 4,
    rtMonthlyQuota: null,
    umkmMonthlyQuota: null,
    quotaPeriod: "rolling_7d",
    requireOfficialKk: false,
    enableMapCompanion: false,
  },
  {
    code: "PUPUK_SUBSIDI",
    name: "Pupuk Bersubsidi",
    unit: "Sak 50 Kg",
    defaultPrice: 112500,
    rtMaxQuota: 2,
    umkmMaxQuota: 5,
    rtMonthlyQuota: null,
    umkmMonthlyQuota: null,
    quotaPeriod: "rolling_7d",
    requireOfficialKk: false,
    enableMapCompanion: false,
  },
] as const;

function isValidOfficialNoKk(noKk: string | null | undefined): boolean {
  if (!noKk) return false;
  const trimmed = noKk.trim();
  if (!trimmed || trimmed.startsWith("00000") || trimmed.toUpperCase().startsWith("TEMP-")) {
    return false;
  }
  return /^\d{16}$/.test(trimmed);
}

/**
 * Ensures a KDKMP has default commodity rows if it currently has none.
 */
export async function ensureDefaultCommoditiesForKoperasi(
  koperasiId: string,
): Promise<void> {
  const existing = await db
    .select({ id: commodities.id })
    .from(commodities)
    .where(eq(commodities.koperasiId, koperasiId))
    .limit(1);

  if (existing.length > 0) {
    return;
  }

  await db
    .insert(commodities)
    .values(
      DEFAULT_KOPERASI_COMMODITIES.map((item) => ({
        koperasiId,
        code: item.code,
        name: item.name,
        unit: item.unit,
        defaultPrice: item.defaultPrice,
        rtMaxQuota: item.rtMaxQuota,
        umkmMaxQuota: item.umkmMaxQuota,
        rtMonthlyQuota: item.rtMonthlyQuota,
        umkmMonthlyQuota: item.umkmMonthlyQuota,
        quotaPeriod: item.quotaPeriod,
        requireOfficialKk: item.requireOfficialKk,
        enableMapCompanion: item.enableMapCompanion,
        isActive: true,
      })),
    )
    .onConflictDoNothing({
      target: [commodities.koperasiId, commodities.code],
    });
}

/**
 * Atomically locks batch & citizen rows (`FOR UPDATE`), validates quota rules
 * (`per_ktp`, `per_kk` family-shared, or KTP-only 1x talangan), decrements stock,
 * auto-closes depleted batches, and records the subsidy transaction.
 */
export async function processSubsidyTransactionTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    batchId: string;
    beneficiaryId: string;
    quantity: number;
    operatorUserId: string;
    operatorEmail: string;
    koperasiTimezone?: KoperasiTimezone;
    mapAction?: "SYNCED" | "PENDING";
    mapConfirmed?: boolean;
  },
): Promise<
  | {
      ok: true;
      transactionId: string;
      remainingStock: number;
      batchClosed: boolean;
      totalPrice: number;
      unit: string;
      commodityName: string;
      mapSyncStatus: MapSyncStatus;
      beneficiaryMarkedMap: boolean;
    }
  | { ok: false; message: string }
> {
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity <= 0 ||
    input.quantity > 1000
  ) {
    return {
      ok: false,
      message: "Jumlah penyerahan harus berupa bilangan bulat antara 1 sampai 1.000.",
    };
  }

  // Lock 1: stock_batches FOR UPDATE (scoped to koperasiId)
  const [batch] = await tx
    .select({
      id: stockBatches.id,
      commodityId: stockBatches.commodityId,
      batchName: stockBatches.batchName,
      remainingStock: stockBatches.remainingStock,
      price: stockBatches.price,
      status: stockBatches.status,
      quotaMode: stockBatches.quotaMode,
    })
    .from(stockBatches)
    .where(
      and(
        eq(stockBatches.id, input.batchId),
        eq(stockBatches.koperasiId, input.koperasiId),
      ),
    )
    .for("update");

  if (!batch) {
    return {
      ok: false,
      message: "Batch stok tidak ditemukan untuk KDKMP ini.",
    };
  }

  if (batch.status !== "OPEN") {
    return {
      ok: false,
      message: `Batch "${batch.batchName}" sudah ditutup dan tidak menerima transaksi baru.`,
    };
  }

  if (batch.remainingStock < input.quantity) {
    return {
      ok: false,
      message: `Stok tidak mencukupi. Sisa stok batch "${batch.batchName}": ${batch.remainingStock}.`,
    };
  }

  const [commodity] = await tx
    .select({
      name: commodities.name,
      unit: commodities.unit,
      rtMaxQuota: commodities.rtMaxQuota,
      umkmMaxQuota: commodities.umkmMaxQuota,
      rtMonthlyQuota: commodities.rtMonthlyQuota,
      umkmMonthlyQuota: commodities.umkmMonthlyQuota,
      quotaPeriod: commodities.quotaPeriod,
      requireOfficialKk: commodities.requireOfficialKk,
      enableMapCompanion: commodities.enableMapCompanion,
    })
    .from(commodities)
    .where(
      and(
        eq(commodities.id, batch.commodityId),
        eq(commodities.koperasiId, input.koperasiId),
      ),
    )
    .limit(1);

  if (!commodity) {
    return {
      ok: false,
      message: "Data komoditas batch tidak ditemukan.",
    };
  }

  // Lock 2: target beneficiary FOR UPDATE
  const [beneficiary] = await tx
    .select({
      id: beneficiaries.id,
      nik: beneficiaries.nik,
      noKk: beneficiaries.noKk,
      fullName: beneficiaries.fullName,
      category: beneficiaries.category,
      weeklyQuota: beneficiaries.weeklyQuota,
      isRegisteredMap: beneficiaries.isRegisteredMap,
      isActive: beneficiaries.isActive,
    })
    .from(beneficiaries)
    .where(
      and(
        eq(beneficiaries.id, input.beneficiaryId),
        eq(beneficiaries.koperasiId, input.koperasiId),
      ),
    )
    .for("update");

  if (!beneficiary) {
    return {
      ok: false,
      message: "Data warga penerima tidak ditemukan.",
    };
  }

  if (!beneficiary.isActive) {
    return {
      ok: false,
      message: "Akun warga sedang nonaktif dan tidak dapat menerima penyaluran.",
    };
  }

  const hasValidKk = isValidOfficialNoKk(beneficiary.noKk);
  const gate = evaluateMapAndKkGate({
    requireOfficialKk: commodity.requireOfficialKk,
    hasValidKk,
    enableMapCompanion: commodity.enableMapCompanion,
    isRegisteredMap: beneficiary.isRegisteredMap,
    mapAction: input.mapAction,
    mapConfirmed: input.mapConfirmed,
  });

  if (!gate.ok) {
    return gate;
  }

  const maxQuotaRaw =
    beneficiary.category === "UMKM"
      ? commodity.umkmMaxQuota
      : commodity.rtMaxQuota;
  const maxQuota = Math.max(
    1,
    maxQuotaRaw > 0 ? maxQuotaRaw : beneficiary.weeklyQuota || 1,
  );
  const maxMonthlyQuota = resolveMonthlyQuota(beneficiary.category, {
    rtMonthlyQuota: commodity.rtMonthlyQuota,
    umkmMonthlyQuota: commodity.umkmMonthlyQuota,
  });
  const tz = input.koperasiTimezone ?? "Asia/Makassar";
  const monthBounds =
    maxMonthlyQuota !== null ? buildMonthRangeBoundsIso(tz) : null;
  const rollingBounds =
    commodity.quotaPeriod === "rolling_7d"
      ? buildRollingSevenDayBoundsIso(tz)
      : null;

  if (batch.quotaMode === "per_ktp") {
    let usedInBatch = 0;
    let earliestTxAt: Date | string | null = null;

    if (commodity.quotaPeriod === "rolling_7d" && rollingBounds) {
      const [usageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          earliest: sql<string | null>`MIN(${subsidyTransactions.createdAt})`,
        })
        .from(subsidyTransactions)
        .innerJoin(
          stockBatches,
          and(
            eq(stockBatches.id, subsidyTransactions.batchId),
            eq(stockBatches.koperasiId, input.koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(stockBatches.commodityId, batch.commodityId),
            eq(subsidyTransactions.beneficiaryId, beneficiary.id),
            gte(
              subsidyTransactions.createdAt,
              new Date(rollingBounds.windowStartIso),
            ),
            lt(
              subsidyTransactions.createdAt,
              new Date(rollingBounds.windowEndIso),
            ),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      usedInBatch = Number(usageRow?.used ?? 0);
      earliestTxAt = usageRow?.earliest ?? null;
    } else {
      const [usageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
        })
        .from(subsidyTransactions)
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(subsidyTransactions.batchId, batch.id),
            eq(subsidyTransactions.beneficiaryId, beneficiary.id),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      usedInBatch = Number(usageRow?.used ?? 0);
    }

    let usedInMonth = 0;

    if (maxMonthlyQuota !== null && monthBounds) {
      const [monthUsageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
        })
        .from(subsidyTransactions)
        .innerJoin(
          stockBatches,
          and(
            eq(stockBatches.id, subsidyTransactions.batchId),
            eq(stockBatches.koperasiId, input.koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(stockBatches.commodityId, batch.commodityId),
            eq(subsidyTransactions.beneficiaryId, beneficiary.id),
            gte(
              subsidyTransactions.createdAt,
              new Date(monthBounds.monthStartIso),
            ),
            lt(
              subsidyTransactions.createdAt,
              new Date(monthBounds.monthEndIso),
            ),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      usedInMonth = Number(monthUsageRow?.used ?? 0);
    }

    const effective = resolveEffectiveQuota({
      maxBatchQuota: maxQuota,
      usedInBatch,
      maxMonthlyQuota,
      usedInMonth,
    });

    if (input.quantity > effective.effectiveRemaining) {
      if (effective.limitedBy === "month" && maxMonthlyQuota !== null && monthBounds) {
        return {
          ok: false,
          message: `Kuota bulanan KTP tidak mencukupi. ${beneficiary.fullName} sudah mengambil ${usedInMonth}/${maxMonthlyQuota} ${commodity.unit} pada bulan ${monthBounds.monthLabel} (sisa bulan ${effective.remainingMonth} ${commodity.unit}, sisa periode ${effective.remainingBatch} ${commodity.unit}).`,
        };
      }
      if (commodity.quotaPeriod === "rolling_7d") {
        const nextLabel = computeCooldownNextAvailableLabel(earliestTxAt, tz);
        const monthNote =
          maxMonthlyQuota !== null
            ? ` (sisa bulan ${effective.remainingMonth} ${commodity.unit})`
            : "";
        return {
          ok: false,
          message: `Kuota 7 hari KTP habis (${usedInBatch}/${maxQuota} ${commodity.unit})${monthNote}.${nextLabel ? ` Bisa ambil lagi mulai ${nextLabel}.` : ""}`,
        };
      }
      if (maxMonthlyQuota !== null && monthBounds) {
        return {
          ok: false,
          message: `Kuota KTP tidak mencukupi. ${beneficiary.fullName} sudah mengambil ${usedInBatch}/${maxQuota} ${commodity.unit} pada batch ini (sisa batch ${effective.remainingBatch} ${commodity.unit}, sisa bulan ${effective.remainingMonth} ${commodity.unit}).`,
        };
      }
      return {
        ok: false,
        message: `Kuota KTP tidak mencukupi. ${beneficiary.fullName} sudah mengambil ${usedInBatch}/${maxQuota} ${commodity.unit} (sisa ${effective.remainingBatch} ${commodity.unit}).`,
      };
    }
  } else if (!hasValidKk) {
    // KTP-only talangan: max 1x all-time across all batches until official 16-digit KK is recorded.
    const [usageRow] = await tx
      .select({
        used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
      })
      .from(subsidyTransactions)
      .where(
        and(
          eq(subsidyTransactions.koperasiId, input.koperasiId),
          eq(subsidyTransactions.beneficiaryId, beneficiary.id),
          isNull(subsidyTransactions.voidedAt),
        ),
      );

    const allTimeUsed = Number(usageRow?.used ?? 0);
    if (allTimeUsed + input.quantity > 1) {
      return {
        ok: false,
        message:
          "Batas talangan KTP habis. Warga belum memiliki Nomor KK resmi dan maksimal hanya 1x transaksi talangan sebelum wajib melengkapi Kartu Keluarga (KK).",
      };
    }
  } else {
    // per_kk with valid 16-digit KK: lock all family rows ordered by id ASC to prevent deadlocks & double-dipping.
    const familyMembers = await tx
      .select({ id: beneficiaries.id })
      .from(beneficiaries)
      .where(
        and(
          eq(beneficiaries.koperasiId, input.koperasiId),
          eq(beneficiaries.noKk, beneficiary.noKk),
        ),
      )
      .orderBy(asc(beneficiaries.id))
      .for("update");

    const familyIds = familyMembers.map((member) => member.id);
    let familyUsed = 0;
    let earliestTxAt: Date | string | null = null;

    if (commodity.quotaPeriod === "rolling_7d" && rollingBounds) {
      const [usageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          earliest: sql<string | null>`MIN(${subsidyTransactions.createdAt})`,
        })
        .from(subsidyTransactions)
        .innerJoin(
          stockBatches,
          and(
            eq(stockBatches.id, subsidyTransactions.batchId),
            eq(stockBatches.koperasiId, input.koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(stockBatches.commodityId, batch.commodityId),
            inArray(subsidyTransactions.beneficiaryId, familyIds),
            gte(
              subsidyTransactions.createdAt,
              new Date(rollingBounds.windowStartIso),
            ),
            lt(
              subsidyTransactions.createdAt,
              new Date(rollingBounds.windowEndIso),
            ),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      familyUsed = Number(usageRow?.used ?? 0);
      earliestTxAt = usageRow?.earliest ?? null;
    } else {
      const [usageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
        })
        .from(subsidyTransactions)
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(subsidyTransactions.batchId, batch.id),
            inArray(subsidyTransactions.beneficiaryId, familyIds),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      familyUsed = Number(usageRow?.used ?? 0);
    }

    let familyUsedInMonth = 0;

    if (maxMonthlyQuota !== null && monthBounds) {
      const [monthUsageRow] = await tx
        .select({
          used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
        })
        .from(subsidyTransactions)
        .innerJoin(
          stockBatches,
          and(
            eq(stockBatches.id, subsidyTransactions.batchId),
            eq(stockBatches.koperasiId, input.koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, input.koperasiId),
            eq(stockBatches.commodityId, batch.commodityId),
            inArray(subsidyTransactions.beneficiaryId, familyIds),
            gte(
              subsidyTransactions.createdAt,
              new Date(monthBounds.monthStartIso),
            ),
            lt(
              subsidyTransactions.createdAt,
              new Date(monthBounds.monthEndIso),
            ),
            isNull(subsidyTransactions.voidedAt),
          ),
        );
      familyUsedInMonth = Number(monthUsageRow?.used ?? 0);
    }

    const effective = resolveEffectiveQuota({
      maxBatchQuota: maxQuota,
      usedInBatch: familyUsed,
      maxMonthlyQuota,
      usedInMonth: familyUsedInMonth,
    });

    if (input.quantity > effective.effectiveRemaining) {
      if (effective.limitedBy === "month" && maxMonthlyQuota !== null && monthBounds) {
        return {
          ok: false,
          message: `Kuota bulanan KK tidak mencukupi. Keluarga ini sudah mengambil ${familyUsedInMonth}/${maxMonthlyQuota} ${commodity.unit} pada bulan ${monthBounds.monthLabel} (sisa bulan ${effective.remainingMonth} ${commodity.unit}, sisa periode ${effective.remainingBatch} ${commodity.unit}).`,
        };
      }
      if (commodity.quotaPeriod === "rolling_7d") {
        const nextLabel = computeCooldownNextAvailableLabel(earliestTxAt, tz);
        const monthNote =
          maxMonthlyQuota !== null
            ? ` (sisa bulan ${effective.remainingMonth} ${commodity.unit})`
            : "";
        return {
          ok: false,
          message: `Kuota 7 hari KK habis (${familyUsed}/${maxQuota} ${commodity.unit})${monthNote}.${nextLabel ? ` Bisa ambil lagi mulai ${nextLabel}.` : ""}`,
        };
      }
      if (maxMonthlyQuota !== null && monthBounds) {
        return {
          ok: false,
          message: `Kuota KK tidak mencukupi. Keluarga ini sudah mengambil ${familyUsed}/${maxQuota} ${commodity.unit} pada batch ini (sisa batch ${effective.remainingBatch} ${commodity.unit}, sisa bulan ${effective.remainingMonth} ${commodity.unit}).`,
        };
      }
      return {
        ok: false,
        message: `Kuota KK tidak mencukupi. Keluarga ini sudah mengambil ${familyUsed}/${maxQuota} ${commodity.unit} pada batch ini (sisa ${effective.remainingBatch} ${commodity.unit}).`,
      };
    }
  }

  const nextRemainingStock = batch.remainingStock - input.quantity;
  const shouldClose = nextRemainingStock === 0;
  const totalPrice = batch.price * input.quantity;
  const normalizedEmail = input.operatorEmail.trim().toLowerCase();

  await tx
    .update(stockBatches)
    .set({
      remainingStock: nextRemainingStock,
      ...(shouldClose ? { status: "CLOSED" as const, closedAt: sql`now()` } : {}),
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(stockBatches.id, batch.id),
        eq(stockBatches.koperasiId, input.koperasiId),
      ),
    );

  const [createdTx] = await tx
    .insert(subsidyTransactions)
    .values({
      koperasiId: input.koperasiId,
      batchId: batch.id,
      beneficiaryId: beneficiary.id,
      quantity: input.quantity,
      unitPrice: batch.price,
      totalPrice,
      operatorUserId: input.operatorUserId,
      operatorEmail: normalizedEmail,
      mapSyncStatus: gate.mapSyncStatus,
      mapSyncedAt: gate.mapSyncStatus === "SYNCED" ? sql`now()` : null,
      mapSyncedByEmail: gate.mapSyncStatus === "SYNCED" ? normalizedEmail : null,
    })
    .returning({ id: subsidyTransactions.id });

  if (!createdTx) {
    throw new Error("Gagal menyimpan transaksi penyaluran subsidi.");
  }

  if (gate.shouldMarkRegisteredMap) {
    await tx
      .update(beneficiaries)
      .set({
        isRegisteredMap: true,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(beneficiaries.id, beneficiary.id),
          eq(beneficiaries.koperasiId, input.koperasiId),
        ),
      );
  }

  return {
    ok: true,
    transactionId: createdTx.id,
    remainingStock: nextRemainingStock,
    batchClosed: shouldClose,
    totalPrice,
    unit: commodity.unit,
    commodityName: commodity.name,
    mapSyncStatus: gate.mapSyncStatus,
    beneficiaryMarkedMap: gate.shouldMarkRegisteredMap,
  };
}

/**
 * Atomically soft-voids a subsidy transaction, restores batch remaining stock,
 * and reopens the batch if it had auto-closed at 0 and no other OPEN batch exists
 * for the same commodity.
 */
export async function voidSubsidyTransactionTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    transactionId: string;
    actorEmail: string;
    reason: string;
  },
): Promise<
  | {
      ok: true;
      transactionId: string;
      restoredQuantity: number;
      remainingStock: number;
      reopened: boolean;
      batchName: string;
    }
  | { ok: false; message: string }
> {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3 || trimmedReason.length > 300) {
    return {
      ok: false,
      message: "Alasan pembatalan wajib diisi (3 sampai 300 karakter).",
    };
  }

  // Lock 1: transaction row FOR UPDATE
  const [txRow] = await tx
    .select({
      id: subsidyTransactions.id,
      batchId: subsidyTransactions.batchId,
      quantity: subsidyTransactions.quantity,
    })
    .from(subsidyTransactions)
    .where(
      and(
        eq(subsidyTransactions.id, input.transactionId),
        eq(subsidyTransactions.koperasiId, input.koperasiId),
        isNull(subsidyTransactions.voidedAt),
      ),
    )
    .for("update");

  if (!txRow) {
    return {
      ok: false,
      message: "Transaksi tidak ditemukan atau sudah pernah dibatalkan.",
    };
  }

  // Lock 2: batch row FOR UPDATE
  const [batch] = await tx
    .select({
      id: stockBatches.id,
      commodityId: stockBatches.commodityId,
      batchName: stockBatches.batchName,
      initialStock: stockBatches.initialStock,
      remainingStock: stockBatches.remainingStock,
      status: stockBatches.status,
    })
    .from(stockBatches)
    .where(
      and(
        eq(stockBatches.id, txRow.batchId),
        eq(stockBatches.koperasiId, input.koperasiId),
      ),
    )
    .for("update");

  if (!batch) {
    return {
      ok: false,
      message: "Batch stok terkait transaksi tidak ditemukan.",
    };
  }

  await tx
    .update(subsidyTransactions)
    .set({
      voidedAt: sql`now()`,
      voidedByEmail: input.actorEmail.trim().toLowerCase(),
      voidReason: trimmedReason,
    })
    .where(
      and(
        eq(subsidyTransactions.id, txRow.id),
        eq(subsidyTransactions.koperasiId, input.koperasiId),
      ),
    );

  const restoredStock = Math.min(
    batch.initialStock,
    batch.remainingStock + txRow.quantity,
  );
  let reopened = false;

  if (batch.status === "CLOSED" && batch.remainingStock === 0 && restoredStock > 0) {
    const otherOpen = await tx
      .select({ id: stockBatches.id })
      .from(stockBatches)
      .where(
        and(
          eq(stockBatches.koperasiId, input.koperasiId),
          eq(stockBatches.commodityId, batch.commodityId),
          eq(stockBatches.status, "OPEN"),
          ne(stockBatches.id, batch.id),
        ),
      )
      .limit(1);

    if (otherOpen.length === 0) {
      reopened = true;
    }
  }

  await tx
    .update(stockBatches)
    .set({
      remainingStock: restoredStock,
      ...(reopened ? { status: "OPEN" as const, closedAt: null } : {}),
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(stockBatches.id, batch.id),
        eq(stockBatches.koperasiId, input.koperasiId),
      ),
    );

  return {
    ok: true,
    transactionId: txRow.id,
    restoredQuantity: txRow.quantity,
    remainingStock: restoredStock,
    reopened,
    batchName: batch.batchName,
  };
}
