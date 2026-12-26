import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import StbPanel from "@/features/documents/stb/StbPanel";
import { DokumenTabsClient } from "@/features/documents/sales/DokumenTabsClient";
import { SalesReportPanel } from "@/features/documents/sales/SalesReportPanel";
import { getTodayDateForTimezone } from "@/features/documents/sales/helpers";
import {
  getSalesDriveConfigSummary,
  listSalesReportsForKoperasi,
} from "@/features/documents/sales/queries";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { MODULE_META, TIMEZONE_LABELS, isModuleEnabled } from "@/lib/auth/modules";

export const metadata: Metadata = {
  title: "Dokumen & Surat — KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-14 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm" />
      <span className="sr-only">Memuat modul Dokumen &amp; Surat...</span>
    </div>
  );
}

async function DokumenContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const access = await requireKoperasiPageAccess({
    slug,
    requiredModule: "dokumen",
  });
  const { ctx } = access;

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
            {MODULE_META.dokumen.label}
          </span>{" "}
          saat ini dinonaktifkan untuk {ctx.koperasi.name}. Hubungi Superadmin
          untuk mengaktifkan modul ini.
        </p>

        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link
            href={`/k/${ctx.koperasi.slug}/pengaturan`}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span>Buka Pengaturan</span>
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

  const canEditOrVoid =
    ctx.effectiveRole === "ADMIN" || ctx.effectiveRole === "SUPERADMIN";
  const timezoneLabel = TIMEZONE_LABELS[ctx.koperasi.timezone];
  const salesReportEnabled = isModuleEnabled(
    ctx.koperasi.enabledModules,
    "sales_report",
  );

  const stbPanel = (
    <StbPanel
      koperasiSlug={ctx.koperasi.slug}
      koperasiName={ctx.koperasi.name}
      timezone={ctx.koperasi.timezone}
      canEditOrVoid={canEditOrVoid}
      aiScanEnabled={isModuleEnabled(ctx.koperasi.enabledModules, "ai_scan")}
      aiScanCredits={ctx.koperasi.aiScanCredits}
    />
  );

  if (!salesReportEnabled) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {MODULE_META.dokumen.label}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Arsip &amp; cetak Surat Terima Barang (STB) Agrinas untuk{" "}
              <span className="font-semibold text-ink">
                {ctx.koperasi.name}
              </span>{" "}
              ({timezoneLabel}).
            </p>
          </div>
        </div>

        {stbPanel}
      </div>
    );
  }

  const [driveConfig, salesList] = await Promise.all([
    getSalesDriveConfigSummary(ctx.koperasi.id),
    listSalesReportsForKoperasi(ctx.koperasi.id),
  ]);
  const initialTodayDate = getTodayDateForTimezone(ctx.koperasi.timezone);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {MODULE_META.dokumen.label}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Arsip Surat Terima Barang (STB) &amp; Backup Laporan Sales untuk{" "}
            <span className="font-semibold text-ink">
              {ctx.koperasi.name}
            </span>{" "}
            ({timezoneLabel}).
          </p>
        </div>
      </div>

      <DokumenTabsClient
        stbSlot={stbPanel}
        salesSlot={
          <SalesReportPanel
            koperasiSlug={ctx.koperasi.slug}
            koperasiName={ctx.koperasi.name}
            initialTodayDate={initialTodayDate}
            initialReports={salesList.items}
            initialAvailableMonths={salesList.availableMonths}
            isDriveConfigured={driveConfig.isConfigured}
            canConfigureDrive={canEditOrVoid}
          />
        }
      />
    </div>
  );
}

export default function KoperasiDokumenPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DokumenContent params={params} />
    </Suspense>
  );
}
