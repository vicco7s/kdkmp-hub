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
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Subsidi &amp; Warga
            </h1>
            <p className="mt-1 text-xs text-ink-muted sm:text-sm">
              Pendataan warga, batch stok, dan penyaluran subsidi untuk{" "}
              {koperasiName}.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {aiAssistantEnabled ? (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
                onClick={() => setShowAssistantModal(true)}
                type="button"
              >
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-brand-accent" />
                <span>AI Asisten</span>
              </button>
            ) : null}
            {aiScanEnabled ? (
              <span
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold ${
                  creditsRemaining > 0
                    ? "bg-brand-soft text-brand"
                    : "bg-amber-100 text-amber-900"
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

        <div className="flex items-center justify-between gap-2 rounded-3xl border border-line bg-white px-4 py-3 shadow-card-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-field text-brand">
              <Globe aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-ink-subtle">
                Portal Publik
              </p>
              <p className="truncate font-mono text-xs font-semibold text-ink">
                /desa/{slug}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              className="inline-flex h-9 items-center gap-1 rounded-full bg-field px-3 text-xs font-semibold text-ink transition-colors hover:bg-field-hover"
              href={`/k/${slug}/subsidi/poster-qr`}
              title="Cetak Poster QR Code"
            >
              <QrCode aria-hidden="true" className="h-3.5 w-3.5" />
              <span>QR</span>
            </Link>
            <button
              className="inline-flex h-9 items-center gap-1 rounded-full bg-field px-3 text-xs font-semibold text-ink transition-colors hover:bg-field-hover"
              onClick={handleCopyPublicLink}
              type="button"
            >
              {copied ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              <span>{copied ? "Disalin" : "Salin"}</span>
            </button>
            <Link
              className="inline-flex h-9 items-center gap-1 rounded-full bg-brand px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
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
        className="grid grid-cols-2 gap-1.5 rounded-3xl border border-line bg-white p-1.5 shadow-card-sm sm:grid-cols-4"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-xs font-semibold transition-colors sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm ${
                active
                  ? "bg-brand text-white shadow-sm"
                  : "text-ink-muted hover:bg-field hover:text-ink"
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
          onEditBeneficiary={(item) =>
            setModalState({
              open: true,
              mode: "edit_single",
              editingItem: {
                id: item.id,
                nik: item.nik,
                noKk: item.noKk,
                hasValidKk: item.hasValidKk,
                fullName: item.fullName,
                rtRw: item.rtRw,
                address: item.address,
                nib: item.nib,
                isRegisteredMap: item.isRegisteredMap,
                category: item.category,
                weeklyQuota: item.weeklyQuota,
                isActive: true,
                createdAt: "",
              },
              initialQuery: "",
            })
          }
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
          pendingMapTransactions={initialData.pendingMapTransactions}
          refreshKey={wargaRefreshKey}
          slug={slug}
          timezone={timezone}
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
          totalPendingMapCount={initialData.pendingMapTransactions.length}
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
