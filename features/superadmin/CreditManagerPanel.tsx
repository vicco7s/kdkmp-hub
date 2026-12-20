"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  History,
  Loader2,
  PlusCircle,
  Sparkles,
  X,
} from "lucide-react";
import type { CreditEntryType } from "@/lib/auth/modules";
import { formatDateTimeIndonesia } from "@/lib/format";
import { adjustAiScanCreditsAction } from "./actions";
import type { ManualCreditEntryType } from "./helpers";
import type { CreditKoperasiCardItem, CreditLedgerItem } from "./types";

type Feedback = {
  kind: "success" | "error";
  message: string;
};

const ENTRY_TYPE_LABELS: Record<CreditEntryType, string> = {
  TOPUP: "Top-Up",
  ADJUSTMENT: "Penyesuaian",
  REFUND: "Refund",
  SCAN_USAGE: "Pemakaian Scan",
};

const ENTRY_TYPE_STYLES: Record<CreditEntryType, string> = {
  TOPUP: "border-emerald-200 bg-emerald-50 text-emerald-800",
  ADJUSTMENT: "border-amber-200 bg-amber-50 text-amber-900",
  REFUND: "border-sky-200 bg-sky-50 text-sky-800",
  SCAN_USAGE: "border-slate-200 bg-slate-100 text-slate-700",
};

type CreditManagerPanelProps = {
  koperasis: CreditKoperasiCardItem[];
  ledger: CreditLedgerItem[];
};

