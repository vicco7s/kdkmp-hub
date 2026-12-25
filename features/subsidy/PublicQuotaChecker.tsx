"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  Recycle,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { checkPublicQuotaAction } from "./actions";
import { formatRupiah } from "./helpers";
import type { PublicQuotaFound } from "./types";

type PublicQuotaCheckerProps = {
  slug: string;
  koperasiName: string;
};

export function PublicQuotaChecker({
  slug,
  koperasiName,
}: PublicQuotaCheckerProps) {
  const [nik, setNik] = useState("");
  const [result, setResult] = useState<PublicQuotaFound | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const requestIdRef = useRef(0);

  const runCheck = useCallback(
    async (targetNik: string) => {
      const cleanNik = targetNik.replace(/\D/g, "");
      if (cleanNik.length !== 16) return;

      const requestId = ++requestIdRef.current;
      setIsChecking(true);
      setErrorMessage("");
      setResult(null);

      try {
        const fd = new FormData();
        fd.set("slug", slug);
        fd.set("nik", cleanNik);
        const res = await checkPublicQuotaAction(fd);
        if (requestId !== requestIdRef.current) return;

        if (res.success) {
          setResult(res.data);
        } else {
          setErrorMessage(res.message);
        }
      } catch {
        if (requestId === requestIdRef.current) {
          setErrorMessage(
            "Tidak dapat memeriksa kuota. Periksa koneksi lalu coba lagi.",
          );
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsChecking(false);
        }
      }
    },
    [slug],
  );

  useEffect(() => {
    if (nik.length !== 16) {
      return;
    }
    const timer = setTimeout(() => {
      void runCheck(nik);
    }, 0);
    return () => clearTimeout(timer);
  }, [nik, runCheck]);

  const showMissingKkWarning = Boolean(
    result &&
      !result.hasKk &&
      result.quotas.some((q) => q.quotaMode === "per_kk"),
  );

  return (
    <section
      aria-labelledby="public-quota-title"
      className="overflow-hidden rounded-3xl border border-line bg-white shadow-card-lg"
    >
      <div className="flex items-center justify-between gap-2 bg-brand px-5 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-brand-accent" />
          <h2
            className="text-xs font-bold uppercase tracking-wider"
            id="public-quota-title"
          >
            Cek Kuota Mandiri
          </h2>
        </div>
        <span className="rounded-full bg-brand-accent px-2.5 py-0.5 text-[11px] font-bold text-brand">
          Layanan Warga
        </span>
      </div>

      <div className="space-y-4 p-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              className="text-xs font-bold text-slate-800"
              htmlFor="public-nik"
            >
              Masukkan 16 Digit NIK Anda
            </label>
            <span className="text-xs font-semibold tabular-nums text-slate-500">
              {nik.length}/16 digit
            </span>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
                {isChecking ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-5 w-5 animate-spin text-brand"
                  />
                ) : (
                  <Search aria-hidden="true" className="h-5 w-5" />
                )}
              </span>
              <input
                autoComplete="off"
                className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-11 pr-10 text-base font-medium tracking-[0.06em] text-slate-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-500 focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                id="public-nik"
                inputMode="numeric"
                maxLength={16}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D/g, "").slice(0, 16);
                  setNik(next);
                  if (next.length !== 16) {
                    requestIdRef.current += 1;
                    setIsChecking(false);
                  }
                  setResult(null);
                  setErrorMessage("");
                }}
                placeholder="Contoh: 6305041234567890"
                type="text"
                value={nik}
              />
              {nik ? (
                <button
                  aria-label="Bersihkan NIK"
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-500 hover:text-slate-900"
                  onClick={() => {
                    requestIdRef.current += 1;
                    setIsChecking(false);
                    setNik("");
                    setResult(null);
                    setErrorMessage("");
                  }}
                  type="button"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <button
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-50"
              disabled={isChecking || nik.length !== 16}
              onClick={() => void runCheck(nik)}
              type="button"
            >
              {isChecking ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Search aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Cek Kuota</span>
            </button>
          </div>
        </div>

        {errorMessage ? (
          <div
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {result ? (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Terdaftar di {koperasiName}
                </p>
                <h3 className="mt-0.5 text-lg font-extrabold text-slate-900">
                  {result.fullName}
                </h3>
                <p className="font-mono text-xs font-semibold tracking-wider text-slate-500">
                  NIK: {result.nikMasked}
                </p>
                <p className="text-sm font-medium text-slate-600">
                  {result.rtRw} •{" "}
                  {result.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                </p>
              </div>
              {result.hasKk ? (
                <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                  <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                  KK Terdaftar
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                  KTP Saja (Talangan 1x)
                </span>
              )}
            </div>

            {showMissingKkWarning ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                Data Anda belum dilengkapi Nomor KK resmi 16 digit. Harap bawa
                Kartu Keluarga (KK) saat mengambil subsidi di koperasi.
              </div>
            ) : null}

            {result.jelantahPoints !== undefined ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                    <Recycle aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                      Tabungan Bank Jelantah
                    </p>
                    <p className="text-xs text-emerald-700">
                      Saldo poin aktif Anda saat ini
                    </p>
                  </div>
                </div>
                <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                  {result.jelantahPoints.toLocaleString("id-ID")} poin
                </p>
              </div>
            ) : null}

            {result.quotas.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-sm text-slate-600">
                Saat ini belum ada batch penyaluran subsidi yang dibuka.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {result.quotas.map((q) => {
                  const kkBlocked = q.requiresOfficialKkBlocked;
                  const available =
                    !kkBlocked && q.remaining > 0 && q.remainingStock > 0;
                  const inCooldown =
                    !kkBlocked && !available && Boolean(q.nextAvailableLabel);
                  return (
                    <article
                      className={`rounded-xl border p-4 ${
                        available
                          ? "border-emerald-200 bg-white"
                          : kkBlocked || inCooldown
                            ? "border-amber-200 bg-amber-50/60"
                            : "border-slate-200 bg-slate-100/70"
                      }`}
                      key={q.batchId}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-extrabold text-slate-900">
                            {q.commodityName}
                          </h4>
                          <p className="text-xs text-slate-500">{q.batchName}</p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            available
                              ? "bg-emerald-100 text-emerald-800"
                              : kkBlocked || inCooldown
                                ? "bg-amber-100 text-amber-900"
                                : "bg-red-100 text-red-800"
                          }`}
                        >
                          {available ? (
                            <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                          ) : null}
                          {available
                            ? "Tersedia"
                            : kkBlocked
                              ? "Wajib KK Resmi"
                              : inCooldown
                                ? "Cooldown 7 Hari"
                                : "Habis"}
                        </span>
                      </div>

                      {kkBlocked ? (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-white/80 px-3 py-2 text-xs font-medium text-amber-900">
                          Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) di kantor KDKMP.
                        </p>
                      ) : inCooldown ? (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-white/80 px-3 py-2 text-xs font-medium text-amber-900">
                          Bisa ambil lagi mulai{" "}
                          <strong>{q.nextAvailableLabel}</strong>.
                        </p>
                      ) : null}

                      <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2.5 text-xs">
                        <div>
                          <p className="text-slate-500">Sisa Kuota Anda</p>
                          <p className="text-base font-extrabold tabular-nums text-slate-900">
                            {q.remaining} / {q.maxQuota} {q.unit}
                          </p>
                          {!kkBlocked &&
                          q.remainingMonth !== null &&
                          q.maxMonthlyQuota !== null ? (
                            <p className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                              Sisa bulan ini: {q.remainingMonth} / {q.maxMonthlyQuota}{" "}
                              {q.unit}
                            </p>
                          ) : null}
                        </div>
                        <div className="text-right">
                          <p className="text-slate-500">
                            {q.quotaMode === "per_kk" ? "Mode 1 KK" : "Mode Per KTP"}
                          </p>
                          <p className="text-sm font-bold text-brand">
                            {formatRupiah(q.price)}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
