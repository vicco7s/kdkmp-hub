"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Edit3,
  Lock,
  LoaderCircle,
  Package,
  Plus,
  X,
} from "lucide-react";
import {
  closeStockBatchAction,
  createStockBatchAction,
  toggleBatchQuotaModeAction,
  upsertCommodityAction,
} from "./actions";
import { formatRupiah } from "./helpers";
import type { ActiveBatchItem, CommodityItem, QuotaMode } from "./types";

type BatchKomoditasTabProps = {
  slug: string;
  canManage: boolean;
  commodities: CommodityItem[];
  activeBatches: ActiveBatchItem[];
  onChanged: (message: string) => void;
};

export function BatchKomoditasTab({
  slug,
  canManage,
  commodities,
  activeBatches,
  onChanged,
}: BatchKomoditasTabProps) {
  const activeCommodities = commodities.filter((c) => c.isActive);

  // Open batch form state
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [batchCommodityId, setBatchCommodityId] = useState(
    activeCommodities[0]?.id ?? "",
  );
  const [batchName, setBatchName] = useState("");
  const [initialStock, setInitialStock] = useState("100");
  const [price, setPrice] = useState(
    String(activeCommodities[0]?.defaultPrice ?? 0),
  );
  const [quotaMode, setQuotaMode] = useState<QuotaMode>("per_kk");

  // Commodity modal state
  const [editingCommodity, setEditingCommodity] =
    useState<CommodityItem | null>(null);
  const [showCommodityModal, setShowCommodityModal] = useState(false);
  const [commCode, setCommCode] = useState("");
  const [commName, setCommName] = useState("");
  const [commUnit, setCommUnit] = useState("");
  const [commPrice, setCommPrice] = useState("0");
  const [commRtQuota, setCommRtQuota] = useState("1");
  const [commUmkmQuota, setCommUmkmQuota] = useState("3");
  const [commRtMonthlyQuota, setCommRtMonthlyQuota] = useState("");
  const [commUmkmMonthlyQuota, setCommUmkmMonthlyQuota] = useState("");
  const [commRequireOfficialKk, setCommRequireOfficialKk] = useState(false);
  const [commEnableMapCompanion, setCommEnableMapCompanion] = useState(false);
  const [commActive, setCommActive] = useState(true);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function openNewCommodityModal() {
    setEditingCommodity(null);
    setCommCode("");
    setCommName("");
    setCommUnit("");
    setCommPrice("0");
    setCommRtQuota("1");
    setCommUmkmQuota("3");
    setCommRtMonthlyQuota("");
    setCommUmkmMonthlyQuota("");
    setCommRequireOfficialKk(false);
    setCommEnableMapCompanion(false);
    setCommActive(true);
    setError("");
    setShowCommodityModal(true);
  }

  function openEditCommodityModal(item: CommodityItem) {
    setEditingCommodity(item);
    setCommCode(item.code);
    setCommName(item.name);
    setCommUnit(item.unit);
    setCommPrice(String(item.defaultPrice));
    setCommRtQuota(String(item.rtMaxQuota));
    setCommUmkmQuota(String(item.umkmMaxQuota));
    setCommRtMonthlyQuota(
      item.rtMonthlyQuota !== null ? String(item.rtMonthlyQuota) : "",
    );
    setCommUmkmMonthlyQuota(
      item.umkmMonthlyQuota !== null ? String(item.umkmMonthlyQuota) : "",
    );
    setCommRequireOfficialKk(item.requireOfficialKk);
    setCommEnableMapCompanion(item.enableMapCompanion);
    setCommActive(item.isActive);
    setError("");
    setShowCommodityModal(true);
  }

  async function handleCreateBatch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusyId("create-batch");
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("commodityId", batchCommodityId);
      fd.set("batchName", batchName.trim());
      fd.set("initialStock", initialStock);
      fd.set("price", price);
      fd.set("quotaMode", quotaMode);
      const res = await createStockBatchAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setShowBatchForm(false);
      setBatchName("");
      onChanged(res.message);
    } catch {
      setError("Gagal membuka batch stok baru.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleMode(batch: ActiveBatchItem) {
    const nextMode: QuotaMode =
      batch.quotaMode === "per_kk" ? "per_ktp" : "per_kk";
    setBusyId(`mode-${batch.id}`);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("batchId", batch.id);
      fd.set("quotaMode", nextMode);
      const res = await toggleBatchQuotaModeAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onChanged(res.message);
    } catch {
      setError("Gagal mengubah mode kuota.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCloseBatch(batch: ActiveBatchItem) {
    if (
      !window.confirm(
        `Tutup batch "${batch.batchName}" sekarang? Sisa stok tidak lagi bisa disalurkan.`,
      )
    ) {
      return;
    }
    setBusyId(`close-${batch.id}`);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("batchId", batch.id);
      const res = await closeStockBatchAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onChanged(res.message);
    } catch {
      setError("Gagal menutup batch.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveCommodity(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusyId("save-comm");
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      if (editingCommodity) fd.set("id", editingCommodity.id);
      fd.set("code", commCode.trim());
      fd.set("name", commName.trim());
      fd.set("unit", commUnit.trim());
      fd.set("defaultPrice", commPrice);
      fd.set("rtMaxQuota", commRtQuota);
      fd.set("umkmMaxQuota", commUmkmQuota);
      fd.set("rtMonthlyQuota", commRtMonthlyQuota.trim());
      fd.set("umkmMonthlyQuota", commUmkmMonthlyQuota.trim());
      fd.set("requireOfficialKk", commRequireOfficialKk ? "true" : "false");
      fd.set("enableMapCompanion", commEnableMapCompanion ? "true" : "false");
      fd.set("isActive", commActive ? "true" : "false");

      const res = await upsertCommodityAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setShowCommodityModal(false);
      onChanged(res.message);
    } catch {
      setError("Gagal menyimpan komoditas.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {!canManage ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
          <span>
            Mode lihat saja. Pembukaan batch dan perubahan katalog komoditas
            hanya dapat dilakukan oleh Admin KDKMP atau Superadmin.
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

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Batch Stok Aktif ({activeBatches.length})
            </h2>
            <p className="text-xs text-slate-600">
              Setiap komoditas maksimal memiliki 1 batch aktif secara bersamaan.
            </p>
          </div>
          {canManage && activeCommodities.length > 0 ? (
            <button
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
              onClick={() => {
                const first = activeCommodities[0];
                if (first) {
                  setBatchCommodityId(first.id);
                  setPrice(String(first.defaultPrice));
                }
                setShowBatchForm((v) => !v);
                setError("");
              }}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>{showBatchForm ? "Tutup Form" : "Buka Batch Baru"}</span>
            </button>
          ) : null}
        </div>

        {showBatchForm && canManage ? (
          <form
            className="space-y-4 rounded-xl border border-brand-border bg-brand-soft/40 p-4"
            onSubmit={handleCreateBatch}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="batch-comm"
                >
                  Komoditas
                </label>
                <select
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="batch-comm"
                  onChange={(e) => {
                    const id = e.target.value;
                    setBatchCommodityId(id);
                    const found = activeCommodities.find((c) => c.id === id);
                    if (found) setPrice(String(found.defaultPrice));
                  }}
                  required
                  value={batchCommodityId}
                >
                  {activeCommodities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="batch-name"
                >
                  Nama Batch
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="batch-name"
                  maxLength={80}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder="Contoh: LPG Minggu ke-3 Des"
                  required
                  type="text"
                  value={batchName}
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="batch-stock"
                >
                  Stok Awal
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="batch-stock"
                  min={1}
                  onChange={(e) => setInitialStock(e.target.value)}
                  required
                  type="number"
                  value={initialStock}
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="batch-price"
                >
                  Harga Tebus (Rp)
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="batch-price"
                  min={0}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                  type="number"
                  value={price}
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="batch-mode"
                >
                  Mode Kuota
                </label>
                <select
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="batch-mode"
                  onChange={(e) => setQuotaMode(e.target.value as QuotaMode)}
                  value={quotaMode}
                >
                  <option value="per_kk">1 KK = 1 Kuota</option>
                  <option value="per_ktp">Bebas per KTP</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-600">
                Jika komoditas ini masih punya batch aktif lain, batch lama akan
                otomatis ditutup.
              </p>
              <button
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                disabled={busyId === "create-batch"}
                type="submit"
              >
                {busyId === "create-batch" ? (
                  <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                )}
                <span>Simpan & Buka Batch</span>
              </button>
            </div>
          </form>
        ) : null}

        {activeBatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
            Saat ini belum ada batch stok yang sedang dibuka.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {activeBatches.map((batch) => {
              const pct =
                batch.initialStock > 0
                  ? Math.round((batch.remainingStock / batch.initialStock) * 100)
                  : 0;
              return (
                <article
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
                  key={batch.id}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-brand">
                          {batch.commodityName}
                        </p>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {batch.batchName}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          batch.quotaMode === "per_kk"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {batch.quotaMode === "per_kk"
                          ? "1 KK = 1 Kuota"
                          : "Per KTP"}
                      </span>
                    </div>

                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs font-semibold">
                        <span className="text-slate-700">
                          Sisa {batch.remainingStock} / {batch.initialStock}{" "}
                          {batch.unit}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                    </div>

                    <p className="mt-3 text-sm font-bold text-slate-900">
                      {formatRupiah(batch.price)}{" "}
                      <span className="text-xs font-medium text-slate-500">
                        / {batch.unit}
                      </span>
                    </p>

                    {(batch.rtMonthlyQuota !== null ||
                      batch.umkmMonthlyQuota !== null ||
                      batch.requireOfficialKk ||
                      batch.enableMapCompanion) ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {batch.rtMonthlyQuota !== null ||
                        batch.umkmMonthlyQuota !== null ? (
                          <span className="inline-flex rounded-full bg-field px-2.5 py-0.5 text-[10px] font-bold text-ink">
                            Bulanan RT {batch.rtMonthlyQuota ?? "-"} / UMKM{" "}
                            {batch.umkmMonthlyQuota ?? "-"}
                          </span>
                        ) : null}
                        {batch.requireOfficialKk ? (
                          <span className="inline-flex rounded-full bg-brand-accent px-2.5 py-0.5 text-[10px] font-bold text-ink">
                            Wajib KK 16 Digit
                          </span>
                        ) : null}
                        {batch.enableMapCompanion ? (
                          <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold text-brand">
                            Pendamping MAP
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {canManage ? (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                      <button
                        className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                        disabled={busyId === `mode-${batch.id}`}
                        onClick={() => handleToggleMode(batch)}
                        type="button"
                      >
                        Ubah ke{" "}
                        {batch.quotaMode === "per_kk" ? "Per KTP" : "1 KK"}
                      </button>
                      <button
                        className="inline-flex h-9 items-center rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        disabled={busyId === `close-${batch.id}`}
                        onClick={() => handleCloseBatch(batch)}
                        type="button"
                      >
                        Tutup Batch
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Package aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Katalog Komoditas
              </h2>
              <p className="text-xs text-slate-600">
                Atur harga default dan batas kuota RT/UMKM sesuai HET setempat.
              </p>
            </div>
          </div>
          {canManage ? (
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft px-3.5 text-xs font-bold text-brand hover:bg-brand-border/30"
              onClick={openNewCommodityModal}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Tambah Komoditas</span>
            </button>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4">Komoditas</th>
                <th className="py-3 pr-4">Harga Default</th>
                <th className="py-3 pr-4">Kuota RT / UMKM</th>
                <th className="py-3 pr-4">Status</th>
                {canManage ? <th className="py-3 text-right">Aksi</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {commodities.map((comm) => (
                <tr key={comm.id}>
                  <td className="py-3 pr-4">
                    <p className="font-bold text-slate-900">{comm.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {comm.code} • {comm.unit}
                    </p>
                    {(comm.requireOfficialKk || comm.enableMapCompanion) ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {comm.requireOfficialKk ? (
                          <span className="inline-flex rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-bold text-ink">
                            Wajib KK
                          </span>
                        ) : null}
                        {comm.enableMapCompanion ? (
                          <span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                            MAP
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 font-semibold text-slate-900">
                    {formatRupiah(comm.defaultPrice)}
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-700">
                    <p>
                      RT: {comm.rtMaxQuota} • UMKM: {comm.umkmMaxQuota}
                    </p>
                    {(comm.rtMonthlyQuota !== null ||
                      comm.umkmMonthlyQuota !== null) ? (
                      <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                        Bulanan: RT {comm.rtMonthlyQuota ?? "-"} • UMKM{" "}
                        {comm.umkmMonthlyQuota ?? "-"}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        comm.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {comm.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  {canManage ? (
                    <td className="py-3 text-right">
                      <button
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        onClick={() => openEditCommodityModal(comm)}
                        type="button"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Ubah</span>
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showCommodityModal && canManage ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editingCommodity ? "Ubah Komoditas" : "Tambah Komoditas"}
              </h3>
              <button
                aria-label="Tutup modal komoditas"
                className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setShowCommodityModal(false)}
                type="button"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <form className="space-y-4 p-5" onSubmit={handleSaveCommodity}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-name"
                  >
                    Nama Komoditas
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-name"
                    maxLength={80}
                    onChange={(e) => setCommName(e.target.value)}
                    required
                    type="text"
                    value={commName}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-code"
                  >
                    Kode (unik)
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 font-mono text-sm uppercase text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-code"
                    maxLength={40}
                    onChange={(e) => setCommCode(e.target.value)}
                    placeholder="Otomatis dari nama"
                    type="text"
                    value={commCode}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-unit"
                  >
                    Satuan
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-unit"
                    maxLength={30}
                    onChange={(e) => setCommUnit(e.target.value)}
                    placeholder="Tabung / Liter / Sak"
                    required
                    type="text"
                    value={commUnit}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-price"
                  >
                    Harga Default (Rp)
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-price"
                    min={0}
                    onChange={(e) => setCommPrice(e.target.value)}
                    required
                    type="number"
                    value={commPrice}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-rt"
                  >
                    Maks. Kuota RT
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-rt"
                    min={1}
                    onChange={(e) => setCommRtQuota(e.target.value)}
                    required
                    type="number"
                    value={commRtQuota}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="comm-umkm"
                  >
                    Maks. Kuota UMKM
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="comm-umkm"
                    min={1}
                    onChange={(e) => setCommUmkmQuota(e.target.value)}
                    required
                    type="number"
                    value={commUmkmQuota}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-rt-monthly"
                  >
                    Kuota Bulanan RT{" "}
                    <span className="font-normal text-ink-muted">(opsional)</span>
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-line bg-field px-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
                    id="comm-rt-monthly"
                    min={1}
                    onChange={(e) => setCommRtMonthlyQuota(e.target.value)}
                    placeholder="Kosong = per batch"
                    type="number"
                    value={commRtMonthlyQuota}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-umkm-monthly"
                  >
                    Kuota Bulanan UMKM{" "}
                    <span className="font-normal text-ink-muted">(opsional)</span>
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-line bg-field px-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
                    id="comm-umkm-monthly"
                    min={1}
                    onChange={(e) => setCommUmkmMonthlyQuota(e.target.value)}
                    placeholder="Kosong = per batch"
                    type="number"
                    value={commUmkmMonthlyQuota}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-field px-4 py-3 hover:bg-field-hover">
                  <div>
                    <p className="text-sm font-bold text-ink">
                      Wajib KK Resmi 16 Digit
                    </p>
                    <p className="text-xs text-ink-muted">
                      Tolak warga berstatus KTP Saja sampai Nomor KK dilengkapi.
                    </p>
                  </div>
                  <input
                    checked={commRequireOfficialKk}
                    className="size-5 shrink-0 rounded border-line text-brand focus:ring-brand"
                    onChange={(e) => setCommRequireOfficialKk(e.target.checked)}
                    type="checkbox"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-field px-4 py-3 hover:bg-field-hover">
                  <div>
                    <p className="text-sm font-bold text-ink">
                      Aktifkan Pendamping MAP
                    </p>
                    <p className="text-xs text-ink-muted">
                      Catat status pendaftaran & sinkronisasi MAP Pertamina.
                    </p>
                  </div>
                  <input
                    checked={commEnableMapCompanion}
                    className="size-5 shrink-0 rounded border-line text-brand focus:ring-brand"
                    onChange={(e) => setCommEnableMapCompanion(e.target.checked)}
                    type="checkbox"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-field px-4 py-3 hover:bg-field-hover">
                  <span className="text-sm font-bold text-ink">
                    Komoditas Aktif
                  </span>
                  <input
                    checked={commActive}
                    className="size-5 shrink-0 rounded border-line text-brand focus:ring-brand"
                    onChange={(e) => setCommActive(e.target.checked)}
                    type="checkbox"
                  />
                </label>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-semibold text-ink hover:bg-field"
                  onClick={() => setShowCommodityModal(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white hover:bg-brand-hover disabled:opacity-60"
                  disabled={busyId === "save-comm"}
                  type="submit"
                >
                  {busyId === "save-comm" ? (
                    <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Simpan Komoditas</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
