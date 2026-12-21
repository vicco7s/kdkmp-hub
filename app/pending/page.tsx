import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Clock } from "lucide-react";
import { PortalLoadingCard, PortalShell } from "@/features/auth/PortalShell";
import { RefreshStatusButton } from "@/features/auth/RefreshStatusButton";
import { SignOutButton } from "@/features/auth/SignOutButton";
import {
  getResolvedAuthState,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Menunggu Aktivasi — KDKMP Hub",
};

async function PendingContent() {
  await connection();

  const resolved = await getResolvedAuthState();
  if (!resolved) {
    redirect("/auth/sign-in");
  }

  if (resolved.decision.kind !== "PENDING") {
    redirect(await resolvePostAuthRedirectPath(resolved.decision));
  }

  return (
    <section className="rounded-3xl border border-line bg-white p-6 shadow-card-lg sm:p-8">
      <div className="flex flex-col items-center text-center">
        <Image
          src="/assets/logo/kdkmp.png"
          alt="Logo KDKMP"
          width={64}
          height={64}
          className="h-16 w-16 object-contain"
          priority
        />

        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1 text-xs font-bold text-amber-900">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Menunggu Aktivasi</span>
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">
          Akun Belum Aktif
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Akun Anda sudah berhasil dibuat dan saat ini menunggu persetujuan
          aktivasi oleh Superadmin atau undangan dari Admin KDKMP desa Anda.
        </p>

        <div className="mt-5 w-full rounded-2xl bg-field px-4 py-3 text-left">
          <p className="text-xs font-medium text-ink-subtle">Email terdaftar</p>
          <p className="mt-0.5 break-all text-sm font-semibold text-ink">
            {resolved.user.email}
          </p>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
          Sampaikan email di atas kepada Superadmin atau Admin KDKMP agar akses
          Anda segera dihubungkan. Setelah disetujui, tekan tombol di bawah.
        </p>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <RefreshStatusButton label="Cek Status Lagi" variant="primary" />
        <SignOutButton variant="outline" />
      </div>
    </section>
  );
}

export default function PendingPage() {
  return (
    <PortalShell>
      <Suspense fallback={<PortalLoadingCard />}>
        <PendingContent />
      </Suspense>
    </PortalShell>
  );
}
