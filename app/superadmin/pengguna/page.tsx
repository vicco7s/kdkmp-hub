import { Suspense } from "react";
import type { Metadata } from "next";
import { and, asc, desc, eq, notExists, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import {
  koperasis,
  koperasiInvites,
  koperasiMemberships,
  userProfiles,
} from "@/db/schema";
import { getActiveSignupRegistrationCode } from "@/features/auth/signup-settings";
import { UserManagerPanel } from "@/features/superadmin/UserManagerPanel";
import type {
  KoperasiOption,
  ManagedUserItem,
  PendingUserItem,
} from "@/features/superadmin/types";
import { requireSuperadminPage } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Pengguna & Persetujuan — Panel Superadmin | KDKMP Hub",
};

function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-52 animate-pulse rounded-2xl bg-white shadow-sm" />
      <div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm" />
    </div>
  );
}

async function SuperadminUsersContent() {
  await connection();
  await requireSuperadminPage();

  const [
    koperasiRows,
    pendingRows,
    pendingInviteRows,
    membershipRows,
    signupCodeConfig,
  ] = await Promise.all([
    db
      .select({
        id: koperasis.id,
        name: koperasis.name,
        slug: koperasis.slug,
        isActive: koperasis.isActive,
      })
      .from(koperasis)
      .orderBy(asc(koperasis.name)),
    // Pending queue strictly includes only global_role='USER' with NO memberships (ACTIVE or DISABLED).
    db
      .select({
        userId: userProfiles.userId,
        email: userProfiles.email,
        fullName: userProfiles.fullName,
        requestedKoperasiName: userProfiles.requestedKoperasiName,
        isActive: userProfiles.isActive,
        createdAt: userProfiles.createdAt,
      })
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
      )
      .orderBy(desc(userProfiles.createdAt)),
    db
      .select({
        email: koperasiInvites.email,
        role: koperasiInvites.role,
        koperasiName: koperasis.name,
      })
      .from(koperasiInvites)
      .innerJoin(koperasis, eq(koperasiInvites.koperasiId, koperasis.id))
      .where(eq(koperasiInvites.status, "PENDING")),
    db
      .select({
        membershipId: koperasiMemberships.id,
        userId: userProfiles.userId,
        email: userProfiles.email,
        fullName: userProfiles.fullName,
        userIsActive: userProfiles.isActive,
        koperasiId: koperasis.id,
        koperasiName: koperasis.name,
        koperasiSlug: koperasis.slug,
        koperasiIsActive: koperasis.isActive,
        role: koperasiMemberships.role,
        status: koperasiMemberships.status,
        updatedAt: koperasiMemberships.updatedAt,
      })
      .from(koperasiMemberships)
      .innerJoin(
        userProfiles,
        eq(koperasiMemberships.userId, userProfiles.userId),
      )
      .innerJoin(koperasis, eq(koperasiMemberships.koperasiId, koperasis.id))
      .where(eq(userProfiles.globalRole, "USER"))
      .orderBy(
        asc(koperasis.name),
        asc(koperasiMemberships.status),
        asc(userProfiles.fullName),
        asc(userProfiles.email),
      ),
    getActiveSignupRegistrationCode(),
  ]);

  const inviteByEmail = new Map(
    pendingInviteRows.map((row) => [row.email, row]),
  );

  const pendingUsers: PendingUserItem[] = pendingRows.map((row) => {
    const invite = inviteByEmail.get(row.email);
    return {
      userId: row.userId,
      email: row.email,
      fullName: row.fullName,
      requestedKoperasiName: row.requestedKoperasiName,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      pendingInviteKoperasiName: invite?.koperasiName ?? null,
      pendingInviteRole: invite?.role ?? null,
    };
  });

  const memberships: ManagedUserItem[] = membershipRows.map((row) => ({
    membershipId: row.membershipId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    userIsActive: row.userIsActive,
    koperasiId: row.koperasiId,
    koperasiName: row.koperasiName,
    koperasiSlug: row.koperasiSlug,
    koperasiIsActive: row.koperasiIsActive,
    role: row.role,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
  }));

  const koperasiOptions: KoperasiOption[] = koperasiRows;

  return (
    <UserManagerPanel
      pendingUsers={pendingUsers}
      memberships={memberships}
      koperasis={koperasiOptions}
      signupCodeConfig={signupCodeConfig}
    />
  );
}

export default function SuperadminUsersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SuperadminUsersContent />
    </Suspense>
  );
}
