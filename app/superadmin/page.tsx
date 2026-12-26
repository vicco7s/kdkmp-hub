import { Suspense } from "react";
import type { Metadata } from "next";
import { and, asc, eq, isNull, notExists, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import {
  koperasis,
  koperasiMemberships,
  stbDocuments,
  userProfiles,
} from "@/db/schema";
import { KoperasiManagerPanel } from "@/features/superadmin/KoperasiManagerPanel";
import type { KoperasiSummaryItem } from "@/features/superadmin/types";
import { requireSuperadminPage } from "@/lib/auth/guards";
import { parseEnabledModules } from "@/lib/auth/modules";
import { getActiveAppTheme } from "@/lib/theme-server";

export const metadata: Metadata = {
  title: "Kelola Koperasi — Panel Superadmin | KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
    </div>
  );
}

async function SuperadminKoperasiContent() {
  await connection();
  await requireSuperadminPage();

  const [koperasiRows, memberCounts, stbCounts, pendingRows, activeTheme] =
    await Promise.all([
      db.select().from(koperasis).orderBy(asc(koperasis.name)),
      db
        .select({
          koperasiId: koperasiMemberships.koperasiId,
          totalCount: sql<number>`count(*)::int`,
          activeCount: sql<number>`count(*) filter (where ${koperasiMemberships.status} = 'ACTIVE')::int`,
        })
        .from(koperasiMemberships)
        .groupBy(koperasiMemberships.koperasiId),
      db
        .select({
          koperasiId: stbDocuments.koperasiId,
          stbCount: sql<number>`count(*)::int`,
        })
        .from(stbDocuments)
        .where(isNull(stbDocuments.voidedAt))
        .groupBy(stbDocuments.koperasiId),
      db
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
        ),
      getActiveAppTheme(),
    ]);

  const memberCountMap = new Map(
    memberCounts.map((row) => [
      row.koperasiId,
      { total: row.totalCount, active: row.activeCount },
    ]),
  );
  const stbCountMap = new Map(
    stbCounts.map((row) => [row.koperasiId, row.stbCount]),
  );

  const items: KoperasiSummaryItem[] = koperasiRows.map((row) => {
    const members = memberCountMap.get(row.id) ?? { total: 0, active: 0 };
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      address: row.address,
      logoUrl: row.logoUrl,
      timezone: row.timezone,
      isActive: row.isActive,
      enabledModules: parseEnabledModules(row.enabledModules),
      aiScanCredits: row.aiScanCredits,
      memberCount: members.total,
      activeMemberCount: members.active,
      stbCount: stbCountMap.get(row.id) ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  const totalActiveMembers = memberCounts.reduce(
    (acc, row) => acc + row.activeCount,
    0,
  );

  return (
    <KoperasiManagerPanel
      koperasis={items}
      totalActiveMembers={totalActiveMembers}
      pendingUsersCount={pendingRows[0]?.count ?? 0}
      currentTheme={activeTheme}
    />
  );
}

export default function SuperadminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SuperadminKoperasiContent />
    </Suspense>
  );
}
