import { and, asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import {
  koperasis,
  koperasiInvites,
  koperasiMemberships,
  userProfiles,
} from "@/db/schema";
import {
  type EnabledModules,
  type GlobalRole,
  type KoperasiRole,
  type KoperasiTimezone,
  type ModuleKey,
  parseEnabledModules,
} from "@/lib/auth/modules";
import { auth } from "@/lib/auth/server";
import {
  type AuthResolutionDecision,
  type AuthStateInput,
  evaluateAuthState,
  evaluateKoperasiGuard,
} from "@/lib/auth/state-machine";
import { type ActionResult, isValidUuid, normalizeEmail } from "@/lib/format";
import { resolveWorkspaceLandingPath } from "@/lib/navigation";

export type AuthenticatedUser = {
  userId: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
  isActive: boolean;
};

export type KoperasiContext = {
  id: string;
  name: string;
  slug: string;
  address: string;
  logoUrl: string | null;
  timezone: KoperasiTimezone;
  isActive: boolean;
  enabledModules: EnabledModules;
  aiScanCredits: number;
};

export type KoperasiAccessContext = {
  user: AuthenticatedUser;
  koperasi: KoperasiContext;
  effectiveRole: "SUPERADMIN" | KoperasiRole;
  isSuperadminView: boolean;
};

export type KoperasiPageAccessResult =
  | { status: "OK"; ctx: KoperasiAccessContext }
  | {
      status: "MODULE_DISABLED";
      ctx: KoperasiAccessContext;
      moduleKey: ModuleKey;
    };

const koperasiContextColumns = {
  id: koperasis.id,
  name: koperasis.name,
  slug: koperasis.slug,
  address: koperasis.address,
  logoUrl: koperasis.logoUrl,
  timezone: koperasis.timezone,
  isActive: koperasis.isActive,
  enabledModules: koperasis.enabledModules,
  aiScanCredits: koperasis.aiScanCredits,
};

function toKoperasiContext(row: {
  id: string;
  name: string;
  slug: string;
  address: string;
  logoUrl: string | null;
  timezone: KoperasiTimezone;
  isActive: boolean;
  enabledModules: unknown;
  aiScanCredits: number;
}): KoperasiContext {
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
  };
}

function suspendedMessage(
  reason: "USER_BANNED" | "KOPERASI_INACTIVE" | "MEMBERSHIP_DISABLED",
): string {
  switch (reason) {
    case "USER_BANNED":
      return "Akun Anda sedang dinonaktifkan — hubungi Superadmin.";
    case "KOPERASI_INACTIVE":
      return "KDKMP sedang dinonaktifkan — hubungi Superadmin.";
    case "MEMBERSHIP_DISABLED":
      return "Akses Anda ke KDKMP sedang dinonaktifkan — hubungi Admin KDKMP atau Superadmin.";
  }
}

async function getKoperasiBySlug(slug: string): Promise<KoperasiContext | null> {
  const [row] = await db
    .select(koperasiContextColumns)
    .from(koperasis)
    .where(eq(koperasis.slug, slug))
    .limit(1);
  return row ? toKoperasiContext(row) : null;
}

async function getKoperasiById(id: string): Promise<KoperasiContext | null> {
  const [row] = await db
    .select(koperasiContextColumns)
    .from(koperasis)
    .where(eq(koperasis.id, id))
    .limit(1);
  return row ? toKoperasiContext(row) : null;
}

