"use client";

import { useState, type ReactNode } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";

type DokumenTabKey = "stb" | "sales";

type DokumenTabsClientProps = {
  stbSlot: ReactNode;
  salesSlot: ReactNode;
  defaultTab?: DokumenTabKey;
};

export function DokumenTabsClient({
  stbSlot,
  salesSlot,
  defaultTab = "stb",
}: DokumenTabsClientProps) {
  const [activeTab, setActiveTab] = useState<DokumenTabKey>(defaultTab);

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Jenis dokumen koperasi"
        className="flex w-full items-center gap-1.5 overflow-x-auto rounded-full border border-line bg-white p-1.5 shadow-card-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:inline-flex sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stb"}
          onClick={() => setActiveTab("stb")}
          className={`inline-flex h-10 shrink-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-xs font-semibold transition-colors sm:h-11 sm:flex-none sm:text-sm ${
            activeTab === "stb"
              ? "bg-brand text-white shadow-sm"
              : "text-ink-muted hover:bg-field hover:text-ink"
          }`}
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span>STB</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sales"}
          onClick={() => setActiveTab("sales")}
          className={`inline-flex h-10 shrink-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-xs font-semibold transition-colors sm:h-11 sm:flex-none sm:text-sm ${
            activeTab === "sales"
              ? "bg-brand text-white shadow-sm"
              : "text-ink-muted hover:bg-field hover:text-ink"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span>Laporan Sales</span>
        </button>
      </div>

      <div role="tabpanel" hidden={activeTab !== "stb"}>
        {stbSlot}
      </div>
      <div role="tabpanel" hidden={activeTab !== "sales"}>
        {salesSlot}
      </div>
    </div>
  );
}
