"use client";

import { useState } from "react";
import {
  Ban,
  Calendar,
  Download,
  FileSpreadsheet,
  Home,
  LoaderCircle,
  PackageCheck,
  Search,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  getTransactionsReportAction,
  voidSubsidyTransactionAction,
} from "./actions";
import {
  buildLpjCsvContent,
  formatRupiah,
  toTimezoneDateKey,
} from "./helpers";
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

type DatePreset = "today" | "7days" | "month" | "reset";

function computePresetRange(
  preset: DatePreset,
  tz: KoperasiTimezone,
): { startDate: string; endDate: string } {
  if (preset === "reset") {
    return { startDate: "", endDate: "" };
  }
  const now = new Date();
  const todayKey = toTimezoneDateKey(now, tz);
  if (preset === "today") {
    return { startDate: todayKey, endDate: todayKey };
  }
  if (preset === "7days") {
    const start = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    return { startDate: toTimezoneDateKey(start, tz), endDate: todayKey };
  }
  return { startDate: `${todayKey.slice(0, 7)}-01`, endDate: todayKey };
}

function formatShortIndoDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const m = months[Number(parts[1]) - 1];
  if (!m) return isoDate;
  return `${Number(parts[2])} ${m} ${parts[0]}`;
}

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
  const [activePreset, setActivePreset] = useState<DatePreset | null>("7days");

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

  async function handleFilter(overrides?: {
    startDate?: string;
    endDate?: string;
    onlyPendingMap?: boolean;
  }) {
    const nextStart = overrides?.startDate ?? startDate;
    const nextEnd = overrides?.endDate ?? endDate;
    const effectiveOnlyPendingMap = overrides?.onlyPendingMap ?? onlyPendingMap;

    setLoadingReport(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("startDate", nextStart);
      fd.set("endDate", nextEnd);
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

  function handleApplyPreset(preset: DatePreset) {
    const range = computePresetRange(preset, timezone);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    setActivePreset(preset === "reset" ? "7days" : preset);

    if (preset === "reset") {
      setBatchFilter("ALL");
      setIncludeVoided(false);
      setOnlyPendingMap(false);
      setReportRows(null);
      setError("");
      return;
    }

    void handleFilter({
      startDate: range.startDate,
      endDate: range.endDate,
    });
  }

  function handleTogglePendingMap(checked: boolean) {
    setOnlyPendingMap(checked);
    if (checked) {
      void handleFilter({ onlyPendingMap: true });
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
    void handleFilter({ onlyPendingMap: false });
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

  const excelHref = `/api/k/${slug}/export/subsidi-lpj?${new URLSearchParams({
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(batchFilter && batchFilter !== "ALL" ? { batchId: batchFilter } : {}),
    ...(includeVoided ? { includeVoided: "true" } : {}),
  }).toString()}`;

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-line bg-surface p-4 shadow-card-sm">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Total Warga</span>
            <Users aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {stats.totalBeneficiaries}
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-4 shadow-card-sm">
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
            <PackageCheck
              aria-hidden="true"
              className="h-4 w-4 text-brand-accent"
            />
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

      <section className="rounded-3xl border border-line bg-surface p-5 shadow-card-sm">
        <h2 className="text-sm font-bold text-ink">
          Tren Penyaluran 7 Hari Terakhir
        </h2>
        <div className="mt-4 grid h-36 grid-cols-7 items-end gap-2 sm:gap-3">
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
                <div className="flex h-20 w-full items-end rounded-xl bg-field p-1">
                  <div
                    className="w-full rounded-lg bg-brand transition-all"
                    style={{
                      height:
                        day.units > 0 ? `${Math.max(12, heightPct)}%` : "0%",
                    }}
                  />
                </div>
                <span className="text-[11px] font-medium text-ink-muted">
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-ink">
              Riwayat &amp; Laporan LPJ
            </h2>
            <p className="text-xs text-ink-muted">
              Menampilkan {displayedRows.length} transaksi.
            </p>
          </div>
          {canManage ? (
            <div className="flex shrink-0 items-center gap-2">
              <a
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
                download
                href={excelHref}
              >
                <FileSpreadsheet aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Excel</span>
              </a>
              <button
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-field px-3.5 text-xs font-bold text-ink transition-colors hover:bg-field-hover disabled:opacity-50"
                disabled={displayedRows.length === 0}
                onClick={handleExportCsv}
                type="button"
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Quick date presets */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "today", label: "Hari Ini" },
              { id: "7days", label: "7 Hari" },
              { id: "month", label: "Bulan Ini" },
              { id: "reset", label: "Reset" },
            ] as const
          ).map((preset) => {
            const isActive =
              preset.id !== "reset" && activePreset === preset.id;
            return (
              <button
                className={`inline-flex h-8 items-center rounded-full px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                  isActive
                    ? "bg-brand text-white"
                    : "bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                }`}
                disabled={loadingReport}
                key={preset.id}
                onClick={() => handleApplyPreset(preset.id)}
                type="button"
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Side-by-side 1-tap calendar pickers + batch filter */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-ink-muted"
                htmlFor="lpj-start-date"
              >
                Dari Tanggal
              </label>
              <div className="relative flex h-11 w-full items-center justify-between rounded-2xl border border-line bg-field px-3 text-xs font-semibold text-ink transition-colors hover:bg-field-hover focus-within:border-brand focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand/15 sm:text-sm">
                <span className={startDate ? "text-ink" : "text-ink-subtle"}>
                  {startDate ? formatShortIndoDate(startDate) : "Pilih tanggal"}
                </span>
                <Calendar
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-brand"
                />
                <input
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  id="lpj-start-date"
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {
                      // Fallback for browsers blocking programmatic showPicker
                    }
                  }}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setActivePreset(null);
                  }}
                  type="date"
                  value={startDate}
                />
              </div>
            </div>
            <div>
              <label
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-ink-muted"
                htmlFor="lpj-end-date"
              >
                Sampai Tanggal
              </label>
              <div className="relative flex h-11 w-full items-center justify-between rounded-2xl border border-line bg-field px-3 text-xs font-semibold text-ink transition-colors hover:bg-field-hover focus-within:border-brand focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand/15 sm:text-sm">
                <span className={endDate ? "text-ink" : "text-ink-subtle"}>
                  {endDate ? formatShortIndoDate(endDate) : "Pilih tanggal"}
                </span>
                <Calendar
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-brand"
                />
                <input
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  id="lpj-end-date"
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {
                      // Fallback for browsers blocking programmatic showPicker
                    }
                  }}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setActivePreset(null);
                  }}
                  type="date"
                  value={endDate}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
            <select
              aria-label="Filter batch"
              className="h-11 w-full rounded-2xl border border-line bg-field px-3.5 text-sm font-semibold text-ink outline-none transition-colors focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15"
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
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-6 text-xs font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
              disabled={loadingReport}
              onClick={() => void handleFilter()}
              type="button"
            >
              {loadingReport ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin"
                />
              ) : (
                <Search aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Terapkan</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-muted">
            <input
              checked={includeVoided}
              className="size-4 rounded border-line text-brand focus:ring-brand"
              onChange={(e) => setIncludeVoided(e.target.checked)}
              type="checkbox"
            />
            <span>Tampilkan yang dibatalkan (void)</span>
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
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 sm:text-sm"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {displayedRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-field/60 p-8 text-center text-sm text-ink-muted">
            Belum ada riwayat transaksi penyaluran.
          </div>
        ) : (
          <>
            {/* Mobile card list (zero horizontal scroll) */}
            <div className="space-y-3 md:hidden">
              {displayedRows.map((row) => (
                <article
                  className={`space-y-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card-sm ${
                    row.voidedAt ? "opacity-70" : ""
                  }`}
                  key={row.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-ink">
                        {row.fullName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {formatDateTimeIndonesia(row.createdAt, timezone)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {row.voidedAt ? (
                        <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          Dibatalkan
                        </span>
                      ) : row.mapSyncStatus === "SYNCED" ? (
                        <span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                          Selesai MAP
                        </span>
                      ) : row.mapSyncStatus === "PENDING" ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Belum MAP
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Selesai
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-field px-3.5 py-2.5 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-ink">
                        {row.commodityName}
                      </span>
                      <span className="font-extrabold tabular-nums text-brand">
                        {formatRupiah(row.totalPrice)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {row.quantity} {row.unit} • {row.batchName}
                    </p>
                  </div>

                  {row.voidReason ? (
                    <p className="text-[11px] text-red-700">
                      Alasan batal: {row.voidReason}
                    </p>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="min-w-0 truncate font-mono text-[11px] text-ink-muted">
                      {row.nik} • {row.rtRw}
                    </p>
                    {canManage && !row.voidedAt ? (
                      <button
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100"
                        onClick={() => {
                          setVoidTarget(row);
                          setVoidReason("");
                          setError("");
                        }}
                        type="button"
                      >
                        <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Batalkan</span>
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table view */}
            <div className="hidden overflow-x-auto rounded-2xl border border-line md:block">
              <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-field text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Warga</th>
                    <th className="px-4 py-3">Batch &amp; Komoditas</th>
                    <th className="px-4 py-3">Qty &amp; Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {displayedRows.map((row) => (
                    <tr
                      className={
                        row.voidedAt
                          ? "bg-field/50 opacity-70"
                          : "hover:bg-field/30"
                      }
                      key={row.id}
                    >
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        {formatDateTimeIndonesia(row.createdAt, timezone)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{row.fullName}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {row.nik} • {row.rtRw}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">
                          {row.commodityName}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {row.batchName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">
                          {row.quantity} {row.unit}
                        </p>
                        <p className="text-xs font-semibold text-brand">
                          {formatRupiah(row.totalPrice)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3 text-right">
                        {canManage && !row.voidedAt ? (
                          <button
                            className="inline-flex h-9 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100"
                            onClick={() => {
                              setVoidTarget(row);
                              setVoidReason("");
                              setError("");
                            }}
                            type="button"
                          >
                            <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                            <span>Batalkan</span>
                          </button>
                        ) : (
                          <span className="text-xs text-ink-muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {voidTarget ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h3 className="text-base font-extrabold text-ink sm:text-lg">
                Batalkan Transaksi (Void)
              </h3>
              <button
                aria-label="Tutup modal pembatalan"
                className="inline-flex size-9 items-center justify-center rounded-full bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                onClick={() => setVoidTarget(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-ink-muted">
                Transaksi atas nama{" "}
                <span className="font-bold text-ink">
                  {voidTarget.fullName}
                </span>{" "}
                ({voidTarget.quantity} {voidTarget.unit}{" "}
                {voidTarget.commodityName}) akan dibatalkan dan stok batch
                dipulihkan otomatis.
              </p>
              <div>
                <label
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink"
                  htmlFor="void-reason"
                >
                  Alasan Pembatalan
                </label>
                <textarea
                  className="min-h-[88px] w-full rounded-2xl border border-line bg-field p-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15"
                  id="void-reason"
                  maxLength={300}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah pilih warga / salah input jumlah..."
                  value={voidReason}
                />
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-bold text-ink hover:bg-field"
                  onClick={() => setVoidTarget(null)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-red-600 px-6 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
                  disabled={voiding || voidReason.trim().length < 3}
                  onClick={handleConfirmVoid}
                  type="button"
                >
                  {voiding ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>Ya, Batalkan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
