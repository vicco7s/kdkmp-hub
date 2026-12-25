"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Edit3,
  LoaderCircle,
  Lock,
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
import type {
  ActiveBatchItem,
  CommodityItem,
  QuotaMode,
  QuotaPeriod,
} from "./types";

type BatchKomoditasTabProps = {
  slug: string;
  canManage: boolean;
  commodities: CommodityItem[];
  activeBatches: ActiveBatchItem[];
  onChanged: (message: string) => void;
};

const FIELD_CLASS =
  "h-11 w-full rounded-2xl border border-line bg-field px-3.5 text-sm font-semibold text-ink outline-none transition-colors placeholder:font-normal placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15";

function formatQuotaSummary(
  maxBatch: number,
  monthlyQuota: number | null,
  quotaPeriod: QuotaPeriod,
): string {
  const periodLabel = quotaPeriod === "rolling_7d" ? "minggu" : "kirim";
  return monthlyQuota !== null
    ? `Maks ${maxBatch}/${periodLabel} • ${monthlyQuota}/bln`
    : `Maks ${maxBatch}/${periodLabel}`;
}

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
  const [commQuotaPeriod, setCommQuotaPeriod] =
    useState<QuotaPeriod>("rolling_7d");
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
    setCommQuotaPeriod("rolling_7d");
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
    setCommQuotaPeriod(item.quotaPeriod);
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
      fd.set("quotaPeriod", commQuotaPeriod);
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
        <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-field px-4 py-3 text-xs font-semibold text-ink-muted sm:text-sm">
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>
            Mode lihat saja. Perubahan batch &amp; komoditas hanya untuk Admin
            KDKMP atau Superadmin.
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 sm:text-sm"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <section className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-ink">
              Batch Stok Aktif ({activeBatches.length})
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
              Buka batch saat barang datang dari agen. Stok otomatis berkurang
              tiap penyaluran dan tutup saat habis.
            </p>
          </div>
          {canManage && activeCommodities.length > 0 ? (
            <button
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white shadow-cta transition-colors hover:bg-brand-hover"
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
              <span className="hidden sm:inline">
                {showBatchForm ? "Tutup Form" : "Buka Batch Baru"}
              </span>
              <span className="sm:hidden">
                {showBatchForm ? "Tutup" : "Buka Batch"}
              </span>
            </button>
          ) : null}
        </div>

        {showBatchForm && canManage ? (
          <form
            className="space-y-4 rounded-2xl border border-line bg-brand-soft/45 p-4"
            onSubmit={handleCreateBatch}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-ink"
                  htmlFor="batch-comm"
                >
                  Komoditas
                </label>
                <select
                  className={FIELD_CLASS}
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
                  className="mb-1 block text-xs font-bold text-ink"
                  htmlFor="batch-name"
                >
                  Nama Pengiriman / Batch
                </label>
                <input
                  className={FIELD_CLASS}
                  id="batch-name"
                  maxLength={80}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder="Contoh: LPG Minggu ke-4 Des"
                  required
                  type="text"
                  value={batchName}
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-bold text-ink"
                  htmlFor="batch-stock"
                >
                  Jumlah Stok Masuk
                </label>
                <input
                  className={FIELD_CLASS}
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
                  className="mb-1 block text-xs font-bold text-ink"
                  htmlFor="batch-price"
                >
                  Harga Tebus (Rp)
                </label>
                <input
                  className={FIELD_CLASS}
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
                  className="mb-1 block text-xs font-bold text-ink"
                  htmlFor="batch-mode"
                >
                  Aturan Kuota
                </label>
                <select
                  className={FIELD_CLASS}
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
              <p className="text-xs text-ink-muted">
                Batch lama komoditas yang sama akan otomatis ditutup.
              </p>
              <button
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
                disabled={busyId === "create-batch"}
                type="submit"
              >
                {busyId === "create-batch" ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                )}
                <span>Simpan &amp; Buka Batch</span>
              </button>
            </div>
          </form>
        ) : null}

        {activeBatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-field/60 p-6 text-center text-sm text-ink-muted">
            Belum ada batch stok yang dibuka.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeBatches.map((batch) => {
              const pct =
                batch.initialStock > 0
                  ? Math.round((batch.remainingStock / batch.initialStock) * 100)
                  : 0;
              return (
                <article
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card-sm"
                  key={batch.id}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                          {batch.commodityName}
                        </p>
                        <h3 className="truncate text-base font-extrabold text-ink">
                          {batch.batchName}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          batch.quotaMode === "per_kk"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {batch.quotaMode === "per_kk" ? "1 KK" : "Per KTP"}
                      </span>
                    </div>

                    <div>
                      <div className="mb-1 flex items-baseline justify-between text-xs">
                        <span className="font-bold text-ink">
                          Sisa {batch.remainingStock} / {batch.initialStock}{" "}
                          {batch.unit}
                        </span>
                        <span className="font-bold tabular-nums text-ink-muted">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-field">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(0, pct))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <p className="font-extrabold text-ink">
                        {formatRupiah(batch.price)}
                        <span className="font-medium text-ink-muted">
                          {" "}
                          / {batch.unit}
                        </span>
                      </p>
                      <p className="text-right font-medium text-ink-muted">
                        {formatQuotaSummary(
                          batch.rtMaxQuota,
                          batch.rtMonthlyQuota,
                          batch.quotaPeriod,
                        )}
                      </p>
                    </div>

                    {batch.requireOfficialKk || batch.enableMapCompanion ? (
                      <div className="flex flex-wrap gap-1.5">
                        {batch.requireOfficialKk ? (
                          <span className="inline-flex rounded-full bg-brand-accent px-2.5 py-0.5 text-[10px] font-bold text-ink">
                            Wajib KK
                          </span>
                        ) : null}
                        {batch.enableMapCompanion ? (
                          <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold text-brand">
                            MAP
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {canManage ? (
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      <button
                        className="inline-flex h-9 items-center rounded-full border border-line bg-field px-3.5 text-xs font-bold text-ink transition-colors hover:bg-field-hover disabled:opacity-60"
                        disabled={busyId === `mode-${batch.id}`}
                        onClick={() => handleToggleMode(batch)}
                        type="button"
                      >
                        Ubah ke{" "}
                        {batch.quotaMode === "per_kk" ? "Per KTP" : "1 KK"}
                      </button>
                      <button
                        className="inline-flex h-9 items-center rounded-full border border-red-200 bg-red-50 px-3.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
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

      <section className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <Package aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-ink">
                Katalog Komoditas
              </h2>
              <p className="text-xs text-ink-muted">
                Atur harga default dan batas ambil per kirim / per bulan.
              </p>
            </div>
          </div>
          {canManage ? (
            <button
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-soft px-3.5 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover"
              onClick={openNewCommodityModal}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Tambah</span>
            </button>
          ) : null}
        </div>

        {/* Mobile card list */}
        <div className="space-y-3 md:hidden">
          {commodities.map((comm) => (
            <article
              className="space-y-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card-sm"
              key={comm.id}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-ink">{comm.name}</p>
                  <p className="text-xs font-semibold text-ink-muted">
                    {formatRupiah(comm.defaultPrice)} / {comm.unit}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    comm.isActive
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-field text-ink-muted"
                  }`}
                >
                  {comm.isActive ? "Aktif" : "Nonaktif"}
                </span>
              </div>

              <div className="space-y-1 rounded-2xl bg-field px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-muted">
                    Rumah Tangga
                  </span>
                  <span className="font-bold text-ink">
                    {formatQuotaSummary(
                      comm.rtMaxQuota,
                      comm.rtMonthlyQuota,
                      comm.quotaPeriod,
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-muted">UMKM</span>
                  <span className="font-bold text-ink">
                    {formatQuotaSummary(
                      comm.umkmMaxQuota,
                      comm.umkmMonthlyQuota,
                      comm.quotaPeriod,
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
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
                {canManage ? (
                  <button
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink hover:bg-field"
                    onClick={() => openEditCommodityModal(comm)}
                    type="button"
                  >
                    <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Ubah</span>
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>

        {/* Desktop table view */}
        <div className="hidden overflow-x-auto rounded-2xl border border-line md:block">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-field text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                <th className="px-4 py-3">Komoditas</th>
                <th className="px-4 py-3">Harga Default</th>
                <th className="px-4 py-3">Batas Ambil</th>
                <th className="px-4 py-3">Status</th>
                {canManage ? (
                  <th className="px-4 py-3 text-right">Aksi</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {commodities.map((comm) => (
                <tr className="hover:bg-field/30" key={comm.id}>
                  <td className="px-4 py-3">
                    <p className="font-bold text-ink">{comm.name}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {comm.unit}
                    </p>
                    {comm.requireOfficialKk || comm.enableMapCompanion ? (
                      <div className="mt-1 flex flex-wrap gap-1">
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
                  <td className="px-4 py-3 font-semibold text-ink">
                    {formatRupiah(comm.defaultPrice)}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink">
                    <p>
                      <span className="font-semibold text-ink-muted">
                        Rumah Tangga:{" "}
                      </span>
                      <span className="font-bold">
                        {formatQuotaSummary(
                          comm.rtMaxQuota,
                          comm.rtMonthlyQuota,
                          comm.quotaPeriod,
                        )}
                      </span>
                    </p>
                    <p className="mt-0.5">
                      <span className="font-semibold text-ink-muted">
                        UMKM:{" "}
                      </span>
                      <span className="font-bold">
                        {formatQuotaSummary(
                          comm.umkmMaxQuota,
                          comm.umkmMonthlyQuota,
                          comm.quotaPeriod,
                        )}
                      </span>
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        comm.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-field text-ink-muted"
                      }`}
                    >
                      {comm.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  {canManage ? (
                    <td className="px-4 py-3 text-right">
                      <button
                        className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-field"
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
              <h3 className="text-base font-extrabold text-ink sm:text-lg">
                {editingCommodity ? "Ubah Komoditas" : "Tambah Komoditas"}
              </h3>
              <button
                aria-label="Tutup modal komoditas"
                className="inline-flex size-9 items-center justify-center rounded-full bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                onClick={() => setShowCommodityModal(false)}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <form className="space-y-4 p-5" onSubmit={handleSaveCommodity}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-name"
                  >
                    Nama Komoditas
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-code"
                  >
                    Kode (unik)
                  </label>
                  <input
                    className={`${FIELD_CLASS} font-mono uppercase`}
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
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-unit"
                  >
                    Satuan
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-price"
                  >
                    Harga Default (Rp)
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-rt"
                  >
                    Maks. per Kirim (RT)
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    className="mb-1 block text-xs font-bold text-ink"
                    htmlFor="comm-umkm"
                  >
                    Maks. per Kirim (UMKM)
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    Batas per Bulan (RT){" "}
                    <span className="font-normal text-ink-muted">(opsional)</span>
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                    Batas per Bulan (UMKM){" "}
                    <span className="font-normal text-ink-muted">(opsional)</span>
                  </label>
                  <input
                    className={FIELD_CLASS}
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
                <div>
                  <span className="mb-1.5 block text-xs font-bold text-ink">
                    Periode Reset Kuota
                  </span>
                  <div className="grid grid-cols-2 gap-2 rounded-full bg-field p-1">
                    <button
                      aria-pressed={commQuotaPeriod === "rolling_7d"}
                      className={`h-10 rounded-full text-xs font-bold transition-colors ${
                        commQuotaPeriod === "rolling_7d"
                          ? "bg-surface text-brand shadow-card-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                      onClick={() => setCommQuotaPeriod("rolling_7d")}
                      type="button"
                    >
                      Cooldown 7 Hari
                    </button>
                    <button
                      aria-pressed={commQuotaPeriod === "per_batch"}
                      className={`h-10 rounded-full text-xs font-bold transition-colors ${
                        commQuotaPeriod === "per_batch"
                          ? "bg-surface text-brand shadow-card-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                      onClick={() => setCommQuotaPeriod("per_batch")}
                      type="button"
                    >
                      Per Batch
                    </button>
                  </div>
                </div>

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
                      Catat status pendaftaran &amp; sinkronisasi MAP Pertamina.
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
                  className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-bold text-ink hover:bg-field"
                  onClick={() => setShowCommodityModal(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta hover:bg-brand-hover disabled:opacity-60"
                  disabled={busyId === "save-comm"}
                  type="submit"
                >
                  {busyId === "save-comm" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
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
