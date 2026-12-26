"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  like,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  beneficiaries,
  commodities,
  jelantahLedger,
  koperasis,
  stockBatches,
  subsidyTransactions,
} from "@/db/schema";
import {
  processSubsidyTransactionTx,
  voidSubsidyTransactionTx,
} from "@/db/subsidy-operations";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { isModuleEnabled, parseEnabledModules } from "@/lib/auth/modules";
import { type ActionResult, isValidSlug, isValidUuid } from "@/lib/format";
import { extractClientIp, maskNikForPublic } from "@/lib/security/helpers";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import {
  buildDateRangeBoundsIso,
  buildMonthRangeBoundsIso,
  buildRollingSevenDayBoundsIso,
  buildTempNoKk,
  computeCooldownNextAvailableLabel,
  evaluateCrossKoperasiActiveConflict,
  evaluateDuplicateKkConflict,
  isValidNoKk,
  normalizeCommodityCode,
  resolveEffectiveQuota,
  resolveMaxQuota,
  resolveMonthlyQuota,
  resolveNoKkForSingleUpsert,
  sanitizeBeneficiaryAddress,
  sanitizeBeneficiaryNib,
  validateBeneficiaryInput,
  validateFamilyBulkInput,
} from "./helpers";
import type {
  ActiveBatchItem,
  AdminBeneficiarySearchItem,
  BeneficiaryFilterMode,
  CommodityItem,
  ManagedBeneficiaryItem,
  MapSyncStatus,
  PublicCommodityQuota,
  PublicQuotaFound,
  QuotaMode,
  SubsidyTransactionItem,
  TransactionsReportData,
} from "./types";

export type DuplicateKkConfirmError = {
  success: false;
  message: string;
  data: null;
  code: "DUPLICATE_KK_CONFIRM_REQUIRED";
  existingMembers: string[];
};

const PUBLIC_QUOTA_MINUTE_WINDOW_MS = 60_000;
const PUBLIC_QUOTA_MINUTE_MAX = 8;
const PUBLIC_QUOTA_HOUR_WINDOW_MS = 3_600_000;
const PUBLIC_QUOTA_HOUR_MAX = 60;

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

function getFormBoolean(formData: FormData, key: string): boolean {
  const val = getFormString(formData, key).toLowerCase();
  return val === "true" || val === "1" || val === "on";
}

function parseOptionalMonthlyQuota(
  raw: string,
): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return { ok: false };
  }
  return { ok: true, value: num };
}

