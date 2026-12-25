import { and, asc, desc, eq, gte, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  beneficiaries,
  commodities,
  koperasis,
  stockBatches,
  subsidyTransactions,
} from "@/db/schema";
import { ensureDefaultCommoditiesForKoperasi } from "@/db/subsidy-operations";
import {
  type KoperasiTimezone,
  isModuleEnabled,
  parseEnabledModules,
} from "@/lib/auth/modules";
import {
  buildSevenDaySlots,
  isValidNoKk,
  toTimezoneDateKey,
} from "./helpers";
import type {
  ActiveBatchItem,
  BatchSummaryOption,
  CommodityItem,
  PendingMapTransactionItem,
  PublicBatchCard,
  SubsidyTransactionItem,
  SubsidyTrendDay,
  SubsidyWorkspaceInitialData,
} from "./types";

/**
 * Loads initial workspace data for `/k/[slug]/subsidi`, auto-seeding default
 * commodities for KDKMPs that have none yet.
 */
export async function loadSubsidyWorkspaceData(
  koperasiId: string,
  timezone: KoperasiTimezone,
): Promise<SubsidyWorkspaceInitialData> {
  await ensureDefaultCommoditiesForKoperasi(koperasiId);

  const { todayKey, sevenDaysStartIso, todayEndIso, slots } = buildSevenDaySlots(
    timezone,
    new Date(),
  );

  const [
    commodityRows,
    batchRows,
    activeBeneficiaryRows,
    recentTxRows,
    pendingMapRows,
  ] = await Promise.all([
      db
        .select({
          id: commodities.id,
          code: commodities.code,
          name: commodities.name,
          unit: commodities.unit,
          defaultPrice: commodities.defaultPrice,
          rtMaxQuota: commodities.rtMaxQuota,
          umkmMaxQuota: commodities.umkmMaxQuota,
          rtMonthlyQuota: commodities.rtMonthlyQuota,
          umkmMonthlyQuota: commodities.umkmMonthlyQuota,
          quotaPeriod: commodities.quotaPeriod,
          requireOfficialKk: commodities.requireOfficialKk,
          enableMapCompanion: commodities.enableMapCompanion,
          isActive: commodities.isActive,
        })
        .from(commodities)
        .where(eq(commodities.koperasiId, koperasiId))
        .orderBy(desc(commodities.isActive), asc(commodities.name)),
      db
        .select({
          id: stockBatches.id,
          commodityId: stockBatches.commodityId,
          batchName: stockBatches.batchName,
          initialStock: stockBatches.initialStock,
          remainingStock: stockBatches.remainingStock,
          price: stockBatches.price,
          status: stockBatches.status,
          quotaMode: stockBatches.quotaMode,
          openedByEmail: stockBatches.openedByEmail,
          createdAt: stockBatches.createdAt,
          commodityCode: commodities.code,
          commodityName: commodities.name,
          unit: commodities.unit,
          rtMaxQuota: commodities.rtMaxQuota,
          umkmMaxQuota: commodities.umkmMaxQuota,
          rtMonthlyQuota: commodities.rtMonthlyQuota,
          umkmMonthlyQuota: commodities.umkmMonthlyQuota,
          quotaPeriod: commodities.quotaPeriod,
          requireOfficialKk: commodities.requireOfficialKk,
          enableMapCompanion: commodities.enableMapCompanion,
        })
        .from(stockBatches)
        .innerJoin(
          commodities,
          and(
            eq(stockBatches.commodityId, commodities.id),
            eq(commodities.koperasiId, koperasiId),
          ),
        )
        .where(eq(stockBatches.koperasiId, koperasiId))
        .orderBy(desc(stockBatches.createdAt))
        .limit(100),
      db
        .select({
          id: beneficiaries.id,
          noKk: beneficiaries.noKk,
        })
        .from(beneficiaries)
        .where(
          and(
            eq(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.isActive, true),
          ),
        ),
      db
        .select({
          id: subsidyTransactions.id,
          batchId: subsidyTransactions.batchId,
          batchName: stockBatches.batchName,
          commodityName: commodities.name,
          commodityCode: commodities.code,
          unit: commodities.unit,
          beneficiaryId: subsidyTransactions.beneficiaryId,
          fullName: beneficiaries.fullName,
          nik: beneficiaries.nik,
          noKk: beneficiaries.noKk,
          rtRw: beneficiaries.rtRw,
          category: beneficiaries.category,
          quantity: subsidyTransactions.quantity,
          unitPrice: subsidyTransactions.unitPrice,
          totalPrice: subsidyTransactions.totalPrice,
          operatorEmail: subsidyTransactions.operatorEmail,
          mapSyncStatus: subsidyTransactions.mapSyncStatus,
          mapSyncedAt: subsidyTransactions.mapSyncedAt,
          mapSyncedByEmail: subsidyTransactions.mapSyncedByEmail,
          voidedAt: subsidyTransactions.voidedAt,
          voidedByEmail: subsidyTransactions.voidedByEmail,
          voidReason: subsidyTransactions.voidReason,
          createdAt: subsidyTransactions.createdAt,
        })
        .from(subsidyTransactions)
        .innerJoin(
          beneficiaries,
          and(
            eq(subsidyTransactions.beneficiaryId, beneficiaries.id),
            eq(beneficiaries.koperasiId, koperasiId),
          ),
        )
        .innerJoin(
          stockBatches,
          and(
            eq(subsidyTransactions.batchId, stockBatches.id),
            eq(stockBatches.koperasiId, koperasiId),
          ),
        )
        .innerJoin(
          commodities,
          and(
            eq(stockBatches.commodityId, commodities.id),
            eq(commodities.koperasiId, koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, koperasiId),
            isNull(subsidyTransactions.voidedAt),
            gte(subsidyTransactions.createdAt, new Date(sevenDaysStartIso)),
            lt(subsidyTransactions.createdAt, new Date(todayEndIso)),
          ),
        )
        .orderBy(desc(subsidyTransactions.createdAt)),
      db
        .select({
          id: subsidyTransactions.id,
          beneficiaryId: subsidyTransactions.beneficiaryId,
          fullName: beneficiaries.fullName,
          nik: beneficiaries.nik,
          commodityName: commodities.name,
          unit: commodities.unit,
          quantity: subsidyTransactions.quantity,
          createdAt: subsidyTransactions.createdAt,
        })
        .from(subsidyTransactions)
        .innerJoin(
          beneficiaries,
          and(
            eq(subsidyTransactions.beneficiaryId, beneficiaries.id),
            eq(beneficiaries.koperasiId, koperasiId),
          ),
        )
        .innerJoin(
          stockBatches,
          and(
            eq(subsidyTransactions.batchId, stockBatches.id),
            eq(stockBatches.koperasiId, koperasiId),
          ),
        )
        .innerJoin(
          commodities,
          and(
            eq(stockBatches.commodityId, commodities.id),
            eq(commodities.koperasiId, koperasiId),
          ),
        )
        .where(
          and(
            eq(subsidyTransactions.koperasiId, koperasiId),
            eq(subsidyTransactions.mapSyncStatus, "PENDING"),
            isNull(subsidyTransactions.voidedAt),
          ),
        )
        .orderBy(desc(subsidyTransactions.createdAt)),
    ]);

  const openCommodityIds = new Set(
    batchRows.filter((row) => row.status === "OPEN").map((row) => row.commodityId),
  );

  const commodityItems: CommodityItem[] = commodityRows.map((row) => ({
    ...row,
    hasOpenBatch: openCommodityIds.has(row.id),
  }));

  const activeBatches: ActiveBatchItem[] = batchRows
    .filter((row) => row.status === "OPEN")
    .map((row) => ({
      id: row.id,
      commodityId: row.commodityId,
      commodityCode: row.commodityCode,
      commodityName: row.commodityName,
      unit: row.unit,
      batchName: row.batchName,
      initialStock: row.initialStock,
      remainingStock: row.remainingStock,
      price: row.price,
      status: row.status,
      quotaMode: row.quotaMode,
      rtMaxQuota: row.rtMaxQuota,
      umkmMaxQuota: row.umkmMaxQuota,
      rtMonthlyQuota: row.rtMonthlyQuota,
      umkmMonthlyQuota: row.umkmMonthlyQuota,
      quotaPeriod: row.quotaPeriod,
      requireOfficialKk: row.requireOfficialKk,
      enableMapCompanion: row.enableMapCompanion,
      openedByEmail: row.openedByEmail,
      createdAt: row.createdAt.toISOString(),
    }));

  const allBatches: BatchSummaryOption[] = batchRows.map((row) => ({
    id: row.id,
    batchName: row.batchName,
    commodityName: row.commodityName,
    unit: row.unit,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }));

  const uniqueKks = new Set<string>();
  for (const b of activeBeneficiaryRows) {
    if (isValidNoKk(b.noKk)) {
      uniqueKks.add(b.noKk);
    }
  }

  const slotMap = new Map<string, SubsidyTrendDay>();
  for (const slot of slots) {
    slotMap.set(slot.dateKey, { ...slot });
  }

  let distributedToday = 0;
  let revenueToday = 0;

  for (const tx of recentTxRows) {
    const key = toTimezoneDateKey(tx.createdAt, timezone);
    const slot = slotMap.get(key);
    if (slot) {
      slot.units += tx.quantity;
      slot.revenue += tx.totalPrice;
    }
    if (key === todayKey) {
      distributedToday += tx.quantity;
      revenueToday += tx.totalPrice;
    }
  }

  const recentTransactions: SubsidyTransactionItem[] = recentTxRows
    .slice(0, 50)
    .map((row) => ({
      id: row.id,
      batchId: row.batchId,
      batchName: row.batchName,
      commodityName: row.commodityName,
      commodityCode: row.commodityCode,
      unit: row.unit,
      beneficiaryId: row.beneficiaryId,
      fullName: row.fullName,
      nik: row.nik,
      noKk: isValidNoKk(row.noKk) ? row.noKk : null,
      rtRw: row.rtRw,
      category: row.category,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      totalPrice: row.totalPrice,
      operatorEmail: row.operatorEmail,
      mapSyncStatus: row.mapSyncStatus,
      mapSyncedAt: row.mapSyncedAt ? row.mapSyncedAt.toISOString() : null,
      mapSyncedByEmail: row.mapSyncedByEmail,
      voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
      voidedByEmail: row.voidedByEmail,
      voidReason: row.voidReason,
      createdAt: row.createdAt.toISOString(),
    }));

  const pendingMapTransactions: PendingMapTransactionItem[] = pendingMapRows.map(
    (row) => ({
      id: row.id,
      beneficiaryId: row.beneficiaryId,
      fullName: row.fullName,
      nik: row.nik,
      commodityName: row.commodityName,
      unit: row.unit,
      quantity: row.quantity,
      createdAt: row.createdAt.toISOString(),
    }),
  );

  return {
    commodities: commodityItems,
    activeBatches,
    allBatches,
    stats: {
      totalBeneficiaries: activeBeneficiaryRows.length,
      totalKk: uniqueKks.size,
      distributedToday,
      revenueToday,
    },
    trend7Days: slots.map((slot) => slotMap.get(slot.dateKey) ?? slot),
    recentTransactions,
    pendingMapTransactions,
  };
}

