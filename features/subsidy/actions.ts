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
  lte,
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
  buildTempNoKk,
  isValidNoKk,
  normalizeCommodityCode,
  resolveMaxQuota,
  resolveNoKkForSingleUpsert,
  validateBeneficiaryInput,
  validateFamilyBulkInput,
} from "./helpers";
import type {
  ActiveBatchItem,
  AdminBeneficiarySearchItem,
  BeneficiaryFilterMode,
  CommodityItem,
  ManagedBeneficiaryItem,
  PublicCommodityQuota,
  PublicQuotaFound,
  QuotaMode,
  SubsidyTransactionItem,
  TransactionsReportData,
} from "./types";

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

  if (rawQuery.length < 2 || (!cleanSearch && digitsOnly.length < 2)) {
    return {
      success: true,
      message: "Masukkan minimal 2 karakter nama atau digit NIK/No. KK.",
      data: [],
    };
  }

  const pattern = `%${cleanSearch}%`;
  const digitPattern = `%${digitsOnly}%`;

  const searchFilter =
    digitsOnly.length >= 2 && cleanSearch !== digitsOnly
      ? or(
          ilike(beneficiaries.fullName, pattern),
          like(beneficiaries.nik, digitPattern),
          like(beneficiaries.noKk, digitPattern),
        )
      : digitsOnly.length >= 2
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
      category: beneficiaries.category,
      weeklyQuota: beneficiaries.weeklyQuota,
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
      price: stockBatches.price,
      quotaMode: stockBatches.quotaMode,
      unit: commodities.unit,
      rtMaxQuota: commodities.rtMaxQuota,
      umkmMaxQuota: commodities.umkmMaxQuota,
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
          category: b.category,
          hasValidKk,
          quotaMode: "per_kk",
          maxQuota: b.weeklyQuota,
          usedQuota: 0,
          remainingQuota: 0,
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

  if (activeBatch.quotaMode === "per_ktp") {
    const ids = matched.map((b) => b.id);
    const usageRows = await db
      .select({
        beneficiaryId: subsidyTransactions.beneficiaryId,
        used: sql<number>`COALESCE(SUM(${subsidyTransactions.quantity}), 0)::integer`,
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
      .groupBy(subsidyTransactions.beneficiaryId);

    const usedMap = new Map(
      usageRows.map((row) => [row.beneficiaryId, Number(row.used)]),
    );

    const results: AdminBeneficiarySearchItem[] = matched.map((b) => {
      const hasValidKk = isValidNoKk(b.noKk);
      const maxQuota = resolveMaxQuota(b.category, commBounds, b.weeklyQuota);
      const usedQuota = usedMap.get(b.id) ?? 0;
      const remainingQuota = Math.max(0, maxQuota - usedQuota);
      return {
        id: b.id,
        nik: b.nik,
        noKk: hasValidKk ? b.noKk : null,
        nikLastFour: b.nik.slice(-4),
        fullName: b.fullName,
        rtRw: b.rtRw,
        category: b.category,
        hasValidKk,
        quotaMode: "per_ktp",
        maxQuota,
        usedQuota,
        remainingQuota,
        unit: activeBatch.unit,
        batchPrice: activeBatch.price,
        quotaLockMessage:
          remainingQuota <= 0
            ? `Kuota KTP habis: ${b.fullName} sudah mengambil ${usedQuota}/${maxQuota} ${activeBatch.unit} pada batch ini.`
            : null,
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
  if (allFamilyIds.length > 0) {
    const txRows = await db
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
      .orderBy(desc(subsidyTransactions.createdAt));

    for (const tx of txRows) {
      const list = familyTxsByBenId.get(tx.beneficiaryId) ?? [];
      list.push(tx);
      familyTxsByBenId.set(tx.beneficiaryId, list);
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
      const usedAllTime = ktpOnlyUsedMap.get(b.id) ?? 0;
      const remaining = Math.max(0, 1 - usedAllTime);
      return {
        id: b.id,
        nik: b.nik,
        noKk: null,
        nikLastFour: b.nik.slice(-4),
        fullName: b.fullName,
        rtRw: b.rtRw,
        category: b.category,
        hasValidKk: false,
        quotaMode: "per_kk",
        maxQuota: 1,
        usedQuota: usedAllTime,
        remainingQuota: remaining,
        unit: activeBatch.unit,
        batchPrice: activeBatch.price,
        quotaLockMessage:
          remaining <= 0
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
    const maxQuota = resolveMaxQuota(b.category, commBounds, b.weeklyQuota);
    const remainingQuota = Math.max(0, maxQuota - usedQuota);

    let quotaLockMessage: string | null = null;
    if (remainingQuota <= 0 && familyTxs.length > 0) {
      const taker =
        family.find((m) => m.id === familyTxs[0]?.beneficiaryId) ?? b;
      quotaLockMessage = `Kuota KK habis: jatah keluarga sudah diambil oleh ${taker.fullName} (NIK akhir: ${taker.nik.slice(-4)}).`;
    }

    return {
      id: b.id,
      nik: b.nik,
      noKk: b.noKk,
      nikLastFour: b.nik.slice(-4),
      fullName: b.fullName,
      rtRw: b.rtRw,
      category: b.category,
      hasValidKk: true,
      quotaMode: "per_kk",
      maxQuota,
      usedQuota,
      remainingQuota,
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
): Promise<ActionResult<{ id: string }>> {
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
      .select({ noKk: beneficiaries.noKk })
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

    const [saved] = await db
      .insert(beneficiaries)
      .values({
        koperasiId,
        nik,
        noKk: storedNoKk,
        fullName,
        rtRw,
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
): Promise<ActionResult<ManagedBeneficiaryItem>> {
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
    const [updated] = await db
      .update(beneficiaries)
      .set({
        nik,
        noKk: storedNoKk,
        fullName,
        rtRw,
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

  const { startIso, endIso } = buildDateRangeBoundsIso(
    startDate,
    endDate,
    access.ctx.koperasi.timezone,
  );

  const conditions = [eq(subsidyTransactions.koperasiId, koperasiId)];
  if (!includeVoided) {
    conditions.push(isNull(subsidyTransactions.voidedAt));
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
      batchName: stockBatches.batchName,
      price: stockBatches.price,
      remainingStock: stockBatches.remainingStock,
      quotaMode: stockBatches.quotaMode,
      commodityName: commodities.name,
      unit: commodities.unit,
      rtMaxQuota: commodities.rtMaxQuota,
      umkmMaxQuota: commodities.umkmMaxQuota,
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

  const [selfBatchUsage, familyBatchUsage, ktpAllTimeUsage] = await Promise.all([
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
  ]);

  const selfUsedMap = new Map(
    selfBatchUsage.map((row) => [row.batchId, Number(row.used)]),
  );
  const familyUsedMap = new Map(
    familyBatchUsage.map((row) => [row.batchId, Number(row.used)]),
  );
  const allTimeKtpUsed = Number(ktpAllTimeUsage[0]?.used ?? 0);

  const quotas: PublicCommodityQuota[] = openBatches.map((batch) => {
    const commBounds = {
      rtMaxQuota: batch.rtMaxQuota,
      umkmMaxQuota: batch.umkmMaxQuota,
    };

    let maxQuota: number;
    let used: number;

    if (batch.quotaMode === "per_ktp") {
      maxQuota = resolveMaxQuota(
        beneficiary.category,
        commBounds,
        beneficiary.weeklyQuota,
      );
      used = selfUsedMap.get(batch.id) ?? 0;
    } else if (!hasKk) {
      maxQuota = 1;
      used = allTimeKtpUsed;
    } else {
      maxQuota = resolveMaxQuota(
        beneficiary.category,
        commBounds,
        beneficiary.weeklyQuota,
      );
      used = familyUsedMap.get(batch.id) ?? 0;
    }

    return {
      batchId: batch.id,
      batchName: batch.batchName,
      commodityName: batch.commodityName,
      unit: batch.unit,
      quotaMode: batch.quotaMode,
      price: batch.price,
      maxQuota,
      used,
      remaining: Math.max(0, maxQuota - used),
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
