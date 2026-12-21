import type { ReactNode } from "react";

type PortalShellProps = {
  children: ReactNode;
};

export function PortalShell({ children }: PortalShellProps) {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center bg-canvas px-4 py-10 text-ink sm:px-6">
      <div className="w-full max-w-md">{children}</div>
      <footer className="mt-8 text-center text-xs text-ink-subtle">
        KDKMP Hub &middot; Platform Operasional Multi-KDKMP
      </footer>
    </main>
  );
}

export function PortalLoadingCard() {
  return (
    <div
      className="w-full rounded-3xl border border-line bg-white p-6 shadow-card-lg sm:p-8"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="flex flex-col items-center">
        <div className="h-14 w-14 animate-pulse rounded-2xl bg-field" />
        <div className="mt-4 h-6 w-40 animate-pulse rounded-lg bg-line" />
        <div className="mt-2 h-4 w-56 animate-pulse rounded-md bg-field" />
      </div>
      <div className="mt-6 space-y-4">
        <div className="h-12 w-full animate-pulse rounded-2xl bg-field" />
        <div className="h-12 w-full animate-pulse rounded-2xl bg-field" />
        <div className="h-12 w-full animate-pulse rounded-full bg-line" />
      </div>
      <span className="sr-only">Memuat halaman...</span>
    </div>
  );
}
