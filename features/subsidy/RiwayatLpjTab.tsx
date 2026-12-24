"use client";

import { useState } from "react";
import {
  Ban,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Search,
  Users,
  Wallet,
  PackageCheck,
  Home,
  X,
} from "lucide-react";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  getTransactionsReportAction,
  voidSubsidyTransactionAction,
} from "./actions";
import { buildLpjCsvContent, formatRupiah } from "./helpers";
import type {
  BatchSummaryOption,
  KoperasiTimezone,
  SubsidyDashboardStats,
  SubsidyTransactionItem,
  SubsidyTrendDay,
} from "./types";

type RiwayatLpjTabProps = {
  slug: string;
  canManage: boolean;
  timezone: KoperasiTimezone;
  stats: SubsidyDashboardStats;
  trend7Days: SubsidyTrendDay[];
  recentTransactions: SubsidyTransactionItem[];
  allBatches: BatchSummaryOption[];
  totalPendingMapCount: number;
  onVoided: (message: string) => void;
};

export function RiwayatLpjTab({
  slug,
  canManage,
  timezone,
  stats,
  trend7Days,
  recentTransactions,
  allBatches,
  totalPendingMapCount,
  onVoided,
}: RiwayatLpjTabProps) {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [batchFilter, setBatchFilter] = useState("ALL");
  const [includeVoided, setIncludeVoided] = useState(false);
  const [onlyPendingMap, setOnlyPendingMap] = useState(false);

  const [reportRows, setReportRows] = useState<SubsidyTransactionItem[] | null>(
    null,
  );
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState("");

  const [voidTarget, setVoidTarget] = useState<SubsidyTransactionItem | null>(
    null,
  );
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  const baseRows = reportRows ?? recentTransactions;
  const pendingMapCount =
    reportRows === null
      ? totalPendingMapCount
      : baseRows.filter(
          (row) => !row.voidedAt && row.mapSyncStatus === "PENDING",
        ).length;
  const displayedRows = onlyPendingMap
    ? baseRows.filter((row) => !row.voidedAt && row.mapSyncStatus === "PENDING")
    : baseRows;
  const maxTrendUnits = Math.max(1, ...trend7Days.map((d) => d.units));

  async function handleFilter(nextOnlyPendingMap?: boolean) {
    const effectiveOnlyPendingMap = nextOnlyPendingMap ?? onlyPendingMap;
    setLoadingReport(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("startDate", startDate);
      fd.set("endDate", endDate);
      fd.set("batchId", batchFilter);
      fd.set("includeVoided", includeVoided ? "true" : "false");
      fd.set("onlyPendingMap", effectiveOnlyPendingMap ? "true" : "false");
      const res = await getTransactionsReportAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setReportRows(res.data.transactions);
    } catch {
      setError("Gagal memuat laporan transaksi.");
    } finally {
      setLoadingReport(false);
    }
  }

  function handleTogglePendingMap(checked: boolean) {
    setOnlyPendingMap(checked);
    if (checked) {
      void handleFilter(true);
      return;
    }
    const hasManualFilters =
      Boolean(startDate) ||
      Boolean(endDate) ||
      batchFilter !== "ALL" ||
      includeVoided;
    if (!hasManualFilters) {
      setReportRows(null);
      setError("");
      return;
    }
    void handleFilter(false);
  }

  function handleExportCsv() {
    const csv = buildLpjCsvContent(displayedRows, timezone);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lpj-subsidi-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleConfirmVoid() {
    if (!voidTarget) return;
    setVoiding(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("transactionId", voidTarget.id);
      fd.set("reason", voidReason.trim());
      const res = await voidSubsidyTransactionAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setVoidTarget(null);
      setVoidReason("");
      setReportRows(null);
      onVoided(res.message);
    } catch {
      setError("Gagal membatalkan transaksi.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-line bg-white p-4 shadow-card-sm">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Total Warga</span>
            <Users aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {stats.totalBeneficiaries}
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-4 shadow-card-sm">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Total KK Resmi</span>
            <Home aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {stats.totalKk}
          </p>
        </div>
        <div className="rounded-3xl bg-brand p-4 text-white shadow-hero">
          <div className="flex items-center justify-between text-white/75">
            <span className="text-xs font-medium">Tersalur Hari Ini</span>
            <PackageCheck aria-hidden="true" className="h-4 w-4 text-brand-accent" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">
            {stats.distributedToday}
          </p>
        </div>
        <div className="rounded-3xl bg-brand p-4 text-white shadow-hero">
          <div className="flex items-center justify-between text-white/75">
            <span className="text-xs font-medium">Pendapatan Hari Ini</span>
            <Wallet aria-hidden="true" className="h-4 w-4 text-brand-accent" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-brand-accent sm:text-2xl">
            {formatRupiah(stats.revenueToday)}
          </p>
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-white p-5 shadow-card-sm">
        <h2 className="text-sm font-bold text-ink">
          Tren Penyaluran 7 Hari Terakhir
        </h2>
        <div className="mt-4 grid h-40 grid-cols-7 items-end gap-2 sm:gap-3">
          {trend7Days.map((day) => {
            const heightPct = Math.round((day.units / maxTrendUnits) * 100);
            return (
              <div
                className="flex h-full flex-col items-center justify-end gap-1.5"
                key={day.dateKey}
                title={`${day.fullDateLabel}: ${day.units} unit (${formatRupiah(day.revenue)})`}
              >
                <span className="text-[11px] font-bold tabular-nums text-ink">
                  {day.units}
                </span>
                <div className="flex h-24 w-full items-end rounded-xl bg-field p-1">
                  <div
                    className="w-full rounded-lg bg-brand transition-all"
                    style={{
                      height: day.units > 0 ? `${Math.max(10, heightPct)}%` : "0%",
                    }}
                  />
                </div>
                <span className="text-[11px] font-medium text-ink-subtle">
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-4 rounded-3xl border border-line bg-white p-4 shadow-card-sm sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Riwayat & Laporan LPJ
            </h2>
            <p className="text-xs text-slate-600">
              Menampilkan {displayedRows.length} transaksi.
            </p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <a
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
                download
                href={`/api/k/${slug}/export/subsidi-lpj?${new URLSearchParams({
                  ...(startDate ? { startDate } : {}),
                  ...(endDate ? { endDate } : {}),
                  ...(batchFilter && batchFilter !== "ALL"
                    ? { batchId: batchFilter }
                    : {}),
                  ...(includeVoided ? { includeVoided: "true" } : {}),
                }).toString()}`}
              >
                <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
                <span>Unduh Excel (.xlsx)</span>
              </a>
              <button
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft px-4 text-xs font-bold text-brand hover:bg-brand-border/30 disabled:opacity-50"
                disabled={displayedRows.length === 0}
                onClick={handleExportCsv}
                type="button"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                <span>Unduh CSV</span>
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto]">
          <input
            aria-label="Tanggal mulai"
            className="h-11 rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => setStartDate(e.target.value)}
            type="date"
            value={startDate}
          />
          <input
            aria-label="Tanggal akhir"
            className="h-11 rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => setEndDate(e.target.value)}
            type="date"
            value={endDate}
          />
          <select
            aria-label="Filter batch"
            className="h-11 rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => setBatchFilter(e.target.value)}
            value={batchFilter}
          >
            <option value="ALL">Semua Batch</option>
            {allBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.batchName} ({b.commodityName})
              </option>
            ))}
          </select>
          <button
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            disabled={loadingReport}
            onClick={() => void handleFilter()}
            type="button"
          >
            {loadingReport ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Search aria-hidden="true" className="h-4 w-4" />
            )}
            <span>Terapkan</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-muted">
            <input
              checked={includeVoided}
              className="size-4 rounded border-line text-brand focus:ring-brand"
              onChange={(e) => setIncludeVoided(e.target.checked)}
              type="checkbox"
            />
            <span>Tampilkan transaksi yang dibatalkan (void)</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-muted">
            <input
              checked={onlyPendingMap}
              className="size-4 rounded border-line text-brand focus:ring-brand"
              disabled={loadingReport}
              onChange={(e) => handleTogglePendingMap(e.target.checked)}
              type="checkbox"
            />
            <span>Belum Input MAP</span>
            <span
              className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                pendingMapCount > 0
                  ? "bg-amber-500 text-white"
                  : "bg-field text-ink-muted"
              }`}
            >
              {pendingMapCount}
            </span>
          </label>
        </div>

        {error ? (
          <div
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {displayedRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
            Belum ada riwayat transaksi penyaluran.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4">Waktu</th>
                  <th className="py-3 pr-4">Warga</th>
                  <th className="py-3 pr-4">Batch & Komoditas</th>
                  <th className="py-3 pr-4">Qty & Total</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((row) => (
                  <tr
                    className={row.voidedAt ? "bg-slate-50/70 opacity-75" : ""}
                    key={row.id}
                  >
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {formatDateTimeIndonesia(row.createdAt, timezone)}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-slate-900">{row.fullName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {row.nik} • {row.rtRw}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900">
                        {row.commodityName}
                      </p>
                      <p className="text-xs text-slate-500">{row.batchName}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-slate-900">
                        {row.quantity} {row.unit}
                      </p>
                      <p className="text-xs font-semibold text-brand">
                        {formatRupiah(row.totalPrice)}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      {row.voidedAt ? (
                        <div>
                          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                            Dibatalkan
                          </span>
                          {row.voidReason ? (
                            <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-ink-muted">
                              {row.voidReason}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            Selesai
                          </span>
                          {row.mapSyncStatus === "SYNCED" ? (
                            <span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand">
                              Selesai MAP
                            </span>
                          ) : row.mapSyncStatus === "PENDING" ? (
                            <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                              Belum MAP
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {!row.voidedAt ? (
                        <button
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                          onClick={() => {
                            setVoidTarget(row);
                            setVoidReason("");
                            setError("");
                          }}
                          type="button"
                        >
                          <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Void</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {voidTarget ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-extrabold text-slate-900">
                Batalkan Transaksi (Void)
              </h3>
              <button
                aria-label="Tutup modal pembatalan"
                className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setVoidTarget(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-slate-700">
                Transaksi atas nama{" "}
                <span className="font-bold text-slate-900">
                  {voidTarget.fullName}
                </span>{" "}
                ({voidTarget.quantity} {voidTarget.unit}{" "}
                {voidTarget.commodityName}) akan dibatalkan dan stok batch
                dipulihkan otomatis.
              </p>
              <div>
                <label
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                  htmlFor="void-reason"
                >
                  Alasan Pembatalan
                </label>
                <textarea
                  className="min-h-[88px] w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="void-reason"
                  maxLength={300}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah pilih warga / salah input jumlah..."
                  value={voidReason}
                />
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  onClick={() => setVoidTarget(null)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
                  disabled={voiding || voidReason.trim().length < 3}
                  onClick={handleConfirmVoid}
                  type="button"
                >
                  {voiding ? (
                    <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Ya, Batalkan Transaksi</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
