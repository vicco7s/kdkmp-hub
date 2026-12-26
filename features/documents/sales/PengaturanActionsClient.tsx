"use client";

import { useEffect, useState } from "react";
import { HardDriveUpload, KeyRound, X } from "lucide-react";
import { ChangePasswordCard } from "@/features/auth/ChangePasswordCard";
import { SalesDriveSettingsCard } from "./SalesDriveSettingsCard";
import type { SalesDriveConfigSummary } from "./types";

type ActiveModal = "drive" | "password" | null;

type PengaturanActionsClientProps = {
  koperasiSlug: string;
  canManageSalesDrive: boolean;
  initialSalesDriveConfig: SalesDriveConfigSummary | null;
};

export function PengaturanActionsClient({
  koperasiSlug,
  canManageSalesDrive,
  initialSalesDriveConfig,
}: PengaturanActionsClientProps) {
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [driveConfig, setDriveConfig] =
    useState<SalesDriveConfigSummary | null>(initialSalesDriveConfig);

  useEffect(() => {
    if (!activeModal) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setActiveModal(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeModal]);

  return (
    <>
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6">
        <div className="mb-3">
          <h2 className="text-base font-bold text-ink">
            Pengaturan Lanjutan &amp; Keamanan
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted sm:text-sm">
            Pilih menu di bawah untuk membuka formulir pengaturan.
          </p>
        </div>

        <div className="divide-y divide-line-soft rounded-2xl border border-line bg-canvas">
          {canManageSalesDrive && driveConfig ? (
            <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-accent">
                  <HardDriveUpload className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-ink">
                      Google Drive Laporan Sales
                    </p>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        driveConfig.isConfigured
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                      }`}
                    >
                      {driveConfig.isConfigured
                        ? "Siap Digunakan"
                        : "Belum Lengkap"}
                    </span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">
                    Konfigurasi Web App URL &amp; Token Google Apps Script
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveModal("drive")}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-brand px-4 text-xs font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover"
              >
                Atur
              </button>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">
                  Keamanan &amp; Password
                </p>
                <p className="truncate text-xs text-ink-muted">
                  Perbarui password akun Anda
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal("password")}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-line bg-white px-4 text-xs font-semibold text-ink transition-colors hover:bg-field-hover"
            >
              Ganti Password
            </button>
          </div>
        </div>
      </section>

      {/* Google Drive Settings Modal */}
      {activeModal === "drive" && canManageSalesDrive && driveConfig ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-gas-drive-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-white shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-accent">
                  <HardDriveUpload className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3
                  id="modal-gas-drive-title"
                  className="text-base font-bold text-ink"
                >
                  Google Drive Laporan Sales (GAS)
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setActiveModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5">
              <SalesDriveSettingsCard
                koperasiSlug={koperasiSlug}
                initialConfig={driveConfig}
                inModal
                onConfigUpdated={(next) => setDriveConfig(next)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Change Password Modal */}
      {activeModal === "password" ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-change-password-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-white shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3
                  id="modal-change-password-title"
                  className="text-base font-bold text-ink"
                >
                  Ganti Password Akun
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setActiveModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5">
              <ChangePasswordCard
                title="Perbarui Password"
                description="Mengganti password akan mengeluarkan sesi login di perangkat lain."
                className="border-0 p-0 shadow-none sm:p-0"
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
