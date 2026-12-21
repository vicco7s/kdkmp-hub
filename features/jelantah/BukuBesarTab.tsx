"use client";

import { useState } from "react";
import {
  Ban,
  Coins,
  Droplets,
  FileSpreadsheet,
  LoaderCircle,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import type { KoperasiTimezone } from "@/lib/auth/modules";
import { formatDateTimeIndonesia } from "@/lib/format";
import { formatRupiah } from "@/features/subsidy/helpers";
import { voidJelantahEntryAction } from "./actions";
import { formatLiters, formatPoints } from "./helpers";
import type { JelantahLedgerEntry, JelantahSummaryStats } from "./types";

type BukuBesarTabProps = {
  slug: string;
  timezone: KoperasiTimezone;
  summary: JelantahSummaryStats;
  entries: JelantahLedgerEntry[];
  onVoided: (message: string) => void;
};

export function BukuBesarTab({
  slug,
  timezone,
  summary,
  entries,
  onVoided,
}: BukuBesarTabProps) {
  const [voidTarget, setVoidTarget] = useState<JelantahLedgerEntry | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState("");

  async function handleConfirmVoid() {
    if (!voidTarget) return;
    setVoiding(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("entryId", voidTarget.id);
      fd.set("reason", reason.trim());
      const res = await voidJelantahEntryAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setVoidTarget(null);
      setReason("");
      onVoided(res.message);
    } catch {
      setError("Gagal membatalkan transaksi jelantah.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Tangki Gudang</span>
            <Droplets aria-hidden="true" className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
            {formatLiters(summary.warehouseLiters)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Poin Beredar</span>
            <Coins aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {summary.circulatingPoints.toLocaleString("id-ID")}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Total Terkumpul</span>
            <Truck aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
            {formatLiters(summary.totalDepositedLiters)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Kas Pengepul</span>
            <Wallet aria-hidden="true" className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {formatRupiah(summary.collectorRevenue)}
          </p>
        </div>
      </section>

      {error ? (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-slate-900">
            Buku Besar Mutasi Poin
          </h2>
          <a
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
            download
            href={`/api/k/${slug}/export/jelantah`}
          >
            <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
            <span>Unduh Excel (.xlsx)</span>
          </a>
        </div>
        {entries.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
            Belum ada mutasi setoran atau penukaran poin.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4">Waktu</th>
                  <th className="py-3 pr-4">Warga</th>
                  <th className="py-3 pr-4">Jenis & Rincian</th>
                  <th className="py-3 pr-4">Poin</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <tr
                    className={entry.voidedAt ? "bg-slate-50/70 opacity-75" : ""}
                    key={entry.id}
                  >
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {formatDateTimeIndonesia(entry.createdAt, timezone)}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-slate-900">
                        {entry.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        NIK ••{entry.nikLastFour}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      {entry.entryType === "DEPOSIT" ? (
                        <p className="font-semibold text-emerald-800">
                          Setoran {formatLiters(entry.liters ?? 0)}
                        </p>
                      ) : (
                        <p className="font-semibold text-brand">
                          Tukar {entry.rewardQty ?? 1}x{" "}
                          {entry.rewardItemName ?? "Barang"}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-extrabold tabular-nums">
                      <span
                        className={
                          entry.points > 0 ? "text-emerald-700" : "text-red-700"
                        }
                      >
                        {entry.points > 0 ? "+" : ""}
                        {formatPoints(entry.points)}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      {entry.voidedAt ? (
                        <div>
                          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                            Dibatalkan
                          </span>
                          {entry.voidReason ? (
                            <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-slate-500">
                              {entry.voidReason}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          Selesai
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {!entry.voidedAt ? (
                        <button
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                          onClick={() => {
                            setVoidTarget(entry);
                            setReason("");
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
                Batalkan Mutasi (Void)
              </h3>
              <button
                aria-label="Tutup modal void"
                className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setVoidTarget(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-slate-700">
                Mutasi{" "}
                <span className="font-bold text-slate-900">
                  {voidTarget.fullName}
                </span>{" "}
                ({formatPoints(voidTarget.points)}) akan dibatalkan.
              </p>
              <div>
                <label
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                  htmlFor="jl-void-reason"
                >
                  Alasan Pembatalan
                </label>
                <textarea
                  className="min-h-[88px] w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="jl-void-reason"
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Salah input jumlah liter..."
                  value={reason}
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
                  disabled={voiding || reason.trim().length < 3}
                  onClick={handleConfirmVoid}
                  type="button"
                >
                  {voiding ? (
                    <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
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
