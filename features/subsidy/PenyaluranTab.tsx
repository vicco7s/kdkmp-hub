"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  PackageOpen,
  Plus,
  Search,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import {
  searchBeneficiariesForCashierAction,
  submitSubsidyTransactionAction,
} from "./actions";
import { formatRupiah } from "./helpers";
import type { ActiveBatchItem, AdminBeneficiarySearchItem } from "./types";

type PenyaluranTabProps = {
  slug: string;
  activeBatches: ActiveBatchItem[];
  onTransactionSuccess: (message: string) => void;
  onOpenQuickAdd: (initialQuery: string) => void;
  onOpenBatchTab: () => void;
};

export function PenyaluranTab({
  slug,
  activeBatches,
  onTransactionSuccess,
  onOpenQuickAdd,
  onOpenBatchTab,
}: PenyaluranTabProps) {
  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    activeBatches[0]?.id ?? "",
  );
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminBeneficiarySearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const [selectedBenId, setSelectedBenId] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const effectiveBatchId = activeBatches.some((b) => b.id === selectedBatchId)
    ? selectedBatchId
    : (activeBatches[0]?.id ?? "");

  const activeBatch =
    activeBatches.find((b) => b.id === effectiveBatchId) ?? null;
  const selectedBeneficiary =
    results.find((r) => r.id === selectedBenId) ?? null;

  useEffect(() => {
    const trimmed = query.trim();
    if (!effectiveBatchId || trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setErrorMessage("");
      try {
        const fd = new FormData();
        fd.set("requestedSlug", slug);
        fd.set("query", trimmed);
        fd.set("batchId", effectiveBatchId);
        const res = await searchBeneficiariesForCashierAction(fd);
        if (cancelled) return;
        if (!res.success) {
          setErrorMessage(res.message);
          setResults([]);
          return;
        }
        setResults(res.data);
        setSearchMessage(res.data.length === 0 ? res.message : "");
        if (res.data.length === 1) {
          setSelectedBenId(res.data[0]?.id ?? "");
          setQuantity(1);
        } else if (!res.data.some((item) => item.id === selectedBenId)) {
          setSelectedBenId("");
        }
      } catch {
        if (!cancelled) {
          setErrorMessage("Gagal mencari warga. Periksa koneksi Anda.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, query, effectiveBatchId, selectedBenId]);

  async function handleSubmitTransaction() {
    if (!activeBatch || !selectedBeneficiary) return;
    setSubmitting(true);
    setErrorMessage("");

    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("batchId", activeBatch.id);
      fd.set("beneficiaryId", selectedBeneficiary.id);
      fd.set("quantity", String(quantity));

      const res = await submitSubsidyTransactionAction(fd);
      if (!res.success) {
        setErrorMessage(res.message);
        return;
      }

      setQuery("");
      setResults([]);
      setSelectedBenId("");
      setQuantity(1);
      onTransactionSuccess(res.message);
    } catch {
      setErrorMessage("Terjadi kesalahan saat memproses penyaluran.");
    } finally {
      setSubmitting(false);
    }
  }

  if (activeBatches.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <PackageOpen aria-hidden="true" className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-extrabold text-slate-900">
          Belum ada batch stok aktif
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
          Buka batch stok komoditas terlebih dahulu di tab Batch & Komoditas
          untuk mulai melayani penyaluran subsidi warga.
        </p>
        <button
          className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover"
          onClick={onOpenBatchTab}
          type="button"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Buka Batch & Komoditas</span>
        </button>
      </section>
    );
  }

  const maxAllowedQty =
    selectedBeneficiary && activeBatch
      ? Math.min(selectedBeneficiary.remainingQuota, activeBatch.remainingStock)
      : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-6">
        <p className="mb-3 text-sm font-bold text-ink">
          Pilih Batch Aktif
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {activeBatches.map((batch) => {
            const isSelected = batch.id === effectiveBatchId;
            return (
              <button
                className={`flex flex-col items-start rounded-2xl p-4 text-left transition-colors ${
                  isSelected
                    ? "bg-brand text-white shadow-hero"
                    : "bg-canvas text-ink hover:bg-surface-hover"
                }`}
                key={batch.id}
                onClick={() => {
                  setSelectedBatchId(batch.id);
                  setSelectedBenId("");
                  setQuantity(1);
                }}
                type="button"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold">
                    {batch.commodityName}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      isSelected
                        ? "bg-brand-accent text-brand"
                        : batch.quotaMode === "per_kk"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-sky-100 text-sky-900"
                    }`}
                  >
                    {batch.quotaMode === "per_kk" ? "1 KK" : "Per KTP"}
                  </span>
                </div>
                <p
                  className={`mt-0.5 truncate text-xs font-medium ${
                    isSelected ? "text-white/75" : "text-ink-muted"
                  }`}
                >
                  {batch.batchName}
                </p>
                <div className="mt-3 flex w-full items-baseline justify-between text-xs">
                  <span className="font-bold">
                    Sisa {batch.remainingStock}/{batch.initialStock} {batch.unit}
                  </span>
                  <span
                    className={`font-semibold ${
                      isSelected ? "text-brand-accent" : "text-brand"
                    }`}
                  >
                    {formatRupiah(batch.price)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-6">
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <p className="text-sm font-bold text-ink">
            Cari Warga Penerima
          </p>
          <button
            className="inline-flex items-center gap-1.5 self-start rounded-full bg-brand-soft px-3.5 py-2 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover sm:self-auto"
            onClick={() => onOpenQuickAdd(query)}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>+ Daftar Warga</span>
          </button>
        </div>

        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
            {searching ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-5 w-5 animate-spin text-brand"
              />
            ) : (
              <Search aria-hidden="true" className="h-5 w-5" />
            )}
          </span>
          <input
            aria-label="Cari warga berdasarkan nama, NIK, atau No. KK"
            className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-11 pr-4 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-500 focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              if (nextVal.trim().length < 2) {
                setResults([]);
                setSearchMessage("");
                setSelectedBenId("");
                setErrorMessage("");
              }
            }}
            placeholder="Ketik nama warga, NIK, atau Nomor KK (min. 2 karakter)..."
            type="search"
            value={query}
          />
        </div>

        {errorMessage ? (
          <div
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            {errorMessage}
          </div>
        ) : null}

        {searchMessage && query.trim().length >= 2 && !searching ? (
          <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
            <p className="text-sm font-medium text-slate-700">{searchMessage}</p>
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
              onClick={() => onOpenQuickAdd(query)}
              type="button"
            >
              <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Daftarkan Sekarang</span>
            </button>
          </div>
        ) : null}

        {results.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            {results.map((item) => {
              const isSelected = item.id === selectedBenId;
              const isLocked = item.remainingQuota <= 0;
              return (
                <button
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    isSelected
                      ? "border-brand bg-brand-soft/60 ring-1 ring-brand"
                      : isLocked
                        ? "border-red-200 bg-red-50/40"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                  key={item.id}
                  onClick={() => {
                    setSelectedBenId(item.id);
                    setQuantity(1);
                    setErrorMessage("");
                  }}
                  type="button"
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          {item.fullName}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          {item.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                        </span>
                        {!item.hasValidKk ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                            KTP Saja
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        NIK: <span className="font-mono font-semibold">{item.nik}</span>{" "}
                        • {item.rtRw}
                      </p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                          isLocked
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isLocked ? (
                          <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                        )}
                        Sisa {item.remainingQuota}/{item.maxQuota} {item.unit}
                      </span>
                    </div>
                  </div>
                  {item.quotaLockMessage ? (
                    <p className="mt-2 rounded-lg bg-red-100/80 px-3 py-2 text-xs font-semibold text-red-800">
                      {item.quotaLockMessage}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {selectedBeneficiary && activeBatch && maxAllowedQty > 0 ? (
          <div className="mt-5 rounded-2xl border border-brand-border bg-brand-soft/50 p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              3. Konfirmasi Penyerahan
            </p>
            <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="space-y-1">
                <p className="text-base font-extrabold text-slate-900">
                  {selectedBeneficiary.fullName}
                </p>
                <p className="text-sm text-slate-700">
                  {activeBatch.commodityName} • {formatRupiah(activeBatch.price)} /{" "}
                  {activeBatch.unit}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <label
                    className="text-xs font-bold text-slate-700"
                    htmlFor="tx-qty"
                  >
                    Jumlah:
                  </label>
                  <input
                    className="h-11 w-24 rounded-xl border border-slate-300 bg-white px-3 text-center text-sm font-extrabold text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="tx-qty"
                    max={maxAllowedQty}
                    min={1}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setQuantity(
                          Math.max(1, Math.min(maxAllowedQty, Math.floor(val))),
                        );
                      }
                    }}
                    type="number"
                    value={quantity}
                  />
                  <span className="text-xs font-semibold text-slate-600">
                    {activeBatch.unit} (maks. {maxAllowedQty})
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-stretch gap-2 sm:items-end">
                <p className="text-xs font-semibold text-slate-600">
                  Total Tebus:{" "}
                  <span className="text-lg font-extrabold text-slate-900">
                    {formatRupiah(activeBatch.price * quantity)}
                  </span>
                </p>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
                  disabled={submitting}
                  onClick={handleSubmitTransaction}
                  type="button"
                >
                  {submitting ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>Serahkan Subsidi</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
