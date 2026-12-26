"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  History,
  Loader2,
  Plus,
  Save,
  Settings,
  X,
} from "lucide-react";
import {
  getSalesReportByDateAction,
  listSalesReportsAction,
  uploadSalesProofAction,
  upsertSalesReportAction,
} from "./actions";
import {
  SALES_KETERANGAN_OPTIONS,
  SALES_PROOF_KINDS,
  SALES_PROOF_LABELS,
  calculateSalesTotals,
  formatRupiah,
  formatSalesDateIndonesian,
  formatThreeLinksTsv,
  formatYearMonthIndonesian,
  parseRupiahInput,
  type SalesKeterangan,
  type SalesProofKind,
} from "./helpers";
import { compressSalesProofImage } from "./image-client";
import type { SalesReportItem } from "./types";

type SalesReportPanelProps = {
  koperasiSlug: string;
  koperasiName: string;
  initialTodayDate: string;
  initialReports: SalesReportItem[];
  initialAvailableMonths: string[];
  isDriveConfigured: boolean;
  canConfigureDrive: boolean;
};

type FormDraft = {
  reportDate: string;
  tunai: string;
  nonTunai: string;
  transfer: string;
  keterangan: SalesKeterangan;
  buktiSetoranUrl: string;
  buktiStrukUrl: string;
  buktiEdcUrl: string;
  catatan: string;
};

type Feedback = {
  kind: "success" | "error";
  message: string;
};

function draftFromItem(item: SalesReportItem): FormDraft {
  return {
    reportDate: item.reportDate,
    tunai: String(item.tunai),
    nonTunai: String(item.nonTunai),
    transfer: String(item.transfer),
    keterangan: item.keterangan,
    buktiSetoranUrl: item.buktiSetoranUrl ?? "",
    buktiStrukUrl: item.buktiStrukUrl ?? "",
    buktiEdcUrl: item.buktiEdcUrl ?? "",
    catatan: item.catatan ?? "",
  };
}

function emptyDraft(reportDate: string): FormDraft {
  return {
    reportDate,
    tunai: "",
    nonTunai: "",
    transfer: "",
    keterangan: "Belum Di TF",
    buktiSetoranUrl: "",
    buktiStrukUrl: "",
    buktiEdcUrl: "",
    catatan: "",
  };
}

function getPreviousIsoDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const dt = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) - 1),
  );
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getProofFieldKey(
  kind: SalesProofKind,
): "buktiSetoranUrl" | "buktiStrukUrl" | "buktiEdcUrl" {
  if (kind === "setoran") return "buktiSetoranUrl";
  if (kind === "struk") return "buktiStrukUrl";
  return "buktiEdcUrl";
}

function getKeteranganBadgeClass(keterangan: SalesKeterangan): string {
  if (keterangan === "Transfer") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (keterangan === "EDC/Qris") {
    return "border-sky-200 bg-sky-50 text-sky-800";
  }
  return "border-amber-200 bg-amber-50 text-amber-900";
}