export type PublicVillagePortalResult =
  | { status: "NOT_FOUND" }
  | { status: "UNAVAILABLE"; koperasiName: string; logoUrl: string | null }
  | {
      status: "OK";
      koperasi: {
        name: string;
        slug: string;
        address: string;
        logoUrl: string | null;
      };
      activeBatches: PublicBatchCard[];
    };

/**
 * Loads safe public stock info for `/desa/[slug]` without exposing any citizen PII.
 */
export async function loadPublicVillagePortalData(
  slug: string,
): Promise<PublicVillagePortalResult> {
  const [koperasi] = await db
    .select({
      id: koperasis.id,
      name: koperasis.name,
      slug: koperasis.slug,
      address: koperasis.address,
      logoUrl: koperasis.logoUrl,
      isActive: koperasis.isActive,
      enabledModules: koperasis.enabledModules,
    })
    .from(koperasis)
    .where(eq(koperasis.slug, slug))
    .limit(1);

  if (!koperasi) {
    return { status: "NOT_FOUND" };
  }

  const modules = parseEnabledModules(koperasi.enabledModules);
  if (!koperasi.isActive || !isModuleEnabled(modules, "subsidi_warga")) {
    return {
      status: "UNAVAILABLE",
      koperasiName: koperasi.name,
      logoUrl: koperasi.logoUrl,
    };
  }

  const openRows = await db
    .select({
      id: stockBatches.id,
      batchName: stockBatches.batchName,
      commodityName: commodities.name,
      unit: commodities.unit,
      price: stockBatches.price,
      remainingStock: stockBatches.remainingStock,
      initialStock: stockBatches.initialStock,
      quotaMode: stockBatches.quotaMode,
    })
    .from(stockBatches)
    .innerJoin(
      commodities,
      and(
        eq(stockBatches.commodityId, commodities.id),
        eq(commodities.koperasiId, koperasi.id),
      ),
    )
    .where(
      and(
        eq(stockBatches.koperasiId, koperasi.id),
        eq(stockBatches.status, "OPEN"),
      ),
    )
    .orderBy(desc(stockBatches.createdAt));

  return {
    status: "OK",
    koperasi: {
      name: koperasi.name,
      slug: koperasi.slug,
      address: koperasi.address,
      logoUrl: koperasi.logoUrl,
    },
    activeBatches: openRows,
  };
}
