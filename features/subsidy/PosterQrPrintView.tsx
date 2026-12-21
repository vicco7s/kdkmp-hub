"use client";

import Link from "next/link";
import { ArrowLeft, MapPin, Printer } from "lucide-react";

type PosterQrPrintViewProps = {
  slug: string;
  koperasiName: string;
  koperasiAddress: string;
  logoUrl: string | null;
  portalUrl: string;
  qrDataUrl: string;
};

export function PosterQrPrintView({
  slug,
  koperasiName,
  koperasiAddress,
  logoUrl,
  portalUrl,
  qrDataUrl,
}: PosterQrPrintViewProps) {
  const logoSrc = logoUrl || "/assets/logo/kdkmp.png";

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto mb-5 flex max-w-[794px] flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50"
          href={`/k/${slug}/subsidi`}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          <span>Kembali ke Subsidi</span>
        </Link>

        <button
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-extrabold text-brand-foreground shadow-sm hover:bg-brand-hover"
          onClick={() => window.print()}
          type="button"
        >
          <Printer aria-hidden="true" className="h-4 w-4" />
          <span>Cetak / Simpan PDF</span>
        </button>
      </div>

      <article className="mx-auto flex w-full max-w-[794px] flex-col items-center rounded-3xl border-2 border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12 print:max-w-none print:rounded-none print:border-0 print:p-8 print:shadow-none">
        <div className="flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={`Logo ${koperasiName}`}
            className="size-20 rounded-2xl border border-slate-200 bg-white object-contain p-2"
            src={logoSrc}
          />
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-brand">
              Layanan Informasi Warga
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {koperasiName}
            </h1>
            {koperasiAddress ? (
              <p className="mt-1 inline-flex items-center justify-center gap-1 text-sm text-slate-600">
                <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span>{koperasiAddress}</span>
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-8 w-full rounded-2xl bg-brand px-6 py-4 text-brand-foreground">
          <h2 className="text-xl font-black uppercase tracking-wide sm:text-2xl">
            Cek Stok &amp; Kuota Subsidi Mandiri
          </h2>
          <p className="mt-1 text-xs font-medium text-white/90 sm:text-sm">
            Cukup scan QR Code dari kamera HP Anda — cepat, mudah, dan aman
          </p>
        </div>

        <div className="mt-8 flex size-64 items-center justify-center rounded-3xl border-4 border-slate-900 bg-white p-4 shadow-sm sm:size-72">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={`QR Code menuju ${portalUrl}`}
            className="h-full w-full object-contain"
            src={qrDataUrl}
          />
        </div>

        <p className="mt-5 rounded-full border border-slate-300 bg-slate-50 px-5 py-2 font-mono text-xs font-bold text-slate-800 sm:text-sm">
          {portalUrl}
        </p>

        <ol className="mt-8 grid w-full max-w-xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          <li className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white">
              1
            </span>
            <p className="mt-2 text-xs font-bold text-slate-900">
              Scan QR Code
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Arahkan kamera HP atau Google Lens ke kode di atas.
            </p>
          </li>
          <li className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white">
              2
            </span>
            <p className="mt-2 text-xs font-bold text-slate-900">
              Masukkan 16 Digit NIK
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Ketik NIK sesuai KTP Anda tanpa perlu membuat akun.
            </p>
          </li>
          <li className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white">
              3
            </span>
            <p className="mt-2 text-xs font-bold text-slate-900">
              Lihat Stok &amp; Kuota
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Cek ketersediaan stok, sisa kuota, dan poin jelantah Anda.
            </p>
          </li>
        </ol>

        <p className="mt-8 text-[11px] font-medium text-slate-500">
          Privasi terjaga: portal tidak menampilkan Nomor KK, alamat lengkap,
          maupun riwayat pengambilan.
        </p>
      </article>
    </div>
  );
}
