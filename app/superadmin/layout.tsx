import { Suspense, type ReactNode } from "react";
import { and, eq, notExists, sql } from "drizzle-orm";
import { connection } from "next/server";
import { SuperadminShell } from "@/components/SuperadminShell";
import { db } from "@/db";
import { koperasiMemberships, userProfiles } from "@/db/schema";
import { requireSuperadminPage } from "@/lib/auth/guards";

function SuperadminLayoutSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-screen w-full flex-col bg-[#F8FAFC] lg:flex-row"
    >
      <div className="h-16 border-b border-slate-200 bg-white lg:hidden" />
      <aside className="hidden lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:p-5">
        <div className="h-10 w-40 animate-pulse rounded-xl bg-slate-200" />
        <div className="mt-8 space-y-3">
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-9 w-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
            <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
            <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
            <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
          </div>
          <div className="h-64 animate-pulse rounded-2xl bg-white shadow-sm" />
        </div>
      </main>
      <span className="sr-only">Memuat panel Superadmin...</span>
    </div>
  );
}

async function SuperadminLayoutGate({ children }: { children: ReactNode }) {
  await connection();
  const user = await requireSuperadminPage();

  const [pendingRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.globalRole, "USER"),
        notExists(
          db
            .select({ one: sql`1` })
            .from(koperasiMemberships)
            .where(eq(koperasiMemberships.userId, userProfiles.userId)),
        ),
      ),
    );

  return (
    <SuperadminShell
      user={{ email: user.email, fullName: user.fullName }}
      pendingCount={pendingRow?.count ?? 0}
    >
      {children}
    </SuperadminShell>
  );
}

export default function SuperadminLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<SuperadminLayoutSkeleton />}>
      <SuperadminLayoutGate>{children}</SuperadminLayoutGate>
    </Suspense>
  );
}
