"use client";

import { useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";
import { changePasswordAction } from "@/features/auth/actions";

type ChangePasswordCardProps = {
  title?: string;
  description?: string;
  onSuccess?: () => void;
  className?: string;
};

export function ChangePasswordCard({
  title = "Ganti Password (Opsional)",
  description = "Perbarui password akun Anda kapan saja. Mengganti password akan mengeluarkan sesi login di perangkat lain.",
  onSuccess,
  className = "",
}: ChangePasswordCardProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAction(formData: FormData) {
    setFeedback(null);

    const newPassword = String(formData.get("newPassword") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    if (newPassword.length < 8) {
      setFeedback({
        kind: "error",
        message: "Password baru minimal 8 karakter.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        kind: "error",
        message: "Konfirmasi password baru tidak cocok.",
      });
      return;
    }

    startTransition(async () => {
      const result = await changePasswordAction(formData);
      if (!result.success) {
        setFeedback({ kind: "error", message: result.message });
        return;
      }

      formRef.current?.reset();
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setFeedback({ kind: "success", message: result.message });
      onSuccess?.();
    });
  }

  return (
    <section
      className={`rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6 ${className}`}
    >
      <div className="flex items-start gap-3">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-accent">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-bold text-ink">{title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {description}
          </p>
        </div>
      </div>

      <form ref={formRef} action={handleAction} className="mt-5 space-y-4">
        {feedback ? (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${
              feedback.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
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

        <div className="space-y-1.5">
          <label
            htmlFor="cp-current-password"
            className="block text-sm font-medium text-slate-800"
          >
            Password Saat Ini
          </label>
          <div className="relative">
            <input
              id="cp-current-password"
              name="currentPassword"
              type={showCurrent ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Masukkan password saat ini"
              disabled={isPending}
              className="min-h-12 w-full rounded-2xl border border-transparent bg-field pl-4 pr-12 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((prev) => !prev)}
              aria-label={
                showCurrent
                  ? "Sembunyikan password saat ini"
                  : "Lihat password saat ini"
              }
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
            >
              {showCurrent ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="cp-new-password"
              className="block text-sm font-medium text-slate-800"
            >
              Password Baru
            </label>
            <div className="relative">
              <input
                id="cp-new-password"
                name="newPassword"
                type={showNew ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                disabled={isPending}
                className="min-h-12 w-full rounded-2xl border border-transparent bg-field pl-4 pr-12 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={
                  showNew
                    ? "Sembunyikan password baru"
                    : "Lihat password baru"
                }
                className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="cp-confirm-password"
              className="block text-sm font-medium text-slate-800"
            >
              Konfirmasi Password Baru
            </label>
            <div className="relative">
              <input
                id="cp-confirm-password"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="Ulangi password baru"
                disabled={isPending}
                className="min-h-12 w-full rounded-2xl border border-transparent bg-field pl-4 pr-12 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm
                    ? "Sembunyikan konfirmasi password baru"
                    : "Lihat konfirmasi password baru"
                }
                className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{isPending ? "Menyimpan..." : "Simpan Password Baru"}</span>
        </button>
      </form>
    </section>
  );
}
