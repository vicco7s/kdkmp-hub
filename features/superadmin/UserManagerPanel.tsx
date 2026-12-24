"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { SignupRegistrationCodeConfig } from "@/features/auth/signup-settings";
import type { KoperasiRole } from "@/lib/auth/modules";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  approvePendingUserAction,
  createManagedUserAction,
  rejectPendingUserAction,
  resetUserPasswordAction,
  toggleMembershipStatusAction,
  toggleUserBanAction,
  transferUserKoperasiAction,
  updateMembershipRoleAction,
  updateSignupRegistrationCodeAction,
} from "./actions";
import type { KoperasiOption, ManagedUserItem, PendingUserItem } from "./types";

type Feedback = {
  kind: "success" | "error";
  message: string;
};

type BanTarget = {
  userId: string;
  fullName: string;
  email: string;
  nextIsActive: boolean;
};

type UserManagerPanelProps = {
  pendingUsers: PendingUserItem[];
  memberships: ManagedUserItem[];
  koperasis: KoperasiOption[];
  signupCodeConfig: SignupRegistrationCodeConfig;
};

export function UserManagerPanel({
  pendingUsers,
  memberships,
  koperasis,
  signupCodeConfig,
}: UserManagerPanelProps) {
  const activeKoperasis = useMemo(
    () => koperasis.filter((k) => k.isActive),
    [koperasis],
  );
  const firstActiveKoperasiId = activeKoperasis[0]?.id ?? "";

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [koperasiFilter, setKoperasiFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "DISABLED">(
    "ALL",
  );
  const [signupCodeInput, setSignupCodeInput] = useState(signupCodeConfig.code);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showRejectedPending, setShowRejectedPending] = useState(false);

  const activePendingUsers = useMemo(
    () => pendingUsers.filter((u) => u.isActive),
    [pendingUsers],
  );
  const rejectedPendingUsers = useMemo(
    () => pendingUsers.filter((u) => !u.isActive),
    [pendingUsers],
  );

  // Per-pending-user approval selections
  const [pendingSelections, setPendingSelections] = useState<
    Record<string, { koperasiId: string; role: KoperasiRole }>
  >({});

  // Create managed user modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createKoperasiId, setCreateKoperasiId] = useState(
    firstActiveKoperasiId,
  );
  const [createRole, setCreateRole] = useState<KoperasiRole>("PEGAWAI");
  const [createError, setCreateError] = useState<string | null>(null);

  // Transfer modal
  const [transferTarget, setTransferTarget] = useState<ManagedUserItem | null>(
    null,
  );
  const [transferKoperasiId, setTransferKoperasiId] = useState("");
  const [transferRole, setTransferRole] = useState<KoperasiRole>("PEGAWAI");
  const [transferError, setTransferError] = useState<string | null>(null);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<{
    userId: string;
    fullName: string;
    email: string;
  } | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Ban / Unban modal
  const [banTarget, setBanTarget] = useState<BanTarget | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banError, setBanError] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const hasModal =
      isCreateOpen ||
      transferTarget !== null ||
      resetTarget !== null ||
      banTarget !== null;
    if (!hasModal) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || isPending) return;
      setIsCreateOpen(false);
      setTransferTarget(null);
      setResetTarget(null);
      setBanTarget(null);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCreateOpen, transferTarget, resetTarget, banTarget, isPending]);

  const filteredMemberships = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberships.filter((item) => {
      if (koperasiFilter !== "ALL" && item.koperasiId !== koperasiFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.koperasiName.toLowerCase().includes(q) ||
        item.koperasiSlug.toLowerCase().includes(q)
      );
    });
  }, [memberships, searchQuery, koperasiFilter, statusFilter]);

  function getPendingSelection(userId: string): {
    koperasiId: string;
    role: KoperasiRole;
  } {
    const existing = pendingSelections[userId];
    return {
      koperasiId: existing?.koperasiId || firstActiveKoperasiId,
      role: existing?.role || "PEGAWAI",
    };
  }

  function updatePendingSelection(
    userId: string,
    patch: Partial<{ koperasiId: string; role: KoperasiRole }>,
  ) {
    setPendingSelections((prev) => {
      const current = prev[userId] ?? {
        koperasiId: firstActiveKoperasiId,
        role: "PEGAWAI" as KoperasiRole,
      };
      return {
        ...prev,
        [userId]: { ...current, ...patch },
      };
    });
  }

  function openCreateModal() {
    setCreateName("");
    setCreateEmail("");
    setCreatePassword("");
    setShowCreatePassword(false);
    setCreateKoperasiId(firstActiveKoperasiId);
    setCreateRole("PEGAWAI");
    setCreateError(null);
    setIsCreateOpen(true);
  }

  function openTransferModal(item: ManagedUserItem) {
    const alternate = activeKoperasis.find((k) => k.id !== item.koperasiId);
    setTransferTarget(item);
    setTransferKoperasiId(alternate?.id ?? firstActiveKoperasiId);
    setTransferRole(item.role);
    setTransferError(null);
  }

  function openResetModal(target: {
    userId: string;
    fullName: string;
    email: string;
  }) {
    setResetTarget(target);
    setResetPassword("");
    setResetConfirmPassword("");
    setShowResetPassword(false);
    setResetError(null);
  }

  function openBanModal(target: BanTarget) {
    setBanTarget(target);
    setBanReason("");
    setBanError(null);
  }

  function handleApprovePending(user: PendingUserItem) {
    const sel = getPendingSelection(user.userId);
    if (!sel.koperasiId) {
      setFeedback({
        kind: "error",
        message: "Pilih KDKMP tujuan aktif terlebih dahulu.",
      });
      return;
    }

    setBusyId(`approve:${user.userId}`);
    setFeedback(null);

    const formData = new FormData();
    formData.set("userId", user.userId);
    formData.set("koperasiId", sel.koperasiId);
    formData.set("role", sel.role);

    startTransition(async () => {
      const result = await approvePendingUserAction(formData);
      setBusyId(null);
      setFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("name", createName);
    formData.set("email", createEmail);
    formData.set("password", createPassword);
    formData.set("koperasiId", createKoperasiId);
    formData.set("role", createRole);

    startTransition(async () => {
      const result = await createManagedUserAction(formData);
      if (!result.success) {
        setCreateError(result.message);
        return;
      }
      setIsCreateOpen(false);
      setCreatePassword("");
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleRoleChange(item: ManagedUserItem, nextRole: KoperasiRole) {
    if (nextRole === item.role) return;
    setBusyId(`role:${item.membershipId}`);
    setFeedback(null);

    const formData = new FormData();
    formData.set("membershipId", item.membershipId);
    formData.set("role", nextRole);

    startTransition(async () => {
      const result = await updateMembershipRoleAction(formData);
      setBusyId(null);
      setFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  function handleToggleMembershipStatus(item: ManagedUserItem) {
    const nextStatus = item.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    setBusyId(`status:${item.membershipId}`);
    setFeedback(null);

    const formData = new FormData();
    formData.set("membershipId", item.membershipId);
    formData.set("status", nextStatus);

    startTransition(async () => {
      const result = await toggleMembershipStatusAction(formData);
      setBusyId(null);
      setFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  function handleTransferSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transferTarget) return;
    setTransferError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("userId", transferTarget.userId);
    formData.set("targetKoperasiId", transferKoperasiId);
    formData.set("role", transferRole);

    startTransition(async () => {
      const result = await transferUserKoperasiAction(formData);
      if (!result.success) {
        setTransferError(result.message);
        return;
      }
      setTransferTarget(null);
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleResetSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setFeedback(null);

    if (resetPassword.length < 8) {
      setResetError("Password baru minimal 8 karakter.");
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      setResetError("Konfirmasi password baru tidak cocok.");
      return;
    }

    const formData = new FormData();
    formData.set("userId", resetTarget.userId);
    formData.set("newPassword", resetPassword);
    formData.set("confirmPassword", resetConfirmPassword);

    startTransition(async () => {
      const result = await resetUserPasswordAction(formData);
      if (!result.success) {
        setResetError(result.message);
        return;
      }
      setResetTarget(null);
      setResetPassword("");
      setResetConfirmPassword("");
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleBanSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!banTarget) return;
    setBanError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("userId", banTarget.userId);
    formData.set("isActive", String(banTarget.nextIsActive));
    formData.set("banReason", banReason);

    startTransition(async () => {
      const result = await toggleUserBanAction(formData);
      if (!result.success) {
        setBanError(result.message);
        return;
      }
      setBanTarget(null);
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleSaveSignupCode(nextCode: string) {
    setFeedback(null);
    setBusyId("signup-code");
    startTransition(async () => {
      const fd = new FormData();
      fd.set("code", nextCode);
      const result = await updateSignupRegistrationCodeAction(fd);
      setBusyId(null);
      if (!result.success) {
        setFeedback({ kind: "error", message: result.message });
        return;
      }
      setSignupCodeInput(result.data.code);
      setFeedback({ kind: "success", message: result.message });
    });
  }

  async function handleCopySignupCode() {
    if (!signupCodeConfig.code) return;
    try {
      await navigator.clipboard.writeText(signupCodeConfig.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setFeedback({
        kind: "success",
        message: `Kode pendaftaran aktif: ${signupCodeConfig.code}`,
      });
    }
  }

  function handleRejectPending(user: PendingUserItem) {
    setFeedback(null);
    setBusyId(`reject:${user.userId}`);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("userId", user.userId);
      const result = await rejectPendingUserAction(fd);
      setBusyId(null);
      if (!result.success) {
        setFeedback({ kind: "error", message: result.message });
        return;
      }
      setFeedback({ kind: "success", message: result.message });
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Pengguna &amp; Persetujuan
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Setujui akun pending, buat akun langsung untuk pengurus desa, pindah
            KDKMP, reset password, atau blokir akun.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={activeKoperasis.length === 0}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
        >
          <UserPlus aria-hidden="true" className="h-4 w-4" />
          <span>Buat Akun Langsung</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.kind === "success" ? (
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              />
            ) : (
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pesan"
            className="rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Proteksi Pendaftaran & Kode Akses */}
      <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-accent">
              <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-ink sm:text-base">
                  Proteksi Pendaftaran &amp; Kode Akses
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    signupCodeConfig.code.length > 0
                      ? "bg-brand-soft text-brand"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {signupCodeConfig.code.length > 0 ? "Kode Aktif" : "Terbuka"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {signupCodeConfig.code.length > 0
                  ? "Pendaftar mandiri wajib memasukkan kode ini (kecuali email sudah diundang). Bagikan via WhatsApp ke calon manager desa."
                  : "Tanpa kode akses, pendaftaran tetap dilindungi batas IP (5/jam) dan jebakan bot (honeypot)."}
              </p>
            </div>
          </div>

          <form
            action={() => handleSaveSignupCode(signupCodeInput)}
            className="flex flex-wrap items-center gap-2 lg:shrink-0"
          >
            <input
              type="text"
              aria-label="Kode pendaftaran rahasia"
              placeholder="Contoh: KDKMP-2026"
              value={signupCodeInput}
              onChange={(e) => setSignupCodeInput(e.target.value.toUpperCase())}
              disabled={busyId === "signup-code"}
              maxLength={40}
              className="h-11 w-44 rounded-full border border-transparent bg-field px-4 text-xs font-bold uppercase tracking-wider text-ink placeholder:normal-case placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-placeholder focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
            {signupCodeConfig.code.length > 0 ? (
              <button
                type="button"
                onClick={handleCopySignupCode}
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-field px-3.5 text-xs font-semibold text-ink-soft transition-colors hover:bg-field-hover"
              >
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{copiedCode ? "Disalin" : "Salin"}</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={busyId === "signup-code"}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
            >
              {busyId === "signup-code" ? (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              <span>Simpan</span>
            </button>
            {signupCodeConfig.code.length > 0 ? (
              <button
                type="button"
                disabled={busyId === "signup-code"}
                onClick={() => handleSaveSignupCode("")}
                className="inline-flex h-11 items-center justify-center rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-canvas hover:text-ink disabled:opacity-50"
              >
                Nonaktifkan
              </button>
            ) : null}
          </form>
        </div>
      </section>

      {/* Pending Approval Queue */}
      <section className="rounded-3xl border border-line bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex size-10 items-center justify-center rounded-2xl ${
                activePendingUsers.length > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-field text-ink-subtle"
              }`}
            >
              <Clock aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">
                Antrian Persetujuan Pending
              </h2>
              <p className="text-xs text-ink-muted">
                Akun mandiri yang belum terhubung ke KDKMP mana pun.
              </p>
            </div>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
              activePendingUsers.length > 0
                ? "bg-amber-100 text-amber-900"
                : "bg-field text-ink-muted"
            }`}
          >
            {activePendingUsers.length} Pending
          </span>
        </div>

        <div className="p-4 sm:p-6">
          {activePendingUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-dashed bg-canvas px-4 py-8 text-center">
              <UserCheck
                aria-hidden="true"
                className="mx-auto h-8 w-8 text-emerald-600"
              />
              <p className="mt-2 text-sm font-bold text-ink">
                Semua akun telah diproses
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Pendaftar baru tanpa undangan akan otomatis muncul di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activePendingUsers.map((user) => {
                const sel = getPendingSelection(user.userId);
                const isApproving = busyId === `approve:${user.userId}`;
                const isRejecting = busyId === `reject:${user.userId}`;
                const displayName = user.fullName.trim() || "(Tanpa Nama)";

                return (
                  <div
                    key={user.userId}
                    className="rounded-2xl border border-line bg-canvas p-4"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold text-ink">
                            {displayName}
                          </p>
                          {user.requestedKoperasiName.trim() ? (
                            <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand">
                              Asal: {user.requestedKoperasiName}
                            </span>
                          ) : null}
                          {user.pendingInviteKoperasiName ? (
                            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                              Diundang ke {user.pendingInviteKoperasiName} (
                              {user.pendingInviteRole})
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 break-all text-xs font-medium text-ink-muted">
                          {user.email}
                        </p>
                        <p className="mt-1 text-[11px] text-ink-faint">
                          Terdaftar: {formatDateTimeIndonesia(user.createdAt)}
                        </p>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
                        <select
                          aria-label={`Pilih KDKMP untuk ${displayName}`}
                          value={sel.koperasiId}
                          onChange={(e) =>
                            updatePendingSelection(user.userId, {
                              koperasiId: e.target.value,
                            })
                          }
                          disabled={
                            isApproving ||
                            isRejecting ||
                            activeKoperasis.length === 0
                          }
                          className="h-11 min-w-[190px] rounded-full border border-transparent bg-white px-4 text-sm text-ink shadow-2xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                        >
                          {activeKoperasis.length === 0 ? (
                            <option value="">Belum ada KDKMP aktif</option>
                          ) : (
                            activeKoperasis.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.name}
                              </option>
                            ))
                          )}
                        </select>

                        <select
                          aria-label={`Pilih peran untuk ${displayName}`}
                          value={sel.role}
                          onChange={(e) =>
                            updatePendingSelection(user.userId, {
                              role: e.target.value as KoperasiRole,
                            })
                          }
                          disabled={isApproving || isRejecting}
                          className="h-11 rounded-full border border-transparent bg-white px-4 text-sm text-ink shadow-2xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                        >
                          <option value="PEGAWAI">Pegawai</option>
                          <option value="ADMIN">Admin KDKMP</option>
                        </select>

                        <button
                          type="button"
                          disabled={
                            isApproving ||
                            isRejecting ||
                            activeKoperasis.length === 0
                          }
                          onClick={() => handleApprovePending(user)}
                          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isApproving ? (
                            <Loader2
                              aria-hidden="true"
                              className="h-4 w-4 animate-spin"
                            />
                          ) : (
                            <UserCheck aria-hidden="true" className="h-4 w-4" />
                          )}
                          <span>Setujui</span>
                        </button>

                        <button
                          type="button"
                          disabled={isApproving || isRejecting}
                          onClick={() => handleRejectPending(user)}
                          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-red-50 px-4 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isRejecting ? (
                            <Loader2
                              aria-hidden="true"
                              className="h-4 w-4 animate-spin"
                            />
                          ) : (
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          )}
                          <span>Tolak &amp; Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {rejectedPendingUsers.length > 0 ? (
            <div className="mt-5 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setShowRejectedPending((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-full bg-field px-3.5 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:bg-field-hover"
              >
                {showRejectedPending ? (
                  <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span>Ditolak / Diblokir ({rejectedPendingUsers.length})</span>
              </button>

              {showRejectedPending ? (
                <div className="mt-3 space-y-2.5">
                  {rejectedPendingUsers.map((user) => {
                    const displayName = user.fullName.trim() || "(Tanpa Nama)";
                    const isDeleting = busyId === `reject:${user.userId}`;
                    return (
                      <div
                        key={user.userId}
                        className="flex flex-col gap-3 rounded-2xl border border-red-100 bg-red-50/40 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-bold text-ink">
                              {displayName}
                            </p>
                            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-red-800">
                              Diblokir
                            </span>
                            {user.requestedKoperasiName.trim() ? (
                              <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                Asal: {user.requestedKoperasiName}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 break-all text-xs text-ink-muted">
                            {user.email}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() =>
                              openBanModal({
                                userId: user.userId,
                                fullName: displayName,
                                email: user.email,
                                nextIsActive: true,
                              })
                            }
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand-soft px-4 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft-hover disabled:opacity-50"
                          >
                            <ShieldCheck
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                            />
                            <span>Buka Blokir</span>
                          </button>

                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleRejectPending(user)}
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-red-100 px-4 text-xs font-semibold text-red-800 transition-colors hover:bg-red-200 disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2
                                aria-hidden="true"
                                className="h-3.5 w-3.5 animate-spin"
                              />
                            ) : (
                              <Trash2
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                            )}
                            <span>Hapus Permanen</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* Active & Disabled Memberships Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Users aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftar Anggota KDKMP
                </h2>
                <p className="text-xs text-slate-500">
                  Kelola peran, status aktif, pemindahan desa, reset password,
                  dan blokir akun.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold tabular-nums text-slate-700">
              {filteredMemberships.length} Baris
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, atau KDKMP..."
                aria-label="Cari anggota"
                className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>

            <div className="md:col-span-4">
              <select
                aria-label="Filter KDKMP"
                value={koperasiFilter}
                onChange={(e) => setKoperasiFilter(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ALL">Semua KDKMP</option>
                {koperasis.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                    {k.isActive ? "" : " (Nonaktif)"}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Filter status keanggotaan"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "ALL" | "ACTIVE" | "DISABLED",
                  )
                }
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="DISABLED">Nonaktif</option>
              </select>
            </div>
          </div>
        </div>

        {filteredMemberships.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <Users
              aria-hidden="true"
              className="mx-auto h-9 w-9 text-slate-300"
            />
            <p className="mt-2 text-sm font-bold text-slate-900">
              Tidak ada anggota yang cocok
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Ubah filter KDKMP/status atau buat akun langsung untuk pengurus
              desa.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Pengguna</th>
                    <th className="px-4 py-3">KDKMP</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMemberships.map((item) => {
                    const displayName = item.fullName.trim() || "(Tanpa Nama)";
                    const isRoleBusy = busyId === `role:${item.membershipId}`;
                    const isStatusBusy =
                      busyId === `status:${item.membershipId}`;

                    return (
                      <tr
                        key={item.membershipId}
                        className="hover:bg-slate-50/60"
                      >
                        <td className="px-5 py-3.5 align-top">
                          <p className="font-bold text-slate-900">
                            {displayName}
                          </p>
                          <p className="break-all text-xs text-slate-500">
                            {item.email}
                          </p>
                          {!item.userIsActive ? (
                            <span className="mt-1 inline-flex rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                              Akun Diblokir
                            </span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-900">
                            {item.koperasiName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            /k/{item.koperasiSlug}
                          </p>
                          {!item.koperasiIsActive ? (
                            <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              KDKMP Nonaktif
                            </span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <select
                            aria-label={`Ubah peran ${displayName} di ${item.koperasiName}`}
                            value={item.role}
                            disabled={isRoleBusy}
                            onChange={(e) =>
                              handleRoleChange(
                                item,
                                e.target.value as KoperasiRole,
                              )
                            }
                            className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
                          >
                            <option value="PEGAWAI">Pegawai</option>
                            <option value="ADMIN">Admin KDKMP</option>
                          </select>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                              item.status === "ACTIVE"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-600"
                            }`}
                          >
                            {item.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>

                        <td className="px-5 py-3.5 align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={
                                isStatusBusy ||
                                (item.status !== "ACTIVE" && !item.userIsActive)
                              }
                              title={
                                item.status !== "ACTIVE" && !item.userIsActive
                                  ? "Buka blokir akun terlebih dahulu sebelum mengaktifkan keanggotaan."
                                  : undefined
                              }
                              onClick={() => handleToggleMembershipStatus(item)}
                              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                item.status === "ACTIVE"
                                  ? "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                              }`}
                            >
                              {isStatusBusy ? (
                                <Loader2
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 animate-spin"
                                />
                              ) : null}
                              <span>
                                {item.status === "ACTIVE"
                                  ? "Nonaktifkan"
                                  : "Aktifkan"}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={!item.userIsActive}
                              onClick={() => openTransferModal(item)}
                              title={
                                !item.userIsActive
                                  ? "Buka blokir akun terlebih dahulu sebelum memindahkan ke KDKMP lain."
                                  : "Pindah KDKMP"
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <ArrowLeftRight
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                              <span>Pindah</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openResetModal({
                                  userId: item.userId,
                                  fullName: displayName,
                                  email: item.email,
                                })
                              }
                              title="Reset Password"
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <KeyRound
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                              <span>Reset</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openBanModal({
                                  userId: item.userId,
                                  fullName: displayName,
                                  email: item.email,
                                  nextIsActive: !item.userIsActive,
                                })
                              }
                              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                                item.userIsActive
                                  ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              }`}
                            >
                              {item.userIsActive ? (
                                <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldCheck
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              )}
                              <span>
                                {item.userIsActive ? "Blokir" : "Buka Blokir"}
                              </span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-3 p-4 md:hidden">
              {filteredMemberships.map((item) => {
                const displayName = item.fullName.trim() || "(Tanpa Nama)";
                const isRoleBusy = busyId === `role:${item.membershipId}`;
                const isStatusBusy = busyId === `status:${item.membershipId}`;

                return (
                  <div
                    key={item.membershipId}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-slate-900">
                          {displayName}
                        </p>
                        <p className="break-all text-xs text-slate-500">
                          {item.email}
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-700">
                          {item.koperasiName}{" "}
                          <span className="font-mono text-[11px] font-normal text-slate-500">
                            (/k/{item.koperasiSlug})
                          </span>
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          item.status === "ACTIVE"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {item.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>

                    {!item.userIsActive || !item.koperasiIsActive ? (
                      <div className="flex flex-wrap gap-1.5">
                        {!item.userIsActive ? (
                          <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                            Akun Diblokir
                          </span>
                        ) : null}
                        {!item.koperasiIsActive ? (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            KDKMP Nonaktif
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <select
                      aria-label={`Ubah peran ${displayName}`}
                      value={item.role}
                      disabled={isRoleBusy}
                      onChange={(e) =>
                        handleRoleChange(item, e.target.value as KoperasiRole)
                      }
                      className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"
                    >
                      <option value="PEGAWAI">Pegawai</option>
                      <option value="ADMIN">Admin KDKMP</option>
                    </select>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={
                          isStatusBusy ||
                          (item.status !== "ACTIVE" && !item.userIsActive)
                        }
                        title={
                          item.status !== "ACTIVE" && !item.userIsActive
                            ? "Buka blokir akun terlebih dahulu sebelum mengaktifkan keanggotaan."
                            : undefined
                        }
                        onClick={() => handleToggleMembershipStatus(item)}
                        className={`inline-flex h-11 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                          item.status === "ACTIVE"
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-emerald-200 bg-emerald-50 text-emerald-900"
                        }`}
                      >
                        {item.status === "ACTIVE" ? "Nonaktifkan" : "Aktifkan"}
                      </button>

                      <button
                        type="button"
                        disabled={!item.userIsActive}
                        title={
                          !item.userIsActive
                            ? "Buka blokir akun terlebih dahulu sebelum memindahkan ke KDKMP lain."
                            : "Pindah KDKMP"
                        }
                        onClick={() => openTransferModal(item)}
                        className="inline-flex h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <ArrowLeftRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                        <span>Pindah KDKMP</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openResetModal({
                            userId: item.userId,
                            fullName: displayName,
                            email: item.email,
                          })
                        }
                        className="inline-flex h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                      >
                        <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Reset Password</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openBanModal({
                            userId: item.userId,
                            fullName: displayName,
                            email: item.email,
                            nextIsActive: !item.userIsActive,
                          })
                        }
                        className={`inline-flex h-11 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold ${
                          item.userIsActive
                            ? "border-red-200 bg-white text-red-700"
                            : "border-emerald-300 bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {item.userIsActive ? (
                          <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldCheck
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />
                        )}
                        <span>
                          {item.userIsActive ? "Blokir Akun" : "Buka Blokir"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* + Buat Akun Langsung Modal */}
      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isPending) setIsCreateOpen(false);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-modal-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="create-user-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Buat Akun Langsung
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Akun dibuat langsung aktif dengan peran Neon Auth standar
                  (user).
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setIsCreateOpen(false)}
                aria-label="Tutup dialog buat akun"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 p-5 sm:p-6">
              {createError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{createError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="create-user-name"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Nama Lengkap
                </label>
                <input
                  id="create-user-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-user-email"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Email
                </label>
                <input
                  id="create-user-email"
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="pengurus@desa.id"
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-user-password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Password Awal
                </label>
                <div className="relative">
                  <input
                    id="create-user-password"
                    type={showCreatePassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    disabled={isPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    aria-label={
                      showCreatePassword
                        ? "Sembunyikan password"
                        : "Lihat password"
                    }
                    className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    {showCreatePassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="create-user-koperasi"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    KDKMP Tujuan
                  </label>
                  <select
                    id="create-user-koperasi"
                    required
                    value={createKoperasiId}
                    onChange={(e) => setCreateKoperasiId(e.target.value)}
                    disabled={isPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  >
                    {activeKoperasis.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-user-role"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Peran
                  </label>
                  <select
                    id="create-user-role"
                    value={createRole}
                    onChange={(e) =>
                      setCreateRole(e.target.value as KoperasiRole)
                    }
                    disabled={isPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  >
                    <option value="PEGAWAI">Pegawai</option>
                    <option value="ADMIN">Admin KDKMP</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setIsCreateOpen(false)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                >
                  {isPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>{isPending ? "Membuat..." : "Buat Akun"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Pindah KDKMP Modal */}
      {transferTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isPending) setTransferTarget(null);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-user-modal-title"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="transfer-user-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Pindah KDKMP
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {transferTarget.fullName.trim() || transferTarget.email}
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setTransferTarget(null)}
                aria-label="Tutup dialog pindah KDKMP"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleTransferSubmit}
              className="space-y-4 p-5 sm:p-6"
            >
              {transferError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{transferError}</span>
                </div>
              ) : null}

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                Saat ini di{" "}
                <strong className="text-slate-900">
                  {transferTarget.koperasiName}
                </strong>{" "}
                ({transferTarget.role}). Keanggotaan aktif sebelumnya akan
                dinonaktifkan dan undangan pending email ini akan dibatalkan
                secara otomatis.
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-koperasi"
                  className="block text-sm font-semibold text-slate-800"
                >
                  KDKMP Tujuan
                </label>
                <select
                  id="transfer-koperasi"
                  required
                  value={transferKoperasiId}
                  onChange={(e) => setTransferKoperasiId(e.target.value)}
                  disabled={isPending || activeKoperasis.length === 0}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  {activeKoperasis.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-role"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Peran di KDKMP Tujuan
                </label>
                <select
                  id="transfer-role"
                  value={transferRole}
                  onChange={(e) =>
                    setTransferRole(e.target.value as KoperasiRole)
                  }
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  <option value="PEGAWAI">Pegawai</option>
                  <option value="ADMIN">Admin KDKMP</option>
                </select>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setTransferTarget(null)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending || activeKoperasis.length === 0}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                >
                  {isPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>Konfirmasi Pindah</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Reset Password Modal */}
      {resetTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isPending) setResetTarget(null);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-password-modal-title"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="reset-password-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Reset Password Pengguna
                </h2>
                <p className="mt-0.5 break-all text-xs text-slate-500">
                  {resetTarget.fullName} · {resetTarget.email}
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setResetTarget(null)}
                aria-label="Tutup dialog reset password"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleResetSubmit} className="space-y-4 p-5 sm:p-6">
              {resetError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{resetError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-new-password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Password Baru
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showResetPassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    disabled={isPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    aria-label={
                      showResetPassword
                        ? "Sembunyikan password baru"
                        : "Lihat password baru"
                    }
                    className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    {showResetPassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Konfirmasi Password Baru
                </label>
                <input
                  id="reset-confirm-password"
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={resetConfirmPassword}
                  onChange={(e) => setResetConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                  disabled={isPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <p className="text-xs text-slate-500">
                Seluruh sesi aktif pengguna akan dikeluarkan setelah password
                direset.
              </p>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setResetTarget(null)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                >
                  {isPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>Reset Password</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Ban / Unban Confirm Modal */}
      {banTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isPending) setBanTarget(null);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ban-user-modal-title"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <h2
                id="ban-user-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                {banTarget.nextIsActive
                  ? "Buka Blokir Akun?"
                  : "Blokir Akun Pengguna?"}
              </h2>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setBanTarget(null)}
                aria-label="Tutup dialog blokir akun"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBanSubmit} className="space-y-4 p-5 sm:p-6">
              {banError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{banError}</span>
                </div>
              ) : null}

              <p className="text-sm leading-relaxed text-slate-600">
                {banTarget.nextIsActive ? (
                  <>
                    Akun{" "}
                    <strong className="text-slate-900">
                      {banTarget.fullName}
                    </strong>{" "}
                    ({banTarget.email}) akan diaktifkan kembali di Neon Auth dan
                    dapat masuk seperti biasa.
                  </>
                ) : (
                  <>
                    Akun{" "}
                    <strong className="text-slate-900">
                      {banTarget.fullName}
                    </strong>{" "}
                    ({banTarget.email}) akan diblokir di Neon Auth dan seluruh
                    sesi aktifnya segera dikeluarkan.
                  </>
                )}
              </p>

              {!banTarget.nextIsActive ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="ban-reason"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Alasan Pemblokiran (Opsional)
                  </label>
                  <input
                    id="ban-reason"
                    type="text"
                    maxLength={200}
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Contoh: Pengurus sudah tidak bertugas"
                    disabled={isPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              ) : null}

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setBanTarget(null)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-60 ${
                    banTarget.nextIsActive
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {isPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>
                    {banTarget.nextIsActive
                      ? "Ya, Buka Blokir"
                      : "Ya, Blokir Akun"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
