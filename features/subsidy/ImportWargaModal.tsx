"use client";

import { useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Upload,
  X,
} from "lucide-react";
import {
  importBeneficiariesExcelAction,
  type ImportBeneficiariesSummary,
} from "./import-actions";

type ImportWargaModalProps = {
  slug: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

export function ImportWargaModal({
  slug,
  onClose,
  onSuccess,
}: ImportWargaModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportBeneficiariesSummary | null>(
    null,
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setPreview(null);
    setError("");
    setLoadingPreview(true);

    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("dryRun", "true");
      fd.set("file", file);
      const res = await importBeneficiariesExcelAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setPreview(res.data);
    } catch {
      setError("Gagal membaca pratinjau file Excel.");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirmImport() {
    if (!selectedFile || !preview) return;
    setImporting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("dryRun", "false");
      fd.set("file", selectedFile);
      const res = await importBeneficiariesExcelAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSuccess(res.message);
    } catch {
      setError("Gagal mengimpor data warga.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <FileSpreadsheet aria-hidden="true" className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              Import Data Warga (.xlsx)
            </h2>
          </div>
          <button
            aria-label="Tutup modal import"
            className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-slate-900">
                1. Gunakan Template Resmi
              </p>
              <p className="text-xs text-slate-600">
                Format NIK &amp; No. KK otomatis dikunci sebagai teks 16 digit
                (maks. 2.000 baris).
              </p>
            </div>
            <a
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              download
              href={`/api/k/${slug}/export/warga-template`}
            >
              <Download aria-hidden="true" className="h-4 w-4" />
              <span>Unduh Template</span>
            </a>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-7 text-center transition-colors hover:border-brand hover:bg-brand-soft/30">
            {loadingPreview ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-7 w-7 animate-spin text-brand"
              />
            ) : (
              <Upload aria-hidden="true" className="h-7 w-7 text-slate-500" />
            )}
            <span className="text-sm font-bold text-slate-900">
              {selectedFile
                ? selectedFile.name
                : "2. Pilih file Excel (.xlsx) untuk pratinjau"}
            </span>
            <span className="text-xs text-slate-500">
              Ukuran maksimal 2 MB · Tidak langsung disimpan sebelum Anda
              konfirmasi
            </span>
            <input
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
              type="file"
            />
          </label>

          {error ? (
            <div
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              role="alert"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>{error}</span>
            </div>
          ) : null}

          {preview ? (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl bg-emerald-50 p-3 text-center">
                  <p className="text-[11px] font-bold text-emerald-700">Baru</p>
                  <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                    {preview.willInsert}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3 text-center">
                  <p className="text-[11px] font-bold text-amber-700">
                    Upgrade KK
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-amber-900">
                    {preview.willUpgradeKtpToKk}
                  </p>
                </div>
                <div className="rounded-xl bg-sky-50 p-3 text-center">
                  <p className="text-[11px] font-bold text-sky-700">
                    Diperbarui
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-sky-900">
                    {preview.willUpdate}
                  </p>
                </div>
                <div className="rounded-xl bg-red-50 p-3 text-center">
                  <p className="text-[11px] font-bold text-red-700">
                    Baris Error
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-red-900">
                    {preview.invalidCount}
                  </p>
                </div>
              </div>

              {preview.duplicateNikCount > 0 ? (
                <p className="text-xs font-semibold text-amber-800">
                  {preview.duplicateNikCount} NIK duplikat di dalam file
                  otomatis digabung (dipakai baris terakhir).
                </p>
              ) : null}

              {preview.willPreserveValidKk > 0 ? (
                <p className="text-xs font-semibold text-sky-800">
                  {preview.willPreserveValidKk} warga tetap mempertahankan Nomor
                  KK resmi yang sudah terdaftar sebelumnya.
                </p>
              ) : null}

              {preview.errors.length > 0 ? (
                <div className="max-h-32 overflow-y-auto rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-900">
                  <p className="mb-1 font-bold">Baris yang dilewati:</p>
                  <ul className="space-y-0.5">
                    {preview.errors.map((err, idx) => (
                      <li key={`${err.rowNumber}-${idx}`}>
                        Baris {err.rowNumber}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {preview.sampleRows.length > 0 ? (
                <div className="max-h-48 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="px-3 py-2">NIK</th>
                        <th className="px-3 py-2">Nama</th>
                        <th className="px-3 py-2">RT/RW</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.sampleRows.map((row) => (
                        <tr key={row.nik}>
                          <td className="px-3 py-2 font-mono">{row.nik}</td>
                          <td className="px-3 py-2 font-semibold">
                            {row.fullName}
                          </td>
                          <td className="px-3 py-2">{row.rtRw}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                row.action === "insert"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.action === "upgrade"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-sky-100 text-sky-800"
                              }`}
                            >
                              {row.action === "insert"
                                ? "Baru"
                                : row.action === "upgrade"
                                  ? "Upgrade KK"
                                  : "Update"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              disabled={importing}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
              disabled={!preview || preview.validCount === 0 || importing}
              onClick={handleConfirmImport}
              type="button"
            >
              {importing ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin"
                />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              )}
              <span>
                Import {preview?.validCount ?? 0} Warga Sekarang
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
