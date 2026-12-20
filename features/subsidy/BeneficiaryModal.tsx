"use client";

import { useState, type FormEvent } from "react";
import { LoaderCircle, Plus, Trash2, Users, X } from "lucide-react";
import {
  addFamilyBulkAction,
  updateBeneficiaryAction,
  upsertBeneficiaryAction,
} from "./actions";
import type { BeneficiaryCategory, ManagedBeneficiaryItem } from "./types";

type FamilyMemberDraft = {
  id: string;
  nik: string;
  fullName: string;
};

type BeneficiaryModalProps = {
  slug: string;
  mode: "create_single" | "edit_single" | "create_family";
  editingItem?: ManagedBeneficiaryItem | null;
  initialQuery?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

function createEmptyMember(): FamilyMemberDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    nik: "",
    fullName: "",
  };
}

export function BeneficiaryModal({
  slug,
  mode,
  editingItem,
  initialQuery = "",
  onClose,
  onSuccess,
}: BeneficiaryModalProps) {
  const isNumericInitial = /^\d+$/.test(initialQuery.trim());

  const [nik, setNik] = useState(
    editingItem?.nik ?? (isNumericInitial ? initialQuery.trim().slice(0, 16) : ""),
  );
  const [noKk, setNoKk] = useState(editingItem?.noKk ?? "");
  const [fullName, setFullName] = useState(
    editingItem?.fullName ??
      (!isNumericInitial ? initialQuery.trim().toUpperCase() : ""),
  );
  const [rtRw, setRtRw] = useState(editingItem?.rtRw ?? "");
  const [category, setCategory] = useState<BeneficiaryCategory>(
    editingItem?.category ?? "RUMAH_TANGGA",
  );
  const [weeklyQuota, setWeeklyQuota] = useState(
    String(editingItem?.weeklyQuota ?? 1),
  );
  const [isActive, setIsActive] = useState(editingItem?.isActive ?? true);

  const [familyMembers, setFamilyMembers] = useState<FamilyMemberDraft[]>([
    createEmptyMember(),
    createEmptyMember(),
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const formData = new FormData();
      formData.set("requestedSlug", slug);
      formData.set("rtRw", rtRw.trim());
      formData.set("category", category);
      formData.set("weeklyQuota", weeklyQuota);

      if (mode === "create_family") {
        const cleanedMembers = familyMembers
          .map((m) => ({
            nik: m.nik.replace(/\D/g, ""),
            fullName: m.fullName.trim().toUpperCase(),
          }))
          .filter((m) => m.nik.length > 0 || m.fullName.length > 0);

        formData.set("noKk", noKk.replace(/\D/g, ""));
        formData.set("members", JSON.stringify(cleanedMembers));

        const res = await addFamilyBulkAction(formData);
        if (!res.success) {
          setError(res.message);
          return;
        }
        onSuccess(res.message);
        return;
      }

      formData.set("nik", nik.replace(/\D/g, ""));
      formData.set("noKk", noKk.replace(/\D/g, ""));
      formData.set("fullName", fullName.trim().toUpperCase());

      if (mode === "edit_single" && editingItem) {
        formData.set("id", editingItem.id);
        formData.set("isActive", isActive ? "true" : "false");
        const res = await updateBeneficiaryAction(formData);
        if (!res.success) {
          setError(res.message);
          return;
        }
        onSuccess(res.message);
        return;
      }

      const res = await upsertBeneficiaryAction(formData);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSuccess(res.message);
    } catch {
      setError("Terjadi gangguan saat menyimpan data warga. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    mode === "edit_single"
      ? "Ubah Data Warga"
      : mode === "create_family"
        ? "Daftar Sekeluarga (1 KK)"
        : "Tambah Data Warga";

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            {mode === "create_family" ? (
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Users aria-hidden="true" className="h-5 w-5" />
              </span>
            ) : null}
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              {title}
            </h2>
          </div>
          <button
            aria-label="Tutup modal"
            className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          {error ? (
            <div
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {mode !== "create_family" ? (
            <>
              <div>
                <label
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                  htmlFor="ben-nik"
                >
                  NIK (16 Digit)
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-medium tracking-wide text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="ben-nik"
                  inputMode="numeric"
                  maxLength={16}
                  onChange={(e) =>
                    setNik(e.target.value.replace(/\D/g, "").slice(0, 16))
                  }
                  placeholder="Contoh: 6305041234567890"
                  required
                  type="text"
                  value={nik}
                />
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                  htmlFor="ben-name"
                >
                  Nama Lengkap
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-medium uppercase text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                  id="ben-name"
                  maxLength={120}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Sesuai KTP / KK"
                  required
                  type="text"
                  value={fullName}
                />
              </div>
            </>
          ) : null}

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                className="block text-xs font-bold uppercase tracking-wide text-slate-700"
                htmlFor="ben-kk"
              >
                Nomor KK (16 Digit){" "}
                {mode === "create_family" ? (
                  <span className="text-red-600">*</span>
                ) : (
                  <span className="font-normal normal-case text-slate-500">
                    (opsional untuk talangan 1x KTP)
                  </span>
                )}
              </label>
              <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                {noKk.length}/16
              </span>
            </div>
            <input
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-medium tracking-wide text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
              id="ben-kk"
              inputMode="numeric"
              maxLength={16}
              onChange={(e) =>
                setNoKk(e.target.value.replace(/\D/g, "").slice(0, 16))
              }
              placeholder="Kosongkan jika warga belum membawa KK"
              required={mode === "create_family"}
              type="text"
              value={noKk}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                htmlFor="ben-rtrw"
              >
                RT / RW
              </label>
              <input
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-medium uppercase text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                id="ben-rtrw"
                maxLength={40}
                onChange={(e) => setRtRw(e.target.value)}
                placeholder="RT 001 / RW 002"
                required
                type="text"
                value={rtRw}
              />
            </div>

            <div>
              <label
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                htmlFor="ben-category"
              >
                Kategori
              </label>
              <select
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 text-sm font-medium text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                id="ben-category"
                onChange={(e) =>
                  setCategory(e.target.value as BeneficiaryCategory)
                }
                value={category}
              >
                <option value="RUMAH_TANGGA">Rumah Tangga</option>
                <option value="UMKM">UMKM</option>
              </select>
            </div>

            <div>
              <label
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                htmlFor="ben-quota"
              >
                Kuota Dasar
              </label>
              <input
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                id="ben-quota"
                max={100}
                min={1}
                onChange={(e) => setWeeklyQuota(e.target.value)}
                required
                type="number"
                value={weeklyQuota}
              />
            </div>
          </div>

          {mode === "edit_single" ? (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">Status Warga</p>
                <p className="text-xs text-slate-600">
                  Warga nonaktif tidak dapat menerima penyaluran atau cek kuota.
                </p>
              </div>
              <input
                checked={isActive}
                className="size-5 rounded border-slate-300 text-brand focus:ring-brand"
                onChange={(e) => setIsActive(e.target.checked)}
                type="checkbox"
              />
            </label>
          ) : null}

          {mode === "create_family" ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Daftar Anggota Keluarga
                </p>
                <button
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand-soft disabled:opacity-50"
                  disabled={familyMembers.length >= 20}
                  onClick={() =>
                    setFamilyMembers((prev) => [...prev, createEmptyMember()])
                  }
                  type="button"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>

              <p className="text-xs text-slate-600">
                NIK berstatus KTP Saja akan otomatis di-upgrade ke KK Terdaftar.
                NIK yang sudah tercatat di KK resmi lain akan dilewati agar aman.
              </p>

              <div className="space-y-2">
                {familyMembers.map((member, index) => (
                  <div
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                    key={member.id}
                  >
                    <input
                      aria-label={`NIK anggota ${index + 1}`}
                      className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                      inputMode="numeric"
                      maxLength={16}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "").slice(0, 16);
                        setFamilyMembers((prev) =>
                          prev.map((m) =>
                            m.id === member.id ? { ...m, nik: val } : m,
                          ),
                        );
                      }}
                      placeholder={`NIK Anggota ${index + 1}`}
                      type="text"
                      value={member.nik}
                    />
                    <input
                      aria-label={`Nama anggota ${index + 1}`}
                      className="h-10 rounded-lg border border-slate-300 px-3 text-sm uppercase text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                      maxLength={120}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFamilyMembers((prev) =>
                          prev.map((m) =>
                            m.id === member.id ? { ...m, fullName: val } : m,
                          ),
                        );
                      }}
                      placeholder={`Nama Anggota ${index + 1}`}
                      type="text"
                      value={member.fullName}
                    />
                    <button
                      aria-label={`Hapus baris ${index + 1}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                      disabled={familyMembers.length <= 1}
                      onClick={() =>
                        setFamilyMembers((prev) =>
                          prev.filter((m) => m.id !== member.id),
                        )
                      }
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : null}
              <span>
                {mode === "edit_single"
                  ? "Simpan Perubahan"
                  : mode === "create_family"
                    ? "Simpan Sekeluarga"
                    : "Simpan Warga"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
