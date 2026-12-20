import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { WorkspaceNavItem } from "@/components/FloatingWorkspaceNav";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { MODULE_META, isModuleEnabled } from "@/lib/auth/modules";

function WorkspaceLayoutSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-screen w-full flex-col bg-[#F8FAFC] lg:flex-row"
    >
      <div className="h-16 border-b border-slate-200 bg-white lg:hidden" />
      <aside className="hidden lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:p-5">
        <div className="h-10 w-44 animate-pulse rounded-xl bg-slate-200" />
        <div className="mt-8 space-y-3">
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-9 w-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm" />
          <div className="h-64 animate-pulse rounded-2xl bg-white shadow-sm" />
        </div>
      </main>
      <span className="sr-only">Memuat workspace KDKMP...</span>
    </div>
  );
}

async function WorkspaceLayoutGate({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: ReactNode;
}) {
  await connection();
  const { slug } = await params;
  const { ctx } = await requireKoperasiPageAccess({ slug });
  const { koperasi, user, effectiveRole, isSuperadminView } = ctx;

  const navItems: WorkspaceNavItem[] = [];

  if (isModuleEnabled(koperasi.enabledModules, "dokumen")) {
    navItems.push({
      id: "dokumen",
      href: `/k/${koperasi.slug}/dokumen`,
      label: MODULE_META.dokumen.label,
      shortLabel: MODULE_META.dokumen.shortLabel,
      subtitle: MODULE_META.dokumen.subtitle,
      iconName: "file-text",
    });
  }

  if (isModuleEnabled(koperasi.enabledModules, "subsidi_warga")) {
    navItems.push({
      id: "subsidi",
      href: `/k/${koperasi.slug}/subsidi`,
      label: MODULE_META.subsidi_warga.label,
      shortLabel: MODULE_META.subsidi_warga.shortLabel,
      subtitle: MODULE_META.subsidi_warga.subtitle,
      iconName: "flame",
    });
  }

  if (isModuleEnabled(koperasi.enabledModules, "bank_jelantah")) {
    navItems.push({
      id: "jelantah",
      href: `/k/${koperasi.slug}/jelantah`,
      label: MODULE_META.bank_jelantah.label,
      shortLabel: MODULE_META.bank_jelantah.shortLabel,
      subtitle: MODULE_META.bank_jelantah.subtitle,
      iconName: "recycle",
    });
  }

  if (effectiveRole === "ADMIN" || effectiveRole === "SUPERADMIN") {
    navItems.push({
      id: "tim",
      href: `/k/${koperasi.slug}/tim`,
      label: "Tim & Pegawai",
      shortLabel: "Tim",
      subtitle: "Undang & kelola akses pegawai",
      iconName: "user-cog",
    });
  }

  navItems.push({
    id: "pengaturan",
    href: `/k/${koperasi.slug}/pengaturan`,
    label: "Pengaturan",
    shortLabel: "Setelan",
    subtitle: "Profil KDKMP & keamanan akun",
    iconName: "settings",
  });

  return (
    <WorkspaceShell
      koperasi={{
        name: koperasi.name,
        slug: koperasi.slug,
        address: koperasi.address,
        logoUrl: koperasi.logoUrl,
        isActive: koperasi.isActive,
        enabledModules: koperasi.enabledModules,
        aiScanCredits: koperasi.aiScanCredits,
      }}
      user={{ email: user.email, fullName: user.fullName }}
      effectiveRole={effectiveRole}
      isSuperadminView={isSuperadminView}
      navItems={navItems}
    >
      {children}
    </WorkspaceShell>
  );
}

export default function KoperasiWorkspaceLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<WorkspaceLayoutSkeleton />}>
      <WorkspaceLayoutGate params={params}>{children}</WorkspaceLayoutGate>
    </Suspense>
  );
}
