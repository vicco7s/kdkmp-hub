"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardList,
  Droplets,
  Gift,
  Truck,
} from "lucide-react";
import type { KoperasiTimezone } from "@/lib/auth/modules";
import { formatPoints } from "./helpers";
import { BukuBesarTab } from "./BukuBesarTab";
import { KatalogTarifTab } from "./KatalogTarifTab";
import { PengepulTab } from "./PengepulTab";
import { SetorTukarTab } from "./SetorTukarTab";
import type { JelantahWorkspaceInitialData } from "./types";

type JelantahSubTab = "setor" | "katalog" | "pengepul" | "buku";

type JelantahWorkspaceClientProps = {
  slug: string;
  koperasiName: string;
  timezone: KoperasiTimezone;
  canManage: boolean;
  initialData: JelantahWorkspaceInitialData;
};

const SUB_TABS: {
  id: JelantahSubTab;
  label: string;
  icon: typeof Droplets;
}[] = [
  { id: "setor", label: "Setor & Tukar", icon: Droplets },
  { id: "katalog", label: "Katalog & Tarif", icon: Gift },
  { id: "pengepul", label: "Pengepul", icon: Truck },
  { id: "buku", label: "Buku Besar", icon: ClipboardList },
];

export function JelantahWorkspaceClient({
  slug,
  koperasiName,
  timezone,
  canManage,
  initialData,
}: JelantahWorkspaceClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<JelantahSubTab>("setor");
  const [toast, setToast] = useState("");

  function handleChanged(message: string) {
    setToast(message);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
            Modul KDKMP
          </p>
          <span className="inline-flex h-7 shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800">
            Kurs: {formatPoints(initialData.settings.pointsPerLiter)}/L
          </span>
        </div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Bank Jelantah
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">
          Tabungan poin minyak jelantah, penukaran barang, dan penjualan ke
          pengepul untuk {koperasiName}.
        </p>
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
        aria-label="Navigasi sub-tab Bank Jelantah"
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

      {activeTab === "setor" ? (
        <SetorTukarTab
          onChanged={handleChanged}
          onOpenBukuBesar={() => setActiveTab("buku")}
          recentEntries={initialData.recentEntries}
          rewards={initialData.rewards}
          settings={initialData.settings}
          slug={slug}
          summary={initialData.summary}
          timezone={timezone}
        />
      ) : null}

      {activeTab === "katalog" ? (
        <KatalogTarifTab
          canManage={canManage}
          onChanged={handleChanged}
          rewards={initialData.rewards}
          settings={initialData.settings}
          slug={slug}
        />
      ) : null}

      {activeTab === "pengepul" ? (
        <PengepulTab
          canManage={canManage}
          onChanged={handleChanged}
          sales={initialData.collectorSales}
          slug={slug}
          summary={initialData.summary}
          timezone={timezone}
        />
      ) : null}

      {activeTab === "buku" ? (
        <BukuBesarTab
          entries={initialData.recentEntries}
          onVoided={handleChanged}
          slug={slug}
          summary={initialData.summary}
          timezone={timezone}
        />
      ) : null}
    </div>
  );
}
