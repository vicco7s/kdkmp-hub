"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LoaderCircle,
  Plus,
  ScanLine,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  addFamilyBulkAction,
  updateBeneficiaryAction,
  upsertBeneficiaryAction,
} from "./actions";
import type { BeneficiaryCategory, ManagedBeneficiaryItem } from "./types";
import { scanIdentityDocumentAction } from "./vision-actions";
import { preprocessIdentityImageToGrayscale } from "./vision-client";
import type {
  FamilyMemberKkStatus,
  VisionScanDocumentType,
} from "./vision-types";

type FamilyMemberDraft = {
  id: string;
  nik: string;
  fullName: string;
  hubungan?: string;
  kkStatus?: FamilyMemberKkStatus;
  existingNoKkLastFour?: string;
  selected: boolean;
};

type BeneficiaryModalProps = {
  slug: string;
  mode: "create_single" | "edit_single" | "create_family";
  editingItem?: ManagedBeneficiaryItem | null;
  initialQuery?: string;
  aiScanEnabled?: boolean;
  aiScanCredits?: number;
  onCreditsChange?: (credits: number) => void;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

function createEmptyMember(): FamilyMemberDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    nik: "",
    fullName: "",
    selected: true,
  };
}

function renderKkStatusBadge(member: FamilyMemberDraft) {
  switch (member.kkStatus) {
    case "ktp_only":
      return (
        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
          Upgrade KTP → KK
        </span>
      );
    case "same_kk":
      return (
        <span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
          KK Sama
        </span>
      );
    case "other_valid_kk":
      return (
        <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
          KK Lain (••{member.existingNoKkLastFour ?? "????"})
        </span>
      );
    case "new":
      return (
        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
          Baru
        </span>
      );
    default:
      return null;
  }
}