export function CreditManagerPanel({
  koperasis,
  ledger,
}: CreditManagerPanelProps) {
  const formSectionRef = useRef<HTMLElement>(null);
  const [selectedKoperasiId, setSelectedKoperasiId] = useState(
    koperasis[0]?.id ?? "",
  );
  const [entryType, setEntryType] = useState<ManualCreditEntryType>("TOPUP");
  const [deltaRaw, setDeltaRaw] = useState("");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const [ledgerKoperasiFilter, setLedgerKoperasiFilter] = useState("ALL");
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<"ALL" | CreditEntryType>(
    "ALL",
  );
  const [isPending, startTransition] = useTransition();

  const totalCredits = useMemo(
    () => koperasis.reduce((acc, item) => acc + item.aiScanCredits, 0),
    [koperasis],
  );

  const selectedKoperasi = useMemo(
    () => koperasis.find((item) => item.id === selectedKoperasiId) ?? null,
    [koperasis, selectedKoperasiId],
  );

  const preview = useMemo(() => {
    if (!selectedKoperasi) return null;
    const trimmed = deltaRaw.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) return null;
    const delta = Number(trimmed);
    if (!Number.isSafeInteger(delta) || delta === 0) return null;
    return {
      delta,
      nextBalance: selectedKoperasi.aiScanCredits + delta,
    };
  }, [selectedKoperasi, deltaRaw]);

  const filteredLedger = useMemo(() => {
    return ledger.filter((entry) => {
      if (
        ledgerKoperasiFilter !== "ALL" &&
        entry.koperasiId !== ledgerKoperasiFilter
      ) {
        return false;
      }
      if (ledgerTypeFilter !== "ALL" && entry.entryType !== ledgerTypeFilter) {
        return false;
      }
      return true;
    });
  }, [ledger, ledgerKoperasiFilter, ledgerTypeFilter]);

  function handleSelectCard(koperasiId: string) {
    setSelectedKoperasiId(koperasiId);
    setLedgerKoperasiFilter(koperasiId);
    formSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const formData = new FormData();
    formData.set("koperasiId", selectedKoperasiId);
    formData.set("entryType", entryType);
    formData.set("delta", deltaRaw);
    formData.set("note", note);

    startTransition(async () => {
      const result = await adjustAiScanCreditsAction(formData);
      if (!result.success) {
        setFeedback({ kind: "error", message: result.message });
        return;
      }
      setDeltaRaw("");
      setNote("");
      setFeedback({ kind: "success", message: result.message });
    });
  }

  const isNegativePreview =
    preview !== null &&
    (preview.nextBalance < 0 ||
      ((entryType === "TOPUP" || entryType === "REFUND") && preview.delta < 0));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
            Panel Superadmin
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Kredit AI Scan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau saldo per KDKMP, lakukan top-up atau koreksi, dan audit buku
            besar transaksi permanen.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-2xl border border-brand-border bg-brand-soft px-4 py-2.5 text-brand">
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          <span className="text-xs font-semibold">Total Saldo Platform:</span>
          <span className="text-lg font-extrabold tabular-nums">
            {totalCredits.toLocaleString("id-ID")}
          </span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.kind === "success" ? (
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              />
            ) : (
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pesan"
            className="rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Per-KDKMP Balance Cards */}
      {koperasis.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Sparkles
            aria-hidden="true"
            className="mx-auto h-10 w-10 text-slate-300"
          />
          <p className="mt-3 text-base font-bold text-slate-900">
            Belum ada KDKMP terdaftar
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Tambahkan KDKMP terlebih dahulu di menu Koperasi sebelum mengisi
            kredit AI Scan.
          </p>
        </div>
      ) : (
        <>
          <section
            aria-label="Saldo kredit per KDKMP"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3"
          >
            {koperasis.map((item) => {
              const isSelected = item.id === selectedKoperasiId;
              return (
                <article
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition-colors sm:p-5 ${
                    isSelected
                      ? "border-brand ring-2 ring-brand/15"
                      : "border-slate-200"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-extrabold text-slate-900">
                          {item.name}
                        </h2>
                        <p className="font-mono text-[11px] text-slate-500">
                          /k/{item.slug}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          item.aiScanModuleEnabled
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {item.aiScanModuleEnabled
                          ? "AI Scan Aktif"
                          : "AI Scan Off"}
                      </span>
                    </div>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold tabular-nums text-slate-900">
                        {item.aiScanCredits.toLocaleString("id-ID")}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        kredit
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    {!item.isActive ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        KDKMP Nonaktif
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Siap transaksi
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSelectCard(item.id)}
                      className={`inline-flex h-10 items-center justify-center rounded-xl px-3.5 text-xs font-bold transition-colors ${
                        isSelected
                          ? "bg-brand text-brand-foreground"
                          : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      {isSelected ? "Dipilih" : "Top-Up / Koreksi"}
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Top-Up / Penyesuaian Form */}
          <section
            ref={formSectionRef}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <PlusCircle aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Top-Up / Penyesuaian Kredit
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Setiap perubahan saldo tercatat permanen di buku besar dan
                  tidak dapat dihapus atau diubah.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12"
            >
              <div className="space-y-1.5 md:col-span-4">
                <label
                  htmlFor="credit-koperasi"
                  className="block text-sm font-semibold text-slate-800"
                >
                  KDKMP
                </label>
                <select
                  id="credit-koperasi"
                  required
                  value={selectedKoperasiId}
                  onChange={(e) => setSelectedKoperasiId(e.target.value)}
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  {koperasis.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.aiScanCredits.toLocaleString("id-ID")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 md:col-span-4">
                <label
                  htmlFor="credit-entry-type"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Jenis Transaksi
                </label>
                <select
                  id="credit-entry-type"
                  value={entryType}
                  onChange={(e) =>
                    setEntryType(e.target.value as ManualCreditEntryType)
                  }
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  <option value="TOPUP">Top-Up Saldo (+)</option>
                  <option value="ADJUSTMENT">Penyesuaian (+ / -)</option>
                  <option value="REFUND">Refund (+)</option>
                </select>
              </div>

              <div className="space-y-1.5 md:col-span-4">
                <label
                  htmlFor="credit-delta"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Jumlah Kredit
                </label>
                <input
                  id="credit-delta"
                  type="number"
                  step={1}
                  required
                  value={deltaRaw}
                  onChange={(e) => setDeltaRaw(e.target.value)}
                  placeholder={
                    entryType === "ADJUSTMENT"
                      ? "Contoh: 50 atau -10"
                      : "Contoh: 100"
                  }
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="space-y-1.5 md:col-span-8">
                <label
                  htmlFor="credit-note"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Catatan Transaksi
                </label>
                <input
                  id="credit-note"
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Transfer BCA #2026-12 atau koreksi saldo"
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="flex items-end md:col-span-4">
                <button
                  type="submit"
                  disabled={isPending || !selectedKoperasi}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
                >
                  {isPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>
                    {isPending ? "Memproses..." : "Catat Transaksi Kredit"}
                  </span>
                </button>
              </div>

              {selectedKoperasi && preview ? (
                <div
                  className={`md:col-span-12 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    isNegativePreview
                      ? "border-red-200 bg-red-50 text-red-800"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  Pratinjau saldo{" "}
                  <strong>{selectedKoperasi.name}</strong>:{" "}
                  <span className="tabular-nums">
                    {selectedKoperasi.aiScanCredits.toLocaleString("id-ID")}
                  </span>{" "}
                  →{" "}
                  <strong className="tabular-nums">
                    {preview.nextBalance.toLocaleString("id-ID")}
                  </strong>{" "}
                  ({preview.delta > 0 ? `+${preview.delta}` : preview.delta})
                  {preview.nextBalance < 0
                    ? " — Saldo tidak boleh kurang dari 0."
                    : ""}
                  {(entryType === "TOPUP" || entryType === "REFUND") &&
                  preview.delta < 0
                    ? ` — ${entryType} harus bernilai positif.`
                    : ""}
                </div>
              ) : null}
            </form>
          </section>
        </>
      )}

      {/* Immutable Ledger History */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <History aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Riwayat Buku Besar Kredit AI
                </h2>
                <p className="text-xs text-slate-500">
                  Menampilkan hingga 200 entri transaksi terbaru (bersifat
                  permanen).
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold tabular-nums text-slate-700">
              {filteredLedger.length} Entri
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              aria-label="Filter riwayat berdasarkan KDKMP"
              value={ledgerKoperasiFilter}
              onChange={(e) => setLedgerKoperasiFilter(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="ALL">Semua KDKMP</option>
              {koperasis.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter riwayat berdasarkan jenis transaksi"
              value={ledgerTypeFilter}
              onChange={(e) =>
                setLedgerTypeFilter(e.target.value as "ALL" | CreditEntryType)
              }
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="ALL">Semua Jenis Transaksi</option>
              <option value="TOPUP">Top-Up</option>
              <option value="ADJUSTMENT">Penyesuaian</option>
              <option value="REFUND">Refund</option>
              <option value="SCAN_USAGE">Pemakaian Scan</option>
            </select>
          </div>
        </div>

        {filteredLedger.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <History
              aria-hidden="true"
              className="mx-auto h-9 w-9 text-slate-300"
            />
            <p className="mt-2 text-sm font-bold text-slate-900">
              Belum ada riwayat transaksi kredit
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Transaksi Top-Up atau Penyesuaian akan tercatat di sini secara
              otomatis.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Waktu</th>
                    <th className="px-4 py-3">KDKMP</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3 text-right">Perubahan</th>
                    <th className="px-4 py-3 text-right">Saldo Akhir</th>
                    <th className="px-4 py-3">Catatan</th>
                    <th className="px-5 py-3">Aktor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedger.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-600">
                        {formatDateTimeIndonesia(
                          entry.createdAt,
                          entry.koperasiTimezone,
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {entry.koperasiName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          /k/{entry.koperasiSlug}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ENTRY_TYPE_STYLES[entry.entryType]}`}
                        >
                          {ENTRY_TYPE_LABELS[entry.entryType]}
                        </span>
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3.5 text-right font-extrabold tabular-nums ${
                          entry.delta > 0
                            ? "text-emerald-700"
                            : "text-red-700"
                        }`}
                      >
                        {entry.delta > 0
                          ? `+${entry.delta.toLocaleString("id-ID")}`
                          : entry.delta.toLocaleString("id-ID")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums text-slate-900">
                        {entry.balanceAfter.toLocaleString("id-ID")}
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-xs text-slate-700">
                        {entry.note}
                      </td>
                      <td className="px-5 py-3.5 break-all text-xs text-slate-500">
                        {entry.actorEmail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-3 p-4 md:hidden">
              {filteredLedger.map((entry) => (
                <div
                  key={entry.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {entry.koperasiName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatDateTimeIndonesia(
                          entry.createdAt,
                          entry.koperasiTimezone,
                        )}
                      </p>
                    </div>
                    <span
                      className={`text-base font-extrabold tabular-nums ${
                        entry.delta > 0 ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {entry.delta > 0
                        ? `+${entry.delta.toLocaleString("id-ID")}`
                        : entry.delta.toLocaleString("id-ID")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${ENTRY_TYPE_STYLES[entry.entryType]}`}
                    >
                      {ENTRY_TYPE_LABELS[entry.entryType]}
                    </span>
                    <span className="text-slate-600">
                      Saldo akhir:{" "}
                      <strong className="tabular-nums text-slate-900">
                        {entry.balanceAfter.toLocaleString("id-ID")}
                      </strong>
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">{entry.note}</p>
                  <p className="break-all text-[11px] text-slate-400">
                    Dicatat oleh: {entry.actorEmail}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
