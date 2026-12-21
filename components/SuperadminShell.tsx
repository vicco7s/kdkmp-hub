"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { KeyRound, X } from "lucide-react";
import {
  FloatingWorkspaceNav,
  WorkspaceSidebarNav,
  resolveActiveNavId,
  type WorkspaceNavItem,
} from "@/components/FloatingWorkspaceNav";
import { ChangePasswordCard } from "@/features/auth/ChangePasswordCard";
import { SignOutButton } from "@/features/auth/SignOutButton";

const KDKMP_LOGO_PATH = "/assets/logo/kdkmp.png";

export type SuperadminShellUser = {
  email: string;
  fullName: string;
};

export type SuperadminShellProps = {
  user: SuperadminShellUser;
  pendingCount?: number;
  children: ReactNode;
};

/**
 * 3-tier responsive Superadmin dashboard shell for Koperasi, Pengguna, and Kredit AI
 * with a Ganti Password modal and floating mobile/tablet capsule navigation.
 */
export function SuperadminShell({
  user,
  pendingCount = 0,
  children,
}: SuperadminShellProps) {
  const pathname = usePathname() ?? "";
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

  const navItems: WorkspaceNavItem[] = [
    {
      id: "koperasi",
      href: "/superadmin",
      label: "Koperasi",
      shortLabel: "Koperasi",
      subtitle: "Daftar & modul KDKMP",
      iconName: "building",
      exact: true,
    },
    {
      id: "pengguna",
      href: "/superadmin/pengguna",
      label: "Pengguna",
      shortLabel: "Pengguna",
      subtitle: "Persetujuan & akses akun",
      iconName: "users",
      badgeCount: pendingCount > 0 ? pendingCount : undefined,
    },
    {
      id: "kredit-ai",
      href: "/superadmin/kredit-ai",
      label: "Kredit AI",
      shortLabel: "Kredit AI",
      subtitle: "Saldo & riwayat AI Scan",
      iconName: "sparkles",
    },
  ];

  const activeId = resolveActiveNavId(pathname, navItems);
  const displayName = user.fullName.trim() || user.email;

  useEffect(() => {
    if (!isPasswordModalOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsPasswordModalOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPasswordModalOpen]);

  return (
    <div className="flex min-h-screen w-full flex-col bg-canvas text-ink lg:flex-row">
      {/* Mobile & Tablet Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur-md sm:px-6 lg:hidden">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KDKMP_LOGO_PATH}
              alt="Logo KDKMP Hub"
              width={40}
              height={40}
              className="size-10 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-ink">
                KDKMP Hub
              </p>
              <p className="truncate text-[11px] font-medium text-ink-muted">
                {displayName} · Superadmin
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPasswordModalOpen(true)}
              aria-label="Ganti Password"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:px-4 sm:text-sm"
            >
              <KeyRound aria-hidden="true" className="h-4 w-4 text-brand" />
              <span className="hidden sm:inline">Ganti Password</span>
            </button>
            <SignOutButton
              variant="outline"
              className="h-11 rounded-full border-line bg-white px-3.5 text-xs hover:bg-field sm:px-4 sm:text-sm"
            />
          </div>
        </div>
      </header>

      {/* Desktop Sidebar (w-64) */}
      <aside
        aria-label="Sidebar Superadmin"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-line lg:bg-white lg:p-5"
      >
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-0.5">
          {/* Brand Header */}
          <div className="flex items-center gap-3 border-b border-line-soft pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KDKMP_LOGO_PATH}
              alt="Logo KDKMP Hub"
              width={44}
              height={44}
              className="size-11 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-ink">
                KDKMP Hub
              </p>
              <p className="truncate text-[11px] font-medium text-ink-subtle">
                Panel Superadmin
              </p>
            </div>
          </div>

          {/* Primary Navigation */}
          <WorkspaceSidebarNav
            items={navItems}
            activeId={activeId}
            ariaLabel="Menu Superadmin"
          />
        </div>

        {/* Superadmin Profile, Change Password & Sign Out Footer */}
        <div className="mt-4 border-t border-line-soft pt-4">
          <div className="rounded-2xl bg-canvas p-3.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                Akun Aktif
              </span>
              <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold text-brand">
                Superadmin
              </span>
            </div>
            <p
              className="mt-1.5 truncate text-xs font-bold text-ink"
              title={displayName}
            >
              {displayName}
            </p>
            {user.fullName.trim() ? (
              <p
                className="truncate text-[11px] text-ink-subtle"
                title={user.email}
              >
                {user.email}
              </p>
            ) : null}
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(true)}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-xs font-semibold text-ink transition-colors hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <KeyRound aria-hidden="true" className="h-4 w-4 text-brand" />
                <span>Ganti Password</span>
              </button>
              <SignOutButton
                variant="outline"
                className="h-11 w-full rounded-full border-line-strong bg-white text-xs hover:bg-field"
              />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Superadmin Content */}
      <main className="min-w-0 flex-1 overflow-x-clip px-3 pt-4 pb-28 sm:px-6 sm:pt-6 lg:px-8 lg:pt-7 lg:pb-8">
        <div className="mx-auto w-full max-w-[1440px]">{children}</div>
      </main>

      {/* Floating Bottom Navigation (Mobile 5-slot, Tablet 6-slot) */}
      <FloatingWorkspaceNav
        items={navItems}
        activeId={activeId}
        ariaLabel="Navigasi Bawah Superadmin"
      />

      {/* Ganti Password Modal */}
      {isPasswordModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => setIsPasswordModalOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="superadmin-password-modal-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 sm:px-6">
              <span
                id="superadmin-password-modal-title"
                className="text-xs font-extrabold uppercase tracking-wider text-slate-500"
              >
                Keamanan Akun
              </span>
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                aria-label="Tutup dialog ganti password"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <ChangePasswordCard
              title="Ganti Password"
              description="Perbarui password akun Superadmin Anda kapan saja. Mengganti password akan mengeluarkan sesi login di perangkat lain."
              className="rounded-t-none border-0 shadow-none"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SuperadminShell;
