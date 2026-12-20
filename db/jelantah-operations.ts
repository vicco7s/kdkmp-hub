import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "./index.ts";
import type { DbTransaction } from "./operations.ts";
import {
  beneficiaries,
  jelantahCollectorSales,
  jelantahLedger,
  jelantahRewardItems,
  jelantahSettings,
} from "./schema.ts";

/**
 * Ensures a KDKMP has a default `jelantah_settings` row (2.500 poin/L, min tukar 20.000 poin).
 */
export async function ensureJelantahSettingsForKoperasi(
  koperasiId: string,
): Promise<void> {
  await db
    .insert(jelantahSettings)
    .values({
      koperasiId,
      pointsPerLiter: 2500,
      minRedeemPoints: 20000,
    })
    .onConflictDoNothing({ target: jelantahSettings.koperasiId });
}

async function getMemberBalanceTx(
  tx: DbTransaction,
  koperasiId: string,
  beneficiaryId: string,
): Promise<number> {
  const [row] = await tx
    .select({
      balance: sql<number>`COALESCE(SUM(${jelantahLedger.points}), 0)::integer`,
    })
    .from(jelantahLedger)
    .where(
      and(
        eq(jelantahLedger.koperasiId, koperasiId),
        eq(jelantahLedger.beneficiaryId, beneficiaryId),
        isNull(jelantahLedger.voidedAt),
      ),
    );
  return Number(row?.balance ?? 0);
}

/**
 * Atomically records a used-cooking-oil deposit and credits points using a snapshot of current settings.
 */
export async function recordJelantahDepositTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    beneficiaryId: string;
    liters: number;
    operatorUserId: string;
    operatorEmail: string;
  },
): Promise<
  | {
      ok: true;
      entryId: string;
      pointsAdded: number;
      newBalance: number;
      rateSnapshot: number;
    }
  | { ok: false; message: string }
> {
  const roundedLiters = Math.round(input.liters * 100) / 100;
  if (!Number.isFinite(roundedLiters) || roundedLiters <= 0 || roundedLiters > 50) {
    return {
      ok: false,
      message: "Jumlah liter setoran harus antara 0,01 sampai 50 liter.",
    };
  }

  // Lock beneficiary row FOR UPDATE
  const [member] = await tx
    .select({
      id: beneficiaries.id,
      fullName: beneficiaries.fullName,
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

  if (!member) {
    return { ok: false, message: "Data warga tidak ditemukan." };
  }
  if (!member.isActive) {
    return {
      ok: false,
      message: "Akun warga sedang nonaktif dan tidak dapat menyetor jelantah.",
    };
  }

  await tx
    .insert(jelantahSettings)
    .values({
      koperasiId: input.koperasiId,
      pointsPerLiter: 2500,
      minRedeemPoints: 20000,
    })
    .onConflictDoNothing({ target: jelantahSettings.koperasiId });

  const [settings] = await tx
    .select({
      pointsPerLiter: jelantahSettings.pointsPerLiter,
    })
    .from(jelantahSettings)
    .where(eq(jelantahSettings.koperasiId, input.koperasiId))
    .limit(1);

  const rateSnapshot = settings?.pointsPerLiter ?? 2500;
  const pointsAdded = Math.floor(roundedLiters * rateSnapshot);
  if (pointsAdded <= 0) {
    return {
      ok: false,
      message: "Jumlah liter terlalu kecil sehingga menghasilkan 0 poin.",
    };
  }

  const [entry] = await tx
    .insert(jelantahLedger)
    .values({
      koperasiId: input.koperasiId,
      beneficiaryId: member.id,
      entryType: "DEPOSIT",
      liters: roundedLiters.toFixed(2),
      rateSnapshot,
      points: pointsAdded,
      operatorUserId: input.operatorUserId,
      operatorEmail: input.operatorEmail.trim().toLowerCase(),
    })
    .returning({ id: jelantahLedger.id });

  if (!entry) {
    throw new Error("Gagal mencatat setoran jelantah.");
  }

  const newBalance = await getMemberBalanceTx(tx, input.koperasiId, member.id);

  return {
    ok: true,
    entryId: entry.id,
    pointsAdded,
    newBalance,
    rateSnapshot,
  };
}

/**
 * Atomically redeems points for a reward item, enforcing min-redeem threshold, balance, and stock.
 */
export async function redeemJelantahRewardTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    beneficiaryId: string;
    rewardItemId: string;
    quantity: number;
    operatorUserId: string;
    operatorEmail: string;
  },
): Promise<
  | {
      ok: true;
      entryId: string;
      pointsSpent: number;
      newBalance: number;
      remainingStock: number;
      rewardName: string;
    }
  | { ok: false; message: string }
