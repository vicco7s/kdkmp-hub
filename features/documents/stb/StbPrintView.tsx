"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Printer, Scissors } from "lucide-react";

import {
  buildStbPrintPageTitle,
  getPrintSheetFrameClasses,
  shouldWarnHalfSheetOverflow,
} from "./helpers";
import StbPrintDocument from "./StbPrintDocument";
import type { StbDocument, StbPaperSize, StbPrintLayout } from "./types";

type StbPrintViewProps = {
  doc: StbDocument;
  koperasiSlug: string;
  koperasiName: string;
  initialPaper: StbPaperSize;
  initialLayout: StbPrintLayout;
};

function getPageCssRule(paper: StbPaperSize, layout: StbPrintLayout): string {
  if (paper === "f4" && layout === "full") {
    return "@page { size: 330mm 215mm; margin: 10mm; }";
  }
  if (paper === "f4" && layout === "half2") {
    return "@page { size: 215mm 330mm; margin: 7mm 8mm; }";
  }
  if (paper === "a4" && layout === "full") {
    return "@page { size: 297mm 210mm; margin: 10mm; }";
  }
  return "@page { size: 210mm 297mm; margin: 6mm 8mm; }";
}

export default function StbPrintView({
  doc,
  koperasiSlug,
  koperasiName,
  initialPaper,
  initialLayout,
}: StbPrintViewProps) {
  const [paper, setPaper] = useState<StbPaperSize>(initialPaper);
  const [layout, setLayout] = useState<StbPrintLayout>(initialLayout);

  useEffect(() => {
    document.title = buildStbPrintPageTitle(doc.stbNumber, doc.senderName);
  }, [doc.senderName, doc.stbNumber]);

  const showOverflowWarning = shouldWarnHalfSheetOverflow(
    doc.items.length,
    layout,
  );
  const pageRule = getPageCssRule(paper, layout);

  return (
    <div className="min-h-screen bg-slate-200/80 text-slate-900 print:min-h-0 print:bg-white">
      <style>{`
        ${pageRule}
        @media print {
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Toolbar Kontrol Cetak (Tersembunyi saat print) */}
      <div className="sticky top-0 z-30 border-b border-slate-300 bg-white/95 px-3 py-3 shadow-xs backdrop-blur-sm print:hidden sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <Link
                href={`/k/${koperasiSlug}/dokumen`}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                <ArrowLeft aria-hidden="true" size={15} />
                <span>Kembali</span>
              </Link>
              <div>
                <p className="text-xs font-extrabold text-slate-900 sm:text-sm">
                  {doc.stbNumber}
                </p>
                <p className="text-[11px] text-slate-500">
                  {doc.senderName} · {doc.items.length} baris barang
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-extrabold text-white shadow-xs transition hover:bg-brand-hover"
            >
              <Printer aria-hidden="true" size={17} />
              <span>Cetak / Simpan PDF</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Ukuran Kertas */}
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <span className="px-2 text-[11px] font-bold text-slate-600">
                Kertas:
              </span>
              <button
                type="button"
                onClick={() => setPaper("a4")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  paper === "a4"
                    ? "bg-white text-brand shadow-2xs ring-1 ring-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPaper("f4")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  paper === "f4"
                    ? "bg-white text-brand shadow-2xs ring-1 ring-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                F4 (Folio)
              </button>
            </div>

            {/* Tata Letak */}
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <span className="px-2 text-[11px] font-bold text-slate-600">
                Format:
              </span>
              <button
                type="button"
                onClick={() => setLayout("half2")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  layout === "half2"
                    ? "bg-white text-brand shadow-2xs ring-1 ring-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                1/2 Lembar (2 Rangkap)
              </button>
              <button
                type="button"
                onClick={() => setLayout("full")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  layout === "full"
                    ? "bg-white text-brand shadow-2xs ring-1 ring-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                1 Lembar Penuh (Landscape)
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-600">
            Tips: Matikan opsi{" "}
            <strong className="font-semibold text-slate-800">
              Headers and footers
            </strong>{" "}
            di jendela print browser agar pinggiran kertas bersih dari alamat URL.
          </p>

          {showOverflowWarning ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle
                  aria-hidden="true"
                  className="shrink-0 text-amber-700"
                  size={15}
                />
                <span>
                  Daftar barang ada {doc.items.length} baris — pada mode 1/2
                  lembar berisiko meluber ke halaman ke-2.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLayout("full")}
                className="rounded-lg bg-amber-700 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-amber-800"
              >
                Pindah ke 1 Lembar Penuh
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Area Pratinjau & Kertas Cetak */}
      <main className="w-full overflow-x-auto p-4 sm:p-6 print:overflow-visible print:p-0">
        {layout === "half2" ? (
          <div
            className={`mx-auto w-full bg-white p-4 shadow-md print:w-full print:max-w-none print:p-0 print:shadow-none ${getPrintSheetFrameClasses(
              paper,
              layout,
            )}`}
          >
            <StbPrintDocument
              doc={doc}
              layout="half2"
              copyLabel={`Lembar 1: Arsip ${koperasiName}`}
            />

            <div className="my-2.5 flex items-center gap-2 print:my-2">
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
              <span className="inline-flex items-center gap-1 text-[9px] font-semibold tracking-wider text-slate-500 uppercase">
                <Scissors aria-hidden="true" size={10} />
                Potong di sini
              </span>
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
            </div>

            <StbPrintDocument
              doc={doc}
              layout="half2"
              copyLabel="Lembar 2: Pengirim"
            />
          </div>
        ) : (
          <div
            className={`mx-auto w-full bg-white p-5 shadow-md print:w-full print:max-w-none print:p-0 print:shadow-none ${getPrintSheetFrameClasses(
              paper,
              layout,
            )}`}
          >
            <StbPrintDocument doc={doc} layout="full" />
          </div>
        )}
      </main>
    </div>
  );
}