function getPgErrorCode(err: unknown): string | null {
  if (typeof err !== "object" || err === null) return null;
  const rec = err as { code?: unknown; cause?: unknown };
  if (typeof rec.code === "string") return rec.code;
  if (typeof rec.cause === "object" && rec.cause !== null) {
    const causeCode = (rec.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") return causeCode;
  }
  return null;
}

function revalidateSubsidyPaths(slug: string): void {
  revalidatePath(`/k/${slug}/subsidi`);
  revalidatePath(`/desa/${slug}`);
}

/**
 * Looks up active citizen rows in OTHER KDKMPs matching the given NIKs or official 16-digit No. KKs.
 * Returns only `{ nik, noKk }` so callers never read or leak other tenants' names or village names.
 */
async function findCrossKoperasiActiveMatches(input: {
  koperasiId: string;
  niks: readonly string[];
  officialNoKks: readonly string[];
}): Promise<{ nik: string; noKk: string }[]> {
  const uniqueNiks = [...new Set(input.niks.filter((n) => /^\d{16}$/.test(n)))];
  const uniqueValidKks = [
    ...new Set(input.officialNoKks.filter((kk) => isValidNoKk(kk))),
  ];

  const matchClauses = [];
  if (uniqueNiks.length > 0) {
    matchClauses.push(inArray(beneficiaries.nik, uniqueNiks));
  }
  if (uniqueValidKks.length > 0) {
    matchClauses.push(inArray(beneficiaries.noKk, uniqueValidKks));
  }
  if (matchClauses.length === 0) {
    return [];
  }

  return db
    .select({
      nik: beneficiaries.nik,
      noKk: beneficiaries.noKk,
    })
    .from(beneficiaries)
    .where(
      and(
        ne(beneficiaries.koperasiId, input.koperasiId),
        eq(beneficiaries.isActive, true),
        or(...matchClauses),
      ),
    );
}

/**
 * Searches active citizens inside the caller's KDKMP and resolves their live quota
 * against the selected OPEN stock batch.
 */
export async function searchBeneficiariesForCashierAction(
  formData: FormData,
): Promise<ActionResult<AdminBeneficiarySearchItem[]>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const koperasiId = access.ctx.koperasi.id;
  const rawQuery = getFormString(formData, "query");
  const requestedBatchId = getFormString(formData, "batchId");
  const cleanSearch = rawQuery.replace(/[%_]/g, "").trim();
  const digitsOnly = rawQuery.replace(/\D/g, "");

  const pattern = `%${cleanSearch}%`;
  const digitPattern = `%${digitsOnly}%`;

  const hasSearchTerm = cleanSearch.length > 0 || digitsOnly.length > 0;
  const searchFilter = !hasSearchTerm
    ? undefined
    : digitsOnly.length >= 1 && cleanSearch !== digitsOnly
      ? or(
          ilike(beneficiaries.fullName, pattern),
          like(beneficiaries.nik, digitPattern),
          like(beneficiaries.noKk, digitPattern),
        )
      : digitsOnly.length >= 1
        ? or(
            like(beneficiaries.nik, digitPattern),
            like(beneficiaries.noKk, digitPattern),
          )
        : ilike(beneficiaries.fullName, pattern);

  const matched = await db
    .select({
      id: beneficiaries.id,
      nik: beneficiaries.nik,
      noKk: beneficiaries.noKk,
      fullName: beneficiaries.fullName,
      rtRw: beneficiaries.rtRw,
      address: beneficiaries.address,
      nib: beneficiaries.nib,
      isRegisteredMap: beneficiaries.isRegisteredMap,
      category: beneficiaries.category,
      weeklyQuota: beneficiaries.weeklyQuota,
    })
    .from(beneficiaries)
    .where(
      searchFilter
        ? and(
            eq(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.isActive, true),
            searchFilter,
          )
        : and(
            eq(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.isActive, true),
          ),
    )
    .orderBy(asc(beneficiaries.fullName))
    .limit(15);

  if (matched.length === 0) {
    return {
      success: true,
      message: "Warga tidak ditemukan.",
      data: [],
    };
  }

  const batchConditions = [
    eq(stockBatches.koperasiId, koperasiId),
    eq(stockBatches.status, "OPEN"),
  ];
  if (requestedBatchId && isValidUuid(requestedBatchId)) {
    batchConditions.push(eq(stockBatches.id, requestedBatchId));
  }

  const [activeBatch] = await db
    .select({
      id: stockBatches.id,
      commodityId: stockBatches.commodityId,
      price: stockBatches.price,
      quotaMode: stockBatches.quotaMode,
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
    .where(and(...batchConditions))
    .orderBy(desc(stockBatches.createdAt))
    .limit(1);

  if (!activeBatch) {
    return {
      success: true,
      message: "Belum ada batch stok aktif.",
      data: matched.map((b) => {
        const hasValidKk = isValidNoKk(b.noKk);
        return {
          id: b.id,
          nik: b.nik,
          noKk: hasValidKk ? b.noKk : null,
          nikLastFour: b.nik.slice(-4),
          fullName: b.fullName,
          rtRw: b.rtRw,
          address: b.address,
          nib: b.nib,
          isRegisteredMap: b.isRegisteredMap,
          category: b.category,
          weeklyQuota: b.weeklyQuota,
          hasValidKk,
          quotaMode: "per_kk",
          quotaPeriod: "rolling_7d",
          maxQuota: b.weeklyQuota,
          usedQuota: 0,
          remainingQuota: 0,
          maxMonthlyQuota: null,
          usedInMonth: 0,
          remainingMonth: null,
          limitedBy: "none",
          nextAvailableLabel: null,
          enableMapCompanion: false,
          requireOfficialKk: false,
          requiresOfficialKkBlocked: false,
          unit: "Unit",
          batchPrice: 0,
          quotaLockMessage: "Belum ada batch stok aktif yang dibuka.",
        };
      }),
    };
  }

  const commBounds = {
    rtMaxQuota: activeBatch.rtMaxQuota,
    umkmMaxQuota: activeBatch.umkmMaxQuota,
  };
  const commMonthlyBounds = {
    rtMonthlyQuota: activeBatch.rtMonthlyQuota,
    umkmMonthlyQuota: activeBatch.umkmMonthlyQuota,
  };
  const hasAnyMonthlyQuota =
    (activeBatch.rtMonthlyQuota !== null && activeBatch.rtMonthlyQuota > 0) ||
    (activeBatch.umkmMonthlyQuota !== null && activeBatch.umkmMonthlyQuota > 0);
  const tz = access.ctx.koperasi.timezone;
  const monthBounds = hasAnyMonthlyQuota ? buildMonthRangeBoundsIso(tz) : null;
  const rollingBounds =
    activeBatch.quotaPeriod === "rolling_7d"
      ? buildRollingSevenDayBoundsIso(tz)
      : null;

  if (activeBatch.quotaMode === "per_ktp") {
    const ids = matched.map((b) => b.id);
    const [usageRows, monthUsageRows] = await Promise.all([
      activeBatch.quotaPeriod === "rolling_7d" && rollingBounds
        ? db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
              earliest: sql<string | null>`MIN(${subsidyTransactions.createdAt})`,
            })
            .from(subsidyTransactions)
            .innerJoin(
              stockBatches,
              and(
                eq(stockBatches.id, subsidyTransactions.batchId),
                eq(stockBatches.koperasiId, koperasiId),
              ),
            )
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(stockBatches.commodityId, activeBatch.commodityId),
                inArray(subsidyTransactions.beneficiaryId, ids),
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
            )
            .groupBy(subsidyTransactions.beneficiaryId)
        : db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
              earliest: sql<string | null>`NULL`,
            })
            .from(subsidyTransactions)
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(subsidyTransactions.batchId, activeBatch.id),
                inArray(subsidyTransactions.beneficiaryId, ids),
                isNull(subsidyTransactions.voidedAt),
              ),
            )
            .groupBy(subsidyTransactions.beneficiaryId),
      monthBounds
        ? db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
            })
            .from(subsidyTransactions)
            .innerJoin(
              stockBatches,
              and(
                eq(stockBatches.id, subsidyTransactions.batchId),
                eq(stockBatches.koperasiId, koperasiId),
              ),
            )
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(stockBatches.commodityId, activeBatch.commodityId),
                inArray(subsidyTransactions.beneficiaryId, ids),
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
            )
            .groupBy(subsidyTransactions.beneficiaryId)
        : Promise.resolve([]),
    ]);

    const usedMap = new Map(
      usageRows.map((row) => [row.beneficiaryId, Number(row.used)]),
    );
    const earliestMap = new Map(
      usageRows.map((row) => [row.beneficiaryId, row.earliest]),
    );
    const usedMonthMap = new Map(
      monthUsageRows.map((row) => [row.beneficiaryId, Number(row.used)]),
    );

    const results: AdminBeneficiarySearchItem[] = matched.map((b) => {
      const hasValidKk = isValidNoKk(b.noKk);
      const requiresOfficialKkBlocked = activeBatch.requireOfficialKk && !hasValidKk;
      const maxQuota = resolveMaxQuota(b.category, commBounds, b.weeklyQuota);
      const usedQuota = usedMap.get(b.id) ?? 0;
      const maxMonthlyQuota = resolveMonthlyQuota(b.category, commMonthlyBounds);
      const usedInMonth = usedMonthMap.get(b.id) ?? 0;
      const effective = resolveEffectiveQuota({
        maxBatchQuota: maxQuota,
        usedInBatch: usedQuota,
        maxMonthlyQuota,
        usedInMonth,
      });
      const remainingQuota = requiresOfficialKkBlocked
        ? 0
        : effective.effectiveRemaining;
      const nextAvailableLabel =
        !requiresOfficialKkBlocked &&
        activeBatch.quotaPeriod === "rolling_7d" &&
        effective.remainingBatch === 0 &&
        effective.remainingMonth !== 0
          ? computeCooldownNextAvailableLabel(earliestMap.get(b.id) ?? null, tz)
          : null;

      let quotaLockMessage: string | null = null;
      if (requiresOfficialKkBlocked) {
        quotaLockMessage =
          "Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu.";
      } else if (remainingQuota <= 0) {
        if (effective.limitedBy === "month" && maxMonthlyQuota !== null && monthBounds) {
          quotaLockMessage = `Kuota bulanan KTP habis: ${b.fullName} sudah mengambil ${usedInMonth}/${maxMonthlyQuota} ${activeBatch.unit} pada bulan ${monthBounds.monthLabel}.`;
        } else if (activeBatch.quotaPeriod === "rolling_7d") {
          quotaLockMessage = `Kuota 7 hari KTP habis: ${b.fullName} sudah mengambil ${usedQuota}/${maxQuota} ${activeBatch.unit}.${nextAvailableLabel ? ` Bisa ambil lagi mulai ${nextAvailableLabel}.` : ""}`;
        } else {
          quotaLockMessage = `Kuota KTP habis: ${b.fullName} sudah mengambil ${usedQuota}/${maxQuota} ${activeBatch.unit} pada batch ini.`;
        }
      }

      return {
        id: b.id,
        nik: b.nik,
        noKk: hasValidKk ? b.noKk : null,
        nikLastFour: b.nik.slice(-4),
        fullName: b.fullName,
        rtRw: b.rtRw,
        address: b.address,
        nib: b.nib,
        isRegisteredMap: b.isRegisteredMap,
        category: b.category,
        weeklyQuota: b.weeklyQuota,
        hasValidKk,
        quotaMode: "per_ktp",
        quotaPeriod: activeBatch.quotaPeriod,
        maxQuota,
        usedQuota,
        remainingQuota,
        maxMonthlyQuota,
        usedInMonth,
        remainingMonth: effective.remainingMonth,
        limitedBy: effective.limitedBy,
        nextAvailableLabel,
        enableMapCompanion: activeBatch.enableMapCompanion,
        requireOfficialKk: activeBatch.requireOfficialKk,
        requiresOfficialKkBlocked,
        unit: activeBatch.unit,
        batchPrice: activeBatch.price,
        quotaLockMessage,
      };
    });

    return { success: true, message: "Pencarian warga selesai.", data: results };
  }

  // per_kk mode
  const validKks = [
    ...new Set(matched.map((b) => b.noKk).filter((kk): kk is string => isValidNoKk(kk))),
  ];
  const ktpOnlyIds = matched.filter((b) => !isValidNoKk(b.noKk)).map((b) => b.id);

  const familyMembersByKk = new Map<
    string,
    { id: string; nik: string; fullName: string }[]
  >();
  if (validKks.length > 0) {
    const familyRows = await db
      .select({
        id: beneficiaries.id,
        nik: beneficiaries.nik,
        noKk: beneficiaries.noKk,
        fullName: beneficiaries.fullName,
      })
      .from(beneficiaries)
      .where(
        and(
          eq(beneficiaries.koperasiId, koperasiId),
          inArray(beneficiaries.noKk, validKks),
        ),
      );

    for (const member of familyRows) {
      if (!isValidNoKk(member.noKk)) continue;
      const list = familyMembersByKk.get(member.noKk) ?? [];
      list.push({
        id: member.id,
        nik: member.nik,
        fullName: member.fullName,
      });
      familyMembersByKk.set(member.noKk, list);
    }
  }

  const allFamilyIds = [
    ...new Set(
      [...familyMembersByKk.values()].flatMap((list) => list.map((m) => m.id)),
    ),
  ];

  const familyTxsByBenId = new Map<
    string,
    { beneficiaryId: string; quantity: number; createdAt: Date }[]
  >();
  const familyMonthUsedByBenId = new Map<string, number>();
  if (allFamilyIds.length > 0) {
    const [txRows, monthTxRows] = await Promise.all([
      activeBatch.quotaPeriod === "rolling_7d" && rollingBounds
        ? db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              quantity: subsidyTransactions.quantity,
              createdAt: subsidyTransactions.createdAt,
            })
            .from(subsidyTransactions)
            .innerJoin(
              stockBatches,
              and(
                eq(stockBatches.id, subsidyTransactions.batchId),
                eq(stockBatches.koperasiId, koperasiId),
              ),
            )
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(stockBatches.commodityId, activeBatch.commodityId),
                inArray(subsidyTransactions.beneficiaryId, allFamilyIds),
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
            )
            .orderBy(desc(subsidyTransactions.createdAt))
        : db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              quantity: subsidyTransactions.quantity,
              createdAt: subsidyTransactions.createdAt,
            })
            .from(subsidyTransactions)
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(subsidyTransactions.batchId, activeBatch.id),
                inArray(subsidyTransactions.beneficiaryId, allFamilyIds),
                isNull(subsidyTransactions.voidedAt),
              ),
            )
            .orderBy(desc(subsidyTransactions.createdAt)),
      monthBounds
        ? db
            .select({
              beneficiaryId: subsidyTransactions.beneficiaryId,
              used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
            })
            .from(subsidyTransactions)
            .innerJoin(
              stockBatches,
              and(
                eq(stockBatches.id, subsidyTransactions.batchId),
                eq(stockBatches.koperasiId, koperasiId),
              ),
            )
            .where(
              and(
                eq(subsidyTransactions.koperasiId, koperasiId),
                eq(stockBatches.commodityId, activeBatch.commodityId),
                inArray(subsidyTransactions.beneficiaryId, allFamilyIds),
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
            )
            .groupBy(subsidyTransactions.beneficiaryId)
        : Promise.resolve([]),
    ]);

    for (const tx of txRows) {
      const list = familyTxsByBenId.get(tx.beneficiaryId) ?? [];
      list.push(tx);
      familyTxsByBenId.set(tx.beneficiaryId, list);
    }

    for (const row of monthTxRows) {
      familyMonthUsedByBenId.set(row.beneficiaryId, Number(row.used));
    }
  }

  const ktpOnlyUsedMap = new Map<string, number>();
  if (ktpOnlyIds.length > 0) {
    const ktpUsageRows = await db
      .select({
        beneficiaryId: subsidyTransactions.beneficiaryId,
        used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
      })
      .from(subsidyTransactions)
      .where(
        and(
          eq(subsidyTransactions.koperasiId, koperasiId),
          inArray(subsidyTransactions.beneficiaryId, ktpOnlyIds),
          isNull(subsidyTransactions.voidedAt),
        ),
      )
      .groupBy(subsidyTransactions.beneficiaryId);

    for (const row of ktpUsageRows) {
      ktpOnlyUsedMap.set(row.beneficiaryId, Number(row.used));
    }
  }

  const results: AdminBeneficiarySearchItem[] = matched.map((b) => {
    if (!isValidNoKk(b.noKk)) {
      const requiresOfficialKkBlocked = activeBatch.requireOfficialKk;
      const usedAllTime = ktpOnlyUsedMap.get(b.id) ?? 0;
      const remaining = requiresOfficialKkBlocked
        ? 0
        : Math.max(0, 1 - usedAllTime);
      return {
        id: b.id,
        nik: b.nik,
        noKk: null,
        nikLastFour: b.nik.slice(-4),
        fullName: b.fullName,
        rtRw: b.rtRw,
        address: b.address,
        nib: b.nib,
        isRegisteredMap: b.isRegisteredMap,
        category: b.category,
        weeklyQuota: b.weeklyQuota,
        hasValidKk: false,
        quotaMode: "per_kk",
        quotaPeriod: activeBatch.quotaPeriod,
        maxQuota: 1,
        usedQuota: usedAllTime,
        remainingQuota: remaining,
        maxMonthlyQuota: resolveMonthlyQuota(b.category, commMonthlyBounds),
        usedInMonth: 0,
        remainingMonth: null,
        limitedBy: "none",
        nextAvailableLabel: null,
        enableMapCompanion: activeBatch.enableMapCompanion,
        requireOfficialKk: activeBatch.requireOfficialKk,
        requiresOfficialKkBlocked,
        unit: activeBatch.unit,
        batchPrice: activeBatch.price,
        quotaLockMessage: requiresOfficialKkBlocked
          ? "Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu."
          : remaining <= 0
            ? "Batas talangan KTP habis: warga sudah pernah mengambil 1x transaksi talangan. Wajib melengkapi Nomor KK resmi 16 digit."
            : null,
      };
    }

    const family = familyMembersByKk.get(b.noKk) ?? [
      { id: b.id, nik: b.nik, fullName: b.fullName },
    ];
    const familyTxs = family
      .flatMap((m) => familyTxsByBenId.get(m.id) ?? [])
      .sort((a, z) => z.createdAt.getTime() - a.createdAt.getTime());
    const usedQuota = familyTxs.reduce((sum, tx) => sum + tx.quantity, 0);
    const usedInMonth = family.reduce(
      (sum, m) => sum + (familyMonthUsedByBenId.get(m.id) ?? 0),
      0,
    );
    const maxQuota = resolveMaxQuota(b.category, commBounds, b.weeklyQuota);
    const maxMonthlyQuota = resolveMonthlyQuota(b.category, commMonthlyBounds);
    const effective = resolveEffectiveQuota({
      maxBatchQuota: maxQuota,
      usedInBatch: usedQuota,
      maxMonthlyQuota,
      usedInMonth,
    });
    const remainingQuota = effective.effectiveRemaining;
    const earliestFamilyTx =
      familyTxs.length > 0 ? familyTxs[familyTxs.length - 1]?.createdAt : null;
    const nextAvailableLabel =
      activeBatch.quotaPeriod === "rolling_7d" &&
      effective.remainingBatch === 0 &&
      effective.remainingMonth !== 0
        ? computeCooldownNextAvailableLabel(earliestFamilyTx, tz)
        : null;

    let quotaLockMessage: string | null = null;
    if (remainingQuota <= 0) {
      if (effective.limitedBy === "month" && maxMonthlyQuota !== null && monthBounds) {
        quotaLockMessage = `Kuota bulanan KK habis: keluarga ini sudah mengambil ${usedInMonth}/${maxMonthlyQuota} ${activeBatch.unit} pada bulan ${monthBounds.monthLabel}.`;
      } else if (activeBatch.quotaPeriod === "rolling_7d") {
        const taker =
          familyTxs.length > 0
            ? (family.find((m) => m.id === familyTxs[0]?.beneficiaryId) ?? b)
            : null;
        quotaLockMessage = `Kuota 7 hari KK habis (${usedQuota}/${maxQuota} ${activeBatch.unit})${taker ? `, sudah diambil oleh ${taker.fullName}` : ""}.${nextAvailableLabel ? ` Bisa ambil lagi mulai ${nextAvailableLabel}.` : ""}`;
      } else if (familyTxs.length > 0) {
        const taker =
          family.find((m) => m.id === familyTxs[0]?.beneficiaryId) ?? b;
        quotaLockMessage = `Kuota KK habis: jatah keluarga sudah diambil oleh ${taker.fullName} (NIK akhir: ${taker.nik.slice(-4)}).`;
      } else {
        quotaLockMessage = `Kuota KK habis: keluarga ini sudah mencapai batas pengambilan pada batch ini.`;
      }
    }

    return {
      id: b.id,
      nik: b.nik,
      noKk: b.noKk,
      nikLastFour: b.nik.slice(-4),
      fullName: b.fullName,
      rtRw: b.rtRw,
      address: b.address,
      nib: b.nib,
      isRegisteredMap: b.isRegisteredMap,
      category: b.category,
      weeklyQuota: b.weeklyQuota,
      hasValidKk: true,
      quotaMode: "per_kk",
      quotaPeriod: activeBatch.quotaPeriod,
      maxQuota,
      usedQuota,
      remainingQuota,
      maxMonthlyQuota,
      usedInMonth,
      remainingMonth: effective.remainingMonth,
      limitedBy: effective.limitedBy,
      nextAvailableLabel,
      enableMapCompanion: activeBatch.enableMapCompanion,
      requireOfficialKk: activeBatch.requireOfficialKk,
      requiresOfficialKkBlocked: false,
      unit: activeBatch.unit,
      batchPrice: activeBatch.price,
      quotaLockMessage,
    };
  });

  return { success: true, message: "Pencarian warga selesai.", data: results };
}

