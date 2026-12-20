import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureJelantahSettingsForKoperasi } from "@/db/jelantah-operations";
import {
  beneficiaries,
  jelantahCollectorSales,
  jelantahLedger,
  jelantahRewardItems,
  jelantahSettings,
} from "@/db/schema";
import type {
  JelantahCollectorSale,
  JelantahLedgerEntry,
  JelantahRewardItem,
  JelantahWorkspaceInitialData,
} from "./types";

/**
 * Loads initial workspace data for `/k/[slug]/jelantah`, ensuring a default settings row exists.
 */
export async function loadJelantahWorkspaceData(
  koperasiId: string,
): Promise<JelantahWorkspaceInitialData> {
  await ensureJelantahSettingsForKoperasi(koperasiId);

  const [
    settingsRows,
    rewardRows,
    ledgerRows,
    saleRows,
    depositedRow,
    soldRow,
    circulatingRow,
  ] = await Promise.all([
    db
      .select({
        pointsPerLiter: jelantahSettings.pointsPerLiter,
        minRedeemPoints: jelantahSettings.minRedeemPoints,
        updatedAt: jelantahSettings.updatedAt,
        updatedByEmail: jelantahSettings.updatedByEmail,
      })
      .from(jelantahSettings)
      .where(eq(jelantahSettings.koperasiId, koperasiId))
      .limit(1),
    db
      .select({
        id: jelantahRewardItems.id,
        name: jelantahRewardItems.name,
        unit: jelantahRewardItems.unit,
        pointsCost: jelantahRewardItems.pointsCost,
        stock: jelantahRewardItems.stock,
        isActive: jelantahRewardItems.isActive,
      })
      .from(jelantahRewardItems)
      .where(eq(jelantahRewardItems.koperasiId, koperasiId))
      .orderBy(desc(jelantahRewardItems.isActive), asc(jelantahRewardItems.name)),
    db
      .select({
        id: jelantahLedger.id,
        beneficiaryId: jelantahLedger.beneficiaryId,
        fullName: beneficiaries.fullName,
        nik: beneficiaries.nik,
        entryType: jelantahLedger.entryType,
        liters: jelantahLedger.liters,
        rateSnapshot: jelantahLedger.rateSnapshot,
        rewardItemName: jelantahRewardItems.name,
        rewardQty: jelantahLedger.rewardQty,
        points: jelantahLedger.points,
        operatorEmail: jelantahLedger.operatorEmail,
        createdAt: jelantahLedger.createdAt,
        voidedAt: jelantahLedger.voidedAt,
        voidedByEmail: jelantahLedger.voidedByEmail,
        voidReason: jelantahLedger.voidReason,
      })
      .from(jelantahLedger)
      .innerJoin(
        beneficiaries,
        and(
          eq(jelantahLedger.beneficiaryId, beneficiaries.id),
          eq(beneficiaries.koperasiId, koperasiId),
        ),
      )
      .leftJoin(
        jelantahRewardItems,
        and(
          eq(jelantahLedger.rewardItemId, jelantahRewardItems.id),
          eq(jelantahRewardItems.koperasiId, koperasiId),
        ),
      )
      .where(eq(jelantahLedger.koperasiId, koperasiId))
      .orderBy(desc(jelantahLedger.createdAt))
      .limit(50),
    db
      .select({
        id: jelantahCollectorSales.id,
        liters: jelantahCollectorSales.liters,
        pricePerLiter: jelantahCollectorSales.pricePerLiter,
        totalAmount: jelantahCollectorSales.totalAmount,
        buyerName: jelantahCollectorSales.buyerName,
        note: jelantahCollectorSales.note,
        operatorEmail: jelantahCollectorSales.operatorEmail,
        createdAt: jelantahCollectorSales.createdAt,
        voidedAt: jelantahCollectorSales.voidedAt,
        voidedByEmail: jelantahCollectorSales.voidedByEmail,
      })
      .from(jelantahCollectorSales)
      .where(eq(jelantahCollectorSales.koperasiId, koperasiId))
      .orderBy(desc(jelantahCollectorSales.createdAt))
      .limit(50),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${jelantahLedger.liters}), 0)::text`,
      })
      .from(jelantahLedger)
      .where(
        and(
          eq(jelantahLedger.koperasiId, koperasiId),
          eq(jelantahLedger.entryType, "DEPOSIT"),
          isNull(jelantahLedger.voidedAt),
        ),
      ),
    db
      .select({
        totalLiters: sql<string>`COALESCE(SUM(${jelantahCollectorSales.liters}), 0)::text`,
        totalRevenue: sql<number>`COALESCE(SUM(${jelantahCollectorSales.totalAmount}), 0)::integer`,
      })
      .from(jelantahCollectorSales)
      .where(
        and(
          eq(jelantahCollectorSales.koperasiId, koperasiId),
          isNull(jelantahCollectorSales.voidedAt),
        ),
      ),
    db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${jelantahLedger.points}), 0)::integer`,
      })
      .from(jelantahLedger)
      .where(
        and(
          eq(jelantahLedger.koperasiId, koperasiId),
          isNull(jelantahLedger.voidedAt),
        ),
      ),
  ]);

  const settings = settingsRows[0] ?? {
    pointsPerLiter: 2500,
    minRedeemPoints: 20000,
    updatedAt: new Date(),
    updatedByEmail: null,
  };

  const totalDepositedLiters = Number(depositedRow[0]?.total ?? 0);
  const totalSoldLiters = Number(soldRow[0]?.totalLiters ?? 0);
  const warehouseLiters = Math.max(
    0,
    Math.round((totalDepositedLiters - totalSoldLiters) * 100) / 100,
  );
  const collectorRevenue = Number(soldRow[0]?.totalRevenue ?? 0);
  const circulatingPoints = Math.max(
    0,
    Number(circulatingRow[0]?.totalPoints ?? 0),
  );

  const rewards: JelantahRewardItem[] = rewardRows;
  const recentEntries: JelantahLedgerEntry[] = ledgerRows.map((row) => ({
    id: row.id,
    beneficiaryId: row.beneficiaryId,
    fullName: row.fullName,
    nikLastFour: row.nik.slice(-4),
    entryType: row.entryType,
    liters: row.liters !== null ? Number(row.liters) : null,
    rateSnapshot: row.rateSnapshot,
    rewardItemName: row.rewardItemName,
    rewardQty: row.rewardQty,
    points: row.points,
    operatorEmail: row.operatorEmail,
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidedByEmail: row.voidedByEmail,
    voidReason: row.voidReason,
  }));

  const collectorSales: JelantahCollectorSale[] = saleRows.map((row) => ({
    id: row.id,
    liters: Number(row.liters),
    pricePerLiter: row.pricePerLiter,
    totalAmount: row.totalAmount,
    buyerName: row.buyerName,
    note: row.note,
    operatorEmail: row.operatorEmail,
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidedByEmail: row.voidedByEmail,
  }));

  return {
    settings: {
      pointsPerLiter: settings.pointsPerLiter,
      minRedeemPoints: settings.minRedeemPoints,
      updatedAt: settings.updatedAt.toISOString(),
      updatedByEmail: settings.updatedByEmail,
    },
    rewards,
    summary: {
      warehouseLiters,
      circulatingPoints,
      collectorRevenue,
      totalDepositedLiters,
      totalSoldLiters,
    },
    recentEntries,
    collectorSales,
  };
}