> {
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity <= 0 ||
    input.quantity > 100
  ) {
    return {
      ok: false,
      message: "Jumlah barang tukar harus bilangan bulat antara 1 sampai 100.",
    };
  }

  // Lock 1: beneficiary FOR UPDATE
  const [member] = await tx
    .select({
      id: beneficiaries.id,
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

  if (!member || !member.isActive) {
    return {
      ok: false,
      message: "Data warga tidak ditemukan atau sedang nonaktif.",
    };
  }

  // Lock 2: reward item FOR UPDATE
  const [reward] = await tx
    .select({
      id: jelantahRewardItems.id,
      name: jelantahRewardItems.name,
      pointsCost: jelantahRewardItems.pointsCost,
      stock: jelantahRewardItems.stock,
      isActive: jelantahRewardItems.isActive,
    })
    .from(jelantahRewardItems)
    .where(
      and(
        eq(jelantahRewardItems.id, input.rewardItemId),
        eq(jelantahRewardItems.koperasiId, input.koperasiId),
      ),
    )
    .for("update");

  if (!reward) {
    return { ok: false, message: "Barang hadiah tidak ditemukan." };
  }
  if (!reward.isActive) {
    return { ok: false, message: "Barang hadiah sedang dinonaktifkan." };
  }
  if (reward.stock < input.quantity) {
    return {
      ok: false,
      message:
        reward.stock <= 0
          ? `Stok "${reward.name}" sedang habis.`
          : `Stok "${reward.name}" hanya tersisa ${reward.stock}.`,
    };
  }

  const [settings] = await tx
    .select({ minRedeemPoints: jelantahSettings.minRedeemPoints })
    .from(jelantahSettings)
    .where(eq(jelantahSettings.koperasiId, input.koperasiId))
    .limit(1);

  const minRedeemPoints = settings?.minRedeemPoints ?? 20000;
  const currentBalance = await getMemberBalanceTx(
    tx,
    input.koperasiId,
    member.id,
  );
  const pointsSpent = reward.pointsCost * input.quantity;

  if (currentBalance < minRedeemPoints) {
    return {
      ok: false,
      message: `Saldo belum mencapai batas minimal penukaran (${minRedeemPoints.toLocaleString("id-ID")} poin). Saldo saat ini: ${currentBalance.toLocaleString("id-ID")} poin.`,
    };
  }

  if (currentBalance < pointsSpent) {
    return {
      ok: false,
      message: `Saldo poin tidak mencukupi. Dibutuhkan ${pointsSpent.toLocaleString("id-ID")} poin (saldo: ${currentBalance.toLocaleString("id-ID")} poin).`,
    };
  }

  const remainingStock = reward.stock - input.quantity;
  await tx
    .update(jelantahRewardItems)
    .set({
      stock: remainingStock,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(jelantahRewardItems.id, reward.id),
        eq(jelantahRewardItems.koperasiId, input.koperasiId),
      ),
    );

  const [entry] = await tx
    .insert(jelantahLedger)
    .values({
      koperasiId: input.koperasiId,
      beneficiaryId: member.id,
      entryType: "REDEEM",
      rewardItemId: reward.id,
      rewardQty: input.quantity,
      points: -pointsSpent,
      operatorUserId: input.operatorUserId,
      operatorEmail: input.operatorEmail.trim().toLowerCase(),
    })
    .returning({ id: jelantahLedger.id });

  if (!entry) {
    throw new Error("Gagal mencatat penukaran hadiah.");
  }

  return {
    ok: true,
    entryId: entry.id,
    pointsSpent,
    newBalance: currentBalance - pointsSpent,
    remainingStock,
    rewardName: reward.name,
  };
}

/**
 * Atomically soft-voids a ledger entry. Prevents voiding a DEPOSIT if doing so
 * would make the citizen's balance negative, and restores reward stock on REDEEM voids.
 */
export async function voidJelantahEntryTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    entryId: string;
    actorEmail: string;
    reason: string;
  },
): Promise<
  | { ok: true; entryId: string; newBalance: number }
  | { ok: false; message: string }
