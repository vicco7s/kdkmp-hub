import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import {
  Building2,
  Clock,
  Info,
  MapPin,
  Sparkles,
} from "lucide-react";
import { ChangePasswordCard } from "@/features/auth/ChangePasswordCard";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import {
  MODULE_KEYS,
  MODULE_META,
  TIMEZONE_LABELS,
  isModuleEnabled,
} from "@/lib/auth/modules";
import { validateLogoUrl } from "@/lib/format";

export const metadata: Metadata = {
  title: "Pengaturan — KDKMP Hub",
};

const DEFAULT_KOPERASI_LOGO = "/assets/logo/kdkmp.png";

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
      <div className="h-80 animate-pulse rounded-2xl bg-white shadow-sm" />
    </div>
  );
}

async function PengaturanContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const { ctx } = await requireKoperasiPageAccess({ slug });
  const { koperasi } = ctx;

  const logoValidation = validateLogoUrl(koperasi.logoUrl);
  const logoSrc =
    logoValidation.ok && logoValidation.value
      ? logoValidation.value
      : DEFAULT_KOPERASI_LOGO;

  const showAiCredits = isModuleEnabled(koperasi.enabledModules, "ai_scan");
  const timezoneLabel = `${TIMEZONE_LABELS[koperasi.timezone]} (${koperasi.timezone})`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pengaturan
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Lihat identitas resmi KDKMP, status modul aktif, serta kelola keamanan
          password akun Anda.
        </p>
      </div>

      {/* Read-only KDKMP Profile Card */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-4 border-b border-line-soft pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoSrc}
              alt={`Logo ${koperasi.name}`}
              width={64}
              height={64}
              referrerPolicy="no-referrer"
              className="size-16 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-ink sm:text-xl">
                  {koperasi.name}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    koperasi.isActive
                      ? "bg-brand-soft text-brand"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {koperasi.isActive ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-xs text-ink-subtle">
                /k/{koperasi.slug}
              </p>
            </div>
          </div>

          {showAiCredits ? (
            <div className="shrink-0 rounded-2xl bg-brand px-5 py-3 text-white sm:text-right">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-brand-accent" />
                <span>Saldo Kredit AI Scan</span>
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-brand-accent">
                {koperasi.aiScanCredits.toLocaleString("id-ID")}
              </p>
            </div>
          ) : null}
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-canvas p-4">
            <dt className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
              <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-ink-subtle" />
              <span>Alamat</span>
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {koperasi.address.trim() || "Belum diisi"}
            </dd>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Clock aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
              <span>Zona Waktu</span>
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {timezoneLabel}
            </dd>
          </div>
        </dl>

        {/* Active Module Badges */}
        <div className="mt-5">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Building2 aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Status Modul</span>
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {MODULE_KEYS.map((key) => {
              const enabled = isModuleEnabled(koperasi.enabledModules, key);
              const meta = MODULE_META[key];

              return (
                <span
                  key={key}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    enabled
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-100 text-slate-500"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${
                      enabled ? "bg-emerald-500" : "bg-slate-400"
                    }`}
                  />
                  <span>{meta.label}</span>
                  <span className="text-[10px] font-bold uppercase opacity-75">
                    {enabled ? "Aktif" : "Nonaktif"}
                  </span>
                </span>
              );
            })}
          </div>
        </div>

        {/* Superadmin Notice */}
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 sm:text-sm">
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
          />
          <p>
            Perubahan profil KDKMP (nama, slug, alamat, logo, zona waktu),
            pengaturan modul aktif, dan pengisian kredit AI Scan dikelola oleh{" "}
            <span className="font-semibold text-slate-800">Superadmin</span>.
          </p>
        </div>
      </section>

      {/* Optional Change Password */}
      <ChangePasswordCard />
    </div>
  );
}

export default function KoperasiPengaturanPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PengaturanContent params={params} />
    </Suspense>
  );
}
