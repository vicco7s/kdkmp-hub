import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ShieldOff } from "lucide-react";
import { PortalLoadingCard, PortalShell } from "@/features/auth/PortalShell";
import { RefreshStatusButton } from "@/features/auth/RefreshStatusButton";
import { SignOutButton } from "@/features/auth/SignOutButton";
import {
  getResolvedAuthState,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Akses Dinonaktifkan — KDKMP Hub",
};

const SUSPENDED_COPY: Record<
  "USER_BANNED" | "KOPERASI_INACTIVE" | "MEMBERSHIP_DISABLED",
  { badge: string; title: string; description: string }
> = {
  USER_BANNED: {
    badge: "Akun Dinonaktifkan",
    title: "Akun Anda Ditangguhkan",
    description:
      "Akun Anda sedang dinonaktifkan oleh Superadmin sehingga tidak dapat mengakses workspace mana pun. Silakan hubungi Superadmin untuk informasi lebih lanjut atau pengaktifan kembali.",
  },
  KOPERASI_INACTIVE: {
    badge: "KDKMP Nonaktif",
    title: "KDKMP Sedang Dinonaktifkan",
    description:
      "Koperasi Desa/Kelurahan Merah Putih (KDKMP) tempat Anda terdaftar sedang dinonaktifkan sementara. Silakan hubungi Superadmin untuk informasi lebih lanjut.",
  },
  MEMBERSHIP_DISABLED: {
    badge: "Akses KDKMP Nonaktif",
    title: "Akses Tim Anda Dinonaktifkan",
    description:
      "Akses Anda ke KDKMP sedang dinonaktifkan. Silakan hubungi Admin KDKMP desa Anda atau Superadmin untuk pengaktifan kembali atau pemindahan akun.",
  },
};

async function SuspendedContent() {
  await connection();

  const resolved = await getResolvedAuthState();
  if (!resolved) {
    redirect("/auth/sign-in");
  }

  if (resolved.decision.kind !== "SUSPENDED") {
    redirect(await resolvePostAuthRedirectPath(resolved.decision));
  }

  const copy = SUSPENDED_COPY[resolved.decision.reason];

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

        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-800">
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copy.badge}</span>
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {copy.description}
        </p>

        <div className="mt-5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left">
          <p className="text-xs font-medium text-slate-500">Email akun</p>
          <p className="mt-0.5 break-all text-sm font-semibold text-slate-900">
            {resolved.user.email}
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <RefreshStatusButton label="Cek Status Lagi" variant="outline" />
        <SignOutButton variant="solid" />
      </div>
    </section>
  );
}

export default function SuspendedPage() {
  return (
    <PortalShell>
      <Suspense fallback={<PortalLoadingCard />}>
        <SuspendedContent />
      </Suspense>
    </PortalShell>
  );
}
