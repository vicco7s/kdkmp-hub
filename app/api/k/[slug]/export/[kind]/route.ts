import { NextResponse } from "next/server";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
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
  jelantahCollectorSales,
  jelantahLedger,
  jelantahRewardItems,
  stbDocuments,
  stockBatches,
  subsidyTransactions,
} from "@/db/schema";
import { buildDateRangeBoundsIso, isValidNoKk } from "@/features/subsidy/helpers";
import type { BeneficiaryFilterMode } from "@/features/subsidy/types";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import type { ModuleKey } from "@/lib/auth/modules";
import {
  buildBeneficiaryTemplateWorkbook,
  buildBeneficiariesWorkbook,
  buildJelantahWorkbook,
  buildStbWorkbook,
  buildSubsidyLpjWorkbook,
} from "@/lib/export/excel";
import { isValidUuid } from "@/lib/format";
import { consumeRateLimit } from "@/lib/security/rate-limit";

type ExportKind = "subsidi-lpj" | "warga" | "warga-template" | "jelantah" | "stb";

const EXPORT_MODULE_MAP: Record<ExportKind, ModuleKey> = {
  "subsidi-lpj": "subsidi_warga",
  warga: "subsidi_warga",
  "warga-template": "subsidi_warga",
  jelantah: "bank_jelantah",
  stb: "dokumen",
};

const MAX_EXPORT_ROWS = 5000;

function isExportKind(raw: string): raw is ExportKind {
  return (
    raw === "subsidi-lpj" ||
    raw === "warga" ||
    raw === "warga-template" ||
    raw === "jelantah" ||
    raw === "stb"
  );
}

