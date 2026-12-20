"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ShieldAlert, Sparkles } from "lucide-react";
import {
  FloatingWorkspaceNav,
  WorkspaceSidebarNav,
  resolveActiveNavId,
  type WorkspaceNavItem,
} from "@/components/FloatingWorkspaceNav";
import { SignOutButton } from "@/features/auth/SignOutButton";
import type { EnabledModules, KoperasiRole } from "@/lib/auth/modules";
import { validateLogoUrl } from "@/lib/format";

const DEFAULT_KOPERASI_LOGO = "/assets/logo/kdkmp.png";

export type WorkspaceShellKoperasi = {
  name: string;
  slug: string;
  address?: string;
  logoUrl: string | null;
  isActive: boolean;
  enabledModules: EnabledModules;
  aiScanCredits: number;
};

export type WorkspaceShellUser = {
  email: string;
  fullName: string;
};

export type WorkspaceShellProps = {
  koperasi: WorkspaceShellKoperasi;
  user: WorkspaceShellUser;
  effectiveRole: "SUPERADMIN" | KoperasiRole;
  isSuperadminView: boolean;
  navItems: readonly WorkspaceNavItem[];
  children: ReactNode;
};

function getRoleMeta(effectiveRole: "SUPERADMIN" | KoperasiRole): {
  label: string;
  badgeClass: string;
} {
  switch (effectiveRole) {
    case "SUPERADMIN":
      return {
        label: "Superadmin",
        badgeClass: "bg-amber-100 text-amber-800",
      };
    case "ADMIN":
      return {
        label: "Admin",
        badgeClass: "bg-brand-soft text-brand",
      };
    case "PEGAWAI":
      return {
        label: "Pegawai",
        badgeClass: "bg-slate-200 text-slate-700",
      };
  }
}

/**
 * 3-tier responsive tenant workspace shell with optional Superadmin preview
 * banner, desktop w-64 sidebar, slim mobile/tablet header, and floating pill nav.
 */
export function WorkspaceShell({
  koperasi,
  user,
  effectiveRole,
  isSuperadminView,
  navItems,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname() ?? "";
  const activeId = resolveActiveNavId(pathname, navItems);
  const [failedLogoSrc, setFailedLogoSrc] = useState<string | null>(null);

  const logoValidation = validateLogoUrl(koperasi.logoUrl);
  const normalizedLogoUrl =
    logoValidation.ok && logoValidation.value
      ? logoValidation.value
      : DEFAULT_KOPERASI_LOGO;
  const logoSrc =
    failedLogoSrc === normalizedLogoUrl
      ? DEFAULT_KOPERASI_LOGO
      : normalizedLogoUrl;

  const roleMeta = getRoleMeta(effectiveRole);
  const displayName = user.fullName.trim() || user.email;
  const showAiCredits = koperasi.enabledModules.ai_scan === true;
  const formattedCredits = koperasi.aiScanCredits.toLocaleString("id-ID");

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F8FAFC] text-slate-900">
      {isSuperadminView ? (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950 sm:px-6"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold sm:text-sm">
              <ShieldAlert
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-amber-700"
              />
              <span className="truncate">
                {koperasi.isActive
                  ? `Mode Superadmin — Sedang mengakses ${koperasi.name}`
                  : "KDKMP Nonaktif — Mode Arsip Superadmin"}
              </span>
            </div>
            <Link
              href="/superadmin"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Kembali ke Superadmin</span>
            </Link>
          </div>
        </div>
      ) : null}

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Mobile & Tablet Sticky Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 px-3 py-2.5 backdrop-blur-md sm:px-5 sm:py-3 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoSrc}
                  alt={`Logo ${koperasi.name}`}
                  width={28}
                  height={28}
                  onError={() => setFailedLogoSrc(normalizedLogoUrl)}
                  className="size-7 object-contain"
                />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold tracking-tight text-slate-900 sm:text-sm">
                  {koperasi.name}
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500">
                  {displayName} · {roleMeta.label}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {showAiCredits ? (
                <div
                  title="Sisa Kredit AI Scan"
                  className="hidden items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft px-2.5 py-1.5 text-xs font-bold text-brand sm:inline-flex"
                >
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{formattedCredits}</span>
                </div>
              ) : null}
              <SignOutButton
                variant="outline"
                className="px-3 text-xs sm:px-4 sm:text-sm"
              />
            </div>
          </div>
        </header>

        {/* Desktop Sidebar (w-64) */}
        <aside
          aria-label={`Sidebar ${koperasi.name}`}
          className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-slate-200/80 lg:bg-white lg:p-5"
        >
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-0.5">
            {/* Brand Header */}
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoSrc}
                  alt={`Logo ${koperasi.name}`}
                  width={32}
                  height={32}
                  onError={() => setFailedLogoSrc(normalizedLogoUrl)}
                  className="size-8 object-contain"
                />
              </span>
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-extrabold tracking-tight text-slate-900"
                  title={koperasi.name}
                >
                  {koperasi.name}
                </p>
                <p
                  className="truncate text-[11px] font-medium text-slate-500"
                  title={koperasi.address || `/${koperasi.slug}`}
                >
                  {koperasi.address?.trim() || `/${koperasi.slug}`}
                </p>
              </div>
            </div>

            {/* Primary Navigation */}
            <WorkspaceSidebarNav
              items={navItems}
              activeId={activeId}
              ariaLabel="Menu Workspace"
            />

            {/* Optional AI Scan Credit Pill */}
            {showAiCredits ? (
              <div className="rounded-xl border border-brand-border bg-brand-soft/60 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
                    <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Kredit AI Scan</span>
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-extrabold text-brand shadow-2xs">
                    {formattedCredits}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* User Profile & Sign Out Footer */}
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="rounded-2xl border border-slate-200/70 bg-slate-50/80 p-3.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Akun Aktif
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
              </div>
              <p
                className="mt-1.5 truncate text-xs font-bold text-slate-900"
                title={displayName}
              >
                {displayName}
              </p>
              {user.fullName.trim() ? (
                <p
                  className="truncate text-[11px] text-slate-500"
                  title={user.email}
                >
                  {user.email}
                </p>
              ) : null}
              <div className="mt-3">
                <SignOutButton variant="outline" className="w-full" />
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="min-w-0 flex-1 overflow-x-clip px-3 pt-4 pb-28 sm:px-6 sm:pt-6 lg:px-8 lg:pt-7 lg:pb-8">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>

      {/* Floating Bottom Navigation (Mobile 5-slot, Tablet 6-slot) */}
      <FloatingWorkspaceNav
        items={navItems}
        activeId={activeId}
        ariaLabel={`Navigasi Bawah ${koperasi.name}`}
      />
    </div>
  );
}

export default WorkspaceShell;
