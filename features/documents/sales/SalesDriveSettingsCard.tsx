"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  HardDriveUpload,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
} from "lucide-react";
import {
  saveSalesDriveConfigAction,
  testSalesDriveConnectionAction,
} from "./actions";
import { GAS_CODE_GS_TEMPLATE } from "./helpers";
import type { SalesDriveConfigSummary } from "./types";

type SalesDriveSettingsCardProps = {
  koperasiSlug: string;
  initialConfig: SalesDriveConfigSummary;
  inModal?: boolean;
  onConfigUpdated?: (summary: SalesDriveConfigSummary) => void;
};

type Feedback = {
  kind: "success" | "error";
  message: string;
};

function generateRandomHexToken(): string {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function SalesDriveSettingsCard({
  koperasiSlug,
  initialConfig,
  inModal = false,
  onConfigUpdated,
}: SalesDriveSettingsCardProps) {
  const [webhookUrl, setWebhookUrl] = useState(initialConfig.webhookUrl);
  const [secretInput, setSecretInput] = useState("");
  const [hasSavedSecret, setHasSavedSecret] = useState(initialConfig.hasSecret);
  const [maskedSecret, setMaskedSecret] = useState(initialConfig.maskedSecret);
  const [isConfigured, setIsConfigured] = useState(initialConfig.isConfigured);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [testFeedback, setTestFeedback] = useState<Feedback | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [isSaving, startSaveTransition] = useTransition();
  const [isTesting, startTestTransition] = useTransition();

  async function handleCopy(key: string, value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal menyalin ke clipboard. Salin teks secara manual.",
      });
    }
  }

  function handleGenerateToken() {
    const token = generateRandomHexToken();
    setSecretInput(token);
    setFeedback({
      kind: "success",
      message:
        "Token acak 64 karakter dibuat. Salin ke Code.gs lalu klik Simpan Pengaturan Drive.",
    });
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setTestFeedback(null);

    const formData = new FormData();
    formData.set("koperasiSlug", koperasiSlug);
    formData.set("webhookUrl", webhookUrl.trim());
    formData.set("webhookSecret", secretInput.trim());

    startSaveTransition(async () => {
      const result = await saveSalesDriveConfigAction(formData);
      if (!result.success || !result.data) {
        setFeedback({ kind: "error", message: result.message });
        return;
      }

      setWebhookUrl(result.data.webhookUrl);
      setHasSavedSecret(result.data.hasSecret);
      setMaskedSecret(result.data.maskedSecret);
      setIsConfigured(result.data.isConfigured);
      setSecretInput("");
      setFeedback({ kind: "success", message: result.message });
      onConfigUpdated?.(result.data);
    });
  }

  function handleTestConnection() {
    setTestFeedback(null);

    const formData = new FormData();
    formData.set("koperasiSlug", koperasiSlug);
    formData.set("webhookUrl", webhookUrl.trim());

    startTestTransition(async () => {
      const result = await testSalesDriveConnectionAction(formData);
      setTestFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  return (
    <section
      className={
        inModal
          ? "space-y-4"
          : "rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6"
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {!inModal ? (
          <div className="flex items-start gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-accent">
              <HardDriveUpload className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Google Drive Laporan Sales (Apps Script)
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                Hubungkan Web App URL Google Apps Script milik koperasi ini agar
                foto bukti setoran, struk, dan slip EDC/QRIS otomatis tersimpan ke
                Google Drive.
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-ink-muted">
            Hubungkan Web App URL Google Apps Script agar foto bukti setoran,
            struk, dan slip EDC/QRIS otomatis tersimpan ke Google Drive.
          </p>
        )}

        <span
          className={`inline-flex shrink-0 items-center self-start rounded-full border px-3 py-1 text-xs font-bold ${
            isConfigured
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {isConfigured ? "Siap Digunakan" : "Belum Lengkap"}
        </span>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4">
        {feedback ? (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-sm ${
              feedback.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            {feedback.kind === "success" ? (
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
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {testFeedback ? (
          <div
            role={testFeedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-sm ${
              testFeedback.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {testFeedback.kind === "success" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            )}
            <span>{testFeedback.message}</span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="gas-webhook-url"
            className="block text-sm font-medium text-ink"
          >
            Web App URL Google Apps Script
          </label>
          <input
            id="gas-webhook-url"
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <p className="text-xs text-ink-muted">
            URL wajib menggunakan protokol HTTPS dan berakhiran{" "}
            <code className="rounded bg-field px-1 py-0.5 font-mono text-[11px]">
              /exec
            </code>
            .
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="gas-webhook-secret"
              className="block text-sm font-medium text-ink"
            >
              Secret Token
            </label>
            {hasSavedSecret ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-field px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                <span>Tersimpan: {maskedSecret.slice(0, 12)}</span>
              </span>
            ) : null}
          </div>

          <input
            id="gas-webhook-secret"
            type="text"
            autoComplete="off"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder={
              hasSavedSecret
                ? "Kosongkan untuk mempertahankan token tersimpan"
                : "Minimal 16 karakter (atau klik Buat Token Acak)"
            }
            className="h-12 w-full rounded-2xl border border-line bg-field px-4 font-mono text-xs text-ink placeholder:font-sans placeholder:text-sm placeholder:text-ink-subtle focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleGenerateToken}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-field-hover"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buat Token Acak</span>
            </button>

            <button
              type="button"
              disabled={!secretInput.trim()}
              onClick={() => handleCopy("token", secretInput.trim())}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copiedKey === "token" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === "token" ? "Tersalin ✓" : "Salin Token"}</span>
            </button>
          </div>
          <p className="text-xs text-ink-muted">
            Secret hanya disimpan di server dan tidak pernah dikirim ulang ke
            browser setelah tersimpan.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
          <button
            type="submit"
            disabled={isSaving || isTesting}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <HardDriveUpload className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Simpan Pengaturan Drive</span>
          </button>

          <button
            type="button"
            disabled={isSaving || isTesting}
            onClick={handleTestConnection}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-line bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <PlugZap className="h-4 w-4 text-brand" aria-hidden="true" />
            )}
            <span>Tes Koneksi Drive</span>
          </button>
        </div>
      </form>

      {/* Collapsible GAS Deployment Guide */}
      <details className="group mt-6 rounded-2xl border border-line bg-canvas">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-ink">
          <span>Panduan Deploy Google Apps Script &amp; Template Code.gs</span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="space-y-3 border-t border-line px-4 py-4 text-xs leading-relaxed text-ink-muted sm:text-sm">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              Buat folder utama di Google Drive untuk bukti sales, lalu salin ID
              foldernya dari URL browser.
            </li>
            <li>
              Buka{" "}
              <span className="font-semibold text-ink">script.google.com</span>,
              buat proyek baru, lalu tempel kode{" "}
              <code className="rounded bg-field px-1 py-0.5 font-mono text-[11px]">
                Code.gs
              </code>{" "}
              di bawah ini.
            </li>
            <li>
              Isi <code className="font-mono text-[11px]">ROOT_FOLDER_ID</code>{" "}
              dan samakan{" "}
              <code className="font-mono text-[11px]">SECRET_TOKEN</code> dengan
              token di formulir atas.
            </li>
            <li>
              Pilih <span className="font-semibold text-ink">Deploy → New deployment → Web app</span>.
              Set <span className="font-semibold text-ink">Execute as: Me</span>{" "}
              dan{" "}
              <span className="font-semibold text-ink">
                Who has access: Anyone
              </span>
              .
            </li>
            <li>
              Salin URL deployment berakhiran{" "}
              <code className="font-mono text-[11px]">/exec</code> ke kolom di
              atas, klik Simpan, lalu klik{" "}
              <span className="font-semibold text-ink">Tes Koneksi Drive</span>.
            </li>
          </ol>

          <div className="overflow-hidden rounded-2xl border border-line bg-white">
            <div className="flex items-center justify-between border-b border-line bg-field px-3.5 py-2">
              <span className="font-mono text-xs font-semibold text-ink">
                Code.gs
              </span>
              <button
                type="button"
                onClick={() => handleCopy("codegs", GAS_CODE_GS_TEMPLATE)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:bg-field-hover"
              >
                {copiedKey === "codegs" ? (
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedKey === "codegs" ? "Tersalin ✓" : "Salin Code.gs"}
                </span>
              </button>
            </div>
            <pre className="max-h-72 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-ink">
              <code>{GAS_CODE_GS_TEMPLATE}</code>
            </pre>
          </div>
        </div>
      </details>
    </section>
  );
}
