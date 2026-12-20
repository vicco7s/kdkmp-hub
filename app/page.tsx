import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, FileText, ShieldCheck, Users } from "lucide-react";
import { PortalLoadingCard, PortalShell } from "@/features/auth/PortalShell";
import {
  getResolvedAuthState,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/guards";

async function HomePortalGate() {
  await connection();

  const resolved = await getResolvedAuthState();
  if (resolved) {
    redirect(await resolvePostAuthRedirectPath(resolved.decision));
  }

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
        <span className="mt-4 inline-flex items-center rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
          Platform Multi-KDKMP
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          KDKMP Hub
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Satu platform terpadu untuk operasional Koperasi Desa/Kelurahan Merah
          Putih — mulai dari arsip &amp; cetak Surat Terima Barang (STB) Agrinas
          hingga manajemen tim desa.
        </p>
      </div>

      <ul className="mt-6 space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-4 text-sm text-slate-700">
        <li className="flex items-start gap-2.5">
          <FileText
            className="mt-0.5 h-4 w-4 shrink-0 text-brand"
            aria-hidden="true"
          />
          <span>Pencatatan &amp; cetak STB Agrinas rapi A4/F4.</span>
        </li>
        <li className="flex items-start gap-2.5">
          <Users
            className="mt-0.5 h-4 w-4 shrink-0 text-brand"
            aria-hidden="true"
          />
          <span>Manajemen peran Superadmin, Admin desa, dan Pegawai.</span>
        </li>
        <li className="flex items-start gap-2.5">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-brand"
            aria-hidden="true"
          />
          <span>Isolasi data ketat antar-KDKMP dengan saklar modul dinamis.</span>
        </li>
      </ul>

      <div className="mt-6 flex flex-col gap-3">
        <Link
          href="/auth/sign-in"
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span>Masuk ke Workspace</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link
          href="/auth/sign-up"
          className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Daftar Akun Baru
        </Link>
      </div>

      <p className="mt-5 text-center text-xs leading-relaxed text-slate-500">
        Akun baru yang mendaftar mandiri akan menunggu aktivasi Superadmin atau
        undangan dari Admin KDKMP Anda.
      </p>
    </section>
  );
}

export default function HomePage() {
  return (
    <PortalShell>
      <Suspense fallback={<PortalLoadingCard />}>
        <HomePortalGate />
      </Suspense>
    </PortalShell>
  );
}