async function claimPendingInviteAtomically(
  userId: string,
  inviteId: string,
  koperasiId: string,
): Promise<AuthResolutionDecision> {
  return db.transaction(async (tx) => {
    // Serialize concurrent first-login requests for the same user.
    const [lockedUser] = await tx
      .select({
        userId: userProfiles.userId,
        email: userProfiles.email,
        globalRole: userProfiles.globalRole,
        isActive: userProfiles.isActive,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .for("update");

    if (!lockedUser || !lockedUser.isActive) {
      return { kind: "SUSPENDED", reason: "USER_BANNED" };
    }

    if (lockedUser.globalRole === "SUPERADMIN") {
      return { kind: "SUPERADMIN" };
    }

    const existingMemberships = await tx
      .select({
        koperasiId: koperasiMemberships.koperasiId,
        role: koperasiMemberships.role,
        status: koperasiMemberships.status,
        koperasiSlug: koperasis.slug,
        koperasiIsActive: koperasis.isActive,
      })
      .from(koperasiMemberships)
      .innerJoin(koperasis, eq(koperasiMemberships.koperasiId, koperasis.id))
      .where(eq(koperasiMemberships.userId, lockedUser.userId));

    const active = existingMemberships.find((row) => row.status === "ACTIVE");
    if (active) {
      if (!active.koperasiIsActive) {
        return { kind: "SUSPENDED", reason: "KOPERASI_INACTIVE" };
      }
      return {
        kind: "ACTIVE_MEMBER",
        koperasiId: active.koperasiId,
        koperasiSlug: active.koperasiSlug,
        role: active.role,
      };
    }

    if (existingMemberships.some((row) => row.status === "DISABLED")) {
      return { kind: "SUSPENDED", reason: "MEMBERSHIP_DISABLED" };
    }

    const [targetKoperasi] = await tx
      .select({
        id: koperasis.id,
        slug: koperasis.slug,
        isActive: koperasis.isActive,
      })
      .from(koperasis)
      .where(eq(koperasis.id, koperasiId))
      .for("share");

    if (!targetKoperasi || !targetKoperasi.isActive) {
      return { kind: "PENDING" };
    }

    const [claimedInvite] = await tx
      .update(koperasiInvites)
      .set({
        status: "CLAIMED",
        claimedByUserId: lockedUser.userId,
        claimedAt: new Date(),
      })
      .where(
        and(
          eq(koperasiInvites.id, inviteId),
          eq(koperasiInvites.koperasiId, targetKoperasi.id),
          eq(koperasiInvites.email, lockedUser.email),
          eq(koperasiInvites.status, "PENDING"),
        ),
      )
      .returning({
        koperasiId: koperasiInvites.koperasiId,
        role: koperasiInvites.role,
        invitedByUserId: koperasiInvites.invitedByUserId,
      });

    if (!claimedInvite) {
      return { kind: "PENDING" };
    }

    await tx.insert(koperasiMemberships).values({
      koperasiId: claimedInvite.koperasiId,
      userId: lockedUser.userId,
      role: claimedInvite.role,
      status: "ACTIVE",
      assignedByUserId: claimedInvite.invitedByUserId,
    });

    return {
      kind: "ACTIVE_MEMBER",
      koperasiId: targetKoperasi.id,
      koperasiSlug: targetKoperasi.slug,
      role: claimedInvite.role,
    };
  });
}

/**
 * Resolves the current Neon Auth session against fresh Postgres profile,
 * membership, koperasi, and invite records, atomically claiming eligible invites.
 */
export async function getResolvedAuthState(): Promise<{
  user: AuthenticatedUser;
  decision: AuthResolutionDecision;
} | null> {
  const { data: sessionData, error } = await auth.getSession();
  if (error || !sessionData?.user) {
    return null;
  }

  const sessionUserId = sessionData.user.id;
  const sessionEmail = sessionData.user.email;
  if (!isValidUuid(sessionUserId) || typeof sessionEmail !== "string") {
    return null;
  }

  const normalizedEmail = normalizeEmail(sessionEmail);
  if (normalizedEmail.length === 0) {
    return null;
  }

  const sessionName =
    typeof sessionData.user.name === "string"
      ? sessionData.user.name.trim()
      : "";

  // Never overwrite globalRole or isActive during session-driven profile sync.
  const [profile] = await db
    .insert(userProfiles)
    .values({
      userId: sessionUserId,
      email: normalizedEmail,
      fullName: sessionName,
    })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: {
        email: normalizedEmail,
        ...(sessionName.length > 0 ? { fullName: sessionName } : {}),
        updatedAt: new Date(),
      },
    })
    .returning({
      userId: userProfiles.userId,
      email: userProfiles.email,
      fullName: userProfiles.fullName,
      globalRole: userProfiles.globalRole,
      isActive: userProfiles.isActive,
    });

  if (!profile) {
    return null;
  }

  const user: AuthenticatedUser = {
    userId: profile.userId,
    email: profile.email,
    fullName: profile.fullName,
    globalRole: profile.globalRole,
    isActive: profile.isActive,
  };

  if (!user.isActive || user.globalRole === "SUPERADMIN") {
    return {
      user,
      decision: evaluateAuthState({ authenticated: true, user }),
    };
  }

  const [activeMembership] = await db
    .select({
      koperasiId: koperasis.id,
      koperasiSlug: koperasis.slug,
      koperasiIsActive: koperasis.isActive,
      role: koperasiMemberships.role,
    })
    .from(koperasiMemberships)
    .innerJoin(koperasis, eq(koperasiMemberships.koperasiId, koperasis.id))
    .where(
      and(
        eq(koperasiMemberships.userId, user.userId),
        eq(koperasiMemberships.status, "ACTIVE"),
      ),
    )
    .limit(1);

  let hasDisabledMembership = false;
  let pendingInvite: AuthStateInput["pendingInvite"] = null;

  if (!activeMembership) {
    const disabledRows = await db
      .select({ id: koperasiMemberships.id })
      .from(koperasiMemberships)
      .where(
        and(
          eq(koperasiMemberships.userId, user.userId),
          eq(koperasiMemberships.status, "DISABLED"),
        ),
      )
      .limit(1);
    hasDisabledMembership = disabledRows.length > 0;

    if (!hasDisabledMembership) {
      const [inviteRow] = await db
        .select({
          inviteId: koperasiInvites.id,
          koperasiId: koperasis.id,
          koperasiSlug: koperasis.slug,
          koperasiIsActive: koperasis.isActive,
          role: koperasiInvites.role,
        })
        .from(koperasiInvites)
        .innerJoin(koperasis, eq(koperasiInvites.koperasiId, koperasis.id))
        .where(
          and(
            eq(koperasiInvites.email, user.email),
            eq(koperasiInvites.status, "PENDING"),
          ),
        )
        .orderBy(asc(koperasiInvites.createdAt))
        .limit(1);
      pendingInvite = inviteRow ?? null;
    }
  }

  const decision = evaluateAuthState({
    authenticated: true,
    user,
    activeMembership: activeMembership ?? null,
    hasDisabledMembership,
    pendingInvite,
  });

  if (decision.kind === "CLAIM_INVITE") {
    const claimedDecision = await claimPendingInviteAtomically(
      user.userId,
      decision.inviteId,
      decision.koperasiId,
    );
    return { user, decision: claimedDecision };
  }

  return { user, decision };
}

