import type {
  EnabledModules,
  GlobalRole,
  KoperasiRole,
  ModuleKey,
} from "./modules.ts";
import { MODULE_META, isModuleEnabled } from "./modules.ts";
import { resolveWorkspaceLandingPath } from "../navigation.ts";

export type AuthResolutionDecision =
  | { kind: "UNAUTHENTICATED"; redirectTo: "/auth/sign-in" }
  | {
      kind: "SUSPENDED";
      reason: "USER_BANNED" | "KOPERASI_INACTIVE" | "MEMBERSHIP_DISABLED";
    }
  | { kind: "SUPERADMIN" }
  | {
      kind: "ACTIVE_MEMBER";
      koperasiSlug: string;
      koperasiId: string;
      role: KoperasiRole;
    }
  | {
      kind: "CLAIM_INVITE";
      inviteId: string;
      koperasiId: string;
      koperasiSlug: string;
      role: KoperasiRole;
    }
  | { kind: "PENDING" };

export type AuthStateInput = {
  authenticated: boolean;
  user?: {
    globalRole: GlobalRole;
    isActive: boolean;
  } | null;
  activeMembership?: {
    koperasiId: string;
    koperasiSlug: string;
    koperasiIsActive: boolean;
    role: KoperasiRole;
  } | null;
  hasDisabledMembership?: boolean;
  pendingInvite?: {
    inviteId: string;
    koperasiId: string;
    koperasiSlug: string;
    koperasiIsActive: boolean;
    role: KoperasiRole;
  } | null;
};

export type KoperasiGuardDecision =
  | {
      ok: true;
      effectiveRole: "SUPERADMIN" | KoperasiRole;
      isSuperadminView: boolean;
    }
  | {
      ok: false;
      code:
        | "FORBIDDEN_TENANT"
        | "KOPERASI_INACTIVE"
        | "FORBIDDEN_ROLE"
        | "MODULE_DISABLED"
        | "NOT_FOUND";
      redirectTo?: string;
      message: string;
    };

export type KoperasiGuardInput = {
  userGlobalRole: GlobalRole;
  requestedSlug: string;
  targetKoperasi: {
    id: string;
    slug: string;
    isActive: boolean;
    enabledModules: EnabledModules;
  } | null;
  activeMembership?: {
    koperasiId: string;
    koperasiSlug: string;
    koperasiIsActive: boolean;
    koperasiEnabledModules: EnabledModules;
    role: KoperasiRole;
  } | null;
  requiredRole?: KoperasiRole;
  requiredModule?: ModuleKey;
};

/**
 * Pure deterministic state machine matching Spec §6.3 for post-session routing
 * and invite auto-claim eligibility.
 */
export function evaluateAuthState(
  input: AuthStateInput,
): AuthResolutionDecision {
  if (!input.authenticated || !input.user) {
    return { kind: "UNAUTHENTICATED", redirectTo: "/auth/sign-in" };
  }

  if (!input.user.isActive) {
    return { kind: "SUSPENDED", reason: "USER_BANNED" };
  }

  if (input.user.globalRole === "SUPERADMIN") {
    return { kind: "SUPERADMIN" };
  }

  if (input.activeMembership) {
    if (!input.activeMembership.koperasiIsActive) {
      return { kind: "SUSPENDED", reason: "KOPERASI_INACTIVE" };
    }
    return {
      kind: "ACTIVE_MEMBER",
      koperasiSlug: input.activeMembership.koperasiSlug,
      koperasiId: input.activeMembership.koperasiId,
      role: input.activeMembership.role,
    };
  }

  // Disabled members must never auto-claim pending invites from another KDKMP.
  if (input.hasDisabledMembership) {
    return { kind: "SUSPENDED", reason: "MEMBERSHIP_DISABLED" };
  }

  if (input.pendingInvite && input.pendingInvite.koperasiIsActive) {
    return {
      kind: "CLAIM_INVITE",
      inviteId: input.pendingInvite.inviteId,
      koperasiId: input.pendingInvite.koperasiId,
      koperasiSlug: input.pendingInvite.koperasiSlug,
      role: input.pendingInvite.role,
    };
  }

  return { kind: "PENDING" };
}

/**
 * Pure authorization evaluator for `/k/[slug]` pages and tenant Server Actions.
 * Module switches remain enforced even for SUPERADMIN in mentoring/archive view.
 */
export function evaluateKoperasiGuard(
  input: KoperasiGuardInput,
): KoperasiGuardDecision {
  if (input.userGlobalRole === "SUPERADMIN") {
    if (!input.targetKoperasi) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: "KDKMP tidak ditemukan.",
      };
    }

    if (
      input.requiredModule &&
      !isModuleEnabled(input.targetKoperasi.enabledModules, input.requiredModule)
    ) {
      return {
        ok: false,
        code: "MODULE_DISABLED",
        message: `Modul ${MODULE_META[input.requiredModule].label} sedang dinonaktifkan untuk KDKMP ini.`,
      };
    }

    return {
      ok: true,
      effectiveRole: "SUPERADMIN",
      isSuperadminView: true,
    };
  }

  if (!input.activeMembership) {
    return {
      ok: false,
      code: "FORBIDDEN_TENANT",
      redirectTo: "/pending",
      message: "Akses ditolak.",
    };
  }

  if (!input.activeMembership.koperasiIsActive) {
    return {
      ok: false,
      code: "KOPERASI_INACTIVE",
      redirectTo: "/suspended",
      message: "KDKMP sedang dinonaktifkan — hubungi Superadmin.",
    };
  }

  const ownLanding = resolveWorkspaceLandingPath(
    input.activeMembership.koperasiSlug,
    input.activeMembership.koperasiEnabledModules,
  );

  // Check requestedSlug before targetKoperasi existence to prevent tenant enumeration.
  if (input.requestedSlug !== input.activeMembership.koperasiSlug) {
    return {
      ok: false,
      code: "FORBIDDEN_TENANT",
      redirectTo: ownLanding,
      message: "Akses ditolak.",
    };
  }

  if (
    !input.targetKoperasi ||
    input.targetKoperasi.id !== input.activeMembership.koperasiId ||
    input.targetKoperasi.slug !== input.activeMembership.koperasiSlug
  ) {
    return {
      ok: false,
      code: "FORBIDDEN_TENANT",
      redirectTo: ownLanding,
      message: "Akses ditolak.",
    };
  }

  if (!input.targetKoperasi.isActive) {
    return {
      ok: false,
      code: "KOPERASI_INACTIVE",
      redirectTo: "/suspended",
      message: "KDKMP sedang dinonaktifkan — hubungi Superadmin.",
    };
  }

  if (
    input.requiredRole === "ADMIN" &&
    input.activeMembership.role !== "ADMIN"
  ) {
    return {
      ok: false,
      code: "FORBIDDEN_ROLE",
      redirectTo: ownLanding,
      message: "Hanya Admin KDKMP yang memiliki izin untuk tindakan ini.",
    };
  }

  if (
    input.requiredModule &&
    !isModuleEnabled(
      input.activeMembership.koperasiEnabledModules,
      input.requiredModule,
    )
  ) {
    return {
      ok: false,
      code: "MODULE_DISABLED",
      redirectTo: ownLanding,
      message: `Modul ${MODULE_META[input.requiredModule].label} sedang dinonaktifkan untuk KDKMP ini.`,
    };
  }

  return {
    ok: true,
    effectiveRole: input.activeMembership.role,
    isSuperadminView: false,
  };
}
