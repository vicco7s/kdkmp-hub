"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Globe,
  HandCoins,
  Package,
  QrCode,
  ScanLine,
  Sparkles,
  Users,
} from "lucide-react";
import { AiAssistantModal } from "./AiAssistantModal";
import { BatchKomoditasTab } from "./BatchKomoditasTab";
import { BeneficiaryModal } from "./BeneficiaryModal";
import { DataWargaTab } from "./DataWargaTab";
import { PenyaluranTab } from "./PenyaluranTab";
import { RiwayatLpjTab } from "./RiwayatLpjTab";
import type {
  KoperasiTimezone,
  ManagedBeneficiaryItem,
  SubsidyWorkspaceInitialData,
} from "./types";

type SubTabId = "penyaluran" | "warga" | "batch" | "riwayat";

type SubsidiWorkspaceClientProps = {
  slug: string;
  koperasiName: string;
  timezone: KoperasiTimezone;
  canManage: boolean;
  aiScanEnabled: boolean;
  aiAssistantEnabled?: boolean;
  aiScanCredits: number;
  initialData: SubsidyWorkspaceInitialData;
};

const SUB_TABS: {
  id: SubTabId;
  label: string;
  icon: typeof HandCoins;
}[] = [
  { id: "penyaluran", label: "Penyaluran", icon: HandCoins },
  { id: "warga", label: "Data Warga", icon: Users },
  { id: "batch", label: "Batch & Stok", icon: Package },
  { id: "riwayat", label: "Riwayat & LPJ", icon: ClipboardList },
];

export function SubsidiWorkspaceClient({
  slug,
  koperasiName,
  timezone,
  canManage,
  aiScanEnabled,
  aiAssistantEnabled = false,
  aiScanCredits,
  initialData,
}: SubsidiWorkspaceClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SubTabId>("penyaluran");
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [toast, setToast] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [wargaRefreshKey, setWargaRefreshKey] = useState(0);
  const [creditsRemaining, setCreditsRemaining] = useState(aiScanCredits);
  const [prevPropCredits, setPrevPropCredits] = useState(aiScanCredits);
  if (prevPropCredits !== aiScanCredits) {
    setPrevPropCredits(aiScanCredits);
    setCreditsRemaining(aiScanCredits);
  }

  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: "create_single" | "edit_single" | "create_family";
    editingItem: ManagedBeneficiaryItem | null;
    initialQuery: string;
  }>({
    open: false,
    mode: "create_single",
    editingItem: null,
    initialQuery: "",
  });

  function showToastAndRefresh(message: string) {
    setToast(message);
    setWargaRefreshKey((k) => k + 1);
    router.refresh();
  }

  async function handleCopyPublicLink() {
    const url = `${window.location.origin}/desa/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setToast(`Tautan publik: ${url}`);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
              Modul KDKMP
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {aiAssistantEnabled ? (
                <button
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-brand-border bg-brand-soft px-2.5 text-[11px] font-bold text-brand transition-colors hover:bg-brand-border/30"
                  onClick={() => setShowAssistantModal(true)}
                  type="button"
                >
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>AI Asisten</span>
                </button>
              ) : null}
              {aiScanEnabled ? (
                <span
                  className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold ${
                    creditsRemaining > 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  <ScanLine aria-hidden="true" className="h-3.5 w-3.5" />
                  <span className="tabular-nums">
                    Kredit AI: {creditsRemaining}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Subsidi & Warga
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Pendataan warga, batch stok, dan penyaluran subsidi untuk{" "}
            {koperasiName}.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
              <Globe aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Portal Publik
              </p>
              <p className="truncate font-mono text-xs font-semibold text-slate-700">
                /desa/{slug}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50"
              href={`/k/${slug}/subsidi/poster-qr`}
              title="Cetak Poster QR Code"
            >
              <QrCode aria-hidden="true" className="h-3.5 w-3.5" />
              <span>QR</span>
            </Link>
            <button
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50"
              onClick={handleCopyPublicLink}
              type="button"
            >
              {copied ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              <span>{copied ? "Disalin" : "Salin"}</span>
            </button>
            <Link
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-brand-border bg-brand-soft px-2.5 text-xs font-bold text-brand transition-colors hover:bg-brand-border/30"
              href={`/desa/${slug}`}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>Buka</span>
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {toast ? (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
          <button
            className="text-xs font-bold text-emerald-700 underline hover:text-emerald-900"
            onClick={() => setToast("")}
            type="button"
          >
            Tutup
          </button>
        </div>
      ) : null}

      <nav
        aria-label="Navigasi sub-tab Subsidi & Warga"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:grid-cols-4"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition-colors sm:gap-2 sm:px-4 sm:text-sm ${
                active
                  ? "bg-brand text-brand-foreground shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              type="button"
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab === "penyaluran" ? (
        <PenyaluranTab
          activeBatches={initialData.activeBatches}
          onOpenBatchTab={() => setActiveTab("batch")}
          onOpenQuickAdd={(initialQuery) =>
            setModalState({
              open: true,
              mode: "create_single",
              editingItem: null,
              initialQuery,
            })
          }
          onTransactionSuccess={showToastAndRefresh}
          slug={slug}
        />
      ) : null}

      {activeTab === "warga" ? (
        <DataWargaTab
          canManage={canManage}
          onAddFamily={() =>
            setModalState({
              open: true,
              mode: "create_family",
              editingItem: null,
              initialQuery: "",
            })
          }
          onAddSingle={() =>
            setModalState({
              open: true,
              mode: "create_single",
              editingItem: null,
              initialQuery: "",
            })
          }
          onEdit={(item) =>
            setModalState({
              open: true,
              mode: "edit_single",
              editingItem: item,
              initialQuery: "",
            })
          }
          onImported={showToastAndRefresh}
          refreshKey={wargaRefreshKey}
          slug={slug}
        />
      ) : null}

      {activeTab === "batch" ? (
        <BatchKomoditasTab
          activeBatches={initialData.activeBatches}
          canManage={canManage}
          commodities={initialData.commodities}
          onChanged={showToastAndRefresh}
          slug={slug}
        />
      ) : null}

      {activeTab === "riwayat" ? (
        <RiwayatLpjTab
          allBatches={initialData.allBatches}
          canManage={canManage}
          onVoided={showToastAndRefresh}
          recentTransactions={initialData.recentTransactions}
          slug={slug}
          stats={initialData.stats}
          timezone={timezone}
          trend7Days={initialData.trend7Days}
        />
      ) : null}

      {modalState.open ? (
        <BeneficiaryModal
          aiScanCredits={creditsRemaining}
          aiScanEnabled={aiScanEnabled}
          editingItem={modalState.editingItem}
          initialQuery={modalState.initialQuery}
          mode={modalState.mode}
          onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
          onCreditsChange={setCreditsRemaining}
          onSuccess={(message) => {
            setModalState((prev) => ({ ...prev, open: false }));
            showToastAndRefresh(message);
          }}
          slug={slug}
        />
      ) : null}
      {showAssistantModal ? (
        <AiAssistantModal
          onClose={() => setShowAssistantModal(false)}
          slug={slug}
        />
      ) : null}
    </div>
  );
}