/**
 * Page guard for `/superadmin/*`. Redirects non-SUPERADMIN or signed-out users.
 */
export async function requireSuperadminPage(): Promise<AuthenticatedUser> {
  const resolved = await getResolvedAuthState();
  if (!resolved) {
    redirect("/auth/sign-in");
  }

  if (resolved.decision.kind === "SUSPENDED") {
    redirect("/suspended");
  }

  if (resolved.decision.kind === "ACTIVE_MEMBER") {
    const ownKoperasi = await getKoperasiById(resolved.decision.koperasiId);
    if (!ownKoperasi || !ownKoperasi.isActive) {
      redirect("/suspended");
    }
    redirect(
      resolveWorkspaceLandingPath(
        ownKoperasi.slug,
        ownKoperasi.enabledModules,
      ),
    );
  }

  if (resolved.decision.kind !== "SUPERADMIN") {
    redirect("/pending");
  }

  return resolved.user;
}

/**
 * Server Action guard for Superadmin mutations.
 */
export async function requireSuperadminAction(): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: ActionResult<null> }
> {
  const resolved = await getResolvedAuthState();
  if (!resolved) {
    return {
      ok: false,
      response: {
        success: false,
        message: "Sesi Anda telah berakhir. Silakan masuk kembali.",
        data: null,
      },
    };
  }

  if (resolved.decision.kind === "SUSPENDED") {
    return {
      ok: false,
      response: {
        success: false,
        message: suspendedMessage(resolved.decision.reason),
        data: null,
      },
    };
  }

  if (resolved.decision.kind !== "SUPERADMIN") {
    return {
      ok: false,
      response: {
        success: false,
        message: "Akses ditolak. Hanya Superadmin yang diizinkan.",
        data: null,
      },
    };
  }

  return { ok: true, user: resolved.user };
}