/**
 * Atomically records a subsidy distribution transaction inside `db.transaction`.
 */
export async function submitSubsidyTransactionAction(
  formData: FormData,
): Promise<
  ActionResult<{
    transactionId: string;
    remainingStock: number;
    batchClosed: boolean;
    totalPrice: number;
    mapSyncStatus: MapSyncStatus;
    beneficiaryMarkedMap: boolean;
  }>
> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const batchId = getFormString(formData, "batchId");
  const beneficiaryId = getFormString(formData, "beneficiaryId");
  const quantity = Number(getFormString(formData, "quantity"));
  const rawMapAction = getFormString(formData, "mapAction").toUpperCase();
  const mapAction: "SYNCED" | "PENDING" | undefined =
    rawMapAction === "PENDING"
      ? "PENDING"
      : rawMapAction === "SYNCED"
        ? "SYNCED"
        : undefined;
  const mapConfirmed = getFormBoolean(formData, "mapConfirmed");

  if (!isValidUuid(batchId) || !isValidUuid(beneficiaryId)) {
    return {
      success: false,
      message: "Data batch atau warga penerima tidak valid.",
      data: null,
    };
  }

  try {
    const result = await db.transaction((tx) =>
      processSubsidyTransactionTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        batchId,
        beneficiaryId,
        quantity,
        operatorUserId: access.ctx.user.userId,
        operatorEmail: access.ctx.user.email,
        koperasiTimezone: access.ctx.koperasi.timezone,
        mapAction,
        mapConfirmed,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: result.batchClosed
        ? `Penyerahan ${quantity} ${result.unit} ${result.commodityName} berhasil. Stok batch habis dan otomatis ditutup.`
        : `Penyerahan ${quantity} ${result.unit} ${result.commodityName} berhasil. Sisa stok: ${result.remainingStock}.`,
      data: {
        transactionId: result.transactionId,
        remainingStock: result.remainingStock,
        batchClosed: result.batchClosed,
        totalPrice: result.totalPrice,
        mapSyncStatus: result.mapSyncStatus,
        beneficiaryMarkedMap: result.beneficiaryMarkedMap,
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal memproses penyerahan subsidi. Silakan coba lagi.",
      data: null,
    };
  }
}

/**
 * Registers or updates a single citizen by `(koperasi_id, nik)` while preserving
 * existing official KK numbers and auto-upgrading KTP-only rows.
 */
