import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft, Lock, Recycle, ShieldAlert } from "lucide-react";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { MODULE_META, isModuleEnabled } from "@/lib/auth/modules";

export const metadata: Metadata = {
  title: "Bank Jelantah — KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-64 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
    </div>
  );
}

async function JelantahContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const access = await requireKoperasiPageAccess({
    slug,
    requiredModule: "bank_jelantah",
  });
  const { ctx } = access;
  const fallbackHref = isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")
    ? `/k/${ctx.koperasi.slug}/dokumen`
    : `/k/${ctx.koperasi.slug}/pengaturan`;
  const fallbackLabel = isModuleEnabled(ctx.koperasi.enabledModules, "dokumen")
    ? "Kembali ke Dokumen"
    : "Buka Pengaturan";

  if (access.status === "MODULE_DISABLED") {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
        <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <Lock aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          Modul belum diaktifkan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Modul{" "}
          <span className="font-semibold text-slate-900">
            {MODULE_META.bank_jelantah.label}
          </span>{" "}
          saat ini dinonaktifkan untuk {ctx.koperasi.name}. Hubungi Superadmin
          untuk mengaktifkan modul ini.
        </p>

        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link
            href={fallbackHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span>{fallbackLabel}</span>
          </Link>
          {ctx.isSuperadminView ? (
            <Link
              href="/superadmin"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
            >
              <ShieldAlert aria-hidden="true" className="h-4 w-4" />
              <span>Kelola di Superadmin</span>
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
          Modul KDKMP
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {MODULE_META.bank_jelantah.label}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {MODULE_META.bank_jelantah.subtitle} untuk {ctx.koperasi.name}.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
        <div className="mx-auto inline-flex size-16 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Recycle aria-hidden="true" className="h-8 w-8" />
        </div>
        <span className="mt-4 inline-flex rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
          Modul Fase 2
        </span>
        <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          Modul Fase 2 — Segera Hadir
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
          Pencatatan setoran minyak jelantah, saldo tabungan warga, dan rekap
          pengepulan sedang dipersiapkan untuk rilis Fase 2. Modul sudah aktif
          di profil {ctx.koperasi.name}.
        </p>
        <div className="mt-6">
          <Link
            href={fallbackHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span>{fallbackLabel}</span>
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function KoperasiJelantahPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JelantahContent params={params} />
    </Suspense>
  );
}
