import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { connection } from "next/server";
import { ArrowLeft, FileWarning, Lock, ShieldAlert } from "lucide-react";
import { db } from "@/db";
import { stbDocuments } from "@/db/schema";
import {
  mapRowToStbDocument,
  parsePaperSize,
  parsePrintLayout,
} from "@/features/documents/stb/helpers";
import StbPrintView from "@/features/documents/stb/StbPrintView";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { MODULE_META } from "@/lib/auth/modules";
import { isValidUuid } from "@/lib/format";

export const metadata: Metadata = {
  title: "Cetak Surat Terima Barang — KDKMP Hub",
};

function firstSearchParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function PrintSkeleton() {
  return (
    <div
      aria-busy="true"
      className="min-h-screen bg-slate-200/80 p-6 print:bg-white"
    >
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-xs" />
        <div className="h-[520px] animate-pulse rounded-xl bg-white shadow-md" />
      </div>
      <span className="sr-only">Memuat pratinjau cetak STB...</span>
    </div>
  );
}

function StbNotFound({ koperasiSlug }: { koperasiSlug: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <FileWarning aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-slate-900 sm:text-xl">
          Surat Terima Barang tidak ditemukan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Dokumen STB tidak tersedia atau tidak termasuk dalam arsip KDKMP ini.
        </p>
        <div className="mt-6">
          <Link
            href={`/k/${koperasiSlug}/dokumen`}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white transition hover:bg-brand-hover"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span>Kembali ke Arsip STB</span>
          </Link>
        </div>
      </section>
    </div>
  );
}

async function PrintPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { slug, id } = await params;
  const resolvedSearchParams = await searchParams;
  const access = await requireKoperasiPageAccess({
    slug,
    requiredModule: "dokumen",
  });
  const { ctx } = access;

  if (access.status === "MODULE_DISABLED") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock aria-hidden="true" className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-slate-900 sm:text-xl">
            Modul belum diaktifkan
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Modul{" "}
            <span className="font-semibold text-slate-900">
              {MODULE_META.dokumen.label}
            </span>{" "}
            saat ini dinonaktifkan untuk {ctx.koperasi.name}.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              href={`/k/${ctx.koperasi.slug}/pengaturan`}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              <span>Buka Pengaturan</span>
            </Link>
            {ctx.isSuperadminView ? (
              <Link
                href="/superadmin"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-hover"
              >
                <ShieldAlert aria-hidden="true" className="h-4 w-4" />
                <span>Superadmin</span>
              </Link>
            ) : null}
          </div>
        </section>
      </div>
    );
  }

  if (!isValidUuid(id)) {
    return <StbNotFound koperasiSlug={ctx.koperasi.slug} />;
  }

  const [row] = await db
    .select()
    .from(stbDocuments)
    .where(
      and(
        eq(stbDocuments.id, id),
        eq(stbDocuments.koperasiId, ctx.koperasi.id),
      ),
    )
    .limit(1);

  if (!row) {
    return <StbNotFound koperasiSlug={ctx.koperasi.slug} />;
  }

  return (
    <StbPrintView
      doc={mapRowToStbDocument(row)}
      koperasiSlug={ctx.koperasi.slug}
      koperasiName={ctx.koperasi.name}
      initialPaper={parsePaperSize(
        firstSearchParam(resolvedSearchParams.paper),
      )}
      initialLayout={parsePrintLayout(
        firstSearchParam(resolvedSearchParams.layout),
      )}
    />
  );
}

export default function StbPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PrintSkeleton />}>
      <PrintPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
