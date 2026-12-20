"use client";

import { useState, type FormEvent } from "react";
import { Ban, CheckCircle2, Droplets, LoaderCircle, Lock } from "lucide-react";
import { formatDateTimeIndonesia } from "@/lib/format";
import type { KoperasiTimezone } from "@/lib/auth/modules";
import { formatRupiah } from "@/features/subsidy/helpers";
import { recordCollectorSaleAction, voidCollectorSaleAction } from "./actions";
import {
  calculateCollectorSaleTotal,
  formatLiters,
  parseLitersInput,
} from "./helpers";
import type { JelantahCollectorSale, JelantahSummaryStats } from "./types";

type PengepulTabProps = {
  slug: string;
  timezone: KoperasiTimezone;
  canManage: boolean;
  summary: JelantahSummaryStats;
  sales: JelantahCollectorSale[];
  onChanged: (message: string) => void;
};

export function PengepulTab({
  slug,
  timezone,
  canManage,
  summary,
  sales,
  onChanged,
}: PengepulTabProps) {
  const [liters, setLiters] = useState("");
  const [pricePerLiter, setPricePerLiter] = useState("6000");
  const [buyerName, setBuyerName] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const parsedLiters = liters ? parseLitersInput(liters, 10_000) : null;
  const previewTotal =
    parsedLiters && parsedLiters.ok
      ? calculateCollectorSaleTotal(parsedLiters.value, Number(pricePerLiter || 0))
      : 0;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("liters", liters);
      fd.set("pricePerLiter", pricePerLiter);
      fd.set("buyerName", buyerName);
      fd.set("note", note);
      const res = await recordCollectorSaleAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setLiters("");
      setBuyerName("");
      setNote("");
      onChanged(res.message);
    } catch {
      setError("Gagal mencatat penjualan pengepul.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoidSale(sale: JelantahCollectorSale) {
    if (!window.confirm(`Batalkan penjualan ${formatLiters(sale.liters)} ini?`)) {
      return;
    }
    setVoidingId(sale.id);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("saleId", sale.id);
      const res = await voidCollectorSaleAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onChanged(res.message);
    } catch {
      setError("Gagal membatalkan penjualan.");
    } finally {
      setVoidingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <Droplets aria-hidden="true" className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
              Stok Tangki Gudang Tersedia
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-emerald-950">
              {formatLiters(summary.warehouseLiters)}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs font-semibold text-emerald-800">
            Total Kas Penjualan Pengepul
          </p>
          <p className="text-xl font-extrabold tabular-nums text-emerald-950">
            {formatRupiah(summary.collectorRevenue)}
          </p>
        </div>
      </div>

      {!canManage ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
          <span>
            Mode lihat saja. Pencatatan penjualan ke pengepul hanya dapat
            dilakukan oleh Admin KDKMP atau Superadmin.
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {canManage ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-slate-900">
            Catat Penjualan ke Pengepul
          </h2>
          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="cs-liters"
                >
                  Jumlah Liter
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm font-bold text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="cs-liters"
                  inputMode="decimal"
                  onChange={(e) => setLiters(e.target.value)}
                  placeholder="Contoh: 20"
                  required
                  type="text"
                  value={liters}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="cs-price"
                >
                  Harga / Liter (Rp)
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm font-bold text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="cs-price"
                  min={0}
                  onChange={(e) => setPricePerLiter(e.target.value)}
                  required
                  type="number"
                  value={pricePerLiter}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="cs-buyer"
                >
                  Nama Pengepul
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="cs-buyer"
                  maxLength={100}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Opsional"
                  type="text"
                  value={buyerName}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="cs-note"
                >
                  Catatan
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="cs-note"
                  maxLength={200}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Opsional"
                  type="text"
                  value={note}
                />
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <p className="text-sm font-semibold text-slate-700">
                Estimasi Total:{" "}
                <span className="text-lg font-extrabold text-slate-900">
                  {formatRupiah(previewTotal)}
                </span>
              </p>
              <button
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                disabled={submitting || previewTotal <= 0}
                type="submit"
              >
                {submitting ? (
                  <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                )}
                <span>Simpan Penjualan</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold text-slate-900">
          Riwayat Penjualan ke Pengepul
        </h2>
        {sales.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
            Belum ada penjualan ke pengepul.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4">Waktu</th>
                  <th className="py-3 pr-4">Pengepul</th>
                  <th className="py-3 pr-4">Volume</th>
                  <th className="py-3 pr-4">Total</th>
                  <th className="py-3 pr-4">Status</th>
                  {canManage ? <th className="py-3 text-right">Aksi</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((sale) => (
                  <tr
                    className={sale.voidedAt ? "bg-slate-50/70 opacity-70" : ""}
                    key={sale.id}
                  >
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {formatDateTimeIndonesia(sale.createdAt, timezone)}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-slate-900">
                        {sale.buyerName || "Pengepul"}
                      </p>
                      {sale.note ? (
                        <p className="text-xs text-slate-500">{sale.note}</p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {formatLiters(sale.liters)}
                    </td>
                    <td className="py-3 pr-4 font-bold text-emerald-800">
                      {formatRupiah(sale.totalAmount)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          sale.voidedAt
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {sale.voidedAt ? "Dibatalkan" : "Selesai"}
                      </span>
                    </td>
                    {canManage ? (
                      <td className="py-3 text-right">
                        {!sale.voidedAt ? (
                          <button
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                            disabled={voidingId === sale.id}
                            onClick={() => handleVoidSale(sale)}
                            type="button"
                          >
                            <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                            <span>Void</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
