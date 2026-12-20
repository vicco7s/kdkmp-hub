import { Suspense } from "react";
import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { aiCreditLedger, koperasis } from "@/db/schema";
import { CreditManagerPanel } from "@/features/superadmin/CreditManagerPanel";
import type {
  CreditKoperasiCardItem,
  CreditLedgerItem,
} from "@/features/superadmin/types";
import { requireSuperadminPage } from "@/lib/auth/guards";
import { isModuleEnabled, parseEnabledModules } from "@/lib/auth/modules";

export const metadata: Metadata = {
  title: "Kredit AI Scan — Panel Superadmin | KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-36 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-36 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-36 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
      <div className="h-56 animate-pulse rounded-2xl bg-white shadow-sm" />
      <div className="h-80 animate-pulse rounded-2xl bg-white shadow-sm" />
    </div>
  );
}

async function SuperadminCreditsContent() {
  await connection();
  await requireSuperadminPage();

  const [koperasiRows, ledgerRows] = await Promise.all([
    db
      .select({
        id: koperasis.id,
        name: koperasis.name,
        slug: koperasis.slug,
        isActive: koperasis.isActive,
        aiScanCredits: koperasis.aiScanCredits,
        enabledModules: koperasis.enabledModules,
        timezone: koperasis.timezone,
      })
      .from(koperasis)
      .orderBy(asc(koperasis.name)),
    db
      .select({
        id: aiCreditLedger.id,
        koperasiId: aiCreditLedger.koperasiId,
        koperasiName: koperasis.name,
        koperasiSlug: koperasis.slug,
        koperasiTimezone: koperasis.timezone,
        delta: aiCreditLedger.delta,
        balanceAfter: aiCreditLedger.balanceAfter,
        entryType: aiCreditLedger.entryType,
        note: aiCreditLedger.note,
        actorEmail: aiCreditLedger.actorEmail,
        createdAt: aiCreditLedger.createdAt,
      })
      .from(aiCreditLedger)
      .innerJoin(koperasis, eq(aiCreditLedger.koperasiId, koperasis.id))
      .orderBy(desc(aiCreditLedger.createdAt))
      .limit(200),
  ]);

  const koperasiCards: CreditKoperasiCardItem[] = koperasiRows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    isActive: row.isActive,
    aiScanCredits: row.aiScanCredits,
    aiScanModuleEnabled: isModuleEnabled(
      parseEnabledModules(row.enabledModules),
      "ai_scan",
    ),
    timezone: row.timezone,
  }));

  const ledger: CreditLedgerItem[] = ledgerRows.map((row) => ({
    id: row.id,
    koperasiId: row.koperasiId,
    koperasiName: row.koperasiName,
    koperasiSlug: row.koperasiSlug,
    koperasiTimezone: row.koperasiTimezone,
    delta: row.delta,
    balanceAfter: row.balanceAfter,
    entryType: row.entryType,
    note: row.note,
    actorEmail: row.actorEmail,
    createdAt: row.createdAt.toISOString(),
  }));

  return <CreditManagerPanel koperasis={koperasiCards} ledger={ledger} />;
}

export default function SuperadminCreditsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SuperadminCreditsContent />
    </Suspense>
  );
}
