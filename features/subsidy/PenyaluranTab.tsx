"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  LoaderCircle,
  PackageOpen,
  Plus,
  Search,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  markTransactionMapSyncedAction,
  searchBeneficiariesForCashierAction,
  submitSubsidyTransactionAction,
} from "./actions";
import { formatRupiah } from "./helpers";
import {
  MAP_PERTAMINA_URL,
  MapCompanionPanel,
  copyTextToClipboard,
} from "./MapCompanionPanel";
import type {
  ActiveBatchItem,
  AdminBeneficiarySearchItem,
  KoperasiTimezone,
  PendingMapTransactionItem,
} from "./types";

type PenyaluranTabProps = {
  slug: string;
  timezone: KoperasiTimezone;
  activeBatches: ActiveBatchItem[];
  pendingMapTransactions: PendingMapTransactionItem[];
  onTransactionSuccess: (message: string) => void;
  onOpenQuickAdd: (initialQuery: string) => void;
  onEditBeneficiary?: (item: AdminBeneficiarySearchItem) => void;
  onOpenBatchTab: () => void;
  refreshKey?: number;
};

export function PenyaluranTab({
  slug,
  timezone,
  activeBatches,
  pendingMapTransactions,
  onTransactionSuccess,
  onOpenQuickAdd,
  onEditBeneficiary,
  onOpenBatchTab,
  refreshKey = 0,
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
  const [mapConfirmed, setMapConfirmed] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<
    "SYNCED" | "PENDING" | "DEFAULT" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState("");

  const [queueOpen, setQueueOpen] = useState(pendingMapTransactions.length > 0);
  const [focusRecapMode, setFocusRecapMode] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const [focusCopiedTxId, setFocusCopiedTxId] = useState<string | null>(null);
  const [syncingTxId, setSyncingTxId] = useState<string | null>(null);
  const [queueCopiedId, setQueueCopiedId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState("");
  const queueCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveBatchId = activeBatches.some((b) => b.id === selectedBatchId)
    ? selectedBatchId
    : (activeBatches[0]?.id ?? "");

  const activeBatch =
    activeBatches.find((b) => b.id === effectiveBatchId) ?? null;
  const selectedBeneficiary =
    results.find((r) => r.id === selectedBenId) ?? null;
  const submitting = submittingMode !== null;

  useEffect(() => {
    return () => {
      if (queueCopyTimerRef.current) {
        clearTimeout(queueCopyTimerRef.current);
      }
    };
  }, []);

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
          const onlyId = res.data[0]?.id ?? "";
          setSelectedBenId(onlyId);
          setQuantity(1);
          setMapConfirmed(false);
        } else if (!res.data.some((item) => item.id === selectedBenId)) {
          setSelectedBenId("");
          setMapConfirmed(false);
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
  }, [slug, query, effectiveBatchId, selectedBenId, refreshKey]);

  async function handleSubmitTransaction(mapAction?: "SYNCED" | "PENDING") {
    if (!activeBatch || !selectedBeneficiary) return;
    if (selectedBeneficiary.requiresOfficialKkBlocked) {
      setErrorMessage(
        "Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu.",
      );
      return;
    }
    if (
      activeBatch.enableMapCompanion &&
      !selectedBeneficiary.isRegisteredMap &&
      !mapConfirmed
    ) {
      setErrorMessage(
        "Centang konfirmasi bahwa Anda sudah input & foto KTP warga ini di MAP Pertamina.",
      );
      return;
    }

    setSubmittingMode(mapAction ?? "DEFAULT");
    setErrorMessage("");

    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("batchId", activeBatch.id);
      fd.set("beneficiaryId", selectedBeneficiary.id);
      fd.set("quantity", String(quantity));
      if (activeBatch.enableMapCompanion) {
        fd.set("mapAction", mapAction ?? "SYNCED");
        if (!selectedBeneficiary.isRegisteredMap) {
          fd.set("mapConfirmed", mapConfirmed ? "true" : "false");
        }
      }

      const res = await submitSubsidyTransactionAction(fd);
      if (!res.success) {
        setErrorMessage(res.message);
        return;
      }

      setQuery("");
      setResults([]);
      setSelectedBenId("");
      setQuantity(1);
      setMapConfirmed(false);
      if (res.data.mapSyncStatus === "PENDING") {
        setQueueOpen(true);
      }
      onTransactionSuccess(res.message);
    } catch {
      setErrorMessage("Terjadi kesalahan saat memproses penyaluran.");
    } finally {
      setSubmittingMode(null);
    }
  }

  async function handleQueueCopyNik(tx: PendingMapTransactionItem) {
    setQueueError("");
    const ok = await copyTextToClipboard(tx.nik);
    if (!ok) {
      setQueueError("Tidak dapat menyalin NIK otomatis. Salin manual.");
      return;
    }
    setQueueCopiedId(tx.id);
    if (queueCopyTimerRef.current) {
      clearTimeout(queueCopyTimerRef.current);
    }
    queueCopyTimerRef.current = setTimeout(() => {
      setQueueCopiedId((current) => (current === tx.id ? null : current));
    }, 2000);
  }

  async function handleMarkMapSynced(tx: PendingMapTransactionItem) {
    setSyncingTxId(tx.id);
    setQueueError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("transactionId", tx.id);
      const res = await markTransactionMapSyncedAction(fd);
      if (!res.success) {
        setQueueError(res.message);
        return;
      }
      setFocusCopiedTxId((current) => (current === tx.id ? null : current));
      onTransactionSuccess(res.message);
    } catch {
      setQueueError("Gagal menandai transaksi selesai input MAP.");
    } finally {
      setSyncingTxId(null);
    }
  }

  async function handleFocusCopyNik(tx: PendingMapTransactionItem) {
    setQueueError("");
    const ok = await copyTextToClipboard(tx.nik);
    if (!ok) {
      setQueueError("Tidak dapat menyalin NIK otomatis. Salin manual.");
      return;
    }
    setFocusCopiedTxId(tx.id);
  }

  if (activeBatches.length === 0) {
    return (
      <section className="rounded-3xl border border-line bg-surface p-8 text-center shadow-card">
        <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-field text-ink-muted">
          <PackageOpen aria-hidden="true" className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-extrabold text-ink">
          Belum ada batch stok aktif
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
          Buka batch stok komoditas terlebih dahulu di tab Batch &amp; Stok
          untuk mulai melayani penyaluran subsidi warga.
        </p>
        <button
          className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover"
          onClick={onOpenBatchTab}
          type="button"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Buka Batch &amp; Stok</span>
        </button>
      </section>
    );
  }

  const maxAllowedQty =
    selectedBeneficiary && activeBatch
      ? Math.min(selectedBeneficiary.remainingQuota, activeBatch.remainingStock)
      : 0;
  const isMapEnabled = Boolean(activeBatch?.enableMapCompanion);
  const isMode1 = Boolean(
    isMapEnabled && selectedBeneficiary && !selectedBeneficiary.isRegisteredMap,
  );
  const isMode2 = Boolean(
    isMapEnabled && selectedBeneficiary && selectedBeneficiary.isRegisteredMap,
  );

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-line bg-surface shadow-card">
        <button
          aria-expanded={queueOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left sm:px-6"
          onClick={() => setQueueOpen((prev) => !prev)}
          type="button"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <Clock aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-ink">
                  Belum Input MAP
                </span>
                <span
                  className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${
                    pendingMapTransactions.length > 0
                      ? "bg-amber-500 text-white"
                      : "bg-field text-ink-muted"
                  }`}
                >
                  {pendingMapTransactions.length}
                </span>
              </div>
              <p className="truncate text-xs text-ink-muted">
                {pendingMapTransactions.length > 0
                  ? "Transaksi jalur cepat yang menunggu rekap di MAP Pertamina."
                  : "Semua transaksi MAP sudah selesai direkap."}
              </p>
            </div>
          </div>
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-field text-ink-muted">
            {queueOpen ? (
              <ChevronUp aria-hidden="true" className="h-4 w-4" />
            ) : (
              <ChevronDown aria-hidden="true" className="h-4 w-4" />
            )}
          </span>
        </button>

        {queueOpen ? (
          <div className="border-t border-line px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
            {queueError ? (
              <div
                className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800"
                role="alert"
              >
                {queueError}
              </div>
            ) : null}

            {pendingMapTransactions.length === 0 ? (
              <p className="rounded-2xl bg-field px-4 py-3 text-center text-xs font-medium text-ink-muted">
                Tidak ada antrean transaksi yang belum diinput ke MAP.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-ink-muted">
                    Tips: buka 1 tab MAP saja di awal, lalu geser tab di HP.
                  </p>
                  <button
                    className={`inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3.5 text-xs font-bold transition-colors ${
                      focusRecapMode
                        ? "bg-field text-ink hover:bg-field-hover"
                        : "bg-brand-soft text-brand hover:bg-brand-soft-hover"
                    }`}
                    onClick={() => {
                      setFocusRecapMode((prev) => !prev);
                      setFocusIndex(0);
                      setFocusCopiedTxId(null);
                    }}
                    type="button"
                  >
                    {focusRecapMode ? "Lihat Daftar" : "Rekap Cepat"}
                  </button>
                </div>

                {focusRecapMode ? (
                  (() => {
                    const safeIndex = focusIndex % pendingMapTransactions.length;
                    const currentTx = pendingMapTransactions[safeIndex]!;
                    const isCopied = focusCopiedTxId === currentTx.id;
                    const isSyncing = syncingTxId === currentTx.id;
                    return (
                      <div className="space-y-3.5 rounded-2xl border border-line bg-surface p-4 shadow-card-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-amber-900">
                            Antrean {safeIndex + 1} dari{" "}
                            {pendingMapTransactions.length}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-ink-muted">
                              {formatDateTimeIndonesia(
                                currentTx.createdAt,
                                timezone,
                              )}
                            </span>
                            {pendingMapTransactions.length > 1 ? (
                              <button
                                className="inline-flex h-8 items-center rounded-full bg-field px-3 text-xs font-bold text-ink hover:bg-field-hover"
                                onClick={() => {
                                  setFocusIndex(
                                    (prev) =>
                                      (prev + 1) %
                                      pendingMapTransactions.length,
                                  );
                                  setFocusCopiedTxId(null);
                                }}
                                type="button"
                              >
                                Lewati
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <div>
                          <p className="text-base font-extrabold text-ink">
                            {currentTx.fullName}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-ink-muted">
                            {currentTx.quantity} {currentTx.unit} •{" "}
                            {currentTx.commodityName}
                          </p>
                        </div>

                        <div className="rounded-2xl bg-field px-3.5 py-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            NIK Warga
                          </span>
                          <span className="mt-0.5 block select-all font-mono text-base font-bold tracking-wider text-ink">
                            {currentTx.nik}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <button
                            className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors ${
                              isCopied
                                ? "bg-emerald-600 text-white"
                                : "bg-field text-ink hover:bg-field-hover"
                            }`}
                            onClick={() => void handleFocusCopyNik(currentTx)}
                            type="button"
                          >
                            {isCopied ? (
                              <Check aria-hidden="true" className="h-4 w-4" />
                            ) : (
                              <Copy aria-hidden="true" className="h-4 w-4" />
                            )}
                            <span>
                              {isCopied
                                ? "NIK Disalin — Input di MAP"
                                : "Salin NIK"}
                            </span>
                          </button>

                          <button
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
                            disabled={isSyncing}
                            onClick={() => void handleMarkMapSynced(currentTx)}
                            type="button"
                          >
                            {isSyncing ? (
                              <LoaderCircle
                                aria-hidden="true"
                                className="h-4 w-4 animate-spin"
                              />
                            ) : (
                              <Check aria-hidden="true" className="h-4 w-4" />
                            )}
                            <span>Selesai &amp; Lanjut</span>
                          </button>
                        </div>

                        <a
                          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-brand-soft px-4 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover"
                          href={MAP_PERTAMINA_URL}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <ExternalLink
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />
                          <span>Buka MAP Pertamina</span>
                        </a>
                      </div>
                    );
                  })()
                ) : (
                  <ul className="space-y-2.5">
                    {pendingMapTransactions.map((tx) => {
                      const isCopied = queueCopiedId === tx.id;
                      const isSyncing = syncingTxId === tx.id;
                      return (
                        <li
                          className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                          key={tx.id}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-ink">
                              {tx.fullName}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              <span className="font-mono font-semibold text-ink">
                                {tx.nik}
                              </span>{" "}
                              • {tx.quantity} {tx.unit} {tx.commodityName}
                            </p>
                            <p className="mt-0.5 text-[11px] text-ink-muted">
                              {formatDateTimeIndonesia(tx.createdAt, timezone)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                            <button
                              className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors ${
                                isCopied
                                  ? "bg-emerald-600 text-white"
                                  : "bg-surface text-ink ring-1 ring-line hover:bg-field-hover"
                              }`}
                              onClick={() => handleQueueCopyNik(tx)}
                              type="button"
                            >
                              {isCopied ? (
                                <Check aria-hidden="true" className="h-3.5 w-3.5" />
                              ) : (
                                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                              )}
                              <span>{isCopied ? "Disalin" : "Salin NIK"}</span>
                            </button>

                            <a
                              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand-soft px-3.5 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover"
                              href={MAP_PERTAMINA_URL}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              <ExternalLink
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                              <span>Buka MAP</span>
                            </a>

                            <button
                              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                              disabled={isSyncing}
                              onClick={() => handleMarkMapSynced(tx)}
                              type="button"
                            >
                              {isSyncing ? (
                                <LoaderCircle
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 animate-spin"
                                />
                              ) : (
                                <Check aria-hidden="true" className="h-3.5 w-3.5" />
                              )}
                              <span>Selesai MAP</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-6">
        <p className="mb-3 text-sm font-bold text-ink">Pilih Batch Aktif</p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {activeBatches.map((batch) => {
            const isSelected = batch.id === effectiveBatchId;
            return (
              <button
                className={`flex flex-col items-start rounded-2xl p-4 text-left transition-colors ${
                  isSelected
                    ? "bg-brand text-white shadow-hero"
                    : "bg-canvas text-ink hover:bg-field-hover"
                }`}
                key={batch.id}
                onClick={() => {
                  setSelectedBatchId(batch.id);
                  setSelectedBenId("");
                  setQuantity(1);
                  setMapConfirmed(false);
                }}
                type="button"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold">
                    {batch.commodityName}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {batch.enableMapCompanion ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-brand-soft text-brand"
                        }`}
                      >
                        MAP
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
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

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-6">
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <p className="text-sm font-bold text-ink">Cari Warga Penerima</p>
          <button
            className="inline-flex h-10 items-center gap-1.5 self-start rounded-full bg-brand-soft px-4 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover sm:self-auto"
            onClick={() => onOpenQuickAdd(query)}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>+ Daftar Warga</span>
          </button>
        </div>

        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-ink-muted">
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
            className="h-12 w-full rounded-2xl border border-line bg-field pl-11 pr-4 text-sm font-medium text-ink outline-none placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              if (nextVal.trim().length < 2) {
                setResults([]);
                setSearchMessage("");
                setSelectedBenId("");
                setMapConfirmed(false);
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
            className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            {errorMessage}
          </div>
        ) : null}

        {searchMessage && query.trim().length >= 2 && !searching ? (
          <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-2xl border border-line bg-field p-4 sm:flex-row sm:items-center">
            <p className="text-sm font-medium text-ink">{searchMessage}</p>
            <button
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover"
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
              const isBlockedKk = item.requiresOfficialKkBlocked;
              const isLocked = isBlockedKk || item.remainingQuota <= 0;
              const remainingBatch = Math.max(0, item.maxQuota - item.usedQuota);
              const showMonthlyQuota =
                item.remainingMonth !== null && item.maxMonthlyQuota !== null;

              return (
                <button
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    isSelected
                      ? isBlockedKk
                        ? "border-red-400 bg-red-50/70 ring-1 ring-red-400"
                        : "border-brand bg-brand-soft/60 ring-1 ring-brand"
                      : isLocked
                        ? "border-red-200 bg-red-50/40"
                        : "border-line bg-surface hover:bg-field-hover"
                  }`}
                  key={item.id}
                  onClick={() => {
                    setSelectedBenId(item.id);
                    setQuantity(1);
                    setMapConfirmed(false);
                    setErrorMessage("");
                  }}
                  type="button"
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-ink">
                          {item.fullName}
                        </span>
                        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-bold text-ink-muted">
                          {item.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                        </span>
                        {!item.hasValidKk ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            <AlertTriangle
                              aria-hidden="true"
                              className="h-3 w-3"
                            />
                            KTP Saja
                          </span>
                        ) : null}
                        {item.enableMapCompanion ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              item.isRegisteredMap
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {item.isRegisteredMap ? "Terdaftar MAP" : "Belum MAP"}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        NIK:{" "}
                        <span className="font-mono font-semibold text-ink">
                          {item.nik}
                        </span>{" "}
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
                          <ShieldAlert
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />
                        ) : (
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />
                        )}
                        {showMonthlyQuota
                          ? `${item.quotaPeriod === "rolling_7d" ? "Sisa 7 Hari" : "Sisa Batch"}: ${remainingBatch}/${item.maxQuota} • Sisa Bulan: ${item.remainingMonth}/${item.maxMonthlyQuota} ${item.unit}`
                          : `${item.quotaPeriod === "rolling_7d" ? "Sisa 7 Hari" : "Sisa Batch"}: ${remainingBatch}/${item.maxQuota} ${item.unit}`}
                      </span>
                    </div>
                  </div>
                  {isBlockedKk ? (
                    <p
                      className="mt-2 rounded-xl border border-red-200 bg-red-100/90 px-3 py-2 text-xs font-bold text-red-900"
                      role="alert"
                    >
                      Diblokir: Komoditas ini wajib Nomor KK resmi 16 digit.
                      Warga berstatus KTP Saja tidak dapat menerima sebelum No.
                      KK dilengkapi.
                    </p>
                  ) : item.quotaLockMessage ? (
                    <p className="mt-2 rounded-xl bg-red-100/80 px-3 py-2 text-xs font-semibold text-red-800">
                      {item.quotaLockMessage}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {selectedBeneficiary && selectedBeneficiary.requiresOfficialKkBlocked ? (
          <div
            className="mt-5 flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
            role="alert"
          >
            <ShieldAlert
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-red-700"
            />
            <div className="space-y-2">
              <p className="font-extrabold">
                Penyaluran Diblokir — Wajib Nomor KK Resmi
              </p>
              <p className="text-xs leading-relaxed text-red-800">
                {selectedBeneficiary.fullName} masih berstatus{" "}
                <strong>KTP Saja</strong>. Lengkapi Nomor KK resmi 16 digit
                terlebih dahulu sebelum menyerahkan komoditas ini.
              </p>
              {onEditBeneficiary ? (
                <button
                  className="inline-flex h-10 items-center justify-center rounded-full bg-red-700 px-4 text-xs font-bold text-white transition-colors hover:bg-red-800"
                  onClick={() => onEditBeneficiary(selectedBeneficiary)}
                  type="button"
                >
                  Lengkapi No. KK Warga
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {selectedBeneficiary &&
        activeBatch &&
        !selectedBeneficiary.requiresOfficialKkBlocked &&
        maxAllowedQty > 0 ? (
          <div className="mt-5 space-y-4 rounded-3xl border border-line bg-brand-soft/45 p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Konfirmasi Penyerahan
            </p>

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="space-y-1">
                <p className="text-base font-extrabold text-ink">
                  {selectedBeneficiary.fullName}
                </p>
                <p className="text-sm text-ink-muted">
                  {activeBatch.commodityName} • {formatRupiah(activeBatch.price)}{" "}
                  / {activeBatch.unit}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <label
                    className="text-xs font-bold text-ink"
                    htmlFor="tx-qty"
                  >
                    Jumlah:
                  </label>
                  <input
                    className="h-11 w-24 rounded-2xl border border-line bg-surface px-3 text-center text-sm font-extrabold text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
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
                  <span className="text-xs font-semibold text-ink-muted">
                    {activeBatch.unit} (maks. {maxAllowedQty})
                  </span>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs font-semibold text-ink-muted">
                  Total Tebus
                </p>
                <p className="text-xl font-extrabold tabular-nums text-ink">
                  {formatRupiah(activeBatch.price * quantity)}
                </p>
              </div>
            </div>

            {isMapEnabled ? (
              <MapCompanionPanel
                beneficiary={selectedBeneficiary}
                key={selectedBeneficiary.id}
                mapConfirmed={mapConfirmed}
                onEditBeneficiary={
                  onEditBeneficiary
                    ? () => onEditBeneficiary(selectedBeneficiary)
                    : undefined
                }
                onMapConfirmedChange={setMapConfirmed}
              />
            ) : null}

            {isMode1 ? (
              <button
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                disabled={submitting || !mapConfirmed}
                onClick={() => handleSubmitTransaction("SYNCED")}
                type="button"
              >
                {submittingMode === "SYNCED" ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                )}
                <span>Serahkan Subsidi &amp; Tandai Terdaftar MAP</span>
              </button>
            ) : isMode2 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
                  disabled={submitting}
                  onClick={() => handleSubmitTransaction("SYNCED")}
                  type="button"
                >
                  {submittingMode === "SYNCED" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>Simpan &amp; Sudah Input MAP</span>
                </button>
                <button
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand bg-surface px-5 text-sm font-bold text-brand transition-colors hover:bg-brand-soft disabled:opacity-60"
                  disabled={submitting}
                  onClick={() => handleSubmitTransaction("PENDING")}
                  type="button"
                >
                  {submittingMode === "PENDING" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <Clock aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>Simpan Dulu — Rekap Nanti</span>
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
                  disabled={submitting}
                  onClick={() => handleSubmitTransaction()}
                  type="button"
                >
                  {submittingMode === "DEFAULT" ? (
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
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
