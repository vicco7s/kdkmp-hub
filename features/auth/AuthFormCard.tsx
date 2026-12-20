"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { signInAction, signUpAction } from "@/features/auth/actions";

type AuthFormCardProps = {
  mode: "sign-in" | "sign-up";
};

export function AuthFormCard({ mode }: AuthFormCardProps) {
  const router = useRouter();
  const isSignUp = mode === "sign-up";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAction(formData: FormData) {
    setErrorMessage(null);

    if (isSignUp) {
      const password = String(formData.get("password") ?? "");
      const confirmPassword = String(formData.get("confirmPassword") ?? "");
      if (password.length < 8) {
        setErrorMessage("Password minimal 8 karakter.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage("Konfirmasi password tidak cocok.");
        return;
      }
    }

    startTransition(async () => {
      const result = isSignUp
        ? await signUpAction(formData)
        : await signInAction(formData);

      if (!result.success) {
        setErrorMessage(result.message);
        return;
      }

      if (isSignUp && result.data.redirectTo === "/auth/sign-in") {
        setSuccessNotice(result.message);
        return;
      }

      router.replace(result.data.redirectTo);
      router.refresh();
    });
  }

  if (successNotice) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 p-2">
            <Image
              src="/assets/logo/kdkmp.png"
              alt="Logo KDKMP"
              width={64}
              height={64}
              className="h-12 w-12 object-contain"
              priority
            />
          </div>
          <div className="mt-5 inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            Periksa Email Anda
          </h1>
          <p
            role="status"
            aria-live="polite"
            className="mt-2 text-sm leading-relaxed text-slate-600"
          >
            {successNotice}
          </p>
        </div>

        <Link
          href="/auth/sign-in"
          className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Ke Halaman Masuk
        </Link>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-col items-center text-center">
        <Link
          href="/"
          className="inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 p-2 transition-colors hover:border-brand-border"
          aria-label="Kembali ke beranda KDKMP Hub"
        >
          <Image
            src="/assets/logo/kdkmp.png"
            alt="Logo KDKMP"
            width={64}
            height={64}
            className="h-12 w-12 object-contain"
            priority
          />
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {isSignUp ? "Daftar Akun Baru" : "Masuk ke KDKMP Hub"}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          {isSignUp
            ? "Setelah mendaftar, akun Anda akan menunggu aktivasi Superadmin atau undangan Admin KDKMP."
            : "Masuk untuk mengelola operasional koperasi desa dan dokumen STB Agrinas."}
        </p>
      </div>

      <form action={handleAction} className="mt-6 space-y-4">
        {errorMessage ? (
          <div
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {isSignUp ? (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-name"
              className="block text-sm font-medium text-slate-800"
            >
              Nama Lengkap
            </label>
            <input
              id="auth-name"
              name="name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              placeholder="Contoh: Budi Santoso"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={isPending}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="auth-email"
            className="block text-sm font-medium text-slate-800"
          >
            Email
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="nama@desa.id"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={isPending}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password"
            className="block text-sm font-medium text-slate-800"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={isSignUp ? 8 : undefined}
              maxLength={128}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              placeholder={
                isSignUp ? "Minimal 8 karakter" : "Masukkan password Anda"
              }
              disabled={isPending}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? "Sembunyikan password" : "Lihat password"
              }
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {isSignUp ? (
            <p className="text-xs text-slate-500">
              Gunakan minimal 8 karakter yang sulit ditebak.
            </p>
          ) : null}
        </div>

        {isSignUp ? (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-confirm-password"
              className="block text-sm font-medium text-slate-800"
            >
              Konfirmasi Password
            </label>
            <div className="relative">
              <input
                id="auth-confirm-password"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="Ulangi password Anda"
                disabled={isPending}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? "Sembunyikan konfirmasi password"
                    : "Lihat konfirmasi password"
                }
                className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>
            {isPending
              ? isSignUp
                ? "Mendaftarkan..."
                : "Memproses..."
              : isSignUp
                ? "Daftar Akun"
                : "Masuk"}
          </span>
        </button>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
        {isSignUp ? (
          <>
            Sudah punya akun?{" "}
            <Link
              href="/auth/sign-in"
              className="font-semibold text-brand underline-offset-4 hover:underline"
            >
              Masuk di sini
            </Link>
          </>
        ) : (
          <>
            Belum punya akun?{" "}
            <Link
              href="/auth/sign-up"
              className="font-semibold text-brand underline-offset-4 hover:underline"
            >
              Daftar Akun
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