export function BeneficiaryModal({
  slug,
  mode: initialMode,
  editingItem,
  initialQuery = "",
  aiScanEnabled = false,
  aiScanCredits = 0,
  onCreditsChange,
  onClose,
  onSuccess,
}: BeneficiaryModalProps) {
  const isNumericInitial = /^\d+$/.test(initialQuery.trim());
  const [activeMode, setActiveMode] = useState(initialMode);

  const [nik, setNik] = useState(
    editingItem?.nik ?? (isNumericInitial ? initialQuery.trim().slice(0, 16) : ""),
  );
  const [noKk, setNoKk] = useState(editingItem?.noKk ?? "");
  const [fullName, setFullName] = useState(
    editingItem?.fullName ??
      (!isNumericInitial ? initialQuery.trim().toUpperCase() : ""),
  );
  const [rtRw, setRtRw] = useState(editingItem?.rtRw ?? "");
  const [address, setAddress] = useState(editingItem?.address ?? "");
  const [nib, setNib] = useState(editingItem?.nib ?? "");
  const [isRegisteredMap, setIsRegisteredMap] = useState(
    editingItem?.isRegisteredMap ?? false,
  );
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

  const [scanningType, setScanningType] =
    useState<VisionScanDocumentType | null>(null);
  const [scanNotice, setScanNotice] = useState("");
  const ktpInputRef = useRef<HTMLInputElement>(null);
  const kkInputRef = useRef<HTMLInputElement>(null);
  const noKkInputRef = useRef<HTMLInputElement>(null);

  const [duplicateKkConflict, setDuplicateKkConflict] = useState<{
    message: string;
    existingMembers: string[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleScanFile(
    event: ChangeEvent<HTMLInputElement>,
    scanType: VisionScanDocumentType,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setScanningType(scanType);
    setScanNotice("");
    setError("");

    try {
      const base64Image = await preprocessIdentityImageToGrayscale(
        file,
        scanType,
      );

      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("documentType", scanType);
      fd.set("base64Image", base64Image);

      const res = await scanIdentityDocumentAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }

      onCreditsChange?.(res.data.creditsRemaining);
      setScanNotice(res.message);

      if (res.data.docType === "KK") {
        setActiveMode("create_family");
        if (res.data.noKk) setNoKk(res.data.noKk);
        if (res.data.rtRw) setRtRw(res.data.rtRw);
        if (res.data.address) setAddress(res.data.address);
        if (res.data.familyMembers.length > 0) {
          setFamilyMembers(
            res.data.familyMembers.map((member, index) => ({
              id: `${Date.now()}-${index}-${member.nik}`,
              nik: member.nik,
              fullName: member.fullName,
              hubungan: member.hubungan,
              kkStatus: member.kkStatus,
              existingNoKkLastFour: member.existingNoKkLastFour,
              selected: member.defaultSelected,
            })),
          );
        }
      } else {
        setActiveMode("create_single");
        if (res.data.nik) setNik(res.data.nik);
        if (res.data.fullName) setFullName(res.data.fullName);
        if (res.data.rtRw) setRtRw(res.data.rtRw);
        if (res.data.address) setAddress(res.data.address);
        setNoKk(res.data.noKk);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memproses foto dokumen. Silakan coba lagi.",
      );
    } finally {
      setScanningType(null);
    }
  }

  async function submitForm(confirmJoinExistingKk: boolean) {
    setSubmitting(true);
    setError("");
    if (!confirmJoinExistingKk) {
      setDuplicateKkConflict(null);
    }

    try {
      const formData = new FormData();
      formData.set("requestedSlug", slug);
      formData.set("rtRw", rtRw.trim());
      formData.set("address", address.trim());
      formData.set("category", category);
      formData.set("weeklyQuota", weeklyQuota);

      if (activeMode === "create_family") {
        const cleanedMembers = familyMembers
          .filter((m) => m.selected)
          .map((m) => ({
            nik: m.nik.replace(/\D/g, ""),
            fullName: m.fullName.trim().toUpperCase(),
          }))
          .filter((m) => m.nik.length > 0 || m.fullName.length > 0);

        if (cleanedMembers.length === 0) {
          setError("Pilih minimal 1 anggota keluarga untuk disimpan.");
          return;
        }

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
      formData.set("nib", category === "UMKM" ? nib.trim() : "");
      formData.set("isRegisteredMap", isRegisteredMap ? "true" : "false");
      if (confirmJoinExistingKk) {
        formData.set("confirmJoinExistingKk", "true");
      }

      if (activeMode === "edit_single" && editingItem) {
        formData.set("id", editingItem.id);
        formData.set("isActive", isActive ? "true" : "false");
        const res = await updateBeneficiaryAction(formData);
        if (!res.success) {
          if ("code" in res && res.code === "DUPLICATE_KK_CONFIRM_REQUIRED") {
            setDuplicateKkConflict({
              message: res.message,
              existingMembers: res.existingMembers,
            });
            return;
          }
          setDuplicateKkConflict(null);
          setError(res.message);
          return;
        }
        setDuplicateKkConflict(null);
        onSuccess(res.message);
        return;
      }

      const res = await upsertBeneficiaryAction(formData);
      if (!res.success) {
        if ("code" in res && res.code === "DUPLICATE_KK_CONFIRM_REQUIRED") {
          setDuplicateKkConflict({
            message: res.message,
            existingMembers: res.existingMembers,
          });
          return;
        }
        setDuplicateKkConflict(null);
        setError(res.message);
        return;
      }
      setDuplicateKkConflict(null);
      onSuccess(res.message);
    } catch {
      setError("Terjadi gangguan saat menyimpan data warga. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitForm(false);
  }

  const title =
    activeMode === "edit_single"
      ? "Ubah Data Warga"
      : activeMode === "create_family"
        ? "Daftar Sekeluarga (1 KK)"
        : "Tambah Data Warga";

  const showAiScanner = aiScanEnabled && initialMode !== "edit_single";
  const scanDisabled = Boolean(scanningType) || aiScanCredits <= 0;

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            {activeMode === "create_family" ? (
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
          {showAiScanner ? (
            <div className="space-y-3 rounded-2xl border border-brand-border bg-brand-soft/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanLine aria-hidden="true" className="h-4 w-4 text-brand" />
                  <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                    Scan AI KTP / KK (ZDR)
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    aiScanCredits > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  Sisa Kredit: {aiScanCredits}
                </span>
              </div>

              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                />
                <span>
                  Foto diubah ke hitam-putih di perangkat Anda dan{" "}
                  <strong>tidak pernah disimpan</strong> (Zero Data Retention).
                  Biaya: 1 kredit/scan baru.
                </span>
              </p>

              {aiScanCredits <= 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>
                    Saldo kredit AI Scan habis. Hubungi Superadmin untuk top-up
                    kredit, atau isi data manual di bawah.
                  </span>
                </div>
              ) : null}

              <input
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleScanFile(e, "ktp")}
                ref={ktpInputRef}
                type="file"
              />
              <input
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleScanFile(e, "kk")}
                ref={kkInputRef}
                type="file"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 text-xs font-bold text-slate-900 transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={scanDisabled}
                  onClick={() => ktpInputRef.current?.click()}
                  type="button"
                >
                  {scanningType === "ktp" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin text-brand"
                    />
                  ) : (
                    <Camera aria-hidden="true" className="h-4 w-4 text-brand" />
                  )}
                  <span>{scanningType === "ktp" ? "Memindai..." : "Scan KTP"}</span>
                </button>
                <button
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={scanDisabled}
                  onClick={() => kkInputRef.current?.click()}
                  type="button"
                >
                  {scanningType === "kk" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <Camera aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>{scanningType === "kk" ? "Memindai..." : "Scan KK"}</span>
                </button>
              </div>
            </div>
          ) : null}

          {scanNotice ? (
            <div
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
              role="status"
            >
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{scanNotice}</span>
            </div>
          ) : null}

          {duplicateKkConflict ? (
            <div
              className="space-y-3 rounded-2xl border border-amber-300 bg-brand-accent/40 p-4 text-ink"
              role="alert"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                />
                <div className="space-y-1.5 text-sm">
                  <p className="font-extrabold text-ink">
                    Konfirmasi Nomor KK Sudah Terdaftar
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {duplicateKkConflict.message}
                  </p>
                  {duplicateKkConflict.existingMembers.length > 0 ? (
                    <ul className="list-inside list-disc space-y-0.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink">
                      {duplicateKkConflict.existingMembers.map((name, idx) => (
                        <li key={`${name}-${idx}`}>{name}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-xs font-bold text-ink hover:bg-field"
                  disabled={submitting}
                  onClick={() => {
                    setDuplicateKkConflict(null);
                    setTimeout(() => noKkInputRef.current?.focus(), 0);
                  }}
                  type="button"
                >
                  Batal / Perbaiki No. KK
                </button>
                <button
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-60"
                  disabled={submitting}
                  onClick={() => void submitForm(true)}
                  type="button"
                >
                  {submitting ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <Users aria-hidden="true" className="h-4 w-4" />
                  )}
                  <span>Gabungkan ke KK ini</span>
                </button>
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {activeMode !== "create_family" ? (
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
                {activeMode === "create_family" ? (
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
              onChange={(e) => {
                setNoKk(e.target.value.replace(/\D/g, "").slice(0, 16));
                if (duplicateKkConflict) setDuplicateKkConflict(null);
              }}
              placeholder="Kosongkan jika warga belum membawa KK"
              ref={noKkInputRef}
              required={activeMode === "create_family"}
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

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                className="block text-xs font-bold uppercase tracking-wide text-ink"
                htmlFor="ben-address"
              >
                Alamat (Jalan/Dusun/Blok){" "}
                <span className="font-normal normal-case text-ink-muted">
                  (opsional)
                </span>
              </label>
              <span className="text-[11px] font-semibold tabular-nums text-ink-muted">
                {address.length}/200
              </span>
            </div>
            <input
              className="h-11 w-full rounded-xl border border-line bg-field px-3.5 text-sm font-medium text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
              id="ben-address"
              maxLength={200}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Otomatis terisi dari scan KTP/KK atau isi manual"
              type="text"
              value={address}
            />
          </div>

          {activeMode !== "create_family" && category === "UMKM" ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  className="block text-xs font-bold uppercase tracking-wide text-ink"
                  htmlFor="ben-nib"
                >
                  NIB (Opsional, teks saja)
                </label>
                <span className="text-[11px] font-semibold tabular-nums text-ink-muted">
                  {nib.length}/40
                </span>
              </div>
              <input
                className="h-11 w-full rounded-xl border border-line bg-field px-3.5 text-sm font-medium text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
                id="ben-nib"
                maxLength={40}
                onChange={(e) => setNib(e.target.value)}
                placeholder="Nomor Induk Berusaha UMKM"
                type="text"
                value={nib}
              />
            </div>
          ) : null}

          {activeMode !== "create_family" ? (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-field px-4 py-3 hover:bg-field-hover">
              <div>
                <p className="text-sm font-bold text-ink">
                  Sudah terdaftar di MAP Pertamina
                </p>
                <p className="text-xs text-ink-muted">
                  Aktifkan bila NIK warga sudah diverifikasi di sistem Merchant
                  Apps Pertamina.
                </p>
              </div>
              <input
                checked={isRegisteredMap}
                className="size-5 shrink-0 rounded border-line text-brand focus:ring-brand"
                onChange={(e) => setIsRegisteredMap(e.target.checked)}
                type="checkbox"
              />
            </label>
          ) : null}

          {activeMode === "edit_single" ? (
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

          {activeMode === "create_family" ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Daftar Anggota Keluarga (
                  {familyMembers.filter((m) => m.selected).length} dipilih)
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
                NIK yang sudah tercatat di KK resmi lain tidak dicentang otomatis
                agar aman.
              </p>

              <div className="space-y-2">
                {familyMembers.map((member, index) => (
                  <div
                    className={`space-y-2 rounded-lg border p-2.5 ${
                      member.kkStatus === "other_valid_kk" && !member.selected
                        ? "border-red-200 bg-red-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                    key={member.id}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          checked={member.selected}
                          className="size-4 rounded border-slate-300 text-brand focus:ring-brand"
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFamilyMembers((prev) =>
                              prev.map((m) =>
                                m.id === member.id
                                  ? { ...m, selected: checked }
                                  : m,
                              ),
                            );
                          }}
                          type="checkbox"
                        />
                        <span>
                          {member.hubungan || `Anggota ${index + 1}`}
                        </span>
                      </label>
                      {renderKkStatusBadge(member)}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <input
                        aria-label={`NIK anggota ${index + 1}`}
                        className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                        inputMode="numeric"
                        maxLength={16}
                        onChange={(e) => {
                          const val = e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 16);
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
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              disabled={submitting || Boolean(scanningType)}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
              disabled={submitting || Boolean(scanningType)}
              type="submit"
            >
              {submitting ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : null}
              <span>
                {activeMode === "edit_single"
                  ? "Simpan Perubahan"
                  : activeMode === "create_family"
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
