import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Lock, LogIn, MapPin, Package, ShieldCheck } from "lucide-react";
import { formatRupiah } from "@/features/subsidy/helpers";
import { PublicQuotaChecker } from "@/features/subsidy/PublicQuotaChecker";
import { loadPublicVillagePortalData } from "@/features/subsidy/queries";
import { isValidSlug } from "@/lib/format";

export const metadata: Metadata = {
  title: "Info Stok & Cek Kuota Subsidi — KDKMP Hub",
};

function PortalSkeleton() {
  return (
    <main className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:py-12">
      <div aria-busy="true" className="mx-auto max-w-3xl space-y-6">
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-56 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
    </main>
  );
}

async function VillagePortalContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const normalizedSlug = slug.trim().toLowerCase();

  if (!isValidSlug(normalizedSlug)) {
    notFound();
  }

  const data = await loadPublicVillagePortalData(normalizedSlug);

  if (data.status === "NOT_FOUND") {
    notFound();
  }

  if (data.status === "UNAVAILABLE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock aria-hidden="true" className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900">
            Portal belum tersedia
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Layanan informasi stok dan cek kuota subsidi publik untuk{" "}
            <span className="font-semibold text-slate-900">
              {data.koperasiName}
            </span>{" "}
            sedang tidak aktif saat ini.
          </p>
          <Link
            className="mt-6 inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            href="/auth/sign-in"
          >
            <LogIn aria-hidden="true" className="h-4 w-4" />
            <span>Masuk Petugas</span>
          </Link>
        </section>
      </main>
    );
  }

  const logoSrc = data.koperasi.logoUrl || "/assets/logo/kdkmp.png";

  return (
    <main className="min-h-screen bg-[#F8FAFC] px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`Logo ${data.koperasi.name}`}
              className="size-12 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
              src={logoSrc}
            />
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                Portal Informasi Warga
              </p>
              <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                {data.koperasi.name}
              </h1>
              {data.koperasi.address ? (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{data.koperasi.address}</span>
                </p>
              ) : null}
            </div>
          </div>

          <Link
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 sm:self-auto"
            href="/auth/sign-in"
          >
            <LogIn aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Masuk Petugas</span>
          </Link>
        </header>

        <section
          aria-labelledby="public-stock-title"
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <Package aria-hidden="true" className="h-5 w-5 text-brand" />
            <h2
              className="text-base font-extrabold text-slate-900"
              id="public-stock-title"
            >
              Stok Subsidi Aktif Saat Ini
            </h2>
          </div>

          {data.activeBatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              Belum ada batch stok subsidi yang sedang dibuka saat ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {data.activeBatches.map((batch) => {
                const pct =
                  batch.initialStock > 0
                    ? Math.round(
                        (batch.remainingStock / batch.initialStock) * 100,
                      )
                    : 0;
                return (
                  <article
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    key={batch.id}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-brand">
                          {batch.commodityName}
                        </p>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {batch.batchName}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          batch.quotaMode === "per_kk"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {batch.quotaMode === "per_kk" ? "1 KK" : "Per KTP"}
                      </span>
                    </div>

                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs font-semibold">
                        <span className="text-slate-700">
                          Sisa {batch.remainingStock} {batch.unit}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{
                            width: `${Math.min(100, Math.max(0, pct))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <p className="mt-2.5 text-sm font-extrabold text-slate-900">
                      {formatRupiah(batch.price)}{" "}
                      <span className="text-xs font-medium text-slate-500">
                        / {batch.unit}
                      </span>
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <PublicQuotaChecker
          koperasiName={data.koperasi.name}
          slug={data.koperasi.slug}
        />

        <footer className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white/80 px-4 py-3 text-xs text-slate-600">
          <ShieldCheck
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
          />
          <p>
            Privasi terjaga: NIK hanya digunakan untuk memeriksa sisa kuota
            Anda. Portal ini tidak menampilkan Nomor KK, alamat lengkap, maupun
            riwayat pengambilan, dan tidak menyimpan riwayat pencarian.
          </p>
        </footer>
      </div>
    </main>
  );
}

export default function PublicVillagePortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <VillagePortalContent params={params} />
    </Suspense>
  );
}