export async function upsertBeneficiaryAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }> | DuplicateKkConfirmError> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const nik = getFormString(formData, "nik").replace(/\D/g, "");
  const rawNoKk = getFormString(formData, "noKk");
  const fullName = getFormString(formData, "fullName").toUpperCase();
  const rtRw = getFormString(formData, "rtRw").toUpperCase();
  const address = sanitizeBeneficiaryAddress(getFormString(formData, "address"));
  const nib = sanitizeBeneficiaryNib(getFormString(formData, "nib"));
  const hasIsRegisteredMapField = formData.has("isRegisteredMap");
  const isRegisteredMap = getFormBoolean(formData, "isRegisteredMap");
  const confirmJoinExistingKk = getFormBoolean(formData, "confirmJoinExistingKk");
  const categoryRaw = getFormString(formData, "category") || "RUMAH_TANGGA";
  const weeklyQuotaRaw = Number(getFormString(formData, "weeklyQuota") || "1");
  const weeklyQuota = Number.isSafeInteger(weeklyQuotaRaw) ? weeklyQuotaRaw : 1;

  const validated = validateBeneficiaryInput({
    nik,
    rawNoKk,
    fullName,
    rtRw,
    category: categoryRaw,
    weeklyQuota,
  });
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const koperasiId = access.ctx.koperasi.id;

  try {
    const [existing] = await db
      .select({ id: beneficiaries.id, noKk: beneficiaries.noKk })
      .from(beneficiaries)
      .where(
        and(eq(beneficiaries.koperasiId, koperasiId), eq(beneficiaries.nik, nik)),
      )
      .limit(1);

    const { storedNoKk, upgradedFromKtpOnly, preservedExistingValidKk } =
      resolveNoKkForSingleUpsert({
        nik,
        incomingNoKk: rawNoKk,
        existingNoKk: existing?.noKk ?? null,
      });

    const isUnchangedOfficialKk =
      isValidNoKk(existing?.noKk) && storedNoKk === existing.noKk;

    if (
      isValidNoKk(storedNoKk) &&
      !confirmJoinExistingKk &&
      !isUnchangedOfficialKk
    ) {
      const sameKkMembers = await db
        .select({ id: beneficiaries.id, fullName: beneficiaries.fullName })
        .from(beneficiaries)
        .where(
          and(
            eq(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.noKk, storedNoKk),
            ...(existing ? [ne(beneficiaries.id, existing.id)] : []),
          ),
        );

      const dupCheck = evaluateDuplicateKkConflict({
        incomingNoKk: storedNoKk,
        existingMembers: sameKkMembers,
        selfId: existing?.id,
        selfNoKk: existing?.noKk ?? null,
        confirmJoinExistingKk,
      });

      if (!dupCheck.ok) {
        return {
          success: false,
          message: dupCheck.message,
          data: null,
          code: dupCheck.code,
          existingMembers: dupCheck.existingMembers,
        };
      }
    }

    if (isValidNoKk(storedNoKk)) {
      const crossMatches = await findCrossKoperasiActiveMatches({
        koperasiId,
        niks: [nik],
        officialNoKks: [storedNoKk],
      });
      const crossCheck = evaluateCrossKoperasiActiveConflict({
        incomingNik: nik,
        incomingNoKk: storedNoKk,
        crossKoperasiActiveMatches: crossMatches,
      });
      if (!crossCheck.ok) {
        return { success: false, message: crossCheck.message, data: null };
      }
    } else {
      const crossMatches = await findCrossKoperasiActiveMatches({
        koperasiId,
        niks: [nik],
        officialNoKks: [],
      });
      const crossCheck = evaluateCrossKoperasiActiveConflict({
        incomingNik: nik,
        incomingNoKk: storedNoKk,
        crossKoperasiActiveMatches: crossMatches,
      });
      if (!crossCheck.ok) {
        return { success: false, message: crossCheck.message, data: null };
      }
    }

    const [saved] = await db
      .insert(beneficiaries)
      .values({
        koperasiId,
        nik,
        noKk: storedNoKk,
        fullName,
        rtRw,
        address,
        nib,
        isRegisteredMap: hasIsRegisteredMapField ? isRegisteredMap : false,
        category: validated.category,
        weeklyQuota,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [beneficiaries.koperasiId, beneficiaries.nik],
        set: {
          noKk: storedNoKk,
          fullName,
          rtRw,
          ...(address ? { address } : {}),
          ...(nib ? { nib } : {}),
          ...(isRegisteredMap ? { isRegisteredMap: true } : {}),
          category: validated.category,
          weeklyQuota,
          isActive: true,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: beneficiaries.id });

    if (!saved) {
      return {
        success: false,
        message: "Gagal menyimpan data warga.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: upgradedFromKtpOnly
        ? "Data warga berhasil ditingkatkan dari KTP Saja menjadi KK Terdaftar."
        : preservedExistingValidKk
          ? "Data warga diperbarui (Nomor KK resmi yang terdaftar tetap dipertahankan)."
          : isValidNoKk(storedNoKk)
            ? "Warga berhasil didaftarkan."
            : "Warga berhasil didaftarkan dengan status KTP Saja (talangan maks. 1x sebelum wajib melengkapi KK).",
      data: { id: saved.id },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menyimpan data warga. Periksa kembali isian formulir.",
      data: null,
    };
  }
}

/**
 * Smart Family Auto-Merger: bulk-registers a family under an official 16-digit KK.
 * Auto-upgrades KTP-only rows while protecting rows that already belong to another valid KK.
 */
export async function addFamilyBulkAction(
  formData: FormData,
): Promise<ActionResult<{ inserted: number; upgraded: number; updated: number; skippedOtherKk: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const noKk = getFormString(formData, "noKk").replace(/\D/g, "");
  const rtRw = getFormString(formData, "rtRw").toUpperCase();
  const address = sanitizeBeneficiaryAddress(getFormString(formData, "address"));
  const categoryRaw = getFormString(formData, "category") || "RUMAH_TANGGA";
  const weeklyQuotaRaw = Number(getFormString(formData, "weeklyQuota") || "1");
  const weeklyQuota = Number.isSafeInteger(weeklyQuotaRaw) ? weeklyQuotaRaw : 1;

  const headerCheck = validateFamilyBulkInput({
    noKk,
    rtRw,
    category: categoryRaw,
    weeklyQuota,
  });
  if (!headerCheck.ok) {
    return { success: false, message: headerCheck.message, data: null };
  }

  let rawMembers: unknown;
  try {
    rawMembers = JSON.parse(getFormString(formData, "members") || "[]");
  } catch {
    return {
      success: false,
      message: "Format daftar anggota keluarga tidak valid.",
      data: null,
    };
  }

  if (!Array.isArray(rawMembers) || rawMembers.length === 0 || rawMembers.length > 20) {
    return {
      success: false,
      message: "Masukkan antara 1 sampai 20 anggota keluarga.",
      data: null,
    };
  }

  const members = new Map<string, string>();
  for (const item of rawMembers) {
    const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const nik = typeof obj.nik === "string" ? obj.nik.replace(/\D/g, "") : "";
    const fullName =
      typeof obj.fullName === "string" ? obj.fullName.trim().toUpperCase() : "";
    if (!/^\d{16}$/.test(nik) || !fullName || fullName.length > 120) {
      return {
        success: false,
        message: "Setiap anggota wajib memiliki NIK 16 digit dan nama lengkap.",
        data: null,
      };
    }
    members.set(nik, fullName);
  }

  const koperasiId = access.ctx.koperasi.id;
  const niks = [...members.keys()];

  try {
    const crossMatches = await findCrossKoperasiActiveMatches({
      koperasiId,
      niks,
      officialNoKks: [noKk],
    });
    if (crossMatches.length > 0) {
      const hasNikMatch = crossMatches.some((match) => members.has(match.nik));
      return {
        success: false,
        message: hasNikMatch
          ? "Salah satu NIK anggota sudah terdaftar aktif di KDKMP lain. Jika warga pindah domisili, minta KDKMP asal menonaktifkan data warga terlebih dahulu atau hubungi Superadmin."
          : "Nomor KK ini sudah terdaftar aktif di KDKMP lain. Jika keluarga pindah domisili, minta KDKMP asal menonaktifkan data terlebih dahulu atau hubungi Superadmin.",
        data: null,
      };
    }

    const counts = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select({
          id: beneficiaries.id,
          nik: beneficiaries.nik,
          noKk: beneficiaries.noKk,
        })
        .from(beneficiaries)
        .where(
          and(
            eq(beneficiaries.koperasiId, koperasiId),
            inArray(beneficiaries.nik, niks),
          ),
        )
        .for("update");

      const existingByNik = new Map(existingRows.map((row) => [row.nik, row]));
      let inserted = 0;
      let upgraded = 0;
      let updated = 0;
      let skippedOtherKk = 0;

      for (const [nik, fullName] of members.entries()) {
        const existing = existingByNik.get(nik);
        if (!existing) {
          await tx.insert(beneficiaries).values({
            koperasiId,
            nik,
            noKk,
            fullName,
            rtRw,
            address,
            category: headerCheck.category,
            weeklyQuota,
            isActive: true,
          });
          inserted += 1;
        } else if (!isValidNoKk(existing.noKk)) {
          await tx
            .update(beneficiaries)
            .set({
              noKk,
              fullName,
              rtRw,
              ...(address ? { address } : {}),
              category: headerCheck.category,
              weeklyQuota,
              isActive: true,
              updatedAt: sql`now()`,
            })
            .where(
              and(
                eq(beneficiaries.id, existing.id),
                eq(beneficiaries.koperasiId, koperasiId),
              ),
            );
          upgraded += 1;
        } else if (existing.noKk === noKk) {
          await tx
            .update(beneficiaries)
            .set({
              fullName,
              rtRw,
              ...(address ? { address } : {}),
              category: headerCheck.category,
              weeklyQuota,
              isActive: true,
              updatedAt: sql`now()`,
            })
            .where(
              and(
                eq(beneficiaries.id, existing.id),
                eq(beneficiaries.koperasiId, koperasiId),
              ),
            );
          updated += 1;
        } else {
          // Protect records already belonging to another valid official KK.
          skippedOtherKk += 1;
        }
      }

      return { inserted, upgraded, updated, skippedOtherKk };
    });

    revalidateSubsidyPaths(access.ctx.koperasi.slug);

    const parts: string[] = [];
    if (counts.inserted > 0) parts.push(`${counts.inserted} anggota baru`);
    if (counts.upgraded > 0) {
      parts.push(`${counts.upgraded} data KTP Saja di-upgrade ke KK`);
    }
    if (counts.updated > 0) parts.push(`${counts.updated} anggota diperbarui`);
    if (counts.skippedOtherKk > 0) {
      parts.push(
        `${counts.skippedOtherKk} dilewati karena sudah terdaftar di KK resmi lain`,
      );
    }

    return {
      success: true,
      message: `Pendaftaran keluarga selesai: ${parts.join(", ")}.`,
      data: counts,
    };
  } catch {
    return {
      success: false,
      message: "Gagal menyimpan pendaftaran keluarga.",
      data: null,
    };
  }
}

/**
 * Lists managed citizens scoped to the caller's KDKMP with server-side search and filtering.
 */
