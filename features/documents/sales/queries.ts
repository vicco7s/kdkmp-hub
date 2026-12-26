import { and, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { koperasis, salesReports, type SalesReportRow } from "@/db/schema";
import {
  MASKED_WEBHOOK_SECRET,
  getMonthDateBounds,
  isValidGasWebAppUrl,
} from "./helpers";
import type {
  ListSalesReportsResult,
  SalesDriveConfigSummary,
  SalesReportItem,
} from "./types";

const MAX_SALES_REPORT_LIST_LIMIT = 62;

function mapRowToSalesReportItem(row: SalesReportRow): SalesReportItem {
  return {
    id: row.id,
    koperasiId: row.koperasiId,
    reportDate: row.reportDate,
    tunai: row.tunai,
    nonTunai: row.nonTunai,
    transfer: row.transfer,
    totalOmzet: row.totalOmzet,
    selisih: row.selisih,
    keterangan: row.keterangan,
    buktiSetoranUrl: row.buktiSetoranUrl,
    buktiStrukUrl: row.buktiStrukUrl,
    buktiEdcUrl: row.buktiEdcUrl,
    catatan: row.catatan,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export { mapRowToSalesReportItem };

/**
 * Loads safe GAS configuration summary for a koperasi.
 * Never returns the raw webhook secret to callers/clients.
 */
export async function getSalesDriveConfigSummary(
  koperasiId: string,
): Promise<SalesDriveConfigSummary> {
  const [row] = await db
    .select({
      webhookUrl: koperasis.salesDriveWebhookUrl,
      hasSecret: sql<boolean>`(${koperasis.salesDriveWebhookSecret} IS NOT NULL AND length(trim(${koperasis.salesDriveWebhookSecret})) > 0)`,
    })
    .from(koperasis)
    .where(eq(koperasis.id, koperasiId))
    .limit(1);

  const webhookUrl = row?.webhookUrl?.trim() ?? "";
  const hasSecret = Boolean(row?.hasSecret);
  const isConfigured = isValidGasWebAppUrl(webhookUrl) && hasSecret;

  return {
    webhookUrl,
    hasSecret,
    maskedSecret: hasSecret ? MASKED_WEBHOOK_SECRET : "",
    isConfigured,
  };
}

/**
 * Lists daily sales reports strictly scoped to `koperasiId`, optionally filtered
 * by a `YYYY-MM` calendar month, along with distinct available months.
 */
export async function listSalesReportsForKoperasi(
  koperasiId: string,
  month?: string,
): Promise<ListSalesReportsResult> {
  const conditions: SQL[] = [eq(salesReports.koperasiId, koperasiId)];
  const trimmedMonth = (month ?? "").trim();
  if (trimmedMonth) {
    const bounds = getMonthDateBounds(trimmedMonth);
    if (bounds) {
      conditions.push(gte(salesReports.reportDate, bounds.startDate));
      conditions.push(lte(salesReports.reportDate, bounds.endDate));
    }
  }

  const [rows, monthRows] = await Promise.all([
    db
      .select()
      .from(salesReports)
      .where(and(...conditions))
      .orderBy(desc(salesReports.reportDate), desc(salesReports.updatedAt))
      .limit(MAX_SALES_REPORT_LIST_LIMIT),
    db
      .select({
        month: sql<string>`distinct to_char(${salesReports.reportDate}, 'YYYY-MM')`,
      })
      .from(salesReports)
      .where(eq(salesReports.koperasiId, koperasiId))
      .orderBy(desc(sql`to_char(${salesReports.reportDate}, 'YYYY-MM')`))
      .limit(36),
  ]);

  const availableMonths = monthRows
    .map((r) => r.month)
    .filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m));

  return {
    items: rows.map(mapRowToSalesReportItem),
    availableMonths,
  };
}