/**
 * Page guard for `/k/[slug]/*`. Calls `redirect()` or `notFound()` for auth/tenant/role
 * failures and returns `MODULE_DISABLED` when only the module switch is off.
 */
export async function requireKoperasiPageAccess(opts: {
  slug: string;
  requiredRole?: KoperasiRole;
  requiredModule?: ModuleKey;
}): Promise<KoperasiPageAccessResult> {
  const resolved = await getResolvedAuthState();
  if (!resolved) {
    redirect("/auth/sign-in");
  }

  if (resolved.decision.kind === "SUSPENDED") {
    redirect("/suspended");
  }

  if (resolved.decision.kind === "PENDING") {
    redirect("/pending");
  }

  const requiredModule = opts.requiredModule;

  if (resolved.decision.kind === "SUPERADMIN") {
    const targetKoperasi = await getKoperasiBySlug(opts.slug);
    const guard = evaluateKoperasiGuard({
      userGlobalRole: "SUPERADMIN",
      requestedSlug: opts.slug,
      targetKoperasi,
      requiredRole: opts.requiredRole,
      requiredModule,
    });

    if (!guard.ok && guard.code === "NOT_FOUND") {
      notFound();
    }

    if (!targetKoperasi) {
      notFound();
    }

    const ctx: KoperasiAccessContext = {
      user: resolved.user,
      koperasi: targetKoperasi,
      effectiveRole: "SUPERADMIN",
      isSuperadminView: true,
    };

    if (!guard.ok && guard.code === "MODULE_DISABLED" && requiredModule) {
      return { status: "MODULE_DISABLED", ctx, moduleKey: requiredModule };
    }

    return { status: "OK", ctx };
  }

  if (resolved.decision.kind !== "ACTIVE_MEMBER") {
    redirect("/pending");
  }

  const ownKoperasi = await getKoperasiById(resolved.decision.koperasiId);
  if (!ownKoperasi || !ownKoperasi.isActive) {
    redirect("/suspended");
  }

  const ownLanding = resolveWorkspaceLandingPath(
    ownKoperasi.slug,
    ownKoperasi.enabledModules,
  );

  // Avoid querying other tenants' rows for non-SUPERADMIN requests.
  const targetKoperasi =
    opts.slug === ownKoperasi.slug ? ownKoperasi : null;

  const guard = evaluateKoperasiGuard({
    userGlobalRole: "USER",
    requestedSlug: opts.slug,
    targetKoperasi,
    activeMembership: {
      koperasiId: ownKoperasi.id,
      koperasiSlug: ownKoperasi.slug,
      koperasiIsActive: ownKoperasi.isActive,
      koperasiEnabledModules: ownKoperasi.enabledModules,
      role: resolved.decision.role,
    },
    requiredRole: opts.requiredRole,
    requiredModule,
  });

  if (!guard.ok) {
    if (guard.code === "KOPERASI_INACTIVE") {
      redirect("/suspended");
    }
    if (guard.code === "FORBIDDEN_TENANT" || guard.code === "FORBIDDEN_ROLE") {
      redirect(guard.redirectTo ?? ownLanding);
    }
    if (guard.code === "MODULE_DISABLED" && requiredModule) {
      return {
        status: "MODULE_DISABLED",
        ctx: {
          user: resolved.user,
          koperasi: ownKoperasi,
          effectiveRole: resolved.decision.role,
          isSuperadminView: false,
        },
        moduleKey: requiredModule,
      };
    }
    notFound();
  }

  return {
    status: "OK",
    ctx: {
      user: resolved.user,
      koperasi: ownKoperasi,
      effectiveRole: guard.effectiveRole,
      isSuperadminView: false,
    },
  };
}

