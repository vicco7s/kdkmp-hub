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
    <div className="space-y-5">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
          Modul KDKMP
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Bank Jelantah
        </h1>
        <p className="mt-1 text-sm text-slate-600">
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
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                active
                  ? "bg-brand text-brand-foreground shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              type="button"
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab === "setor" ? (
        <SetorTukarTab
          onChanged={handleChanged}
          rewards={initialData.rewards}
          settings={initialData.settings}
          slug={slug}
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
