import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import QRCode from "qrcode";
import { PosterQrPrintView } from "@/features/subsidy/PosterQrPrintView";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { resolveCanonicalAppOrigin } from "@/lib/security/helpers";

export const metadata: Metadata = {
  title: "Cetak Poster QR Portal Desa — KDKMP Hub",
};

function PosterSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-[794px] space-y-4 p-8">
      <div className="h-12 w-48 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-[640px] animate-pulse rounded-3xl bg-white shadow-sm" />
    </div>
  );
}

async function resolveOrigin(): Promise<string> {
  const hdrs = await headers();
  return resolveCanonicalAppOrigin({
    envAppUrl: process.env.NEXT_PUBLIC_APP_URL,
    hostHeader: hdrs.get("host"),
    protoHeader: hdrs.get("x-forwarded-proto"),
    isProduction: process.env.NODE_ENV === "production",
  });
}

async function PosterQrContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const access = await requireKoperasiPageAccess({
    slug,
    requiredModule: "subsidi_warga",
  });

  if (access.status === "MODULE_DISABLED") {
    redirect(`/k/${access.ctx.koperasi.slug}/subsidi`);
  }

  const { koperasi } = access.ctx;
  const origin = await resolveOrigin();
  const portalUrl = `${origin}/desa/${koperasi.slug}`;

  const qrDataUrl = await QRCode.toDataURL(portalUrl, {
    width: 512,
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0F172A",
      light: "#FFFFFF",
    },
  });

  return (
    <PosterQrPrintView
      koperasiAddress={koperasi.address}
      koperasiName={koperasi.name}
      logoUrl={koperasi.logoUrl}
      portalUrl={portalUrl}
      qrDataUrl={qrDataUrl}
      slug={koperasi.slug}
    />
  );
}

export default function PosterQrPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PosterSkeleton />}>
      <PosterQrContent params={params} />
    </Suspense>
  );
}
