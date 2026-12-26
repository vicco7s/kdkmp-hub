import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EnabledModules } from "./modules.ts";
import {
  evaluateAuthState,
  evaluateKoperasiGuard,
} from "./state-machine.ts";

const DOKUMEN_ONLY: EnabledModules = {
  dokumen: true,
  subsidi_warga: false,
  bank_jelantah: false,
  ai_scan: false,
  ai_assistant: false,
  sales_report: false,
};

const ALL_DISABLED: EnabledModules = {
  dokumen: false,
  subsidi_warga: false,
  bank_jelantah: false,
  ai_scan: false,
  ai_assistant: false,
  sales_report: false,
};

describe("evaluateAuthState", () => {
  it("returns UNAUTHENTICATED when not authenticated or user profile is missing", () => {
    assert.deepEqual(evaluateAuthState({ authenticated: false }), {
      kind: "UNAUTHENTICATED",
      redirectTo: "/auth/sign-in",
    });

    assert.deepEqual(evaluateAuthState({ authenticated: true, user: null }), {
      kind: "UNAUTHENTICATED",
      redirectTo: "/auth/sign-in",
    });
  });

  it("returns SUSPENDED (USER_BANNED) when user is inactive even with pending invite or superadmin role", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: false },
        pendingInvite: {
          inviteId: "inv-1",
          koperasiId: "kop-a",
          koperasiSlug: "desa-a",
          koperasiIsActive: true,
          role: "PEGAWAI",
        },
      }),
      {
        kind: "SUSPENDED",
        reason: "USER_BANNED",
      },
    );

    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "SUPERADMIN", isActive: false },
      }),
      {
        kind: "SUSPENDED",
        reason: "USER_BANNED",
      },
    );
  });

  it("returns SUPERADMIN for active global SUPERADMIN regardless of memberships", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "SUPERADMIN", isActive: true },
        hasDisabledMembership: true,
      }),
      { kind: "SUPERADMIN" },
    );
  });

  it("returns ACTIVE_MEMBER when active membership belongs to an active koperasi", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: {
          koperasiId: "kop-a",
          koperasiSlug: "desa-a",
          koperasiIsActive: true,
          role: "ADMIN",
        },
      }),
      {
        kind: "ACTIVE_MEMBER",
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        role: "ADMIN",
      },
    );
  });

  it("returns SUSPENDED (KOPERASI_INACTIVE) when active membership belongs to an inactive koperasi", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: {
          koperasiId: "kop-a",
          koperasiSlug: "desa-a",
          koperasiIsActive: false,
          role: "PEGAWAI",
        },
      }),
      {
        kind: "SUSPENDED",
        reason: "KOPERASI_INACTIVE",
      },
    );
  });

  it("blocks auto-claim and returns SUSPENDED (MEMBERSHIP_DISABLED) when user has a DISABLED membership and a PENDING invite elsewhere [Review Focus #2]", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: null,
        hasDisabledMembership: true,
        pendingInvite: {
          inviteId: "inv-b",
          koperasiId: "kop-b",
          koperasiSlug: "desa-b",
          koperasiIsActive: true,
          role: "PEGAWAI",
        },
      }),
      {
        kind: "SUSPENDED",
        reason: "MEMBERSHIP_DISABLED",
      },
    );
  });

  it("returns CLAIM_INVITE when user has no memberships and a PENDING invite on an active koperasi", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: null,
        hasDisabledMembership: false,
        pendingInvite: {
          inviteId: "inv-a",
          koperasiId: "kop-a",
          koperasiSlug: "desa-a",
          koperasiIsActive: true,
          role: "PEGAWAI",
        },
      }),
      {
        kind: "CLAIM_INVITE",
        inviteId: "inv-a",
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        role: "PEGAWAI",
      },
    );
  });

  it("returns PENDING when user has no memberships and no invite or invite belongs to an inactive koperasi", () => {
    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: null,
        hasDisabledMembership: false,
        pendingInvite: null,
      }),
      { kind: "PENDING" },
    );

    assert.deepEqual(
      evaluateAuthState({
        authenticated: true,
        user: { globalRole: "USER", isActive: true },
        activeMembership: null,
        hasDisabledMembership: false,
        pendingInvite: {
          inviteId: "inv-inactive",
          koperasiId: "kop-old",
          koperasiSlug: "desa-lama",
          koperasiIsActive: false,
          role: "PEGAWAI",
        },
      }),
      { kind: "PENDING" },
    );
  });
});

