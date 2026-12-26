"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  LoaderCircle,
  Minus,
  PackageOpen,
  Plus,
  Search,
  ShieldAlert,
  UserPlus,
  X,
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
  const [batchDropdownOpen, setBatchDropdownOpen] = useState(false);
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
    if (!effectiveBatchId) {
      return;
    }

    const trimmed = query.trim();
    let cancelled = false;
    const delay = trimmed.length === 0 ? 0 : 220;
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
        setSelectedBenId((current) =>
          current && res.data.some((item) => item.id === current) ? current : "",
        );
      } catch {
        if (!cancelled) {
          setErrorMessage("Gagal mencari warga. Periksa koneksi Anda.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, query, effectiveBatchId, refreshKey]);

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
      {pendingMapTransactions.length > 0 ? (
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
      ) : null}

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-ink">Pilih Batch Aktif</p>
          {activeBatches.length > 1 ? (
            <span className="rounded-full bg-field px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
              {activeBatches.length} batch aktif
            </span>
          ) : null}
        </div>

        {activeBatch ? (
          <div className="space-y-2">
            <button
              aria-expanded={
                activeBatches.length > 1 ? batchDropdownOpen : undefined
              }
              className="flex w-full items-center justify-between gap-3 rounded-2xl bg-brand px-4 py-3 text-left text-white shadow-hero transition-colors hover:bg-brand-hover"
              disabled={activeBatches.length <= 1}
              onClick={() => {
                if (activeBatches.length > 1) {
                  setBatchDropdownOpen((prev) => !prev);
                }
              }}
              type="button"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-bold">
                    {activeBatch.commodityName}
                  </span>
                  {activeBatch.enableMapCompanion ? (
                    <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                      MAP
                    </span>
                  ) : null}
                  <span className="rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-bold text-brand">
                    {activeBatch.quotaMode === "per_kk" ? "1 KK" : "Per KTP"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
                  <span className="truncate text-white/80">
                    {activeBatch.batchName} •{" "}
                    <strong className="font-bold text-white">
                      Sisa {activeBatch.remainingStock}/
                      {activeBatch.initialStock} {activeBatch.unit}
                    </strong>
                  </span>
                  <span className="shrink-0 font-bold text-brand-accent">
                    {formatRupiah(activeBatch.price)}
                  </span>
                </div>
              </div>

              {activeBatches.length > 1 ? (
                <ChevronDown
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 text-white/85 transition-transform ${
                    batchDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              ) : null}
            </button>

            {batchDropdownOpen && activeBatches.length > 1 ? (
              <div className="space-y-1.5 rounded-2xl border border-line bg-canvas p-2">
                {activeBatches.map((batch) => {
                  const isSelected = batch.id === effectiveBatchId;
                  return (
                    <button
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "border border-brand-border bg-brand-soft text-brand"
                          : "border border-transparent bg-white text-ink hover:bg-field-hover"
                      }`}
                      key={batch.id}
                      onClick={() => {
                        setSelectedBatchId(batch.id);
                        setSelectedBenId("");
                        setQuantity(1);
                        setMapConfirmed(false);
                        setBatchDropdownOpen(false);
                      }}
                      type="button"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold">
                            {batch.commodityName}
                          </span>
                          {batch.enableMapCompanion ? (
                            <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">
                              MAP
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              batch.quotaMode === "per_kk"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-sky-100 text-sky-900"
                            }`}
                          >
                            {batch.quotaMode === "per_kk" ? "1 KK" : "Per KTP"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-muted">
                          {batch.batchName} • Sisa {batch.remainingStock}/
                          {batch.initialStock} {batch.unit}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-bold tabular-nums text-brand">
                          {formatRupiah(batch.price)}
                        </span>
                        {isSelected ? (
                          <Check
                            aria-hidden="true"
                            className="h-4 w-4 text-brand"
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-ink">Pilih Warga Penerima</p>
          <button
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand-soft px-3.5 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover"
            onClick={() => onOpenQuickAdd(query)}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Daftar Warga</span>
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
              setErrorMessage("");
            }}
            placeholder="Cari nama warga, NIK, atau No. KK..."
            type="search"
            value={query}
          />
        </div>

        {errorMessage && !selectedBeneficiary ? (
          <div
            className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            {errorMessage}
          </div>
        ) : null}

        {searchMessage && !searching ? (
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
              const isBlockedKk = item.requiresOfficialKkBlocked;
              const isLocked = isBlockedKk || item.remainingQuota <= 0;
              const remainingBatch = Math.max(0, item.maxQuota - item.usedQuota);
              const showMonthlyQuota =
                item.remainingMonth !== null && item.maxMonthlyQuota !== null;

              if (isBlockedKk) {
                return (
                  <div
                    className="space-y-2.5 rounded-2xl border border-red-200 bg-red-50/50 p-4"
                    key={item.id}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-ink">
                        {item.fullName}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        <AlertTriangle
                          aria-hidden="true"
                          className="h-3 w-3"
                        />
                        KTP Saja
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      NIK:{" "}
                      <span className="font-mono font-semibold text-ink">
                        {item.nik}
                      </span>{" "}
                      • {item.rtRw}
                    </p>
                    <p
                      className="rounded-xl border border-red-200 bg-red-100/80 px-3 py-2 text-xs font-semibold text-red-900"
                      role="alert"
                    >
                      Wajib Nomor KK resmi 16 digit sebelum mengambil komoditas
                      ini.
                    </p>
                    {onEditBeneficiary ? (
                      <button
                        className="inline-flex h-9 items-center justify-center rounded-full bg-red-700 px-4 text-xs font-bold text-white transition-colors hover:bg-red-800"
                        onClick={() => onEditBeneficiary(item)}
                        type="button"
                      >
                        Lengkapi No. KK Warga
                      </button>
                    ) : null}
                  </div>
                );
              }

              return (
                <button
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    isLocked
                      ? "cursor-not-allowed border-red-200 bg-red-50/40"
                      : "border-line bg-surface hover:border-brand/40 hover:bg-field-hover"
                  }`}
                  disabled={isLocked}
                  key={item.id}
                  onClick={() => {
                    setSelectedBenId(item.id);
                    setQuantity(1);
                    setMapConfirmed(false);
                    setErrorMessage("");
                  }}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-ink">
                          {item.fullName}
                        </span>
                        <span className="rounded-full bg-field px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                          {item.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                        </span>
                        {!item.hasValidKk ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            <AlertTriangle
                              aria-hidden="true"
                              className="h-3 w-3"
                            />
                            KTP Saja
                          </span>
                        ) : null}
                        {item.enableMapCompanion ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              item.isRegisteredMap
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {item.isRegisteredMap ? "Terdaftar MAP" : "Belum MAP"}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-ink-muted">
                        NIK:{" "}
                        <span className="font-mono font-semibold text-ink">
                          {item.nik}
                        </span>{" "}
                        • {item.rtRw}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isLocked
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isLocked ? (
                          <ShieldAlert
                            aria-hidden="true"
                            className="h-3 w-3"
                          />
                        ) : (
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-3 w-3"
                          />
                        )}
                        {showMonthlyQuota
                          ? `${item.quotaPeriod === "rolling_7d" ? "Sisa 7 Hari" : "Sisa Batch"}: ${remainingBatch}/${item.maxQuota} • Sisa Bulan: ${item.remainingMonth}/${item.maxMonthlyQuota} ${item.unit}`
                          : `${item.quotaPeriod === "rolling_7d" ? "Sisa 7 Hari" : "Sisa Batch"}: ${remainingBatch}/${item.maxQuota} ${item.unit}`}
                      </span>
                    </div>
                    {!isLocked ? (
                      <ChevronRight
                        aria-hidden="true"
                        className="h-5 w-5 shrink-0 text-ink-muted"
                      />
                    ) : null}
                  </div>
                  {item.quotaLockMessage ? (
                    <p className="mt-2 rounded-xl bg-red-100/80 px-3 py-2 text-xs font-semibold text-red-800">
                      {item.quotaLockMessage}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {selectedBeneficiary &&
      activeBatch &&
      !selectedBeneficiary.requiresOfficialKkBlocked &&
      maxAllowedQty > 0 ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-3xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                  Konfirmasi Penyerahan
                </p>
                <h3 className="truncate text-base font-extrabold text-ink sm:text-lg">
                  {selectedBeneficiary.fullName}
                </h3>
                <p className="text-xs font-medium text-ink-muted">
                  {activeBatch.commodityName} • {formatRupiah(activeBatch.price)}{" "}
                  / {activeBatch.unit}
                </p>
              </div>
              <button
                aria-label="Tutup konfirmasi penyerahan"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink"
                disabled={submitting}
                onClick={() => {
                  setSelectedBenId("");
                  setMapConfirmed(false);
                  setErrorMessage("");
                }}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {errorMessage ? (
                <div
                  className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 sm:text-sm"
                  role="alert"
                >
                  {errorMessage}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-field px-4 py-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Jumlah ({activeBatch.unit})
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      aria-label="Kurangi jumlah"
                      className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-field-hover disabled:opacity-40"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                      type="button"
                    >
                      <Minus aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <span className="min-w-8 text-center text-base font-extrabold tabular-nums text-ink">
                      {quantity}
                    </span>
                    <button
                      aria-label="Tambah jumlah"
                      className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-field-hover disabled:opacity-40"
                      disabled={quantity >= maxAllowedQty}
                      onClick={() =>
                        setQuantity((prev) =>
                          Math.min(maxAllowedQty, prev + 1),
                        )
                      }
                      type="button"
                    >
                      <Plus aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Total Tebus
                  </p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums text-ink">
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
            </div>

            <div className="shrink-0 border-t border-line bg-surface px-5 py-3.5">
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
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                    <span>Simpan &amp; Sudah MAP</span>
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
                    <span>Simpan — Rekap Nanti</span>
                  </button>
                </div>
              ) : (
                <button
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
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
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