export async function listManagedBeneficiariesAction(
  formData: FormData,
): Promise<ActionResult<{ items: ManagedBeneficiaryItem[]; totalMatched: number }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const koperasiId = access.ctx.koperasi.id;
  const rawQuery = getFormString(formData, "query");
  const rawFilter = getFormString(formData, "filter") || "all";
  const filterMode: BeneficiaryFilterMode =
    rawFilter === "ktp_only" || rawFilter === "umkm" || rawFilter === "inactive"
      ? rawFilter
      : "all";

  const conditions = [eq(beneficiaries.koperasiId, koperasiId)];
  if (filterMode === "inactive") {
    conditions.push(eq(beneficiaries.isActive, false));
  } else {
    conditions.push(eq(beneficiaries.isActive, true));
    if (filterMode === "umkm") {
      conditions.push(eq(beneficiaries.category, "UMKM"));
    } else if (filterMode === "ktp_only") {
      conditions.push(like(beneficiaries.noKk, "00000%"));
    }
  }

  const cleanSearch = rawQuery.replace(/[%_]/g, "").trim();
  const digitsOnly = rawQuery.replace(/\D/g, "");
  if (cleanSearch.length >= 2 || digitsOnly.length >= 2) {
    const pattern = `%${cleanSearch}%`;
    const digitPattern = `%${digitsOnly}%`;
    if (digitsOnly.length >= 2 && cleanSearch !== digitsOnly) {
      conditions.push(
        or(
          ilike(beneficiaries.fullName, pattern),
          ilike(beneficiaries.rtRw, pattern),
          like(beneficiaries.nik, digitPattern),
          like(beneficiaries.noKk, digitPattern),
        )!,
      );
    } else if (digitsOnly.length >= 2) {
      conditions.push(
        or(
          like(beneficiaries.nik, digitPattern),
          like(beneficiaries.noKk, digitPattern),
        )!,
      );
    } else {
      conditions.push(
        or(
          ilike(beneficiaries.fullName, pattern),
          ilike(beneficiaries.rtRw, pattern),
        )!,
      );
    }
  }

  const whereClause = and(...conditions);
  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: beneficiaries.id,
        nik: beneficiaries.nik,
        noKk: beneficiaries.noKk,
        fullName: beneficiaries.fullName,
        rtRw: beneficiaries.rtRw,
        address: beneficiaries.address,
        nib: beneficiaries.nib,
        isRegisteredMap: beneficiaries.isRegisteredMap,
        category: beneficiaries.category,
        weeklyQuota: beneficiaries.weeklyQuota,
        isActive: beneficiaries.isActive,
        createdAt: beneficiaries.createdAt,
      })
      .from(beneficiaries)
      .where(whereClause)
      .orderBy(asc(beneficiaries.fullName))
      .limit(60),
    db
      .select({ count: sql<number>`COUNT(*)::integer` })
      .from(beneficiaries)
      .where(whereClause),
  ]);

  const items: ManagedBeneficiaryItem[] = rows.map((row) => {
    const validKk = isValidNoKk(row.noKk);
    return {
      id: row.id,
      nik: row.nik,
      noKk: validKk ? row.noKk : null,
      hasValidKk: validKk,
      fullName: row.fullName,
      rtRw: row.rtRw,
      address: row.address,
      nib: row.nib,
      isRegisteredMap: row.isRegisteredMap,
      category: row.category,
      weeklyQuota: row.weeklyQuota,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    success: true,
    message: "Daftar warga berhasil dimuat.",
    data: {
      items,
      totalMatched: Number(countRows[0]?.count ?? items.length),
    },
  };
}

/**
 * Updates an existing citizen row scoped to the caller's KDKMP.
 */
export async function updateBeneficiaryAction(
  formData: FormData,
): Promise<ActionResult<ManagedBeneficiaryItem> | DuplicateKkConfirmError> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const id = getFormString(formData, "id");
  if (!isValidUuid(id)) {
    return { success: false, message: "ID warga tidak valid.", data: null };
  }

  const nik = getFormString(formData, "nik").replace(/\D/g, "");
  const rawNoKk = getFormString(formData, "noKk");
  const fullName = getFormString(formData, "fullName").toUpperCase();
  const rtRw = getFormString(formData, "rtRw").toUpperCase();
  const hasAddressField = formData.has("address");
  const address = sanitizeBeneficiaryAddress(getFormString(formData, "address"));
  const hasNibField = formData.has("nib");
  const nib = sanitizeBeneficiaryNib(getFormString(formData, "nib"));
  const hasIsRegisteredMapField = formData.has("isRegisteredMap");
  const isRegisteredMap = getFormBoolean(formData, "isRegisteredMap");
  const confirmJoinExistingKk = getFormBoolean(formData, "confirmJoinExistingKk");
  const categoryRaw = getFormString(formData, "category") || "RUMAH_TANGGA";
  const weeklyQuotaRaw = Number(getFormString(formData, "weeklyQuota") || "1");
  const weeklyQuota = Number.isSafeInteger(weeklyQuotaRaw) ? weeklyQuotaRaw : 1;
  const isActiveRaw = getFormString(formData, "isActive");
  const isActive = isActiveRaw !== "false" && isActiveRaw !== "0";

  const validated = validateBeneficiaryInput({
    nik,
    rawNoKk,
    fullName,
    rtRw,
    category: categoryRaw,
    weeklyQuota,
  });
  if (!validated.ok) {
    return { success: false, message: validated.message, data: null };
  }

  const storedNoKk = isValidNoKk(rawNoKk) ? rawNoKk : buildTempNoKk(nik);
  const koperasiId = access.ctx.koperasi.id;

  try {
    const [existing] = await db
      .select({ noKk: beneficiaries.noKk })
      .from(beneficiaries)
      .where(
        and(eq(beneficiaries.id, id), eq(beneficiaries.koperasiId, koperasiId)),
      )
      .limit(1);

    if (!existing) {
      return {
        success: false,
        message: "Data warga tidak ditemukan.",
        data: null,
      };
    }

    const isUnchangedOfficialKk =
      isValidNoKk(existing.noKk) && storedNoKk === existing.noKk;

    if (
      isValidNoKk(storedNoKk) &&
      !confirmJoinExistingKk &&
      !isUnchangedOfficialKk
    ) {
      const sameKkMembers = await db
        .select({ id: beneficiaries.id, fullName: beneficiaries.fullName })
        .from(beneficiaries)
        .where(
          and(
            eq(beneficiaries.koperasiId, koperasiId),
            eq(beneficiaries.noKk, storedNoKk),
            ne(beneficiaries.id, id),
          ),
        );

      const dupCheck = evaluateDuplicateKkConflict({
        incomingNoKk: storedNoKk,
        existingMembers: sameKkMembers,
        selfId: id,
        selfNoKk: existing.noKk,
        confirmJoinExistingKk,
      });

      if (!dupCheck.ok) {
        return {
          success: false,
          message: dupCheck.message,
          data: null,
          code: dupCheck.code,
          existingMembers: dupCheck.existingMembers,
        };
      }
    }

    if (isActive) {
      const crossMatches = await findCrossKoperasiActiveMatches({
        koperasiId,
        niks: [nik],
        officialNoKks: isValidNoKk(storedNoKk) ? [storedNoKk] : [],
      });
      const crossCheck = evaluateCrossKoperasiActiveConflict({
        incomingNik: nik,
        incomingNoKk: storedNoKk,
        crossKoperasiActiveMatches: crossMatches,
      });
      if (!crossCheck.ok) {
        return { success: false, message: crossCheck.message, data: null };
      }
    }

    const [updated] = await db
      .update(beneficiaries)
      .set({
        nik,
        noKk: storedNoKk,
        fullName,
        rtRw,
        ...(hasAddressField ? { address } : {}),
        ...(hasNibField ? { nib } : {}),
        ...(hasIsRegisteredMapField ? { isRegisteredMap } : {}),
        category: validated.category,
        weeklyQuota,
        isActive,
        updatedAt: sql`now()`,
      })
      .where(
        and(eq(beneficiaries.id, id), eq(beneficiaries.koperasiId, koperasiId)),
      )
      .returning({
        id: beneficiaries.id,
        nik: beneficiaries.nik,
        noKk: beneficiaries.noKk,
        fullName: beneficiaries.fullName,
        rtRw: beneficiaries.rtRw,
        address: beneficiaries.address,
        nib: beneficiaries.nib,
        isRegisteredMap: beneficiaries.isRegisteredMap,
        category: beneficiaries.category,
        weeklyQuota: beneficiaries.weeklyQuota,
        isActive: beneficiaries.isActive,
        createdAt: beneficiaries.createdAt,
      });

    if (!updated) {
      return {
        success: false,
        message: "Data warga tidak ditemukan.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    const validKk = isValidNoKk(updated.noKk);
    return {
      success: true,
      message: `Data warga "${updated.fullName}" berhasil diperbarui.`,
      data: {
        id: updated.id,
        nik: updated.nik,
        noKk: validKk ? updated.noKk : null,
        hasValidKk: validKk,
        fullName: updated.fullName,
        rtRw: updated.rtRw,
        address: updated.address,
        nib: updated.nib,
        isRegisteredMap: updated.isRegisteredMap,
        category: updated.category,
        weeklyQuota: updated.weeklyQuota,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
      },
    };
  } catch (err) {
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: "NIK tersebut sudah terdaftar untuk warga lain di KDKMP ini.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Gagal memperbarui data warga.",
      data: null,
    };
  }
}

/**
 * Opens a new stock batch for a commodity inside the caller's KDKMP,
 * automatically closing any previous OPEN batch for the same commodity.
 * Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function createStockBatchAction(
  formData: FormData,
): Promise<ActionResult<ActiveBatchItem>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const commodityId = getFormString(formData, "commodityId");
  const batchName = getFormString(formData, "batchName");
  const initialStock = Number(getFormString(formData, "initialStock"));
  const rawPrice = getFormString(formData, "price");
  const parsedPrice = rawPrice === "" ? NaN : Number(rawPrice);
  const quotaMode: QuotaMode =
    getFormString(formData, "quotaMode") === "per_ktp" ? "per_ktp" : "per_kk";

  if (!isValidUuid(commodityId)) {
    return {
      success: false,
      message: "Pilih komoditas yang valid.",
      data: null,
    };
  }

  if (!batchName || batchName.length > 80) {
    return {
      success: false,
      message: "Nama batch wajib diisi (maksimal 80 karakter).",
      data: null,
    };
  }

  if (!Number.isSafeInteger(initialStock) || initialStock <= 0 || initialStock > 1_000_000) {
    return {
      success: false,
      message: "Stok awal harus bilangan bulat lebih dari 0.",
      data: null,
    };
  }

  if (!Number.isNaN(parsedPrice) && (!Number.isSafeInteger(parsedPrice) || parsedPrice < 0)) {
    return {
      success: false,
      message: "Harga tebus tidak valid.",
      data: null,
    };
  }

  const koperasiId = access.ctx.koperasi.id;

  try {
    const created = await db.transaction(async (tx) => {
      const [comm] = await tx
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
        .where(
          and(eq(commodities.id, commodityId), eq(commodities.koperasiId, koperasiId)),
        )
        .limit(1);

      if (!comm || !comm.isActive) {
        return null;
      }

      const finalPrice = Number.isNaN(parsedPrice) ? comm.defaultPrice : parsedPrice;

      await tx
        .update(stockBatches)
        .set({
          status: "CLOSED",
          closedAt: sql`now()`,
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(stockBatches.koperasiId, koperasiId),
            eq(stockBatches.commodityId, comm.id),
            eq(stockBatches.status, "OPEN"),
          ),
        );

      const [batch] = await tx
        .insert(stockBatches)
        .values({
          koperasiId,
          commodityId: comm.id,
          batchName,
          initialStock,
          remainingStock: initialStock,
          price: finalPrice,
          status: "OPEN",
          quotaMode,
          openedByUserId: access.ctx.user.userId,
          openedByEmail: access.ctx.user.email,
        })
        .returning({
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
        });

      if (!batch) {
        throw new Error("Insert batch gagal.");
      }

      return {
        ...batch,
        commodityCode: comm.code,
        commodityName: comm.name,
        unit: comm.unit,
        rtMaxQuota: comm.rtMaxQuota,
        umkmMaxQuota: comm.umkmMaxQuota,
        rtMonthlyQuota: comm.rtMonthlyQuota,
        umkmMonthlyQuota: comm.umkmMonthlyQuota,
        quotaPeriod: comm.quotaPeriod,
        requireOfficialKk: comm.requireOfficialKk,
        enableMapCompanion: comm.enableMapCompanion,
        createdAt: batch.createdAt.toISOString(),
      } satisfies ActiveBatchItem;
    });

    if (!created) {
      return {
        success: false,
        message: "Komoditas tidak ditemukan atau sedang nonaktif.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Batch "${created.batchName}" berhasil dibuka.`,
      data: created,
    };
  } catch {
    return {
      success: false,
      message: "Gagal membuka batch stok baru.",
      data: null,
    };
  }
}

/**
 * Toggles `quota_mode` (`per_kk` <-> `per_ktp`) on an active stock batch.
 * Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function toggleBatchQuotaModeAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; quotaMode: QuotaMode }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const batchId = getFormString(formData, "batchId");
  const requestedMode = getFormString(formData, "quotaMode");
  if (!isValidUuid(batchId)) {
    return { success: false, message: "ID batch tidak valid.", data: null };
  }

  const nextMode: QuotaMode = requestedMode === "per_ktp" ? "per_ktp" : "per_kk";

  const [updated] = await db
    .update(stockBatches)
    .set({
      quotaMode: nextMode,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(stockBatches.id, batchId),
        eq(stockBatches.koperasiId, access.ctx.koperasi.id),
        eq(stockBatches.status, "OPEN"),
      ),
    )
    .returning({
      id: stockBatches.id,
      batchName: stockBatches.batchName,
      quotaMode: stockBatches.quotaMode,
    });

  if (!updated) {
    return {
      success: false,
      message: "Batch aktif tidak ditemukan.",
      data: null,
    };
  }

  revalidateSubsidyPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message:
      updated.quotaMode === "per_kk"
        ? `Mode "${updated.batchName}" diubah ke 1 KK = 1 Kuota.`
        : `Mode "${updated.batchName}" diubah ke Bebas per KTP.`,
    data: { id: updated.id, quotaMode: updated.quotaMode },
  };
}

/**
 * Manually closes an active stock batch. Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function closeStockBatchAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const batchId = getFormString(formData, "batchId");
  if (!isValidUuid(batchId)) {
    return { success: false, message: "ID batch tidak valid.", data: null };
  }

  const [updated] = await db
    .update(stockBatches)
    .set({
      status: "CLOSED",
      closedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(stockBatches.id, batchId),
        eq(stockBatches.koperasiId, access.ctx.koperasi.id),
        eq(stockBatches.status, "OPEN"),
      ),
    )
    .returning({ id: stockBatches.id, batchName: stockBatches.batchName });

  if (!updated) {
    return {
      success: false,
      message: "Batch aktif tidak ditemukan atau sudah ditutup.",
      data: null,
    };
  }

  revalidateSubsidyPaths(access.ctx.koperasi.slug);
  return {
    success: true,
    message: `Batch "${updated.batchName}" berhasil ditutup.`,
    data: { id: updated.id },
  };
}

/**
 * Creates or updates a commodity in the caller's KDKMP catalog.
 * Restricted to `ADMIN` and `SUPERADMIN`.
 */
export async function upsertCommodityAction(
  formData: FormData,
): Promise<ActionResult<CommodityItem>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const id = getFormString(formData, "id");
  const rawCode = getFormString(formData, "code");
  const name = getFormString(formData, "name");
  const unit = getFormString(formData, "unit");
  const defaultPrice = Number(getFormString(formData, "defaultPrice"));
  const rtMaxQuota = Number(getFormString(formData, "rtMaxQuota"));
  const umkmMaxQuota = Number(getFormString(formData, "umkmMaxQuota"));
  const parsedRtMonthly = parseOptionalMonthlyQuota(
    getFormString(formData, "rtMonthlyQuota"),
  );
  const parsedUmkmMonthly = parseOptionalMonthlyQuota(
    getFormString(formData, "umkmMonthlyQuota"),
  );
  const quotaPeriod =
    getFormString(formData, "quotaPeriod") === "per_batch"
      ? "per_batch"
      : "rolling_7d";
  const requireOfficialKk = getFormBoolean(formData, "requireOfficialKk");
  const enableMapCompanion = getFormBoolean(formData, "enableMapCompanion");
  const isActiveRaw = getFormString(formData, "isActive");
  const isActive = isActiveRaw !== "false" && isActiveRaw !== "0";

  const code = normalizeCommodityCode(rawCode || name);
  if (code.length < 2 || code.length > 40) {
    return {
      success: false,
      message: "Kode komoditas tidak valid (2–40 huruf/angka/garis bawah).",
      data: null,
    };
  }

  if (!name || name.length > 80 || !unit || unit.length > 30) {
    return {
      success: false,
      message: "Nama komoditas dan satuan wajib diisi.",
      data: null,
    };
  }

  if (
    !Number.isSafeInteger(defaultPrice) ||
    defaultPrice < 0 ||
    !Number.isSafeInteger(rtMaxQuota) ||
    rtMaxQuota <= 0 ||
    !Number.isSafeInteger(umkmMaxQuota) ||
    umkmMaxQuota <= 0
  ) {
    return {
      success: false,
      message: "Harga default (>= 0) dan batas kuota RT/UMKM (> 0) wajib berupa angka bulat.",
      data: null,
    };
  }

  if (!parsedRtMonthly.ok || !parsedUmkmMonthly.ok) {
    return {
      success: false,
      message:
        "Batas kuota bulanan RT/UMKM harus berupa bilangan bulat lebih dari 0 (atau kosongkan jika tidak dibatasi).",
      data: null,
    };
  }

  const rtMonthlyQuota = parsedRtMonthly.value;
  const umkmMonthlyQuota = parsedUmkmMonthly.value;

  const koperasiId = access.ctx.koperasi.id;

  try {
    if (id) {
      if (!isValidUuid(id)) {
        return { success: false, message: "ID komoditas tidak valid.", data: null };
      }

      const [updated] = await db
        .update(commodities)
        .set({
          code,
          name,
          unit,
          defaultPrice,
          rtMaxQuota,
          umkmMaxQuota,
          rtMonthlyQuota,
          umkmMonthlyQuota,
          quotaPeriod,
          requireOfficialKk,
          enableMapCompanion,
          isActive,
          updatedAt: sql`now()`,
        })
        .where(
          and(eq(commodities.id, id), eq(commodities.koperasiId, koperasiId)),
        )
        .returning({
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
        });

      if (!updated) {
        return {
          success: false,
          message: "Komoditas tidak ditemukan.",
          data: null,
        };
      }

      revalidateSubsidyPaths(access.ctx.koperasi.slug);
      return {
        success: true,
        message: `Komoditas "${updated.name}" berhasil diperbarui.`,
        data: { ...updated, hasOpenBatch: false },
      };
    }

    const [created] = await db
      .insert(commodities)
      .values({
        koperasiId,
        code,
        name,
        unit,
        defaultPrice,
        rtMaxQuota,
        umkmMaxQuota,
        rtMonthlyQuota,
        umkmMonthlyQuota,
        quotaPeriod,
        requireOfficialKk,
        enableMapCompanion,
        isActive,
      })
      .returning({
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
      });

    if (!created) {
      return {
        success: false,
        message: "Gagal menambahkan komoditas.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Komoditas "${created.name}" berhasil ditambahkan.`,
      data: { ...created, hasOpenBatch: false },
    };
  } catch (err) {
    if (getPgErrorCode(err) === "23505") {
      return {
        success: false,
        message: `Kode komoditas "${code}" sudah ada di KDKMP ini.`,
        data: null,
      };
    }
    return {
      success: false,
      message: "Gagal menyimpan komoditas.",
      data: null,
    };
  }
}

/**
 * Atomically soft-voids a subsidy transaction and restores stock to its batch.
 */
export async function voidSubsidyTransactionAction(
  formData: FormData,
): Promise<
  ActionResult<{
    transactionId: string;
    restoredQuantity: number;
    remainingStock: number;
    reopened: boolean;
  }>
> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const transactionId = getFormString(formData, "transactionId");
  const reason = getFormString(formData, "reason");
  if (!isValidUuid(transactionId)) {
    return { success: false, message: "ID transaksi tidak valid.", data: null };
  }

  try {
    const result = await db.transaction((tx) =>
      voidSubsidyTransactionTx(tx, {
        koperasiId: access.ctx.koperasi.id,
        transactionId,
        actorEmail: access.ctx.user.email,
        reason,
      }),
    );

    if (!result.ok) {
      return { success: false, message: result.message, data: null };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: result.reopened
        ? `Transaksi dibatalkan (+${result.restoredQuantity} stok dikembalikan) dan batch "${result.batchName}" dibuka kembali.`
        : `Transaksi dibatalkan (+${result.restoredQuantity} stok dikembalikan ke "${result.batchName}").`,
      data: {
        transactionId: result.transactionId,
        restoredQuantity: result.restoredQuantity,
        remainingStock: result.remainingStock,
        reopened: result.reopened,
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal membatalkan transaksi.",
      data: null,
    };
  }
}

/**
 * Queries LPJ transaction history scoped to the caller's KDKMP and timezone.
 */
export async function getTransactionsReportAction(
  formData: FormData,
): Promise<ActionResult<TransactionsReportData>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const koperasiId = access.ctx.koperasi.id;
  const startDate = getFormString(formData, "startDate");
  const endDate = getFormString(formData, "endDate");
  const batchId = getFormString(formData, "batchId");
  const includeVoided = getFormString(formData, "includeVoided") === "true";
  const onlyPendingMap = getFormString(formData, "onlyPendingMap") === "true";

  const { startIso, endIso } = buildDateRangeBoundsIso(
    startDate,
    endDate,
    access.ctx.koperasi.timezone,
  );

  const conditions = [eq(subsidyTransactions.koperasiId, koperasiId)];
  if (!includeVoided || onlyPendingMap) {
    conditions.push(isNull(subsidyTransactions.voidedAt));
  }
  if (onlyPendingMap) {
    conditions.push(eq(subsidyTransactions.mapSyncStatus, "PENDING"));
  }
  if (startIso) {
    conditions.push(gte(subsidyTransactions.createdAt, new Date(startIso)));
  }
  if (endIso) {
    conditions.push(lte(subsidyTransactions.createdAt, new Date(endIso)));
  }
  if (batchId && batchId !== "ALL" && isValidUuid(batchId)) {
    conditions.push(eq(subsidyTransactions.batchId, batchId));
  }

  const rows = await db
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
    .where(and(...conditions))
    .orderBy(desc(subsidyTransactions.createdAt))
    .limit(1000);

  let totalTransactions = 0;
  let totalUnits = 0;
  let totalRevenue = 0;

  const transactions: SubsidyTransactionItem[] = rows.map((row) => {
    if (!row.voidedAt) {
      totalTransactions += 1;
      totalUnits += row.quantity;
      totalRevenue += row.totalPrice;
    }
    return {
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
    };
  });

  return {
    success: true,
    message: "Laporan transaksi berhasil dimuat.",
    data: {
      transactions,
      totalTransactions,
      totalUnits,
      totalRevenue,
    },
  };
}