describe("evaluateKoperasiGuard", () => {
  it("rejects ADMIN of desa-a requesting desa-b and redirects back to own workspace [Review Focus #1]", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-b",
      targetKoperasi: {
        id: "kop-b",
        slug: "desa-b",
        isActive: true,
        enabledModules: DOKUMEN_ONLY,
      },
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: true,
        koperasiEnabledModules: DOKUMEN_ONLY,
        role: "ADMIN",
      },
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.code, "FORBIDDEN_TENANT");
      assert.equal(res.redirectTo, "/k/desa-a/dokumen");
      assert.equal(res.message, "Akses ditolak.");
    }
  });

  it("falls back to /k/[ownSlug]/pengaturan on cross-tenant redirect when own modules are all disabled", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-b",
      targetKoperasi: null,
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: true,
        koperasiEnabledModules: ALL_DISABLED,
        role: "PEGAWAI",
      },
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.code, "FORBIDDEN_TENANT");
      assert.equal(res.redirectTo, "/k/desa-a/pengaturan");
    }
  });

  it("rejects non-SUPERADMIN with missing membership or inactive koperasi", () => {
    const noMember = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: true,
        enabledModules: DOKUMEN_ONLY,
      },
      activeMembership: null,
    });
    assert.equal(noMember.ok, false);
    if (!noMember.ok) {
      assert.equal(noMember.code, "FORBIDDEN_TENANT");
      assert.equal(noMember.redirectTo, "/pending");
    }

    const inactiveKop = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: false,
        enabledModules: DOKUMEN_ONLY,
      },
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: false,
        koperasiEnabledModules: DOKUMEN_ONLY,
        role: "ADMIN",
      },
    });
    assert.equal(inactiveKop.ok, false);
    if (!inactiveKop.ok) {
      assert.equal(inactiveKop.code, "KOPERASI_INACTIVE");
      assert.equal(inactiveKop.redirectTo, "/suspended");
    }
  });

  it("rejects PEGAWAI requesting requiredRole ADMIN and allows ADMIN", () => {
    const denied = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: true,
        enabledModules: DOKUMEN_ONLY,
      },
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: true,
        koperasiEnabledModules: DOKUMEN_ONLY,
        role: "PEGAWAI",
      },
      requiredRole: "ADMIN",
    });

    assert.equal(denied.ok, false);
    if (!denied.ok) {
      assert.equal(denied.code, "FORBIDDEN_ROLE");
      assert.equal(denied.redirectTo, "/k/desa-a/dokumen");
    }

    const allowed = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: true,
        enabledModules: DOKUMEN_ONLY,
      },
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: true,
        koperasiEnabledModules: DOKUMEN_ONLY,
        role: "ADMIN",
      },
      requiredRole: "ADMIN",
      requiredModule: "dokumen",
    });

    assert.deepEqual(allowed, {
      ok: true,
      effectiveRole: "ADMIN",
      isSuperadminView: false,
    });
  });

  it("rejects disabled module for regular member", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "USER",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: true,
        enabledModules: ALL_DISABLED,
      },
      activeMembership: {
        koperasiId: "kop-a",
        koperasiSlug: "desa-a",
        koperasiIsActive: true,
        koperasiEnabledModules: ALL_DISABLED,
        role: "ADMIN",
      },
      requiredModule: "dokumen",
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.code, "MODULE_DISABLED");
      assert.equal(res.redirectTo, "/k/desa-a/pengaturan");
    }
  });

  it("allows SUPERADMIN to access inactive koperasi when required module is enabled", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "SUPERADMIN",
      requestedSlug: "desa-arsip",
      targetKoperasi: {
        id: "kop-arsip",
        slug: "desa-arsip",
        isActive: false,
        enabledModules: DOKUMEN_ONLY,
      },
      requiredRole: "ADMIN",
      requiredModule: "dokumen",
    });

    assert.deepEqual(res, {
      ok: true,
      effectiveRole: "SUPERADMIN",
      isSuperadminView: true,
    });
  });

  it("never bypasses disabled modules for SUPERADMIN", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "SUPERADMIN",
      requestedSlug: "desa-a",
      targetKoperasi: {
        id: "kop-a",
        slug: "desa-a",
        isActive: true,
        enabledModules: ALL_DISABLED,
      },
      requiredModule: "dokumen",
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.code, "MODULE_DISABLED");
    }
  });

  it("returns NOT_FOUND for SUPERADMIN requesting an unknown koperasi slug", () => {
    const res = evaluateKoperasiGuard({
      userGlobalRole: "SUPERADMIN",
      requestedSlug: "tidak-ada",
      targetKoperasi: null,
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.code, "NOT_FOUND");
    }
  });
});