function xlsxResponse(bytes: Uint8Array, filename: string): NextResponse {
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, private",
    },
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; kind: string }> },
): Promise<NextResponse> {
  const { slug, kind } = await context.params;
  if (!isExportKind(kind)) {
    return NextResponse.json(
      { error: "Jenis laporan export tidak dikenal." },
      { status: 400 },
    );
  }

  const access = await requireKoperasiActionAccess({
    requestedSlug: slug,
    requiredRole: kind === "warga" || kind === "subsidi-lpj" ? "ADMIN" : undefined,
    requiredModule: EXPORT_MODULE_MAP[kind],
  });
  if (!access.ok) {
    return NextResponse.json(
      { error: access.response.message },
      { status: 403 },
    );
  }

  const rate = await consumeRateLimit({
    key: `export:${access.ctx.user.userId}`,
    maxRequests: 10,
    windowMs: 5 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error:
          "Terlalu banyak permintaan unduhan. Silakan tunggu beberapa menit lalu coba lagi.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  const { koperasi } = access.ctx;
  const koperasiId = koperasi.id;
  const searchParams = new URL(request.url).searchParams;
  const dateStamp = new Date().toISOString().slice(0, 10);

  try {
    if (kind === "warga-template") {
      const bytes = await buildBeneficiaryTemplateWorkbook(koperasi.name);
      return xlsxResponse(bytes, `template-data-warga-${koperasi.slug}.xlsx`);
    }

    if (kind === "subsidi-lpj") {
      const startDate = searchParams.get("startDate") ?? "";
      const endDate = searchParams.get("endDate") ?? "";
      const batchId = searchParams.get("batchId") ?? "";
      const includeVoided = searchParams.get("includeVoided") === "true";

      const { startIso, endIso } = buildDateRangeBoundsIso(
        startDate,
        endDate,
        koperasi.timezone,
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
          createdAt: subsidyTransactions.createdAt,
          batchId: subsidyTransactions.batchId,
          batchName: stockBatches.batchName,
          commodityName: commodities.name,
          fullName: beneficiaries.fullName,
          nik: beneficiaries.nik,
          noKk: beneficiaries.noKk,
          rtRw: beneficiaries.rtRw,
          category: beneficiaries.category,
          quantity: subsidyTransactions.quantity,
          unit: commodities.unit,
          unitPrice: subsidyTransactions.unitPrice,
          totalPrice: subsidyTransactions.totalPrice,
          operatorEmail: subsidyTransactions.operatorEmail,
          voidedAt: subsidyTransactions.voidedAt,
          voidReason: subsidyTransactions.voidReason,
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
        .limit(MAX_EXPORT_ROWS);

      const bytes = await buildSubsidyLpjWorkbook({
        koperasiName: koperasi.name,
        timezone: koperasi.timezone,
        rows: rows.map((row) => ({
          ...row,
          noKk: isValidNoKk(row.noKk) ? row.noKk : null,
          createdAt: row.createdAt.toISOString(),
          voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
        })),
      });

      return xlsxResponse(bytes, `lpj-subsidi-${koperasi.slug}-${dateStamp}.xlsx`);
    }

    if (kind === "warga") {
      const rawFilter = searchParams.get("filter") ?? "all";
      const filterMode: BeneficiaryFilterMode =
        rawFilter === "ktp_only" || rawFilter === "umkm" || rawFilter === "inactive"
          ? rawFilter
          : "all";
      const rawQuery = (searchParams.get("query") ?? "").trim();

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

      const rows = await db
        .select({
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
        .where(and(...conditions))
        .orderBy(asc(beneficiaries.fullName))
        .limit(MAX_EXPORT_ROWS);

      const bytes = await buildBeneficiariesWorkbook({
        koperasiName: koperasi.name,
        timezone: koperasi.timezone,
        rows: rows.map((row) => {
          const validKk = isValidNoKk(row.noKk);
          return {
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
        }),
      });

      return xlsxResponse(bytes, `data-warga-${koperasi.slug}-${dateStamp}.xlsx`);
    }

    if (kind === "jelantah") {
      const includeVoided = searchParams.get("includeVoided") === "true";

      const [
        ledgerRows,
        saleRows,
        depositedRow,
        soldRow,
        circulatingRow,
      ] = await Promise.all([
        db
          .select({
            createdAt: jelantahLedger.createdAt,
            fullName: beneficiaries.fullName,
            nik: beneficiaries.nik,
            entryType: jelantahLedger.entryType,
            liters: jelantahLedger.liters,
            rateSnapshot: jelantahLedger.rateSnapshot,
            rewardItemName: jelantahRewardItems.name,
            rewardQty: jelantahLedger.rewardQty,
            points: jelantahLedger.points,
            operatorEmail: jelantahLedger.operatorEmail,
            voidedAt: jelantahLedger.voidedAt,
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
          .where(
            includeVoided
              ? eq(jelantahLedger.koperasiId, koperasiId)
              : and(
                  eq(jelantahLedger.koperasiId, koperasiId),
                  isNull(jelantahLedger.voidedAt),
                ),
          )
          .orderBy(desc(jelantahLedger.createdAt))
          .limit(MAX_EXPORT_ROWS),
        db
          .select({
            createdAt: jelantahCollectorSales.createdAt,
            buyerName: jelantahCollectorSales.buyerName,
            liters: jelantahCollectorSales.liters,
            pricePerLiter: jelantahCollectorSales.pricePerLiter,
            totalAmount: jelantahCollectorSales.totalAmount,
            note: jelantahCollectorSales.note,
            operatorEmail: jelantahCollectorSales.operatorEmail,
            voidedAt: jelantahCollectorSales.voidedAt,
          })
          .from(jelantahCollectorSales)
          .where(
            includeVoided
              ? eq(jelantahCollectorSales.koperasiId, koperasiId)
              : and(
                  eq(jelantahCollectorSales.koperasiId, koperasiId),
                  isNull(jelantahCollectorSales.voidedAt),
                ),
          )
          .orderBy(desc(jelantahCollectorSales.createdAt))
          .limit(MAX_EXPORT_ROWS),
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

      const totalDepositedLiters = Number(depositedRow[0]?.total ?? 0);
      const totalSoldLiters = Number(soldRow[0]?.totalLiters ?? 0);
      const warehouseLiters = Math.max(
        0,
        Math.round((totalDepositedLiters - totalSoldLiters) * 100) / 100,
      );

      const bytes = await buildJelantahWorkbook({
        koperasiName: koperasi.name,
        timezone: koperasi.timezone,
        summary: {
          warehouseLiters,
          totalDepositedLiters,
          totalSoldLiters,
          circulatingPoints: Math.max(0, Number(circulatingRow[0]?.totalPoints ?? 0)),
          collectorRevenue: Number(soldRow[0]?.totalRevenue ?? 0),
        },
        entries: ledgerRows.map((row) => ({
          createdAt: row.createdAt.toISOString(),
          fullName: row.fullName,
          nikLastFour: row.nik.slice(-4),
          entryType: row.entryType,
          liters: row.liters !== null ? Number(row.liters) : null,
          rateSnapshot: row.rateSnapshot,
          rewardItemName: row.rewardItemName,
          rewardQty: row.rewardQty,
          points: row.points,
          operatorEmail: row.operatorEmail,
          voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
          voidReason: row.voidReason,
        })),
        sales: saleRows.map((row) => ({
          createdAt: row.createdAt.toISOString(),
          buyerName: row.buyerName,
          liters: Number(row.liters),
          pricePerLiter: row.pricePerLiter,
          totalAmount: row.totalAmount,
          note: row.note,
          operatorEmail: row.operatorEmail,
          voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
        })),
      });

      return xlsxResponse(bytes, `bank-jelantah-${koperasi.slug}-${dateStamp}.xlsx`);
    }

    // kind === "stb"
    const includeVoided = searchParams.get("includeVoided") === "true";
    const rows = await db
      .select({
        stbNumber: stbDocuments.stbNumber,
        receivedDate: stbDocuments.receivedDate,
        receivedTime: stbDocuments.receivedTime,
        noDo: stbDocuments.noDo,
        noPo: stbDocuments.noPo,
        senderName: stbDocuments.senderName,
        receiverName: stbDocuments.receiverName,
        items: stbDocuments.items,
        operatorEmail: stbDocuments.operatorEmail,
        voidedAt: stbDocuments.voidedAt,
        voidReason: stbDocuments.voidReason,
      })
      .from(stbDocuments)
      .where(
        includeVoided
          ? eq(stbDocuments.koperasiId, koperasiId)
          : and(
              eq(stbDocuments.koperasiId, koperasiId),
              isNull(stbDocuments.voidedAt),
            ),
      )
      .orderBy(desc(stbDocuments.receivedDate), desc(stbDocuments.createdAt))
      .limit(MAX_EXPORT_ROWS);

    const bytes = await buildStbWorkbook({
      koperasiName: koperasi.name,
      timezone: koperasi.timezone,
      rows: rows.map((row) => ({
        ...row,
        voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
      })),
    });

    return xlsxResponse(bytes, `arsip-stb-${koperasi.slug}-${dateStamp}.xlsx`);
  } catch {
    return NextResponse.json(
      { error: "Gagal membuat file Excel. Silakan coba lagi." },
      { status: 500 },
    );
  }
}
