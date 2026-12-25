"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  LoaderCircle,
  MoreVertical,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import {
  deleteBeneficiaryAction,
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
  onEdit: (item: ManagedBeneficiaryItem) => void;
  onImported?: (message: string) => void;
  onDeleted?: (message: string) => void;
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
  onEdit,
  onImported,
  onDeleted,
}: DataWargaTabProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BeneficiaryFilterMode>("all");
  const [items, setItems] = useState<ManagedBeneficiaryItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(true);
  const [togglingMapId, setTogglingMapId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<ManagedBeneficiaryItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [menuOpen]);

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

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    setNotice("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("beneficiaryId", deleteTarget.id);
      const res = await deleteBeneficiaryAction(fd);
      if (!res.success) {
        setDeleteTarget(null);
        setError(res.message);
        return;
      }
      const deletedId = res.data.id;
      setItems((prev) => prev.filter((row) => row.id !== deletedId));
      setTotalMatched((prev) => Math.max(0, prev - 1));
      setDeleteTarget(null);
      setNotice(res.message);
      onDeleted?.(res.message);
    } catch {
      setDeleteTarget(null);
      setError("Gagal menghapus data warga.");
    } finally {
      setDeleting(false);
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

  const exportUrl = `/api/k/${slug}/export/warga?${new URLSearchParams({
    filter,
    ...(query.trim() ? { query: query.trim() } : {}),
  }).toString()}`;

  return (
    <section className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-ink">
            Data Warga Terdaftar
          </h2>
          <p className="text-xs text-ink-muted">
            Menampilkan {items.length} dari {totalMatched} warga yang cocok.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white shadow-cta transition-colors hover:bg-brand-hover"
            onClick={onAddSingle}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">Tambah Warga</span>
            <span className="sm:hidden">Tambah</span>
          </button>

          <div className="relative" ref={menuContainerRef}>
            <button
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Menu lainnya"
              className="inline-flex size-11 items-center justify-center rounded-full border border-line bg-field text-ink transition-colors hover:bg-field-hover"
              onClick={() => setMenuOpen((prev) => !prev)}
              type="button"
            >
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </button>

            {menuOpen ? (
              <div
                className="absolute right-0 z-20 mt-2 w-48 rounded-2xl border border-line bg-surface p-1.5 shadow-xl"
                role="menu"
              >
                <button
                  className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-bold text-ink transition-colors hover:bg-field"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowImportModal(true);
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Upload aria-hidden="true" className="h-4 w-4 text-brand" />
                  <span>Import Excel</span>
                </button>
                {canManage ? (
                  <a
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-xs font-bold text-ink transition-colors hover:bg-field"
                    download
                    href={exportUrl}
                    onClick={() => setMenuOpen(false)}
                    role="menuitem"
                  >
                    <FileSpreadsheet
                      aria-hidden="true"
                      className="h-4 w-4 text-emerald-700"
                    />
                    <span>Export Excel</span>
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          />
          <input
            className="h-12 w-full rounded-2xl border border-line bg-field pl-11 pr-4 text-sm font-medium text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, NIK, No. KK, atau RT/RW..."
            type="search"
            value={query}
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                className={`inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-xs font-bold transition-colors ${
                  active
                    ? "bg-brand text-white"
                    : "bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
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
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 sm:text-sm"
          role="status"
        >
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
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

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-field px-4 py-10 text-sm text-ink-muted">
          <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          <span>Memuat data warga...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-field/60 px-4 py-10 text-center text-sm text-ink-muted">
          Tidak ada data warga yang cocok dengan pencarian/filter ini.
        </div>
      ) : (
        <>
          {/* Mobile card list (zero horizontal scrolling) */}
          <div className="space-y-3 md:hidden">
            {items.map((item) => {
              const isToggling = togglingMapId === item.id;
              return (
                <article
                  className={`space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card-sm ${
                    item.isActive ? "" : "opacity-70"
                  }`}
                  key={item.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-ink">
                        {item.fullName}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-ink-muted">
                        {item.rtRw}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {item.hasValidKk ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          KK Resmi
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle
                            aria-hidden="true"
                            className="h-2.5 w-2.5"
                          />
                          KTP Saja
                        </span>
                      )}
                      {item.category === "UMKM" ? (
                        <span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                          UMKM
                        </span>
                      ) : null}
                      {!item.isActive ? (
                        <span className="inline-flex rounded-full bg-field px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                          Nonaktif
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1 rounded-2xl bg-field px-3.5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink-muted">NIK</span>
                      <span className="font-mono font-bold text-ink">
                        {item.nik}
                      </span>
                    </div>
                    {item.hasValidKk && item.noKk ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink-muted">
                          No. KK
                        </span>
                        <span className="font-mono font-bold text-ink">
                          {item.noKk}
                        </span>
                      </div>
                    ) : null}
                    {item.address ? (
                      <p className="pt-0.5 text-[11px] text-ink-muted">
                        {item.address}
                      </p>
                    ) : null}
                    {item.category === "UMKM" && item.nib ? (
                      <p className="font-mono text-[11px] text-ink-muted">
                        NIB: {item.nib}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      className={`inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors disabled:opacity-60 ${
                        item.isRegisteredMap
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          : "bg-brand-soft text-brand hover:bg-brand-soft-hover"
                      }`}
                      disabled={isToggling}
                      onClick={() => void handleToggleMapStatus(item)}
                      type="button"
                    >
                      {isToggling ? (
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
                        {item.isRegisteredMap ? "Sudah MAP" : "Tandai MAP"}
                      </span>
                    </button>

                    <button
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink transition-colors hover:bg-field"
                      onClick={() => onEdit(item)}
                      type="button"
                    >
                      <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Ubah</span>
                    </button>

                    {canManage ? (
                      <button
                        aria-label={`Hapus ${item.fullName}`}
                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-muted transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeleteTarget(item)}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop table view */}
          <div className="hidden overflow-x-auto rounded-2xl border border-line md:block">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-field text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Warga &amp; Identitas</th>
                  <th className="px-4 py-3">Status KK</th>
                  <th className="px-4 py-3">Kategori &amp; MAP</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item) => {
                  const isToggling = togglingMapId === item.id;
                  return (
                    <tr
                      className={`hover:bg-field/40 ${item.isActive ? "" : "opacity-65"}`}
                      key={item.id}
                    >
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{item.fullName}</p>
                        <p className="font-mono text-xs text-ink-muted">
                          {item.nik}
                        </p>
                        <p className="text-xs text-ink-muted">{item.rtRw}</p>
                        {item.address ? (
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {item.address}
                          </p>
                        ) : null}
                        {item.category === "UMKM" && item.nib ? (
                          <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                            NIB: {item.nib}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {item.hasValidKk ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              KK Terdaftar
                            </span>
                            <p className="font-mono text-[11px] text-ink-muted">
                              {item.noKk}
                            </p>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            <AlertTriangle
                              aria-hidden="true"
                              className="h-3 w-3"
                            />
                            KTP Saja
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              item.category === "UMKM"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-field text-ink"
                            }`}
                          >
                            {item.category === "UMKM" ? "UMKM" : "Rumah Tangga"}
                          </span>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              item.isRegisteredMap
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-field text-ink-muted"
                            }`}
                          >
                            {item.isRegisteredMap ? "Sudah MAP" : "Belum MAP"}
                          </span>
                          {!item.isActive ? (
                            <span className="inline-flex rounded-full bg-field px-2.5 py-0.5 text-[11px] font-bold text-ink-muted">
                              Nonaktif
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors disabled:opacity-60 ${
                              item.isRegisteredMap
                                ? "bg-field text-ink hover:bg-field-hover"
                                : "bg-brand-soft text-brand hover:bg-brand-soft-hover"
                            }`}
                            disabled={isToggling}
                            onClick={() => void handleToggleMapStatus(item)}
                            type="button"
                          >
                            {isToggling ? (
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
                                ? "Sudah MAP"
                                : "Tandai MAP"}
                            </span>
                          </button>

                          <button
                            className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink transition-colors hover:bg-field"
                            onClick={() => onEdit(item)}
                            type="button"
                          >
                            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>

                          {canManage ? (
                            <button
                              aria-label={`Hapus ${item.fullName}`}
                              className="inline-flex size-9 items-center justify-center rounded-full border border-line bg-surface text-ink-muted transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                              onClick={() => setDeleteTarget(item)}
                              type="button"
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {showImportModal ? (
        <ImportWargaModal
          onClose={() => setShowImportModal(false)}
          onSuccess={(message) => {
            setShowImportModal(false);
            setNotice(message);
            void loadList(query, filter);
            onImported?.(message);
          }}
          slug={slug}
        />
      ) : null}

      {deleteTarget ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          role="dialog"
        >
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-700">
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-ink">
                    Hapus Data Warga?
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Data{" "}
                    <strong className="text-ink">{deleteTarget.fullName}</strong>{" "}
                    akan dihapus permanen. Jika sudah pernah memiliki riwayat
                    transaksi subsidi atau jelantah, sistem akan menolak demi
                    keutuhan arsip LPJ.
                  </p>
                </div>
              </div>
              <button
                aria-label="Tutup dialog"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-field text-ink-muted hover:bg-field-hover hover:text-ink"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                className="inline-flex h-11 items-center justify-center rounded-full border border-line bg-surface px-5 text-xs font-bold text-ink hover:bg-field"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                type="button"
              >
                Batal
              </button>
              <button
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-red-600 px-5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                type="button"
              >
                {deleting ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                )}
                <span>Hapus Permanen</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