/**
 * Updates `is_registered_map` flag on a citizen row inside the caller's KDKMP.
 */
export async function setBeneficiaryMapStatusAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; isRegisteredMap: boolean }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const beneficiaryId = getFormString(formData, "beneficiaryId");
  if (!isValidUuid(beneficiaryId)) {
    return { success: false, message: "ID warga tidak valid.", data: null };
  }

  const isRegisteredMap = getFormBoolean(formData, "isRegisteredMap");
  const koperasiId = access.ctx.koperasi.id;

  try {
    const [updated] = await db
      .update(beneficiaries)
      .set({
        isRegisteredMap,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(beneficiaries.id, beneficiaryId),
          eq(beneficiaries.koperasiId, koperasiId),
        ),
      )
      .returning({
        id: beneficiaries.id,
        fullName: beneficiaries.fullName,
        isRegisteredMap: beneficiaries.isRegisteredMap,
      });

    if (!updated) {
      return {
        success: false,
        message: "Data warga tidak ditemukan.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: updated.isRegisteredMap
        ? `"${updated.fullName}" ditandai sudah terdaftar di MAP Pertamina.`
        : `Status MAP Pertamina untuk "${updated.fullName}" dinonaktifkan.`,
      data: {
        id: updated.id,
        isRegisteredMap: updated.isRegisteredMap,
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal memperbarui status MAP Pertamina warga.",
      data: null,
    };
  }
}

/**
 * Marks a non-voided `PENDING` MAP companion transaction as `SYNCED`.
 */
export async function markTransactionMapSyncedAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; mapSyncStatus: "SYNCED"; mapSyncedAt: string }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const transactionId = getFormString(formData, "transactionId");
  if (!isValidUuid(transactionId)) {
    return { success: false, message: "ID transaksi tidak valid.", data: null };
  }

  const koperasiId = access.ctx.koperasi.id;
  const actorEmail = access.ctx.user.email.trim().toLowerCase();

  try {
    const [updated] = await db
      .update(subsidyTransactions)
      .set({
        mapSyncStatus: "SYNCED",
        mapSyncedAt: sql`now()`,
        mapSyncedByEmail: actorEmail,
      })
      .where(
        and(
          eq(subsidyTransactions.id, transactionId),
          eq(subsidyTransactions.koperasiId, koperasiId),
          eq(subsidyTransactions.mapSyncStatus, "PENDING"),
          isNull(subsidyTransactions.voidedAt),
        ),
      )
      .returning({
        id: subsidyTransactions.id,
        mapSyncedAt: subsidyTransactions.mapSyncedAt,
      });

    if (!updated) {
      return {
        success: false,
        message:
          "Transaksi tertunda MAP tidak ditemukan, sudah disinkronkan, atau telah dibatalkan.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: "Transaksi berhasil ditandai sudah dicatat di MAP Pertamina.",
      data: {
        id: updated.id,
        mapSyncStatus: "SYNCED",
        mapSyncedAt: (updated.mapSyncedAt ?? new Date()).toISOString(),
      },
    };
  } catch {
    return {
      success: false,
      message: "Gagal menandai sinkronisasi MAP Pertamina.",
      data: null,
    };
  }
}