> {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3 || trimmedReason.length > 300) {
    return {
      ok: false,
      message: "Alasan pembatalan wajib diisi (3 sampai 300 karakter).",
    };
  }

  // Lock 1: ledger row FOR UPDATE
  const [entry] = await tx
    .select({
      id: jelantahLedger.id,
      beneficiaryId: jelantahLedger.beneficiaryId,
      entryType: jelantahLedger.entryType,
      points: jelantahLedger.points,
      rewardItemId: jelantahLedger.rewardItemId,
      rewardQty: jelantahLedger.rewardQty,
    })
    .from(jelantahLedger)
    .where(
      and(
        eq(jelantahLedger.id, input.entryId),
        eq(jelantahLedger.koperasiId, input.koperasiId),
        isNull(jelantahLedger.voidedAt),
      ),
    )
    .for("update");

  if (!entry) {
    return {
      ok: false,
      message: "Transaksi jelantah tidak ditemukan atau sudah dibatalkan.",
    };
  }

  // Lock 2: beneficiary FOR UPDATE
  await tx
    .select({ id: beneficiaries.id })
    .from(beneficiaries)
    .where(
      and(
        eq(beneficiaries.id, entry.beneficiaryId),
        eq(beneficiaries.koperasiId, input.koperasiId),
      ),
    )
    .for("update");

  const currentBalance = await getMemberBalanceTx(
    tx,
    input.koperasiId,
    entry.beneficiaryId,
  );

  if (entry.entryType === "DEPOSIT" && currentBalance - entry.points < 0) {
    return {
      ok: false,
      message:
        "Tidak dapat membatalkan setoran ini karena sebagian poin sudah ditukar.",
    };
  }

  if (entry.entryType === "REDEEM" && entry.rewardItemId && entry.rewardQty) {
    await tx
      .select({ id: jelantahRewardItems.id })
      .from(jelantahRewardItems)
      .where(
        and(
          eq(jelantahRewardItems.id, entry.rewardItemId),
          eq(jelantahRewardItems.koperasiId, input.koperasiId),
        ),
      )
      .for("update");

    await tx
      .update(jelantahRewardItems)
      .set({
        stock: sql`${jelantahRewardItems.stock} + ${entry.rewardQty}::integer`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(jelantahRewardItems.id, entry.rewardItemId),
          eq(jelantahRewardItems.koperasiId, input.koperasiId),
        ),
      );
  }

  await tx
    .update(jelantahLedger)
    .set({
      voidedAt: sql`now()`,
      voidedByEmail: input.actorEmail.trim().toLowerCase(),
      voidReason: trimmedReason,
    })
    .where(
      and(
        eq(jelantahLedger.id, entry.id),
        eq(jelantahLedger.koperasiId, input.koperasiId),
      ),
    );

  const newBalance = await getMemberBalanceTx(
    tx,
    input.koperasiId,
    entry.beneficiaryId,
  );

  return { ok: true, entryId: entry.id, newBalance };
}

