"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  LoaderCircle,
  Search,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import {
  listManagedBeneficiariesAction,
  setBeneficiaryMapStatusAction,
} from "./actions";
import { ImportWargaModal } from "./ImportWargaModal";
import type { BeneficiaryFilterMode, ManagedBeneficiaryItem } from "./types";

type DataWargaTabProps = {
  slug: string;
  canManage: boolean;
  refreshKey: number;
  onAddSingle: () => void;
  onAddFamily: () => void;
  onEdit: (item: ManagedBeneficiaryItem) => void;
  onImported?: (message: string) => void;
};

const FILTER_OPTIONS: { id: BeneficiaryFilterMode; label: string }[] = [
  { id: "all", label: "Semua Aktif" },
  { id: "ktp_only", label: "KTP Saja" },
  { id: "umkm", label: "UMKM" },
  { id: "inactive", label: "Nonaktif" },
];

export function DataWargaTab({
  slug,
  canManage,
  refreshKey,
  onAddSingle,
  onAddFamily,
  onEdit,
  onImported,
}: DataWargaTabProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BeneficiaryFilterMode>("all");
  const [items, setItems] = useState<ManagedBeneficiaryItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(true);
  const [togglingMapId, setTogglingMapId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showImportModal, setShowImportModal] = useState(false);

  async function handleToggleMapStatus(item: ManagedBeneficiaryItem) {
    setTogglingMapId(item.id);
    setError("");
    setNotice("");
    try {
      const nextStatus = !item.isRegisteredMap;
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("beneficiaryId", item.id);
      fd.set("isRegisteredMap", nextStatus ? "true" : "false");
      const res = await setBeneficiaryMapStatusAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setNotice(res.message);
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, isRegisteredMap: res.data.isRegisteredMap }
            : row,
        ),
      );
    } catch {
      setError("Gagal memperbarui status MAP Pertamina warga.");
    } finally {
      setTogglingMapId(null);
    }
  }

  const loadList = useCallback(
    async (nextQuery: string, nextFilter: BeneficiaryFilterMode) => {
      setLoading(true);
      setError("");
      try {
        const fd = new FormData();
        fd.set("requestedSlug", slug);
        fd.set("query", nextQuery);
        fd.set("filter", nextFilter);
        const res = await listManagedBeneficiariesAction(fd);
        if (!res.success) {
          setError(res.message);
          return;
        }
        setItems(res.data.items);
        setTotalMatched(res.data.totalMatched);
      } catch {
        setError("Gagal memuat daftar warga.");
      } finally {
        setLoading(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadList(query, filter);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, filter, refreshKey, loadList]);

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Data Warga Terdaftar
          </h2>
          <p className="text-xs text-slate-600">
            Menampilkan {items.length} dari {totalMatched} warga yang cocok.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
            onClick={() => setShowImportModal(true)}
            type="button"
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            <span>Import Excel</span>
          </button>
          {canManage ? (
            <a
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
              download
              href={`/api/k/${slug}/export/warga?${new URLSearchParams({
                filter,
                ...(query.trim() ? { query: query.trim() } : {}),
              }).toString()}`}
            >
              <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
              <span>Excel</span>
            </a>
          ) : null}
          <button
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft px-4 text-xs font-bold text-brand hover:bg-brand-border/30"
            onClick={onAddFamily}
            type="button"
          >
            <Users aria-hidden="true" className="h-4 w-4" />
            <span>+ Daftar Sekeluarga</span>
          </button>
          <button
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
            onClick={onAddSingle}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-4 w-4" />
            <span>+ Tambah Warga</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
            {loading ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-4 w-4 animate-spin text-brand"
              />
            ) : (
              <Search aria-hidden="true" className="h-4 w-4" />
            )}
          </span>
          <input
            aria-label="Cari data warga"
            className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, NIK, No. KK, atau RT/RW..."
            type="search"
            value={query}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
                key={opt.id}
                onClick={() => setFilter(opt.id)}
                type="button"
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice ? (
        <div
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
          role="status"
        >
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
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

      {items.length === 0 && !loading ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Belum ada data warga yang sesuai filter.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4">Nama & RT/RW</th>
                <th className="py-3 pr-4">NIK</th>
                <th className="py-3 pr-4">Status KK</th>
                <th className="py-3 pr-4">Kategori & MAP</th>
                <th className="py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr className="hover:bg-slate-50/70" key={item.id}>
                  <td className="py-3 pr-4">
                    <p className="font-bold text-slate-900">{item.fullName}</p>
                    <p className="text-xs text-slate-500">{item.rtRw}</p>
                    {item.address ? (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-muted">
                        {item.address}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                    {item.nik}
                  </td>
                  <td className="py-3 pr-4">
                    {item.hasValidKk ? (
                      <div>
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          KK Terdaftar
                        </span>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {item.noKk}
                        </p>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                        <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                        KTP Saja
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                        {item.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          item.isRegisteredMap
                            ? "bg-brand-soft text-brand"
                            : "bg-field text-ink-muted"
                        }`}
                      >
                        {item.isRegisteredMap ? "Sudah MAP" : "Belum MAP"}
                      </span>
                    </div>
                    {item.nib ? (
                      <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                        NIB: {item.nib}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        className={`inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors disabled:opacity-60 ${
                          item.isRegisteredMap
                            ? "border border-line bg-field text-ink-muted hover:bg-field-hover"
                            : "border border-brand/30 bg-brand-soft text-brand hover:bg-brand-accent/40"
                        }`}
                        disabled={togglingMapId === item.id}
                        onClick={() => void handleToggleMapStatus(item)}
                        type="button"
                      >
                        {togglingMapId === item.id ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 animate-spin"
                          />
                        ) : (
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />
                        )}
                        <span>
                          {item.isRegisteredMap
                            ? "Batal MAP"
                            : "Tandai Sudah MAP"}
                        </span>
                      </button>
                      <button
                        className="inline-flex h-9 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        onClick={() => onEdit(item)}
                        type="button"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Ubah</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showImportModal ? (
        <ImportWargaModal
          onClose={() => setShowImportModal(false)}
          onSuccess={(message) => {
            setShowImportModal(false);
            onImported?.(message);
            void loadList(query, filter);
          }}
          slug={slug}
        />
      ) : null}
    </section>
  );
}