/**
 * Permanently deletes a citizen row only when no subsidy or jelantah history exists.
 * Restricted to `ADMIN` and `SUPERADMIN`, scoped strictly to caller's `koperasi_id`.
 */
export async function deleteBeneficiaryAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const requestedSlug = getFormString(formData, "requestedSlug");
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredRole: "ADMIN",
    requiredModule: "subsidi_warga",
  });
  if (!access.ok) return failFromGuard(access.response);

  const beneficiaryId = getFormString(formData, "beneficiaryId");
  if (!isValidUuid(beneficiaryId)) {
    return { success: false, message: "ID warga tidak valid.", data: null };
  }

  const koperasiId = access.ctx.koperasi.id;

  try {
    const [hasSubsidyTx, hasJelantahTx] = await Promise.all([
      db
        .select({ id: subsidyTransactions.id })
        .from(subsidyTransactions)
        .where(
          and(
            eq(subsidyTransactions.koperasiId, koperasiId),
            eq(subsidyTransactions.beneficiaryId, beneficiaryId),
          ),
        )
        .limit(1),
      db
        .select({ id: jelantahLedger.id })
        .from(jelantahLedger)
        .where(
          and(
            eq(jelantahLedger.koperasiId, koperasiId),
            eq(jelantahLedger.beneficiaryId, beneficiaryId),
          ),
        )
        .limit(1),
    ]);

    if (hasSubsidyTx.length > 0 || hasJelantahTx.length > 0) {
      return {
        success: false,
        message:
          "Warga ini sudah memiliki riwayat transaksi subsidi atau jelantah sehingga tidak dapat dihapus permanen demi arsip LPJ. Gunakan opsi Nonaktifkan pada menu Ubah.",
        data: null,
      };
    }

    const [deleted] = await db
      .delete(beneficiaries)
      .where(
        and(
          eq(beneficiaries.id, beneficiaryId),
          eq(beneficiaries.koperasiId, koperasiId),
        ),
      )
      .returning({
        id: beneficiaries.id,
        fullName: beneficiaries.fullName,
      });

    if (!deleted) {
      return {
        success: false,
        message: "Data warga tidak ditemukan.",
        data: null,
      };
    }

    revalidateSubsidyPaths(access.ctx.koperasi.slug);
    return {
      success: true,
      message: `Data warga "${deleted.fullName}" berhasil dihapus.`,
      data: { id: deleted.id },
    };
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";
    if (code === "23503") {
      return {
        success: false,
        message:
          "Warga ini sudah memiliki riwayat transaksi subsidi atau jelantah sehingga tidak dapat dihapus permanen demi arsip LPJ. Gunakan opsi Nonaktifkan pada menu Ubah.",
        data: null,
      };
    }
    return {
      success: false,
      message: "Gagal menghapus data warga.",
      data: null,
    };
  }
}

/**
 * Public privacy-preserving quota check for `/desa/[slug]`.
 * Never returns `no_kk`, address, other family members, or transaction history.
 */
