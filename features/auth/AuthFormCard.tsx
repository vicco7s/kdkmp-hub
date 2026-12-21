"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { signInAction, signUpAction } from "@/features/auth/actions";

type AuthFormCardProps = {
  mode: "sign-in" | "sign-up";
  requireRegistrationCode?: boolean;
};

export function AuthFormCard({
  mode,
  requireRegistrationCode = false,
}: AuthFormCardProps) {
  const router = useRouter();
  const isSignUp = mode === "sign-up";

  const [fullName, setFullName] = useState("");
  const [requestedKoperasiName, setRequestedKoperasiName] = useState("");
  const [registrationCode, setRegistrationCode] = useState("");
  const [email, setEmail] = useState("");
  const [formRenderedAt] = useState(() => String(Date.now()));
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAction(formData: FormData) {
    setErrorMessage(null);

    if (isSignUp) {
      const origin = String(formData.get("requestedKoperasiName") ?? "").trim();
      const password = String(formData.get("password") ?? "");
      const confirmPassword = String(formData.get("confirmPassword") ?? "");
      if (origin.length < 2) {
        setErrorMessage("Asal KDKMP / Desa wajib diisi (minimal 2 karakter).");
        return;
      }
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
      <section className="rounded-3xl border border-line bg-white p-6 shadow-card-lg sm:p-8">
        <div className="flex flex-col items-center text-center">
          <Image
            src="/assets/logo/kdkmp.png"
            alt="Logo KDKMP"
            width={64}
            height={64}
            className="h-14 w-14 object-contain"
            priority
          />
          <div className="mt-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">
            Periksa Email Anda
          </h1>
          <p
            role="status"
            aria-live="polite"
            className="mt-2 text-sm leading-relaxed text-ink-muted"
          >
            {successNotice}
          </p>
        </div>

        <Link
          href="/auth/sign-in"
          className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Ke Halaman Masuk
        </Link>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-line bg-white p-6 shadow-card-lg sm:p-8">
      <div className="flex flex-col items-center text-center">
        <Link
          href="/"
          className="inline-flex items-center justify-center transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          aria-label="Kembali ke beranda KDKMP Hub"
        >
          <Image
            src="/assets/logo/kdkmp.png"
            alt="Logo KDKMP"
            width={64}
            height={64}
            className="h-14 w-14 object-contain"
            priority
          />
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">
          {isSignUp ? "Daftar Akun Baru" : "Masuk ke KDKMP Hub"}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          {isSignUp
            ? "Setelah mendaftar, akun Anda akan menunggu aktivasi Superadmin atau undangan Admin KDKMP."
            : "Masuk untuk mengelola operasional koperasi desa dan dokumen STB Agrinas."}
        </p>
      </div>

      <form action={handleAction} className="mt-6 space-y-4">
        {isSignUp ? (
          <>
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="sr-only"
            />
            <input type="hidden" name="formRenderedAt" value={formRenderedAt} />
          </>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {isSignUp ? (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-name"
                className="block text-sm font-medium text-ink-soft"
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
                className="min-h-12 w-full rounded-2xl border border-transparent bg-field px-4 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-origin-kdkmp"
                className="block text-sm font-medium text-ink-soft"
              >
                Asal KDKMP / Desa
              </label>
              <input
                id="auth-origin-kdkmp"
                name="requestedKoperasiName"
                type="text"
                required
                minLength={2}
                maxLength={120}
                autoComplete="organization"
                placeholder="Contoh: KDKMP Desa Suato Baru"
                value={requestedKoperasiName}
                onChange={(event) =>
                  setRequestedKoperasiName(event.target.value)
                }
                disabled={isPending}
                className="min-h-12 w-full rounded-2xl border border-transparent bg-field px-4 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
              />
              <p className="text-xs text-ink-subtle">
                Memudahkan Superadmin menyetujui &amp; membuatkan workspace desa
                Anda.
              </p>
            </div>
          </>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="auth-email"
            className="block text-sm font-medium text-ink-soft"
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
            className="min-h-12 w-full rounded-2xl border border-transparent bg-field px-4 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password"
            className="block text-sm font-medium text-ink-soft"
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
              className="min-h-12 w-full rounded-2xl border border-transparent bg-field pl-4 pr-12 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? "Sembunyikan password" : "Lihat password"
              }
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-black/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {isSignUp ? (
            <p className="text-xs text-ink-subtle">
              Gunakan minimal 8 karakter yang sulit ditebak.
            </p>
          ) : null}
        </div>

        {isSignUp ? (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-confirm-password"
                className="block text-sm font-medium text-ink-soft"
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
                  className="min-h-12 w-full rounded-2xl border border-transparent bg-field pl-4 pr-12 text-sm text-ink placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Sembunyikan konfirmasi password"
                      : "Lihat konfirmasi password"
                  }
                  className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-black/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {requireRegistrationCode ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-registration-code"
                  className="block text-sm font-medium text-ink-soft"
                >
                  Kode Pendaftaran
                </label>
                <input
                  id="auth-registration-code"
                  name="registrationCode"
                  type="text"
                  autoComplete="one-time-code"
                  placeholder="Masukkan kode dari Superadmin"
                  value={registrationCode}
                  onChange={(event) => setRegistrationCode(event.target.value)}
                  disabled={isPending}
                  className="min-h-12 w-full rounded-2xl border border-transparent bg-field px-4 text-sm uppercase tracking-wider text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-placeholder transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
                />
                <p className="text-xs text-ink-subtle">
                  Wajib untuk pendaftaran mandiri. Kosongkan jika email Anda
                  sudah diundang.
                </p>
              </div>
            ) : null}
          </>
        ) : null}

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground shadow-cta transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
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

      <div className="mt-6 border-t border-line pt-5 text-center text-sm text-ink-muted">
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
