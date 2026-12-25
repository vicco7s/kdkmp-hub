"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { parseRtRwParts } from "./helpers";
import type { AdminBeneficiarySearchItem } from "./types";

export const MAP_PERTAMINA_URL =
  "https://subsiditepatlpg.mypertamina.id/merchant-login";

/** Copies text to the clipboard using the async Clipboard API with an execCommand fallback. */
export async function copyTextToClipboard(value: string): Promise<boolean> {
  if (!value) {
    return false;
  }

  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for non-HTTPS or restricted contexts.
  }

  if (typeof document === "undefined") {
    return false;
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

type CopyChipSpec = {
  id: string;
  label: string;
  value: string;
  mono?: boolean;
  fullWidth?: boolean;
  editableWhenEmpty?: boolean;
};

type MapCompanionPanelProps = {
  beneficiary: AdminBeneficiarySearchItem;
  mapConfirmed: boolean;
  onMapConfirmedChange: (checked: boolean) => void;
  onEditBeneficiary?: () => void;
};

export function MapCompanionPanel({
  beneficiary,
  mapConfirmed,
  onMapConfirmedChange,
  onEditBeneficiary,
}: MapCompanionPanelProps) {
  const [copiedIds, setCopiedIds] = useState<Set<string>>(() => new Set());
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) {
        clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  async function handleCopy(id: string, value: string) {
    if (!value) return;
    setCopyError("");
    const ok = await copyTextToClipboard(value);
    if (!ok) {
      setCopyError("Tidak dapat menyalin otomatis. Salin manual dari kartu.");
      return;
    }
    setCopiedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setLastCopiedId(id);
    if (pulseTimerRef.current) {
      clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = setTimeout(() => {
      setLastCopiedId((current) => (current === id ? null : current));
    }, 1500);
  }

  if (beneficiary.isRegisteredMap) {
    const nikCopied = copiedIds.has("nik-fast");
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-card-sm">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <ShieldCheck aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">
              Pendamping MAP Pertamina — Jalur Cepat
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Warga sudah terdaftar di MAP. Salin NIK untuk input di MAP sekarang,
              atau simpan dulu untuk direkap nanti.
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors ${
              nikCopied
                ? "bg-emerald-600 text-white"
                : "bg-field text-ink hover:bg-field-hover"
            }`}
            onClick={() => handleCopy("nik-fast", beneficiary.nik)}
            type="button"
          >
            {nikCopied ? (
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
            ) : (
              <Copy aria-hidden="true" className="h-4 w-4 shrink-0" />
            )}
            <span>{nikCopied ? "NIK Disalin" : "Salin NIK"}</span>
          </button>

          <a
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-soft px-5 text-sm font-bold text-brand transition-colors hover:bg-brand-soft-hover"
            href={MAP_PERTAMINA_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Buka MAP Pertamina</span>
          </a>
        </div>

        <p className="mt-2.5 text-center text-[11px] text-ink-muted">
          Tips: buka 1 tab MAP saja di awal, lalu cukup geser tab di HP.
        </p>

        {copyError ? (
          <p className="mt-2 text-xs font-semibold text-red-700" role="alert">
            {copyError}
          </p>
        ) : null}
      </div>
    );
  }

  const { rt, rw } = parseRtRwParts(beneficiary.rtRw);
  const chips: CopyChipSpec[] = [
    { id: "nik", label: "NIK", value: beneficiary.nik, mono: true },
    {
      id: "noKk",
      label: "No. KK",
      value: beneficiary.noKk ?? "",
      mono: true,
    },
    { id: "fullName", label: "Nama", value: beneficiary.fullName, fullWidth: true },
    {
      id: "address",
      label: "Alamat",
      value: beneficiary.address,
      fullWidth: true,
      editableWhenEmpty: true,
    },
    { id: "rt", label: "RT", value: rt, mono: true },
    { id: "rw", label: "RW", value: rw, mono: true },
  ];

  if (beneficiary.category === "UMKM" && beneficiary.nib.trim().length > 0) {
    chips.push({
      id: "nib",
      label: "NIB",
      value: beneficiary.nib.trim(),
      mono: true,
      fullWidth: true,
    });
  }

  const copyableChips = chips.filter((chip) => chip.value.trim().length > 0);
  const copiedCount = copyableChips.filter((chip) =>
    copiedIds.has(chip.id),
  ).length;
  const nextChip = copyableChips.find((chip) => !copiedIds.has(chip.id)) ?? null;

  return (
    <div className="space-y-3.5 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
          />
          <p className="text-xs font-bold leading-relaxed text-amber-950 sm:text-sm">
            Warga belum terdaftar di MAP — wajib input &amp; foto KTP di MAP
            sekarang saat warga masih di loket.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full bg-surface px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-ink ring-1 ring-amber-300">
          {copiedCount}/{copyableChips.length} disalin
        </span>
      </div>

      {copyableChips.length > 0 ? (
        <button
          className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors ${
            nextChip
              ? "bg-brand text-white shadow-cta hover:bg-brand-hover"
              : "bg-emerald-600 text-white hover:bg-emerald-700"
          }`}
          onClick={() => {
            if (nextChip) {
              void handleCopy(nextChip.id, nextChip.value);
            }
          }}
          type="button"
        >
          {nextChip ? (
            <>
              <Copy aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>
                Salin Berikutnya ({copiedCount + 1}/{copyableChips.length}):{" "}
                {nextChip.label}
              </span>
            </>
          ) : (
            <>
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>Semua Data Sudah Disalin</span>
            </>
          )}
        </button>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {chips.map((chip) => {
          const isEmpty = chip.value.trim().length === 0;
          const isCopied = copiedIds.has(chip.id);
          const isJustCopied = lastCopiedId === chip.id;

          if (isEmpty) {
            return (
              <div
                className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-dashed border-amber-300 bg-surface/80 px-3.5 py-2.5 ${
                  chip.fullWidth ? "col-span-2" : ""
                }`}
                key={chip.id}
              >
                <div className="min-w-0">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    {chip.label}
                  </span>
                  <span className="block text-xs font-semibold text-amber-800">
                    Belum diisi
                  </span>
                </div>
                {chip.editableWhenEmpty && onEditBeneficiary ? (
                  <button
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-brand-soft px-3 text-xs font-bold text-brand transition-colors hover:bg-brand-soft-hover"
                    onClick={onEditBeneficiary}
                    type="button"
                  >
                    <Pencil aria-hidden="true" className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                ) : null}
              </div>
            );
          }

          return (
            <button
              aria-label={`Salin ${chip.label}`}
              className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                chip.fullWidth ? "col-span-2" : ""
              } ${
                isCopied
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-line bg-surface text-ink hover:bg-field-hover"
              }`}
              key={chip.id}
              onClick={() => handleCopy(chip.id, chip.value)}
              type="button"
            >
              <div className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  {chip.label}
                  {isJustCopied ? (
                    <span className="ml-1.5 text-emerald-700">Disalin!</span>
                  ) : null}
                </span>
                <span
                  className={`block truncate text-sm font-bold ${
                    chip.mono ? "font-mono" : ""
                  }`}
                >
                  {chip.value}
                </span>
              </div>
              <span
                className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full ${
                  isCopied
                    ? "bg-emerald-600 text-white"
                    : "bg-field text-ink-muted"
                }`}
              >
                {isCopied ? (
                  <Check aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {copyError ? (
        <p className="text-xs font-semibold text-red-700" role="alert">
          {copyError}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <a
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-soft px-5 text-sm font-bold text-brand transition-colors hover:bg-brand-soft-hover"
          href={MAP_PERTAMINA_URL}
          rel="noopener noreferrer"
          target="_blank"
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>Buka MAP Pertamina</span>
        </a>
        <p className="text-center text-[11px] text-amber-900/80">
          Tips: buka 1 tab MAP saja di awal, lalu cukup geser tab di HP.
        </p>
      </div>

      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-amber-300 bg-surface px-4 py-3 text-sm font-bold text-ink">
        <input
          checked={mapConfirmed}
          className="size-5 shrink-0 rounded border-line text-brand focus:ring-brand"
          onChange={(e) => onMapConfirmedChange(e.target.checked)}
          type="checkbox"
        />
        <span>Saya sudah input &amp; foto KTP warga ini di MAP</span>
      </label>
    </div>
  );
}