export async function checkPublicQuotaAction(
  formData: FormData,
): Promise<ActionResult<PublicQuotaFound>> {
  const slug = getFormString(formData, "slug").toLowerCase();
  const cleanNik = getFormString(formData, "nik").replace(/\D/g, "");

  if (!isValidSlug(slug)) {
    return {
      success: false,
      message: "Layanan cek kuota tidak tersedia.",
      data: null,
    };
  }

  if (cleanNik.length !== 16) {
    return {
      success: false,
      message: "NIK harus terdiri dari tepat 16 digit angka.",
      data: null,
    };
  }

  const hdrs = await headers();
  const clientIp = extractClientIp(hdrs);

  const [minuteLimit, hourLimit] = await Promise.all([
    consumeRateLimit({
      key: `pub-quota:m:${clientIp}:${slug}`,
      maxRequests: PUBLIC_QUOTA_MINUTE_MAX,
      windowMs: PUBLIC_QUOTA_MINUTE_WINDOW_MS,
    }),
    consumeRateLimit({
      key: `pub-quota:h:${clientIp}`,
      maxRequests: PUBLIC_QUOTA_HOUR_MAX,
      windowMs: PUBLIC_QUOTA_HOUR_WINDOW_MS,
    }),
  ]);

  if (!minuteLimit.allowed || !hourLimit.allowed) {
    const waitMsg = !minuteLimit.allowed
      ? `Terlalu banyak percobaan cek NIK. Silakan tunggu ${minuteLimit.retryAfterSeconds} detik lalu coba kembali.`
      : "Batas pengecekan per jam telah tercapai. Silakan coba beberapa saat lagi.";
    return {
      success: false,
      message: waitMsg,
      data: null,
    };
  }

  const [koperasi] = await db
    .select({
      id: koperasis.id,
      timezone: koperasis.timezone,
      isActive: koperasis.isActive,
      enabledModules: koperasis.enabledModules,
    })
    .from(koperasis)
    .where(eq(koperasis.slug, slug))
    .limit(1);

  const parsedModules = koperasi
    ? parseEnabledModules(koperasi.enabledModules)
    : null;
  if (
    !koperasi ||
    !koperasi.isActive ||
    !parsedModules ||
    !isModuleEnabled(parsedModules, "subsidi_warga")
  ) {
    return {
      success: false,
      message: "Data tidak ditemukan atau layanan sedang tidak tersedia.",
      data: null,
    };
  }

  const jelantahEnabled = isModuleEnabled(parsedModules, "bank_jelantah");

  const [beneficiary] = await db
    .select({
      id: beneficiaries.id,
      noKk: beneficiaries.noKk,
      fullName: beneficiaries.fullName,
      rtRw: beneficiaries.rtRw,
      category: beneficiaries.category,
      weeklyQuota: beneficiaries.weeklyQuota,
    })
    .from(beneficiaries)
    .where(
      and(
        eq(beneficiaries.koperasiId, koperasi.id),
        eq(beneficiaries.nik, cleanNik),
        eq(beneficiaries.isActive, true),
      ),
    )
    .limit(1);

  if (!beneficiary) {
    return {
      success: false,
      message: "Data tidak ditemukan atau layanan sedang tidak tersedia.",
      data: null,
    };
  }

  const hasKk = isValidNoKk(beneficiary.noKk);

  const openBatches = await db
    .select({
      id: stockBatches.id,
      commodityId: stockBatches.commodityId,
      batchName: stockBatches.batchName,
      price: stockBatches.price,
      remainingStock: stockBatches.remainingStock,
      quotaMode: stockBatches.quotaMode,
      commodityName: commodities.name,
      unit: commodities.unit,
      rtMaxQuota: commodities.rtMaxQuota,
      umkmMaxQuota: commodities.umkmMaxQuota,
      rtMonthlyQuota: commodities.rtMonthlyQuota,
      umkmMonthlyQuota: commodities.umkmMonthlyQuota,
      quotaPeriod: commodities.quotaPeriod,
      requireOfficialKk: commodities.requireOfficialKk,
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

  const jelantahPointsRow = jelantahEnabled
    ? await db
        .select({
          balance: sql<number>`COALESCE(SUM(${jelantahLedger.points}), 0)::integer`,
        })
        .from(jelantahLedger)
        .where(
          and(
            eq(jelantahLedger.koperasiId, koperasi.id),
            eq(jelantahLedger.beneficiaryId, beneficiary.id),
            isNull(jelantahLedger.voidedAt),
          ),
        )
    : null;
  const jelantahPoints = jelantahPointsRow
    ? Math.max(0, Number(jelantahPointsRow[0]?.balance ?? 0))
    : undefined;

  const nikMasked = maskNikForPublic(cleanNik);

  if (openBatches.length === 0) {
    return {
      success: true,
      message: "Data warga ditemukan, namun belum ada batch subsidi yang dibuka.",
      data: {
        fullName: beneficiary.fullName,
        nikMasked,
        rtRw: beneficiary.rtRw,
        category: beneficiary.category,
        hasKk,
        ...(jelantahPoints !== undefined ? { jelantahPoints } : {}),
        quotas: [],
      },
    };
  }

  const openBatchIds = openBatches.map((b) => b.id);
  const monthlyCommodityIds = [
    ...new Set(
      openBatches
        .filter(
          (b) =>
            (b.rtMonthlyQuota !== null && b.rtMonthlyQuota > 0) ||
            (b.umkmMonthlyQuota !== null && b.umkmMonthlyQuota > 0),
        )
        .map((b) => b.commodityId),
    ),
  ];
  const monthBounds =
    monthlyCommodityIds.length > 0
      ? buildMonthRangeBoundsIso(koperasi.timezone)
      : null;
  const rollingCommodityIds = [
    ...new Set(
      openBatches
        .filter((b) => b.quotaPeriod === "rolling_7d")
        .map((b) => b.commodityId),
    ),
  ];
  const rollingBounds =
    rollingCommodityIds.length > 0
      ? buildRollingSevenDayBoundsIso(koperasi.timezone)
      : null;

  let familyIds = [beneficiary.id];
  if (hasKk) {
    const familyRows = await db
      .select({ id: beneficiaries.id })
      .from(beneficiaries)
      .where(
        and(
          eq(beneficiaries.koperasiId, koperasi.id),
          eq(beneficiaries.noKk, beneficiary.noKk),
        ),
      );
    familyIds = familyRows.map((row) => row.id);
  }

  const [
    selfBatchUsage,
    familyBatchUsage,
    ktpAllTimeUsage,
    selfMonthUsage,
    familyMonthUsage,
    selfRollingUsage,
    familyRollingUsage,
  ] = await Promise.all([
    db
      .select({
        batchId: subsidyTransactions.batchId,
        used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
      })
      .from(subsidyTransactions)
      .where(
        and(
          eq(subsidyTransactions.koperasiId, koperasi.id),
          eq(subsidyTransactions.beneficiaryId, beneficiary.id),
          inArray(subsidyTransactions.batchId, openBatchIds),
          isNull(subsidyTransactions.voidedAt),
        ),
      )
      .groupBy(subsidyTransactions.batchId),
    hasKk
      ? db
          .select({
            batchId: subsidyTransactions.batchId,
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          })
          .from(subsidyTransactions)
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              inArray(subsidyTransactions.beneficiaryId, familyIds),
              inArray(subsidyTransactions.batchId, openBatchIds),
              isNull(subsidyTransactions.voidedAt),
            ),
          )
          .groupBy(subsidyTransactions.batchId)
      : Promise.resolve([]),
    !hasKk
      ? db
          .select({
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          })
          .from(subsidyTransactions)
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              eq(subsidyTransactions.beneficiaryId, beneficiary.id),
              isNull(subsidyTransactions.voidedAt),
            ),
          )
      : Promise.resolve([]),
    monthBounds
      ? db
          .select({
            commodityId: stockBatches.commodityId,
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          })
          .from(subsidyTransactions)
          .innerJoin(
            stockBatches,
            and(
              eq(stockBatches.id, subsidyTransactions.batchId),
              eq(stockBatches.koperasiId, koperasi.id),
            ),
          )
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              eq(subsidyTransactions.beneficiaryId, beneficiary.id),
              inArray(stockBatches.commodityId, monthlyCommodityIds),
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
          )
          .groupBy(stockBatches.commodityId)
      : Promise.resolve([]),
    hasKk && monthBounds
      ? db
          .select({
            commodityId: stockBatches.commodityId,
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
          })
          .from(subsidyTransactions)
          .innerJoin(
            stockBatches,
            and(
              eq(stockBatches.id, subsidyTransactions.batchId),
              eq(stockBatches.koperasiId, koperasi.id),
            ),
          )
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              inArray(subsidyTransactions.beneficiaryId, familyIds),
              inArray(stockBatches.commodityId, monthlyCommodityIds),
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
          )
          .groupBy(stockBatches.commodityId)
      : Promise.resolve([]),
    rollingBounds
      ? db
          .select({
            commodityId: stockBatches.commodityId,
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
            earliest: sql<string | null>`MIN(${subsidyTransactions.createdAt})`,
          })
          .from(subsidyTransactions)
          .innerJoin(
            stockBatches,
            and(
              eq(stockBatches.id, subsidyTransactions.batchId),
              eq(stockBatches.koperasiId, koperasi.id),
            ),
          )
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              eq(subsidyTransactions.beneficiaryId, beneficiary.id),
              inArray(stockBatches.commodityId, rollingCommodityIds),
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
          )
          .groupBy(stockBatches.commodityId)
      : Promise.resolve([]),
    hasKk && rollingBounds
      ? db
          .select({
            commodityId: stockBatches.commodityId,
            used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
            earliest: sql<string | null>`MIN(${subsidyTransactions.createdAt})`,
          })
          .from(subsidyTransactions)
          .innerJoin(
            stockBatches,
            and(
              eq(stockBatches.id, subsidyTransactions.batchId),
              eq(stockBatches.koperasiId, koperasi.id),
            ),
          )
          .where(
            and(
              eq(subsidyTransactions.koperasiId, koperasi.id),
              inArray(subsidyTransactions.beneficiaryId, familyIds),
              inArray(stockBatches.commodityId, rollingCommodityIds),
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
          )
          .groupBy(stockBatches.commodityId)
      : Promise.resolve([]),
  ]);

  const selfUsedMap = new Map(
    selfBatchUsage.map((row) => [row.batchId, Number(row.used)]),
  );
  const familyUsedMap = new Map(
    familyBatchUsage.map((row) => [row.batchId, Number(row.used)]),
  );
  const selfMonthUsedMap = new Map(
    selfMonthUsage.map((row) => [row.commodityId, Number(row.used)]),
  );
  const familyMonthUsedMap = new Map(
    familyMonthUsage.map((row) => [row.commodityId, Number(row.used)]),
  );
  const selfRollingMap = new Map(
    selfRollingUsage.map((row) => [
      row.commodityId,
      { used: Number(row.used), earliest: row.earliest },
    ]),
  );
  const familyRollingMap = new Map(
    familyRollingUsage.map((row) => [
      row.commodityId,
      { used: Number(row.used), earliest: row.earliest },
    ]),
  );
  const allTimeKtpUsed = Number(ktpAllTimeUsage[0]?.used ?? 0);

  const quotas: PublicCommodityQuota[] = openBatches.map((batch) => {
    const commBounds = {
      rtMaxQuota: batch.rtMaxQuota,
      umkmMaxQuota: batch.umkmMaxQuota,
    };
    const commMonthlyBounds = {
      rtMonthlyQuota: batch.rtMonthlyQuota,
      umkmMonthlyQuota: batch.umkmMonthlyQuota,
    };
    const requiresOfficialKkBlocked = batch.requireOfficialKk && !hasKk;
    const maxMonthlyQuota = resolveMonthlyQuota(
      beneficiary.category,
      commMonthlyBounds,
    );

    let maxQuota: number;
    let used: number;
    let usedInMonth = 0;
    let earliestInRolling: string | null = null;

    if (batch.quotaMode === "per_ktp") {
      maxQuota = resolveMaxQuota(
        beneficiary.category,
        commBounds,
        beneficiary.weeklyQuota,
      );
      if (batch.quotaPeriod === "rolling_7d") {
        const rolling = selfRollingMap.get(batch.commodityId);
        used = rolling?.used ?? 0;
        earliestInRolling = rolling?.earliest ?? null;
      } else {
        used = selfUsedMap.get(batch.id) ?? 0;
      }
      usedInMonth = selfMonthUsedMap.get(batch.commodityId) ?? 0;
    } else if (!hasKk) {
      maxQuota = 1;
      used = allTimeKtpUsed;
      usedInMonth = 0;
    } else {
      maxQuota = resolveMaxQuota(
        beneficiary.category,
        commBounds,
        beneficiary.weeklyQuota,
      );
      if (batch.quotaPeriod === "rolling_7d") {
        const rolling = familyRollingMap.get(batch.commodityId);
        used = rolling?.used ?? 0;
        earliestInRolling = rolling?.earliest ?? null;
      } else {
        used = familyUsedMap.get(batch.id) ?? 0;
      }
      usedInMonth = familyMonthUsedMap.get(batch.commodityId) ?? 0;
    }

    const effective = resolveEffectiveQuota({
      maxBatchQuota: maxQuota,
      usedInBatch: used,
      maxMonthlyQuota: !hasKk && batch.quotaMode === "per_kk" ? null : maxMonthlyQuota,
      usedInMonth,
    });
    const nextAvailableLabel =
      !requiresOfficialKkBlocked &&
      batch.quotaPeriod === "rolling_7d" &&
      effective.remainingBatch === 0 &&
      effective.remainingMonth !== 0 &&
      (batch.quotaMode === "per_ktp" || hasKk)
        ? computeCooldownNextAvailableLabel(earliestInRolling, koperasi.timezone)
        : null;

    return {
      batchId: batch.id,
      batchName: batch.batchName,
      commodityName: batch.commodityName,
      unit: batch.unit,
      quotaMode: batch.quotaMode,
      quotaPeriod: batch.quotaPeriod,
      price: batch.price,
      maxQuota,
      used,
      remaining: requiresOfficialKkBlocked ? 0 : effective.effectiveRemaining,
      maxMonthlyQuota,
      usedInMonth,
      remainingMonth: effective.remainingMonth,
      nextAvailableLabel,
      requiresOfficialKkBlocked,
      remainingStock: batch.remainingStock,
    };
  });

  return {
    success: true,
    message: "Data kuota berhasil ditemukan.",
    data: {
      fullName: beneficiary.fullName,
      nikMasked,
      rtRw: beneficiary.rtRw,
      category: beneficiary.category,
      hasKk,
      ...(jelantahPoints !== undefined ? { jelantahPoints } : {}),
      quotas,
    },
  };
}
