"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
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
import { parseIdentityTextPaste } from "./helpers";
import type { BeneficiaryCategory, ManagedBeneficiaryItem } from "./types";
import { scanIdentityDocumentAction } from "./vision-actions";
import { preprocessIdentityImageToGrayscale } from "./vision-client";
import type {
  FamilyMemberKkStatus,
  ScannedFamilyMember,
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

const INPUT_CLASS =
  "h-12 w-full rounded-2xl border border-line bg-field px-4 text-sm font-semibold text-ink outline-none transition-colors placeholder:font-normal placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15";

const LABEL_CLASS = "text-xs font-bold uppercase tracking-wide text-ink";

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

function DigitCounterPill({ count }: { count: number }) {
  const complete = count === 16;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
        complete
          ? "bg-emerald-100 text-emerald-800"
          : "bg-field text-ink-muted"
      }`}
    >
      {count}/16
    </span>
  );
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
  const activeMode = initialMode;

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
  const [kkPickerMembers, setKkPickerMembers] = useState<ScannedFamilyMember[]>(
    [],
  );

  const [scanningType, setScanningType] =
    useState<VisionScanDocumentType | null>(null);
  const [scanNotice, setScanNotice] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const pasteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ktpKkInputRef = useRef<HTMLInputElement>(null);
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
      setDuplicateKkConflict(null);

      if (activeMode === "create_family") {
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
        return;
      }

      if (res.data.docType === "KTP_KK") {
        setKkPickerMembers([]);
        if (res.data.nik) setNik(res.data.nik);
        if (res.data.fullName) setFullName(res.data.fullName);
        if (res.data.noKk) setNoKk(res.data.noKk);
        if (res.data.rtRw) setRtRw(res.data.rtRw);
        if (res.data.address) setAddress(res.data.address);
        return;
      }

      if (res.data.docType === "KTP") {
        setKkPickerMembers([]);
        if (res.data.nik) setNik(res.data.nik);
        if (res.data.fullName) setFullName(res.data.fullName);
        if (res.data.rtRw) setRtRw(res.data.rtRw);
        if (res.data.address) setAddress(res.data.address);
        // Preserve existing noKk so KTP scan never wipes a previously scanned/entered KK number.
        if (res.data.noKk && !noKk.trim()) {
          setNoKk(res.data.noKk);
        }
        return;
      }

      // KK scanned in single/edit mode: keep single form, fill noKk (+ missing rtRw/address),
      // and offer optional 1-tap member chips to pick the citizen present at the counter.
      if (res.data.noKk) setNoKk(res.data.noKk);
      if (res.data.rtRw && !rtRw.trim()) setRtRw(res.data.rtRw);
      if (res.data.address && !address.trim()) setAddress(res.data.address);
      setKkPickerMembers(res.data.familyMembers);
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

  function applyPastedIdentityText(raw: string) {
    const parsed = parseIdentityTextPaste(raw);
    const filled: string[] = [];

    if (parsed.nik) {
      setNik(parsed.nik);
      filled.push("NIK");
    }
    if (parsed.noKk) {
      setNoKk(parsed.noKk);
      filled.push("No. KK");
    }
    if (parsed.fullName) {
      setFullName(parsed.fullName);
      filled.push("Nama");
    }
    if (parsed.address) {
      setAddress(parsed.address);
      filled.push("Alamat");
    }
    if (parsed.rtRw) {
      setRtRw(parsed.rtRw);
      filled.push("RT/RW");
    }

    if (filled.length === 0) {
      setError(
        "Belum ada data KTP/KK yang cocok dari teks tersebut. Pastikan label seperti NIK, Nama, atau KARTU KELUARGA No. ikut tersalin.",
      );
      return;
    }

    setError("");
    setDuplicateKkConflict(null);
    setPasteText("");
    setPasteOpen(false);
    setScanNotice(`Teks terbaca (gratis): ${filled.join(", ")}.`);
  }

  async function handlePasteFromClipboard() {
    setError("");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.readText === "function"
      ) {
        const text = await navigator.clipboard.readText();
        if (text.trim().length > 0) {
          applyPastedIdentityText(text);
          return;
        }
      }
    } catch {
      // Clipboard permission may be blocked on iOS/Android; fall back to manual textarea.
    }
    setPasteOpen(true);
    pasteTextareaRef.current?.focus();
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
      ? "Ubah / Lengkapi Data Warga"
      : activeMode === "create_family"
        ? "Daftar Sekeluarga (1 KK)"
        : "Tambah Data Warga";

  const scanDisabled = Boolean(scanningType) || aiScanCredits <= 0;
  const isBusy = submitting || Boolean(scanningType);

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface px-5 py-4">
          <div className="flex items-center gap-2.5">
            {activeMode === "create_family" ? (
              <span className="inline-flex size-9 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <Users aria-hidden="true" className="h-5 w-5" />
              </span>
            ) : null}
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                {title}
              </h2>
              {activeMode !== "create_family" ? (
                <p className="text-[11px] font-medium text-ink-muted">
                  Simpan warga yang datang; bila No. KK sama akan otomatis digabung.
                </p>
              ) : null}
            </div>
          </div>
          <button
            aria-label="Tutup modal"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {aiScanEnabled ? (
              <div className="space-y-3 rounded-3xl border border-line bg-brand-soft/45 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ScanLine aria-hidden="true" className="h-4 w-4 text-brand" />
                    <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                      Scan AI Identitas
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                      aiScanCredits > 0
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    Kredit: {aiScanCredits}
                  </span>
                </div>

                <input
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => void handleScanFile(e, "ktp_kk")}
                  ref={ktpKkInputRef}
                  type="file"
                />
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

                {activeMode !== "create_family" ? (
                  <div className="space-y-2">
                    <button
                      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={scanDisabled}
                      onClick={() => ktpKkInputRef.current?.click()}
                      type="button"
                    >
                      {scanningType === "ktp_kk" ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="h-4 w-4 animate-spin"
                        />
                      ) : (
                        <Camera aria-hidden="true" className="h-4 w-4" />
                      )}
                      <span>
                        {scanningType === "ktp_kk"
                          ? "Memindai KTP + KK..."
                          : "Scan KTP + KK (1 Foto)"}
                      </span>
                    </button>
                    <p className="text-center text-[11px] font-medium text-ink-muted">
                      Foto KTP dan bagian atas KK sekaligus — pastikan tulisan{" "}
                      <strong>No.</strong> di bawah{" "}
                      <strong>KARTU KELUARGA</strong> tidak tertutup (1 kredit).
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={scanDisabled}
                        onClick={() => ktpInputRef.current?.click()}
                        type="button"
                      >
                        {scanningType === "ktp" ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 animate-spin text-brand"
                          />
                        ) : (
                          <Camera
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-brand"
                          />
                        )}
                        <span>
                          {scanningType === "ktp" ? "Memindai..." : "Scan KTP saja"}
                        </span>
                      </button>
                      <button
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink transition-colors hover:bg-field-hover disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={scanDisabled}
                        onClick={() => kkInputRef.current?.click()}
                        type="button"
                      >
                        {scanningType === "kk" ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 animate-spin text-brand"
                          />
                        ) : (
                          <Camera
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-brand"
                          />
                        )}
                        <span>
                          {scanningType === "kk" ? "Memindai..." : "Scan KK saja"}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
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
                    <span>
                      {scanningType === "kk"
                        ? "Memindai Lembar KK..."
                        : "Scan Lembar KK (Multi Anggota)"}
                    </span>
                  </button>
                )}

                {aiScanCredits <= 0 ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0"
                    />
                    <span>
                      Saldo kredit AI Scan habis. Hubungi Superadmin untuk top-up,
                      atau isi data manual di bawah.
                    </span>
                  </div>
                ) : (
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
                    <ShieldCheck
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                    />
                    <span>Hitam-putih di HP &amp; tidak pernah disimpan (ZDR).</span>
                  </p>
                )}
              </div>
            ) : null}

            {activeMode !== "create_family" ? (
              <div className="space-y-2.5 rounded-2xl border border-line bg-field p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-ink hover:text-brand"
                    onClick={() => setPasteOpen((prev) => !prev)}
                    type="button"
                  >
                    <ClipboardPaste
                      aria-hidden="true"
                      className="h-4 w-4 text-brand"
                    />
                    <span>Tempel Teks dari Live Text / Lens (Gratis)</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 text-ink-muted transition-transform ${
                        pasteOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  <button
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-[11px] font-bold text-brand ring-1 ring-line transition-colors hover:bg-brand-soft"
                    onClick={() => void handlePasteFromClipboard()}
                    type="button"
                  >
                    <ClipboardPaste aria-hidden="true" className="h-3 w-3" />
                    <span>Tempel &amp; Isi</span>
                  </button>
                </div>

                {pasteOpen ? (
                  <div className="space-y-2">
                    <textarea
                      className="w-full rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-xs text-ink outline-none placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/15"
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder="Tempel hasil salin teks dari Live Text (iPhone), Google Lens (Android), atau WA..."
                      ref={pasteTextareaRef}
                      rows={3}
                      value={pasteText}
                    />
                    <div className="flex justify-end">
                      <button
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
                        disabled={!pasteText.trim()}
                        onClick={() => applyPastedIdentityText(pasteText)}
                        type="button"
                      >
                        <span>Proses Teks</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {scanNotice ? (
              <div
                className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
                role="status"
              >
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>{scanNotice}</span>
              </div>
            ) : null}

            {activeMode !== "create_family" && kkPickerMembers.length > 0 ? (
              <div className="space-y-2 rounded-2xl border border-line bg-field p-3.5">
                <p className="text-xs font-bold text-ink">
                  Pilih warga yang datang (opsional):
                </p>
                <div className="flex flex-wrap gap-2">
                  {kkPickerMembers.map((member) => {
                    const selected = nik === member.nik;
                    return (
                      <button
                        className={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-xs font-bold transition-colors ${
                          selected
                            ? "border-brand bg-brand text-white"
                            : "border-line bg-surface text-ink hover:bg-brand-soft hover:text-brand"
                        }`}
                        key={member.nik}
                        onClick={() => {
                          setNik(member.nik);
                          setFullName(member.fullName);
                        }}
                        type="button"
                      >
                        <span>{member.fullName}</span>
                      </button>
                    );
                  })}
                </div>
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
                      Nomor KK Sudah Terdaftar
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
                      noKkInputRef.current?.focus();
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
                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 sm:text-sm"
                role="alert"
              >
                {error}
              </div>
            ) : null}

            {activeMode !== "create_family" ? (
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className={LABEL_CLASS} htmlFor="ben-nik">
                      NIK (16 Digit)
                    </label>
                    <DigitCounterPill count={nik.length} />
                  </div>
                  <input
                    className={`${INPUT_CLASS} font-mono tracking-wider`}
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
                  <label className={`${LABEL_CLASS} mb-1.5 block`} htmlFor="ben-name">
                    Nama Lengkap
                  </label>
                  <input
                    className={`${INPUT_CLASS} uppercase`}
                    id="ben-name"
                    maxLength={120}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sesuai KTP / KK"
                    required
                    type="text"
                    value={fullName}
                  />
                </div>
              </div>
            ) : null}

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className={LABEL_CLASS} htmlFor="ben-kk">
                  Nomor KK (16 Digit){" "}
                  {activeMode === "create_family" ? (
                    <span className="text-red-600">*</span>
                  ) : (
                    <span className="font-normal normal-case text-ink-muted">
                      (wajib untuk LPG 3 kg)
                    </span>
                  )}
                </label>
                <DigitCounterPill count={noKk.length} />
              </div>
              <input
                className={`${INPUT_CLASS} font-mono tracking-wider`}
                id="ben-kk"
                inputMode="numeric"
                maxLength={16}
                onChange={(e) => {
                  setNoKk(e.target.value.replace(/\D/g, "").slice(0, 16));
                  if (duplicateKkConflict) setDuplicateKkConflict(null);
                }}
                placeholder="16 digit Nomor Kartu Keluarga"
                ref={noKkInputRef}
                required={activeMode === "create_family"}
                type="text"
                value={noKk}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={`${LABEL_CLASS} mb-1.5 block`} htmlFor="ben-rtrw">
                  RT / RW
                </label>
                <input
                  className={`${INPUT_CLASS} uppercase`}
                  id="ben-rtrw"
                  maxLength={40}
                  onChange={(e) => setRtRw(e.target.value)}
                  placeholder="RT 001 / RW 002"
                  required
                  type="text"
                  value={rtRw}
                />
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className={LABEL_CLASS} htmlFor="ben-address">
                    Alamat (Jalan/Dusun/Blok)
                  </label>
                  <span className="text-[10px] font-semibold tabular-nums text-ink-muted">
                    {address.length}/200
                  </span>
                </div>
                <input
                  className={INPUT_CLASS}
                  id="ben-address"
                  maxLength={200}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Otomatis dari scan atau isi manual"
                  type="text"
                  value={address}
                />
              </div>
            </div>

            <div>
              <span className={`${LABEL_CLASS} mb-1.5 block`}>Kategori</span>
              <div className="grid grid-cols-2 gap-2 rounded-full bg-field p-1">
                <button
                  aria-pressed={category === "RUMAH_TANGGA"}
                  className={`h-11 rounded-full text-xs font-bold transition-colors ${
                    category === "RUMAH_TANGGA"
                      ? "bg-surface text-brand shadow-card-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                  onClick={() => setCategory("RUMAH_TANGGA")}
                  type="button"
                >
                  Rumah Tangga
                </button>
                <button
                  aria-pressed={category === "UMKM"}
                  className={`h-11 rounded-full text-xs font-bold transition-colors ${
                    category === "UMKM"
                      ? "bg-surface text-brand shadow-card-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                  onClick={() => setCategory("UMKM")}
                  type="button"
                >
                  UMKM
                </button>
              </div>
            </div>

            {activeMode !== "create_family" && category === "UMKM" ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className={LABEL_CLASS} htmlFor="ben-nib">
                    NIB (Opsional, teks saja)
                  </label>
                  <span className="text-[10px] font-semibold tabular-nums text-ink-muted">
                    {nib.length}/40
                  </span>
                </div>
                <input
                  className={`${INPUT_CLASS} font-mono`}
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
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-field px-4 py-3 transition-colors hover:bg-field-hover">
                <div>
                  <p className="text-sm font-bold text-ink">
                    Sudah terdaftar di MAP Pertamina
                  </p>
                  <p className="text-xs text-ink-muted">
                    Aktifkan jika NIK sudah diverifikasi di MAP sebelumnya.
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

            {activeMode === "create_family" ? (
              <div className="space-y-2.5 rounded-2xl border border-line bg-field p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink">
                    Anggota Keluarga (
                    {familyMembers.filter((m) => m.selected).length} dipilih)
                  </p>
                  <button
                    className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-bold text-brand ring-1 ring-line hover:bg-brand-soft disabled:opacity-50"
                    disabled={familyMembers.length >= 20}
                    onClick={() =>
                      setFamilyMembers((prev) => [...prev, createEmptyMember()])
                    }
                    type="button"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {familyMembers.map((member, index) => (
                    <div
                      className={`space-y-2 rounded-2xl border p-3 ${
                        member.kkStatus === "other_valid_kk" && !member.selected
                          ? "border-red-200 bg-red-50/40"
                          : "border-line bg-surface"
                      }`}
                      key={member.id}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                          <input
                            checked={member.selected}
                            className="size-4 rounded border-line text-brand focus:ring-brand"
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
                          className="h-10 rounded-xl border border-line bg-field px-3 font-mono text-sm text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15"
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
                          className="h-10 rounded-xl border border-line bg-field px-3 text-sm uppercase text-ink outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15"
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
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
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

            <details className="group rounded-2xl border border-line bg-surface px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-ink-muted hover:text-ink">
                <span>
                  Pengaturan Lanjutan (Kuota Dasar: {weeklyQuota}
                  {activeMode === "edit_single"
                    ? isActive
                      ? " • Aktif"
                      : " • Nonaktif"
                    : ""}
                  )
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="mt-3 space-y-3 border-t border-line pt-3">
                <div>
                  <label
                    className={`${LABEL_CLASS} mb-1.5 block`}
                    htmlFor="ben-quota"
                  >
                    Kuota Dasar Cadangan
                  </label>
                  <input
                    className={INPUT_CLASS}
                    id="ben-quota"
                    max={100}
                    min={1}
                    onChange={(e) => setWeeklyQuota(e.target.value)}
                    required
                    type="number"
                    value={weeklyQuota}
                  />
                </div>

                {activeMode === "edit_single" ? (
                  <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-line bg-field px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-ink">Status Warga</p>
                      <p className="text-xs text-ink-muted">
                        Warga nonaktif tidak dapat menerima penyaluran.
                      </p>
                    </div>
                    <input
                      checked={isActive}
                      className="size-5 rounded border-line text-brand focus:ring-brand"
                      onChange={(e) => setIsActive(e.target.checked)}
                      type="checkbox"
                    />
                  </label>
                ) : null}
              </div>
            </details>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-line bg-surface px-5 py-3.5 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-bold text-ink transition-colors hover:bg-field"
              disabled={isBusy}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-white shadow-cta transition-colors hover:bg-brand-hover disabled:opacity-60"
              disabled={isBusy}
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
