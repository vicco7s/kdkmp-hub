import { Suspense } from "react";
import type { Metadata } from "next";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import {
  koperasiInvites,
  koperasiMemberships,
  userProfiles,
} from "@/db/schema";
import { TeamPanel } from "@/features/team/TeamPanel";
import type { TeamInviteItem, TeamMemberItem } from "@/features/team/types";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Tim & Pegawai — KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
      <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
      <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm" />
    </div>
  );
}

async function TeamPageContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const { ctx } = await requireKoperasiPageAccess({
    slug,
    requiredRole: "ADMIN",
  });

  const [memberRows, claimedInviteRows, pendingInviteRows] = await Promise.all([
    db
      .select({
        membershipId: koperasiMemberships.id,
        userId: userProfiles.userId,
        email: userProfiles.email,
        fullName: userProfiles.fullName,
        userIsActive: userProfiles.isActive,
        role: koperasiMemberships.role,
        status: koperasiMemberships.status,
        joinedAt: koperasiMemberships.createdAt,
        updatedAt: koperasiMemberships.updatedAt,
      })
      .from(koperasiMemberships)
      .innerJoin(
        userProfiles,
        eq(koperasiMemberships.userId, userProfiles.userId),
      )
      .where(eq(koperasiMemberships.koperasiId, ctx.koperasi.id))
      .orderBy(
        asc(koperasiMemberships.role),
        asc(koperasiMemberships.status),
        asc(userProfiles.fullName),
        asc(userProfiles.email),
      ),
    db
      .select({
        claimedByUserId: koperasiInvites.claimedByUserId,
        claimedAt: koperasiInvites.claimedAt,
      })
      .from(koperasiInvites)
      .where(
        and(
          eq(koperasiInvites.koperasiId, ctx.koperasi.id),
          eq(koperasiInvites.status, "CLAIMED"),
          isNotNull(koperasiInvites.claimedByUserId),
          isNotNull(koperasiInvites.claimedAt),
        ),
      )
      .orderBy(desc(koperasiInvites.claimedAt)),
    db
      .select({
        id: koperasiInvites.id,
        email: koperasiInvites.email,
        fullName: koperasiInvites.fullName,
        role: koperasiInvites.role,
        invitedByEmail: userProfiles.email,
        createdAt: koperasiInvites.createdAt,
      })
      .from(koperasiInvites)
      .leftJoin(
        userProfiles,
        eq(koperasiInvites.invitedByUserId, userProfiles.userId),
      )
      .where(
        and(
          eq(koperasiInvites.koperasiId, ctx.koperasi.id),
          eq(koperasiInvites.status, "PENDING"),
        ),
      )
      .orderBy(desc(koperasiInvites.createdAt)),
  ]);

  const latestClaimedAtByUser = new Map<string, Date>();
  for (const row of claimedInviteRows) {
    if (
      row.claimedByUserId &&
      row.claimedAt &&
      !latestClaimedAtByUser.has(row.claimedByUserId)
    ) {
      latestClaimedAtByUser.set(row.claimedByUserId, row.claimedAt);
    }
  }

  const members: TeamMemberItem[] = memberRows.map((row) => ({
    membershipId: row.membershipId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    userIsActive: row.userIsActive,
    role: row.role,
    status: row.status,
    joinedAt: row.joinedAt.toISOString(),
    claimedAt: latestClaimedAtByUser.get(row.userId)?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }));

  const pendingInvites: TeamInviteItem[] = pendingInviteRows.map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    invitedByEmail: row.invitedByEmail ?? "Admin",
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <TeamPanel
      koperasiSlug={ctx.koperasi.slug}
      koperasiName={ctx.koperasi.name}
      koperasiIsActive={ctx.koperasi.isActive}
      timezone={ctx.koperasi.timezone}
      members={members}
      pendingInvites={pendingInvites}
      currentUserId={ctx.user.userId}
    />
  );
}

export default function KoperasiTeamPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamPageContent params={params} />
    </Suspense>
  );
}