/**
 * Server Action guard for tenant mutations. Non-SUPERADMIN callers always resolve
 * `koperasi_id` from their active membership; any mismatched `requestedSlug` is rejected.
 */
export async function requireKoperasiActionAccess(opts: {
  requestedSlug?: string | null;
  requiredRole?: KoperasiRole;
  requiredModule?: ModuleKey;
}): Promise<
  | { ok: true; ctx: KoperasiAccessContext }
  | { ok: false; response: ActionResult<null> }
> {
  const resolved = await getResolvedAuthState();
  if (!resolved) {
    return {
      ok: false,
      response: {
        success: false,
        message: "Sesi Anda telah berakhir. Silakan masuk kembali.",
        data: null,
      },
    };
  }

  if (resolved.decision.kind === "SUSPENDED") {
    return {
      ok: false,
      response: {
        success: false,
        message: suspendedMessage(resolved.decision.reason),
        data: null,
      },
    };
  }

  if (resolved.decision.kind === "PENDING") {
    return {
      ok: false,
      response: {
        success: false,
        message: "Akun Anda masih menunggu aktivasi oleh Superadmin.",
        data: null,
      },
    };
  }

  const normalizedRequestedSlug = opts.requestedSlug?.trim() || null;

  if (resolved.decision.kind === "SUPERADMIN") {
    if (!normalizedRequestedSlug) {
      return {
        ok: false,
        response: {
          success: false,
          message: "KDKMP tujuan tidak ditentukan.",
          data: null,
        },
      };
    }

    const targetKoperasi = await getKoperasiBySlug(normalizedRequestedSlug);
    const guard = evaluateKoperasiGuard({
      userGlobalRole: "SUPERADMIN",
      requestedSlug: normalizedRequestedSlug,
      targetKoperasi,
      requiredRole: opts.requiredRole,
      requiredModule: opts.requiredModule,
    });

    if (!guard.ok || !targetKoperasi) {
      return {
        ok: false,
        response: {
          success: false,
          message: guard.ok ? "KDKMP tidak ditemukan." : guard.message,
          data: null,
        },
      };
    }

    return {
      ok: true,
      ctx: {
        user: resolved.user,
        koperasi: targetKoperasi,
        effectiveRole: "SUPERADMIN",
        isSuperadminView: true,
      },
    };
  }

  if (resolved.decision.kind !== "ACTIVE_MEMBER") {
    return {
      ok: false,
      response: {
        success: false,
        message: "Akses ditolak.",
        data: null,
      },
    };
  }

  const ownKoperasi = await getKoperasiById(resolved.decision.koperasiId);
  if (!ownKoperasi || !ownKoperasi.isActive) {
    return {
      ok: false,
      response: {
        success: false,
        message: "KDKMP sedang dinonaktifkan — hubungi Superadmin.",
        data: null,
      },
    };
  }

  const effectiveSlug = normalizedRequestedSlug ?? ownKoperasi.slug;
  const targetKoperasi =
    effectiveSlug === ownKoperasi.slug ? ownKoperasi : null;

  const guard = evaluateKoperasiGuard({
    userGlobalRole: "USER",
    requestedSlug: effectiveSlug,
    targetKoperasi,
    activeMembership: {
      koperasiId: ownKoperasi.id,
      koperasiSlug: ownKoperasi.slug,
      koperasiIsActive: ownKoperasi.isActive,
      koperasiEnabledModules: ownKoperasi.enabledModules,
      role: resolved.decision.role,
    },
    requiredRole: opts.requiredRole,
    requiredModule: opts.requiredModule,
  });

  if (!guard.ok) {
    return {
      ok: false,
      response: {
        success: false,
        message: guard.message,
        data: null,
      },
    };
  }

  return {
    ok: true,
    ctx: {
      user: resolved.user,
      koperasi: ownKoperasi,
      effectiveRole: guard.effectiveRole,
      isSuperadminView: false,
    },
  };
}
