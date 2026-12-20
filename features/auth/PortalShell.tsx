import type { ReactNode } from "react";

type PortalShellProps = {
  children: ReactNode;
};

export function PortalShell({ children }: PortalShellProps) {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center bg-[#F8FAFC] px-4 py-10 text-slate-900 sm:px-6">
      <div className="w-full max-w-md">{children}</div>
      <footer className="mt-8 text-center text-xs text-slate-500">
        KDKMP Hub &middot; Platform Operasional Multi-KDKMP
      </footer>
    </main>
  );
}

export function PortalLoadingCard() {
  return (
    <div
      className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="flex flex-col items-center">
        <div className="h-14 w-14 animate-pulse rounded-2xl bg-slate-200" />
        <div className="mt-4 h-6 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-2 h-4 w-56 animate-pulse rounded-md bg-slate-100" />
      </div>
      <div className="mt-6 space-y-4">
        <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
        <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
        <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
      </div>
      <span className="sr-only">Memuat halaman...</span>
    </div>
  );
}
