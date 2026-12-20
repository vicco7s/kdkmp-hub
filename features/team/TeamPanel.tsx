"use client";

import { useEffect, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  MailPlus,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { KoperasiTimezone } from "@/lib/auth/modules";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  invitePegawaiAction,
  revokeInviteAction,
  togglePegawaiMembershipAction,
} from "./actions";
import type { TeamInviteItem, TeamMemberItem } from "./types";

type Feedback = {
  kind: "success" | "error";
  message: string;
};

type TeamPanelProps = {
  koperasiSlug: string;
  koperasiName: string;
  koperasiIsActive: boolean;
  timezone: KoperasiTimezone;
  members: TeamMemberItem[];
  pendingInvites: TeamInviteItem[];
  currentUserId: string;
};

export function TeamPanel({
  koperasiSlug,
  koperasiName,
  koperasiIsActive,
  timezone,
  members,
  pendingInvites,
  currentUserId,
}: TeamPanelProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFullName, setInviteFullName] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!isInviteOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        setIsInviteOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isInviteOpen, isPending]);

  const activePegawaiCount = members.filter(
    (member) => member.role === "PEGAWAI" && member.status === "ACTIVE",
  ).length;

  function openInviteModal() {
    setInviteEmail("");
    setInviteFullName("");
    setInviteError(null);
    setIsInviteOpen(true);
  }

  function handleInviteSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("requestedSlug", koperasiSlug);
    formData.set("email", inviteEmail);
    formData.set("fullName", inviteFullName);

    setBusyKey("invite:submit");
    startTransition(async () => {
      try {
        const result = await invitePegawaiAction(formData);
        if (!result.success) {
          setInviteError(result.message);
          return;
        }
        setIsInviteOpen(false);
        setInviteEmail("");
        setInviteFullName("");
        setFeedback({ kind: "success", message: result.message });
      } catch {
        setInviteError(
          "Gagal terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
        );
      } finally {
        setBusyKey(null);
      }
    });
  }

  function handleTogglePegawai(member: TeamMemberItem) {
    const nextStatus = member.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    setBusyKey(`member:${member.membershipId}`);
    setFeedback(null);

    const formData = new FormData();
    formData.set("requestedSlug", koperasiSlug);
    formData.set("membershipId", member.membershipId);
    formData.set("status", nextStatus);

    startTransition(async () => {
      try {
        const result = await togglePegawaiMembershipAction(formData);
        setFeedback({
          kind: result.success ? "success" : "error",
          message: result.message,
        });
      } catch {
        setFeedback({
          kind: "error",
          message:
            "Gagal terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
        });
      } finally {
        setBusyKey(null);
      }
    });
  }

  function handleRevokeInvite(invite: TeamInviteItem) {
    setBusyKey(`invite:${invite.id}`);
    setFeedback(null);

    const formData = new FormData();
    formData.set("requestedSlug", koperasiSlug);
    formData.set("inviteId", invite.id);

    startTransition(async () => {
      try {
        const result = await revokeInviteAction(formData);
        setFeedback({
          kind: result.success ? "success" : "error",
          message: result.message,
        });
      } catch {
        setFeedback({
          kind: "error",
          message:
            "Gagal terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
        });
      } finally {
        setBusyKey(null);
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
            Manajemen Tim
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Tim &amp; Pegawai
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola akun pegawai {koperasiName}. Admin dapat mengundang,
            memantau waktu klaim, serta menonaktifkan atau mengaktifkan kembali
            pegawai kapan saja.
          </p>
        </div>

        <button
          type="button"
          onClick={openInviteModal}
          disabled={!koperasiIsActive}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          <UserPlus aria-hidden="true" className="h-4 w-4" />
          <span>Tambah Pegawai</span>
        </button>
      </div>

      {/* Security / Verification Ruling Notice (Spec §6.3 / Task 4) */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-950 sm:text-sm">
        <Info
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
        />
        <p>
          Verifikasi email otomatis saat pendaftaran belum aktif pada Fase 1.
          Periksa <span className="font-semibold">tanggal klaim/bergabung</span>{" "}
          setiap pegawai di bawah dan segera klik{" "}
          <span className="font-semibold">Nonaktifkan</span> jika terdapat akun
          yang tidak Anda kenali.
        </p>
      </div>

      {!koperasiIsActive ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-600"
          />
          <span>
            KDKMP ini sedang dinonaktifkan. Penambahan dan pengaktifan kembali
            pegawai dikunci sampai Superadmin mengaktifkan KDKMP.
          </span>
        </div>
      ) : null}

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

      {/* Summary Stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Total Anggota</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {members.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Pegawai Aktif</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-700">
            {activePegawaiCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">
            Undangan Menunggu
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-700">
            {pendingInvites.length}
          </p>
        </div>
      </div>

      {/* Members Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Users aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Daftar Anggota KDKMP
              </h2>
              <p className="text-xs text-slate-500">
                Admin hanya dapat menonaktifkan/mengaktifkan kembali peran
                Pegawai. Perubahan Admin dikelola Superadmin.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold tabular-nums text-slate-700">
            {members.length} Anggota
          </span>
        </div>

        {members.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <Users
              aria-hidden="true"
              className="mx-auto h-9 w-9 text-slate-300"
            />
            <p className="mt-2 text-sm font-bold text-slate-900">
              Belum ada anggota terdaftar
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Gunakan tombol &ldquo;Tambah Pegawai&rdquo; untuk mengundang
              pegawai desa.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Anggota</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Waktu Klaim / Bergabung</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => {
                    const displayName = member.fullName.trim() || "(Tanpa Nama)";
                    const isSelf = member.userId === currentUserId;
                    const isBusy = busyKey === `member:${member.membershipId}`;
                    const timestampLabel = member.claimedAt
                      ? `Diklaim: ${formatDateTimeIndonesia(member.claimedAt, timezone)}`
                      : `Bergabung: ${formatDateTimeIndonesia(member.joinedAt, timezone)}`;

                    return (
                      <tr
                        key={member.membershipId}
                        className="hover:bg-slate-50/60"
                      >
                        <td className="px-5 py-3.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-bold text-slate-900">
                              {displayName}
                            </p>
                            {isSelf ? (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                Anda
                              </span>
                            ) : null}
                          </div>
                          <p className="break-all text-xs text-slate-500">
                            {member.email}
                          </p>
                          {!member.userIsActive ? (
                            <span className="mt-1 inline-flex rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                              Akun Diblokir Superadmin
                            </span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              member.role === "ADMIN"
                                ? "bg-brand-soft text-brand"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {member.role === "ADMIN" ? (
                              <ShieldCheck
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                            ) : null}
                            {member.role === "ADMIN" ? "Admin" : "Pegawai"}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                              member.status === "ACTIVE"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-600"
                            }`}
                          >
                            {member.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-top text-xs text-slate-600">
                          <p>{timestampLabel}</p>
                        </td>

                        <td className="px-5 py-3.5 text-right align-top">
                          {member.role === "PEGAWAI" ? (
                            <button
                              type="button"
                              disabled={
                                isBusy ||
                                isPending ||
                                (member.status === "DISABLED" &&
                                  (!koperasiIsActive || !member.userIsActive))
                              }
                              onClick={() => handleTogglePegawai(member)}
                              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                member.status === "ACTIVE"
                                  ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              }`}
                            >
                              {isBusy ? (
                                <Loader2
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 animate-spin"
                                />
                              ) : member.status === "ACTIVE" ? (
                                <UserMinus
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              ) : (
                                <UserCheck
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              )}
                              <span>
                                {member.status === "ACTIVE"
                                  ? "Nonaktifkan"
                                  : "Aktifkan Kembali"}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              Dikelola Superadmin
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-slate-100 md:hidden">
              {members.map((member) => {
                const displayName = member.fullName.trim() || "(Tanpa Nama)";
                const isSelf = member.userId === currentUserId;
                const isBusy = busyKey === `member:${member.membershipId}`;
                const timestampLabel = member.claimedAt
                  ? `Diklaim: ${formatDateTimeIndonesia(member.claimedAt, timezone)}`
                  : `Bergabung: ${formatDateTimeIndonesia(member.joinedAt, timezone)}`;

                return (
                  <div key={member.membershipId} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-extrabold text-slate-900">
                            {displayName}
                          </p>
                          {isSelf ? (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              Anda
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 break-all text-xs text-slate-500">
                          {member.email}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          member.status === "ACTIVE"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {member.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          member.role === "ADMIN"
                            ? "bg-brand-soft text-brand"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {member.role === "ADMIN" ? "Admin" : "Pegawai"}
                      </span>
                      {!member.userIsActive ? (
                        <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          Akun Diblokir Superadmin
                        </span>
                      ) : null}
                    </div>

                    <p className="text-xs text-slate-500">{timestampLabel}</p>

                    {member.role === "PEGAWAI" ? (
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          isPending ||
                          (member.status === "DISABLED" &&
                            (!koperasiIsActive || !member.userIsActive))
                        }
                        onClick={() => handleTogglePegawai(member)}
                        className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          member.status === "ACTIVE"
                            ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                            : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2
                            aria-hidden="true"
                            className="h-4 w-4 animate-spin"
                          />
                        ) : member.status === "ACTIVE" ? (
                          <UserMinus aria-hidden="true" className="h-4 w-4" />
                        ) : (
                          <UserCheck aria-hidden="true" className="h-4 w-4" />
                        )}
                        <span>
                          {member.status === "ACTIVE"
                            ? "Nonaktifkan"
                            : "Aktifkan Kembali"}
                        </span>
                      </button>
                    ) : (
                      <p className="text-xs font-medium text-slate-400">
                        Peran Admin dikelola oleh Superadmin.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Pending Invites Section */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex size-9 items-center justify-center rounded-xl ${
                pendingInvites.length > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <Clock aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Undangan Menunggu Pendaftaran
              </h2>
              <p className="text-xs text-slate-500">
                Email di bawah otomatis aktif sebagai Pegawai begitu pemiliknya
                mendaftar dan masuk ke aplikasi.
              </p>
            </div>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-extrabold tabular-nums ${
              pendingInvites.length > 0
                ? "bg-amber-100 text-amber-900"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {pendingInvites.length} Menunggu
          </span>
        </div>

        <div className="p-4 sm:p-6">
          {pendingInvites.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
              <MailPlus
                aria-hidden="true"
                className="mx-auto h-8 w-8 text-slate-300"
              />
              <p className="mt-2 text-sm font-bold text-slate-900">
                Tidak ada undangan menunggu
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Semua undangan sudah diklaim atau dibatalkan.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingInvites.map((invite) => {
                const isRevoking = busyKey === `invite:${invite.id}`;

                return (
                  <div
                    key={invite.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-extrabold text-slate-900">
                          {invite.fullName.trim() || invite.email}
                        </p>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Pegawai · Menunggu
                        </span>
                      </div>
                      {invite.fullName.trim() ? (
                        <p className="mt-0.5 break-all text-xs font-medium text-slate-600">
                          {invite.email}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[11px] text-slate-500">
                        Diundang: {formatDateTimeIndonesia(invite.createdAt, timezone)}{" "}
                        oleh {invite.invitedByEmail}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isRevoking || isPending}
                      onClick={() => handleRevokeInvite(invite)}
                      className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:text-xs"
                    >
                      {isRevoking ? (
                        <Loader2
                          aria-hidden="true"
                          className="h-4 w-4 animate-spin"
                        />
                      ) : (
                        <X aria-hidden="true" className="h-4 w-4" />
                      )}
                      <span>Batalkan</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* + Tambah Pegawai Modal */}
      {isInviteOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isPending) setIsInviteOpen(false);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-pegawai-title"
            className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2
                  id="invite-pegawai-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Tambah Pegawai
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Selalu diberi peran Pegawai di {koperasiName}.
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setIsInviteOpen(false)}
                aria-label="Tutup dialog tambah pegawai"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleInviteSubmit} className="space-y-4 p-5">
              {inviteError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{inviteError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="invite-pegawai-email"
                  className="block text-sm font-medium text-slate-800"
                >
                  Email Pegawai
                </label>
                <input
                  id="invite-pegawai-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  disabled={isPending}
                  placeholder="nama@desa.id"
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="invite-pegawai-fullname"
                  className="block text-sm font-medium text-slate-800"
                >
                  Nama Lengkap{" "}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  id="invite-pegawai-fullname"
                  name="fullName"
                  type="text"
                  maxLength={120}
                  value={inviteFullName}
                  onChange={(e) => setInviteFullName(e.target.value)}
                  disabled={isPending}
                  placeholder="Contoh: Budi Santoso"
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50"
                />
              </div>

              <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                Jika email sudah memiliki akun tanpa KDKMP, akun akan langsung
                aktif. Jika belum terdaftar, undangan otomatis aktif saat
                pemilik email mendaftar dan masuk.
              </p>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setIsInviteOpen(false)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyKey === "invite:submit" ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <UserPlus aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>
                    {busyKey === "invite:submit"
                      ? "Memproses..."
                      : "Tambah Pegawai"}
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
