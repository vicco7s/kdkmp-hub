"use client";

import { useState } from "react";
import {
  Check,
  ClipboardList,
  Copy,
  LoaderCircle,
  MessageSquareText,
  Sparkles,
  X,
} from "lucide-react";
import {
  generateOperationalRecapAction,
  generateWaAnnouncementAction,
} from "./assistant-actions";
import type { AiAssistantTextResult } from "./assistant-helpers";

type AiAssistantModalProps = {
  slug: string;
  onClose: () => void;
};

export function AiAssistantModal({ slug, onClose }: AiAssistantModalProps) {
  const [activeTool, setActiveTool] = useState<"wa" | "recap">("wa");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiAssistantTextResult | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function runTool(tool: "wa" | "recap") {
    setActiveTool(tool);
    setLoading(true);
    setError("");
    setCopied(false);

    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      const res =
        tool === "wa"
          ? await generateWaAnnouncementAction(fd)
          : await generateOperationalRecapAction(fd);

      if (!res.success) {
        setError(res.message);
        return;
      }

      setResult(res.data);
      setText(res.data.text);
    } catch {
      setError("Gagal menghubungi AI Asisten. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Tidak dapat menyalin otomatis. Silakan blok teks lalu salin.");
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Sparkles aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                AI Asisten Operasional
              </h2>
              <p className="text-[11px] text-slate-500">
                Tanpa mengirim NIK, No. KK, atau nama warga ke AI.
              </p>
            </div>
          </div>
          <button
            aria-label="Tutup AI Asisten"
            className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors ${
                activeTool === "wa" && result
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
              disabled={loading}
              onClick={() => void runTool("wa")}
              type="button"
            >
              {loading && activeTool === "wa" ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <MessageSquareText aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Draft Pengumuman WA</span>
            </button>
            <button
              className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors ${
                activeTool === "recap" && result
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
              disabled={loading}
              onClick={() => void runTool("recap")}
              type="button"
            >
              {loading && activeTool === "recap" ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <ClipboardList aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Rekap Operasional</span>
            </button>
          </div>

          {error ? (
            <div
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {result ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-600">
                  Hasil (bisa diedit sebelum disalin):
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    result.source === "ai"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {result.source === "ai"
                    ? `AI · ${result.modelLabel}`
                    : result.modelLabel}
                </span>
              </div>
              <textarea
                className="min-h-[220px] w-full rounded-xl border border-slate-300 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                onChange={(e) => setText(e.target.value)}
                value={text}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
              Pilih salah satu tombol di atas untuk membuat teks operasional
              otomatis.
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              onClick={onClose}
              type="button"
            >
              Tutup
            </button>
            <button
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
              disabled={!text.trim()}
              onClick={() => void handleCopy()}
              type="button"
            >
              {copied ? (
                <Check aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Copy aria-hidden="true" className="h-4 w-4" />
              )}
              <span>{copied ? "Teks Disalin!" : "Salin Teks"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