export function SalesReportPanel({
  koperasiSlug,
  koperasiName,
  initialTodayDate,
  initialReports,
  initialAvailableMonths,
  isDriveConfigured,
  canConfigureDrive,
}: SalesReportPanelProps) {
  const yesterdayDate = useMemo(
    () => getPreviousIsoDate(initialTodayDate),
    [initialTodayDate],
  );

  const [reports, setReports] = useState<SalesReportItem[]>(initialReports);
  const [availableMonths, setAvailableMonths] = useState<string[]>(
    initialAvailableMonths,
  );
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [expandedId, setExpandedId] = useState<string | null>(
    initialReports[0]?.id ?? null,
  );

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [form, setForm] = useState<FormDraft>(() =>
    emptyDraft(initialTodayDate),
  );
  const [isEditingExisting, setIsEditingExisting] = useState<boolean>(false);

  const [modalFeedback, setModalFeedback] = useState<Feedback | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<Feedback | null>(null);
  const [uploadingKind, setUploadingKind] = useState<SalesProofKind | null>(
    null,
  );
  const [slotErrors, setSlotErrors] = useState<
    Partial<Record<SalesProofKind, string>>
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [isSaving, startSaveTransition] = useTransition();
  const [isLoadingDate, startDateTransition] = useTransition();
  const [isLoadingList, startListTransition] = useTransition();

  const fileInputRefs = useRef<Record<SalesProofKind, HTMLInputElement | null>>({
    setoran: null,
    struk: null,
    edc: null,
  });

  useEffect(() => {
    if (!isFormModalOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSaving && uploadingKind === null) {
        setIsFormModalOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFormModalOpen, isSaving, uploadingKind]);

  const liveTotals = useMemo(() => {
    const tunai = parseRupiahInput(form.tunai) ?? 0;
    const nonTunai = parseRupiahInput(form.nonTunai) ?? 0;
    const transfer = parseRupiahInput(form.transfer) ?? 0;
    return calculateSalesTotals(tunai, nonTunai, transfer);
  }, [form.tunai, form.nonTunai, form.transfer]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setPanelFeedback({
        kind: "error",
        message: "Gagal menyalin ke clipboard. Coba salin teks secara manual.",
      });
    }
  }

  function applyReportDateChange(nextDate: string) {
    setModalFeedback(null);
    setSlotErrors({});

    if (!nextDate) {
      setForm(emptyDraft(nextDate));
      setIsEditingExisting(false);
      return;
    }

    const cached = reports.find((item) => item.reportDate === nextDate);
    if (cached) {
      setForm(draftFromItem(cached));
      setIsEditingExisting(true);
      return;
    }

    setForm(emptyDraft(nextDate));
    setIsEditingExisting(false);

    const formData = new FormData();
    formData.set("koperasiSlug", koperasiSlug);
    formData.set("reportDate", nextDate);

    startDateTransition(async () => {
      const result = await getSalesReportByDateAction(formData);
      if (result.success && result.data) {
        setForm(draftFromItem(result.data));
        setIsEditingExisting(true);
      }
    });
  }

  function openNewReportModal() {
    setModalFeedback(null);
    setSlotErrors({});
    setIsFormModalOpen(true);
    applyReportDateChange(initialTodayDate);
  }

  function openEditReportModal(item: SalesReportItem) {
    setModalFeedback(null);
    setSlotErrors({});
    setForm(draftFromItem(item));
    setIsEditingExisting(true);
    setIsFormModalOpen(true);
  }

  function refreshHistory(nextMonth: string) {
    setPanelFeedback(null);
    const formData = new FormData();
    formData.set("koperasiSlug", koperasiSlug);
    formData.set("month", nextMonth);

    startListTransition(async () => {
      const result = await listSalesReportsAction(formData);
      if (!result.success || !result.data) {
        setPanelFeedback({ kind: "error", message: result.message });
        return;
      }
      setReports(result.data.items);
      setAvailableMonths(result.data.availableMonths);
      setExpandedId(result.data.items[0]?.id ?? null);
    });
  }

  function handleMonthChange(nextMonth: string) {
    setMonthFilter(nextMonth);
    refreshHistory(nextMonth);
  }

  async function handleFileSelected(kind: SalesProofKind, file: File | null) {
    if (!file) return;
    setSlotErrors((prev) => ({ ...prev, [kind]: undefined }));
    setModalFeedback(null);

    if (!form.reportDate) {
      setSlotErrors((prev) => ({
        ...prev,
        [kind]: "Pilih tanggal laporan terlebih dahulu sebelum unggah foto.",
      }));
      return;
    }

    setUploadingKind(kind);
    try {
      const compressed = await compressSalesProofImage(file);
      const formData = new FormData();
      formData.set("koperasiSlug", koperasiSlug);
      formData.set("reportDate", form.reportDate);
      formData.set("proofKind", kind);
      formData.set("mimeType", compressed.mimeType);
      formData.set("base64Data", compressed.base64Data);

      const result = await uploadSalesProofAction(formData);
      if (!result.success || !result.data) {
        setSlotErrors((prev) => ({ ...prev, [kind]: result.message }));
        return;
      }

      const fieldKey = getProofFieldKey(kind);
      setForm((prev) => ({ ...prev, [fieldKey]: result.data!.url }));
      setModalFeedback({
        kind: "success",
        message: `${SALES_PROOF_LABELS[kind]} berhasil diunggah ke Google Drive.`,
      });
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [kind]:
          err instanceof Error
            ? err.message
            : "Gagal memproses foto. Coba lagi atau tempel link manual.",
      }));
    } finally {
      setUploadingKind(null);
      const inputEl = fileInputRefs.current[kind];
      if (inputEl) {
        inputEl.value = "";
      }
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalFeedback(null);

    const formData = new FormData();
    formData.set("koperasiSlug", koperasiSlug);
    formData.set("reportDate", form.reportDate);
    formData.set("tunai", form.tunai);
    formData.set("nonTunai", form.nonTunai);
    formData.set("transfer", form.transfer);
    formData.set("keterangan", form.keterangan);
    formData.set("buktiSetoranUrl", form.buktiSetoranUrl);
    formData.set("buktiStrukUrl", form.buktiStrukUrl);
    formData.set("buktiEdcUrl", form.buktiEdcUrl);
    formData.set("catatan", form.catatan);

    startSaveTransition(async () => {
      const result = await upsertSalesReportAction(formData);
      if (!result.success || !result.data) {
        setModalFeedback({ kind: "error", message: result.message });
        return;
      }

      const saved = result.data;
      const nextMonth = saved.reportDate.slice(0, 7);
      setAvailableMonths((prev) =>
        prev.includes(nextMonth)
          ? prev
          : [...prev, nextMonth].sort((a, b) => b.localeCompare(a)),
      );

      setReports((prev) => {
        const matchesFilter = !monthFilter || nextMonth === monthFilter;
        if (!matchesFilter) {
          return prev;
        }
        const withoutOld = prev.filter(
          (item) =>
            item.id !== saved.id && item.reportDate !== saved.reportDate,
        );
        return [saved, ...withoutOld].sort((a, b) =>
          b.reportDate.localeCompare(a.reportDate),
        );
      });
      setExpandedId(saved.id);
      setIsFormModalOpen(false);
      setPanelFeedback({ kind: "success", message: result.message });
    });
  }

  return (
    <div className="space-y-5">
      {/* Compact Front Action Header (matches STB layout) */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <History className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink sm:text-lg">
                Riwayat &amp; Panel Salin Cepat
              </h2>
              <p className="text-xs text-ink-muted">
                Urutan tanggal terbaru • Salin angka &amp; 3 link bukti ke
                Google Sheets
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openNewReportModal}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Input Laporan</span>
          </button>
        </div>

        {!isDriveConfigured ? (
          <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                Upload otomatis Google Drive belum diatur. Anda tetap bisa
                menempel link Drive secara manual.
              </span>
            </div>
            {canConfigureDrive ? (
              <Link
                href={`/k/${koperasiSlug}/pengaturan`}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Atur Drive</span>
              </Link>
            ) : null}
          </div>
        ) : null}

        {panelFeedback ? (
          <div
            role={panelFeedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`mt-4 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              panelFeedback.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <div className="flex items-start gap-2">
              {panelFeedback.kind === "success" ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  aria-hidden="true"
                />
              )}
              <span>{panelFeedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setPanelFeedback(null)}
              aria-label="Tutup pesan"
              className="rounded-lg p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line-soft pt-4">
          <p className="text-xs font-semibold text-ink-muted">
            {reports.length} laporan ditampilkan
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="sales-month-filter" className="sr-only">
              Filter bulan
            </label>
            <select
              id="sales-month-filter"
              value={monthFilter}
              onChange={(e) => handleMonthChange(e.target.value)}
              disabled={isLoadingList}
              className="h-10 rounded-full border border-line bg-field px-4 text-xs font-semibold text-ink focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="">Semua Bulan</option>
              {availableMonths.map((month) => (
                <option key={month} value={month}>
                  {formatYearMonthIndonesian(month)}
                </option>
              ))}
            </select>
            {isLoadingList ? (
              <Loader2
                className="h-4 w-4 animate-spin text-brand"
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>

        {/* History List */}
        {reports.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-line bg-canvas p-8 text-center">
            <p className="text-sm font-semibold text-ink">
              Belum ada laporan sales tersimpan
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Klik tombol <span className="font-semibold">+ Input Laporan</span>{" "}
              untuk mencatat laporan sales hari ini.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {reports.map((item) => {
              const isOpen = expandedId === item.id;
              const tsvValue = formatThreeLinksTsv(
                item.buktiSetoranUrl,
                item.buktiStrukUrl,
                item.buktiEdcUrl,
              );
              const tsvKey = `tsv:${item.id}`;
              const filledProofCount = [
                item.buktiSetoranUrl,
                item.buktiStrukUrl,
                item.buktiEdcUrl,
              ].filter(Boolean).length;

              return (
                <article
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-line bg-canvas"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedId((curr) =>
                        curr === item.id ? null : item.id,
                      )
                    }
                    className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3.5 text-left transition-colors hover:bg-field-hover/60"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">
                          {formatSalesDateIndonesian(item.reportDate)}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getKeteranganBadgeClass(item.keterangan)}`}
                        >
                          {item.keterangan}
                        </span>
                        <span className="rounded-full bg-field px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                          {filledProofCount}/3 Bukti
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        Omzet{" "}
                        <span className="font-semibold tabular-nums text-ink">
                          {formatRupiah(item.totalOmzet)}
                        </span>{" "}
                        • Selisih{" "}
                        <span className="font-semibold tabular-nums text-ink">
                          {formatRupiah(item.selisih)}
                        </span>
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen ? (
                    <div className="space-y-4 border-t border-line p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-ink-muted">
                          {koperasiName} •{" "}
                          <span className="font-mono">{item.reportDate}</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => openEditReportModal(item)}
                          className="inline-flex h-8 items-center rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-field-hover"
                        >
                          Edit Tanggal Ini
                        </button>
                      </div>

                      {item.catatan ? (
                        <p className="rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink-muted">
                          {item.catatan}
                        </p>
                      ) : null}

                      {/* Numeric Copy Chips */}
                      <div>
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Salin Cepat Angka (Tanpa Menimpa Rumus)
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {(
                            [
                              { label: "Total Omzet", value: item.totalOmzet },
                              { label: "Tunai", value: item.tunai },
                              { label: "Non Tunai", value: item.nonTunai },
                              { label: "TF", value: item.transfer },
                            ] as const
                          ).map((chip) => {
                            const chipKey = `num:${item.id}:${chip.label}`;
                            const isCopied = copiedKey === chipKey;
                            return (
                              <button
                                key={chip.label}
                                type="button"
                                onClick={() =>
                                  void copyText(chipKey, String(chip.value))
                                }
                                className="flex flex-col items-start rounded-xl border border-line bg-white px-3 py-2 text-left transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                              >
                                <span className="flex w-full items-center justify-between gap-1 text-[10px] font-semibold text-ink-muted">
                                  <span>{chip.label}</span>
                                  {isCopied ? (
                                    <Check
                                      className="h-3 w-3 text-emerald-600"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Copy
                                      className="h-3 w-3 opacity-60"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                                <span className="mt-0.5 text-xs font-bold tabular-nums text-ink">
                                  {isCopied
                                    ? "Tersalin ✓"
                                    : formatRupiah(chip.value)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 3-Link TSV + Individual Links */}
                      <div className="space-y-2.5">
                        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() => void copyText(tsvKey, tsvValue)}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover"
                          >
                            {copiedKey === tsvKey ? (
                              <Check className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>
                              {copiedKey === tsvKey
                                ? "Tersalin ✓"
                                : "Salin 3 Link Sekaligus"}
                            </span>
                          </button>
                          <p className="text-[11px] text-ink-muted">
                            Tempel di kolom{" "}
                            <span className="font-bold text-ink">I</span> Google
                            Sheets → otomatis mengisi kolom I, J, K.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          {(
                            [
                              {
                                kind: "setoran" as const,
                                label: "Salin Link Setoran",
                                url: item.buktiSetoranUrl,
                              },
                              {
                                kind: "struk" as const,
                                label: "Salin Link Struk",
                                url: item.buktiStrukUrl,
                              },
                              {
                                kind: "edc" as const,
                                label: "Salin Link EDC/QRIS",
                                url: item.buktiEdcUrl,
                              },
                            ]
                          ).map((proof) => {
                            const proofKey = `link:${item.id}:${proof.kind}`;
                            const isCopied = copiedKey === proofKey;
                            return (
                              <div
                                key={proof.kind}
                                className="flex items-center gap-1.5"
                              >
                                <button
                                  type="button"
                                  disabled={!proof.url}
                                  onClick={() =>
                                    proof.url
                                      ? void copyText(proofKey, proof.url)
                                      : undefined
                                  }
                                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  {isCopied ? (
                                    <Check
                                      className="h-3.5 w-3.5 text-emerald-600"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Copy
                                      className="h-3.5 w-3.5 text-ink-muted"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="truncate">
                                    {isCopied ? "Tersalin ✓" : proof.label}
                                  </span>
                                </button>
                                {proof.url ? (
                                  <a
                                    href={proof.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Buka ${SALES_PROOF_LABELS[proof.kind]} di tab baru`}
                                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-brand hover:bg-brand-soft/60"
                                  >
                                    <ExternalLink
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </a>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Pop-up Form Input / Edit Laporan Sales */}
      {isFormModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sales-form-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              !isSaving &&
              uploadingKind === null
            ) {
              setIsFormModalOpen(false);
            }
          }}
        >
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-white shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="sales-form-modal-title"
                  className="text-base font-bold text-ink"
                >
                  {isEditingExisting
                    ? "Edit Laporan Sales"
                    : "Input Laporan Sales Baru"}
                </h3>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    isEditingExisting
                      ? "border-brand-border bg-brand-soft text-brand"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {isEditingExisting ? "Mode Edit" : "Baru"}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                disabled={isSaving || uploadingKind !== null}
                onClick={() => setIsFormModalOpen(false)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5">
              {modalFeedback ? (
                <div
                  role={modalFeedback.kind === "error" ? "alert" : "status"}
                  aria-live="polite"
                  className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
                    modalFeedback.kind === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-900"
                  }`}
                >
                  {modalFeedback.kind === "success" ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                      aria-hidden="true"
                    />
                  )}
                  <span>{modalFeedback.message}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* 1-Tap Calendar Date Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="sales-report-date"
                      className="text-sm font-medium text-ink"
                    >
                      Tanggal Laporan
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyReportDateChange(initialTodayDate)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          form.reportDate === initialTodayDate
                            ? "bg-brand text-white"
                            : "bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                        }`}
                      >
                        Hari Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => applyReportDateChange(yesterdayDate)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          form.reportDate === yesterdayDate
                            ? "bg-brand text-white"
                            : "bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                        }`}
                      >
                        Kemarin
                      </button>
                    </div>
                  </div>

                  <div className="relative flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-field px-4 text-sm font-semibold text-ink transition-colors hover:bg-field-hover focus-within:border-brand focus-within:bg-white focus-within:ring-2 focus-within:ring-brand/20">
                    <span>
                      {form.reportDate
                        ? formatSalesDateIndonesian(form.reportDate)
                        : "Pilih tanggal..."}
                    </span>
                    <span className="flex items-center gap-1.5">
                      {isLoadingDate ? (
                        <Loader2
                          className="h-4 w-4 animate-spin text-brand"
                          aria-hidden="true"
                        />
                      ) : (
                        <Calendar
                          className="h-4 w-4 text-brand"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <input
                      id="sales-report-date"
                      type="date"
                      required
                      value={form.reportDate}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker?.();
                        } catch {
                          // Fallback for browsers blocking programmatic showPicker
                        }
                      }}
                      onChange={(e) => applyReportDateChange(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sales-keterangan"
                    className="block text-sm font-medium text-ink"
                  >
                    Keterangan
                  </label>
                  <select
                    id="sales-keterangan"
                    value={form.keterangan}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        keterangan: e.target.value as SalesKeterangan,
                      }))
                    }
                    className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm text-ink focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
                  >
                    {SALES_KETERANGAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Numeric Inputs */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="sales-tunai"
                    className="block text-sm font-medium text-ink"
                  >
                    Tunai (Rp)
                  </label>
                  <input
                    id="sales-tunai"
                    type="text"
                    inputMode="numeric"
                    value={form.tunai}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, tunai: e.target.value }))
                    }
                    placeholder="0"
                    className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm font-semibold tabular-nums text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sales-non-tunai"
                    className="block text-sm font-medium text-ink"
                  >
                    Non Tunai / EDC (Rp)
                  </label>
                  <input
                    id="sales-non-tunai"
                    type="text"
                    inputMode="numeric"
                    value={form.nonTunai}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, nonTunai: e.target.value }))
                    }
                    placeholder="0"
                    className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm font-semibold tabular-nums text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sales-transfer"
                    className="block text-sm font-medium text-ink"
                  >
                    TF / Transfer (Rp)
                  </label>
                  <input
                    id="sales-transfer"
                    type="text"
                    inputMode="numeric"
                    value={form.transfer}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, transfer: e.target.value }))
                    }
                    placeholder="0"
                    className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm font-semibold tabular-nums text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              </div>

              {/* Live Calculated Preview */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-brand px-4 py-3 text-white">
                  <p className="text-[11px] font-medium text-white/80">
                    Total Omzet
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold tabular-nums text-brand-accent sm:text-xl">
                    {formatRupiah(liveTotals.totalOmzet)}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-canvas px-4 py-3">
                  <p className="text-[11px] font-medium text-ink-muted">
                    Selisih (Tunai − TF)
                  </p>
                  <p
                    className={`mt-0.5 text-lg font-extrabold tabular-nums sm:text-xl ${
                      liveTotals.selisih === 0
                        ? "text-emerald-700"
                        : liveTotals.selisih > 0
                          ? "text-amber-700"
                          : "text-red-700"
                    }`}
                  >
                    {formatRupiah(liveTotals.selisih)}
                  </p>
                </div>
              </div>

              {/* 3 Proof Upload Slots */}
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-ink">
                  Bukti Foto &amp; Link Google Drive
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {SALES_PROOF_KINDS.map((kind) => {
                    const fieldKey = getProofFieldKey(kind);
                    const urlValue = form[fieldKey];
                    const isUploading = uploadingKind === kind;
                    const slotErr = slotErrors[kind];

                    return (
                      <div
                        key={kind}
                        className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink">
                            {SALES_PROOF_LABELS[kind]}
                          </span>
                          {urlValue.trim() ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Terisi
                            </span>
                          ) : null}
                        </div>

                        <input
                          ref={(el) => {
                            fileInputRefs.current[kind] = el;
                          }}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="sr-only"
                          aria-label={`Pilih foto ${SALES_PROOF_LABELS[kind]}`}
                          onChange={(e) =>
                            void handleFileSelected(
                              kind,
                              e.target.files?.[0] ?? null,
                            )
                          }
                        />

                        <button
                          type="button"
                          disabled={isUploading || uploadingKind !== null}
                          onClick={() => fileInputRefs.current[kind]?.click()}
                          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isUploading ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin text-brand"
                              aria-hidden="true"
                            />
                          ) : (
                            <Camera
                              className="h-3.5 w-3.5 text-brand"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isUploading ? "Mengunggah..." : "Upload Foto"}
                          </span>
                        </button>

                        <input
                          type="url"
                          value={urlValue}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              [fieldKey]: e.target.value,
                            }))
                          }
                          placeholder="Atau tempel link https://..."
                          aria-label={`Link ${SALES_PROOF_LABELS[kind]}`}
                          className="h-9 w-full rounded-xl border border-line bg-white px-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                        />

                        {urlValue.trim() ? (
                          <div className="flex items-center justify-between gap-2">
                            <a
                              href={urlValue.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                            >
                              <ExternalLink
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              <span>Buka</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({ ...prev, [fieldKey]: "" }))
                              }
                              className="text-[11px] font-semibold text-ink-muted hover:text-red-700"
                            >
                              Hapus
                            </button>
                          </div>
                        ) : null}

                        {slotErr ? (
                          <p
                            role="alert"
                            className="text-[11px] font-medium leading-snug text-red-700"
                          >
                            {slotErr}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="sales-catatan"
                  className="block text-sm font-medium text-ink"
                >
                  Catatan (Opsional)
                </label>
                <textarea
                  id="sales-catatan"
                  rows={2}
                  maxLength={1000}
                  value={form.catatan}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, catatan: e.target.value }))
                  }
                  placeholder="Catatan tambahan setoran, selisih, atau kendala..."
                  className="w-full rounded-2xl border border-line bg-field px-4 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="flex flex-col-reverse gap-2.5 border-t border-line-soft pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isSaving || uploadingKind !== null}
                  onClick={() => setIsFormModalOpen(false)}
                  className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-ink hover:bg-field-hover disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving || uploadingKind !== null}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isEditingExisting ? "Simpan Perubahan" : "Simpan Laporan"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