/**
 * Atomically records a bulk sale of collected oil from the KDKMP tank to a collector,
 * locking `jelantah_settings` FOR UPDATE to serialize concurrent sales.
 */
export async function recordCollectorSaleTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    liters: number;
    pricePerLiter: number;
    buyerName: string;
    note: string;
    operatorUserId: string;
    operatorEmail: string;
  },
): Promise<
  | {
      ok: true;
      saleId: string;
      totalAmount: number;
      remainingWarehouseLiters: number;
    }
  | { ok: false; message: string }
> {
  const roundedLiters = Math.round(input.liters * 100) / 100;
  if (
    !Number.isFinite(roundedLiters) ||
    roundedLiters <= 0 ||
    roundedLiters > 10_000
  ) {
    return {
      ok: false,
      message: "Jumlah liter penjualan tidak valid (0,01 – 10.000 L).",
    };
  }

  if (!Number.isSafeInteger(input.pricePerLiter) || input.pricePerLiter < 0) {
    return {
      ok: false,
      message: "Harga beli per liter tidak valid.",
    };
  }

  // Ensure and lock settings row to serialize concurrent collector sales for this KDKMP.
  await tx
    .insert(jelantahSettings)
    .values({
      koperasiId: input.koperasiId,
      pointsPerLiter: 2500,
      minRedeemPoints: 20000,
    })
    .onConflictDoNothing({ target: jelantahSettings.koperasiId });

  await tx
    .select({ koperasiId: jelantahSettings.koperasiId })
    .from(jelantahSettings)
    .where(eq(jelantahSettings.koperasiId, input.koperasiId))
    .for("update");

  const [[depositedRow], [soldRow]] = await Promise.all([
    tx
      .select({
        total: sql<string>`COALESCE(SUM(${jelantahLedger.liters}), 0)::text`,
      })
      .from(jelantahLedger)
      .where(
        and(
          eq(jelantahLedger.koperasiId, input.koperasiId),
          eq(jelantahLedger.entryType, "DEPOSIT"),
          isNull(jelantahLedger.voidedAt),
        ),
      ),
    tx
      .select({
        total: sql<string>`COALESCE(SUM(${jelantahCollectorSales.liters}), 0)::text`,
      })
      .from(jelantahCollectorSales)
      .where(
        and(
          eq(jelantahCollectorSales.koperasiId, input.koperasiId),
          isNull(jelantahCollectorSales.voidedAt),
        ),
      ),
  ]);

  const deposited = Number(depositedRow?.total ?? 0);
  const sold = Number(soldRow?.total ?? 0);
  const availableLiters = Math.max(
    0,
    Math.round((deposited - sold) * 100) / 100,
  );

  if (roundedLiters > availableLiters) {
    return {
      ok: false,
      message: `Stok jelantah di gudang tidak mencukupi. Tersedia: ${availableLiters.toLocaleString("id-ID")} L.`,
    };
  }

  const totalAmount = Math.round(roundedLiters * input.pricePerLiter);
  const [sale] = await tx
    .insert(jelantahCollectorSales)
    .values({
      koperasiId: input.koperasiId,
      liters: roundedLiters.toFixed(2),
      pricePerLiter: input.pricePerLiter,
      totalAmount,
      buyerName: input.buyerName.trim() || null,
      note: input.note.trim() || null,
      operatorUserId: input.operatorUserId,
      operatorEmail: input.operatorEmail.trim().toLowerCase(),
    })
    .returning({ id: jelantahCollectorSales.id });

  if (!sale) {
    throw new Error("Gagal mencatat penjualan ke pengepul.");
  }

  return {
    ok: true,
    saleId: sale.id,
    totalAmount,
    remainingWarehouseLiters: Math.max(
      0,
      Math.round((availableLiters - roundedLiters) * 100) / 100,
    ),
  };
}
