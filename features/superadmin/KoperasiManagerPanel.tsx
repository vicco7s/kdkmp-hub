"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Power,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  MODULE_KEYS,
  MODULE_META,
  TIMEZONE_LABELS,
  type KoperasiTimezone,
  type ModuleKey,
} from "@/lib/auth/modules";
import { slugifyKoperasiName } from "@/lib/format";
import {
  APP_THEME_KEYS,
  APP_THEME_PRESETS,
  type AppThemeKey,
} from "@/lib/theme";
import {
  createKoperasiAction,
  toggleKoperasiActiveAction,
  toggleKoperasiModuleAction,
  updateAppThemeAction,
  updateKoperasiAction,
} from "./actions";
import type { KoperasiSummaryItem } from "./types";

type Feedback = {
  kind: "success" | "error";
  message: string;
};

type KoperasiManagerPanelProps = {
  koperasis: KoperasiSummaryItem[];
  totalActiveMembers: number;
  pendingUsersCount: number;
  currentTheme: AppThemeKey;
};

function isSafeLogoUrl(url: string | null): url is string {
  if (!url) return false;
  return url.startsWith("/assets/") || url.startsWith("https://");
}

function KoperasiLogo({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl: string | null;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const canRender = isSafeLogoUrl(logoUrl) && failedUrl !== logoUrl;

  if (!canRender) {
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-brand">
        <Building2 aria-hidden="true" className="h-5 w-5" />
      </span>
    );
  }

  return (
    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt={`Logo ${name}`}
        width={40}
        height={40}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(logoUrl)}
        className="size-full object-contain"
      />
    </span>
  );
}

const TIMEZONE_OPTIONS: { value: KoperasiTimezone; label: string }[] = [
  { value: "Asia/Jakarta", label: "WIB — Asia/Jakarta" },
  { value: "Asia/Makassar", label: "WITA — Asia/Makassar" },
  { value: "Asia/Jayapura", label: "WIT — Asia/Jayapura" },
];

export function KoperasiManagerPanel({
  koperasis,
  totalActiveMembers,
  pendingUsersCount,
  currentTheme,
}: KoperasiManagerPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">(
    "ALL",
  );
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Theme switcher modal state
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [activeTheme, setActiveTheme] = useState<AppThemeKey>(currentTheme);
  const [savingThemeKey, setSavingThemeKey] = useState<AppThemeKey | null>(
    null,
  );
  const [isThemePending, startThemeTransition] = useTransition();

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createSlugTouched, setCreateSlugTouched] = useState(false);
  const [createAddress, setCreateAddress] = useState("");
  const [createLogoUrl, setCreateLogoUrl] = useState("");
  const [createTimezone, setCreateTimezone] =
    useState<KoperasiTimezone>("Asia/Makassar");
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal state
  const [editingKoperasi, setEditingKoperasi] =
    useState<KoperasiSummaryItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState("");
  const [editTimezone, setEditTimezone] =
    useState<KoperasiTimezone>("Asia/Makassar");
  const [editError, setEditError] = useState<string | null>(null);

  // Confirm deactivate modal state
  const [confirmToggleTarget, setConfirmToggleTarget] =
    useState<KoperasiSummaryItem | null>(null);

  const [busyModuleKey, setBusyModuleKey] = useState<string | null>(null);
  const [busyActiveId, setBusyActiveId] = useState<string | null>(null);
  const [isCreatePending, startCreateTransition] = useTransition();
  const [isEditPending, startEditTransition] = useTransition();
  const [isTogglePending, startToggleTransition] = useTransition();

  useEffect(() => {
    const hasModal =
      isCreateOpen ||
      editingKoperasi !== null ||
      confirmToggleTarget !== null ||
      isThemeModalOpen;
    if (!hasModal) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (
        isCreatePending ||
        isEditPending ||
        isTogglePending ||
        isThemePending
      ) {
        return;
      }
      setIsCreateOpen(false);
      setEditingKoperasi(null);
      setConfirmToggleTarget(null);
      setIsThemeModalOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isCreateOpen,
    editingKoperasi,
    confirmToggleTarget,
    isThemeModalOpen,
    isCreatePending,
    isEditPending,
    isTogglePending,
    isThemePending,
  ]);

  function handleSelectTheme(nextTheme: AppThemeKey) {
    if (nextTheme === activeTheme || isThemePending) return;
    const prevTheme = activeTheme;

    setActiveTheme(nextTheme);
    setSavingThemeKey(nextTheme);
    setFeedback(null);
    document.documentElement.setAttribute("data-theme", nextTheme);

    const formData = new FormData();
    formData.set("theme", nextTheme);

    startThemeTransition(async () => {
      const result = await updateAppThemeAction(formData);
      setSavingThemeKey(null);
      if (!result.success) {
        setActiveTheme(prevTheme);
        document.documentElement.setAttribute("data-theme", prevTheme);
        setFeedback({ kind: "error", message: result.message });
        return;
      }
      setFeedback({ kind: "success", message: result.message });
    });
  }

  const metrics = useMemo(() => {
    const activeCount = koperasis.filter((item) => item.isActive).length;
    const totalStb = koperasis.reduce((acc, item) => acc + item.stbCount, 0);
    const totalCredits = koperasis.reduce(
      (acc, item) => acc + item.aiScanCredits,
      0,
    );
    return { activeCount, totalStb, totalCredits };
  }, [koperasis]);

  const filteredKoperasis = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return koperasis.filter((item) => {
      if (statusFilter === "ACTIVE" && !item.isActive) return false;
      if (statusFilter === "INACTIVE" && item.isActive) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q)
      );
    });
  }, [koperasis, searchQuery, statusFilter]);

  function openCreateModal() {
    setCreateName("");
    setCreateSlug("");
    setCreateSlugTouched(false);
    setCreateAddress("");
    setCreateLogoUrl("");
    setCreateTimezone("Asia/Makassar");
    setCreateError(null);
    setIsCreateOpen(true);
  }

  function openEditModal(item: KoperasiSummaryItem) {
    setEditingKoperasi(item);
    setEditName(item.name);
    setEditSlug(item.slug);
    setEditAddress(item.address);
    setEditLogoUrl(item.logoUrl ?? "");
    setEditTimezone(item.timezone);
    setEditError(null);
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("name", createName);
    formData.set("slug", createSlug);
    formData.set("address", createAddress);
    formData.set("logoUrl", createLogoUrl);
    formData.set("timezone", createTimezone);

    startCreateTransition(async () => {
      const result = await createKoperasiAction(formData);
      if (!result.success) {
        setCreateError(result.message);
        return;
      }
      setIsCreateOpen(false);
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleEditSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingKoperasi) return;
    setEditError(null);
    setFeedback(null);

    const formData = new FormData();
    formData.set("koperasiId", editingKoperasi.id);
    formData.set("name", editName);
    formData.set("slug", editSlug);
    formData.set("address", editAddress);
    formData.set("logoUrl", editLogoUrl);
    formData.set("timezone", editTimezone);

    startEditTransition(async () => {
      const result = await updateKoperasiAction(formData);
      if (!result.success) {
        setEditError(result.message);
        return;
      }
      setEditingKoperasi(null);
      setFeedback({ kind: "success", message: result.message });
    });
  }

  function handleModuleToggle(
    item: KoperasiSummaryItem,
    moduleKey: ModuleKey,
  ) {
    const nextEnabled = !item.enabledModules[moduleKey];
    const key = `${item.id}:${moduleKey}`;
    setBusyModuleKey(key);
    setFeedback(null);

    const formData = new FormData();
    formData.set("koperasiId", item.id);
    formData.set("moduleKey", moduleKey);
    formData.set("enabled", String(nextEnabled));

    startToggleTransition(async () => {
      const result = await toggleKoperasiModuleAction(formData);
      setBusyModuleKey(null);
      setFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  function executeActiveToggle(item: KoperasiSummaryItem, nextActive: boolean) {
    setBusyActiveId(item.id);
    setFeedback(null);

    const formData = new FormData();
    formData.set("koperasiId", item.id);
    formData.set("isActive", String(nextActive));

    startToggleTransition(async () => {
      const result = await toggleKoperasiActiveAction(formData);
      setBusyActiveId(null);
      setConfirmToggleTarget(null);
      setFeedback({
        kind: result.success ? "success" : "error",
        message: result.message,
      });
    });
  }

  const slugModifiedInEdit =
    editingKoperasi !== null &&
    editSlug.trim().length > 0 &&
    editSlug.trim() !== editingKoperasi.slug;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Kelola Koperasi (KDKMP)
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Atur profil desa, saklar modul aktif, status operasional, dan akses
            langsung ke setiap workspace KDKMP.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setIsThemeModalOpen(true)}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink shadow-card-sm transition-colors hover:bg-field-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Palette aria-hidden="true" className="h-4 w-4 text-brand" />
            <span
              aria-hidden="true"
              className="size-3 rounded-full border border-black/10"
              style={{
                backgroundColor: APP_THEME_PRESETS[activeTheme].swatchBrand,
              }}
            />
            <span>Tema</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>Tambah KDKMP</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.kind === "success" ? (
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              />
            ) : (
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pesan"
            className="rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Metric Summary Cards */}
      <section
        aria-label="Ringkasan platform"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Total KDKMP
            </span>
            <Building2 aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
            {koperasis.length}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-700">
            {metrics.activeCount} aktif
          </p>
        </div>

        <Link
          href="/superadmin/pengguna"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand/40 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Anggota Aktif
            </span>
            <Users aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
            {totalActiveMembers}
          </p>
          <p
            className={`mt-1 text-xs font-medium ${
              pendingUsersCount > 0 ? "text-amber-700" : "text-slate-500"
            }`}
          >
            {pendingUsersCount > 0
              ? `${pendingUsersCount} menunggu persetujuan`
              : "Tidak ada antrian pending"}
          </p>
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Dokumen STB
            </span>
            <FileText aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
            {metrics.totalStb.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Arsip aktif seluruh desa
          </p>
        </div>

        <Link
          href="/superadmin/kredit-ai"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand/40 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Saldo Kredit AI
            </span>
            <Sparkles aria-hidden="true" className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
            {metrics.totalCredits.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-xs font-medium text-brand group-hover:underline">
            Kelola buku besar →
          </p>
        </Link>
      </section>

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama KDKMP, slug, atau alamat..."
            aria-label="Cari KDKMP"
            className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>

        <div className="flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 p-1">
          {(
            [
              { value: "ALL", label: "Semua" },
              { value: "ACTIVE", label: "Aktif" },
              { value: "INACTIVE", label: "Nonaktif" },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatusFilter(option.value)}
              className={`h-10 rounded-lg px-3.5 text-xs font-bold transition-colors ${
                statusFilter === option.value
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* KDKMP Cards Grid */}
      {filteredKoperasis.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Building2
            aria-hidden="true"
            className="mx-auto h-10 w-10 text-slate-300"
          />
          <p className="mt-3 text-base font-bold text-slate-900">
            {koperasis.length === 0
              ? "Belum ada KDKMP terdaftar"
              : "Tidak ada KDKMP yang cocok"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {koperasis.length === 0
              ? "Klik tombol Tambah KDKMP untuk membuat workspace koperasi desa pertama."
              : "Ubah kata kunci pencarian atau filter status di atas."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredKoperasis.map((item) => {
            const isActiveBusy = busyActiveId === item.id;
            return (
              <article
                key={item.id}
                className={`flex flex-col rounded-2xl border bg-white p-4 shadow-sm transition-colors sm:p-5 ${
                  item.isActive
                    ? "border-slate-200"
                    : "border-amber-200 bg-amber-50/20"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <KoperasiLogo name={item.name} logoUrl={item.logoUrl} />
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-extrabold text-slate-900 sm:text-lg">
                        {item.name}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          /k/{item.slug}
                        </code>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">
                          {TIMEZONE_LABELS[item.timezone]}
                        </span>
                      </div>
                      {item.address ? (
                        <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                          {item.address}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                      item.isActive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-amber-300 bg-amber-100 text-amber-900"
                    }`}
                  >
                    {item.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </div>

                {/* Compact Tenant Stats */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href="/superadmin/kredit-ai"
                    className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-bold text-brand transition-colors hover:bg-brand/15"
                  >
                    <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                    <span className="tabular-nums">
                      {item.aiScanCredits.toLocaleString("id-ID")} Kredit AI
                    </span>
                  </Link>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                    <Users aria-hidden="true" className="h-3.5 w-3.5 text-slate-500" />
                    <span className="tabular-nums">
                      {item.activeMemberCount}/{item.memberCount} Anggota
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                    <FileText
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-slate-500"
                    />
                    <span className="tabular-nums">
                      {item.stbCount.toLocaleString("id-ID")} STB
                    </span>
                  </span>
                </div>

                {/* Grouped Collapsible Module Toggles */}
                <details className="group mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-bold text-slate-700">
                    <span className="flex items-center gap-2">
                      <span className="uppercase tracking-wider text-slate-500">
                        Saklar Modul
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {
                          MODULE_KEYS.filter((k) => item.enabledModules[k])
                            .length
                        }
                        /{MODULE_KEYS.length} Aktif
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                    />
                  </summary>

                  <div className="space-y-3 border-t border-slate-200/80 p-3">
                    {(
                      [
                        {
                          title: "Operasional & Dokumen",
                          keys: ["dokumen", "sales_report"] as ModuleKey[],
                        },
                        {
                          title: "Layanan Warga",
                          keys: [
                            "subsidi_warga",
                            "bank_jelantah",
                          ] as ModuleKey[],
                        },
                        {
                          title: "Fitur AI",
                          keys: ["ai_scan", "ai_assistant"] as ModuleKey[],
                        },
                      ] as const
                    ).map((group) => (
                      <div key={group.title} className="space-y-1.5">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          {group.title}
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {group.keys.map((moduleKey) => {
                            const meta = MODULE_META[moduleKey];
                            const enabled = item.enabledModules[moduleKey];
                            const toggleKey = `${item.id}:${moduleKey}`;
                            const isBusy = busyModuleKey === toggleKey;
                            const label =
                              moduleKey === "dokumen" ? "Dokumen" : meta.label;

                            return (
                              <button
                                key={moduleKey}
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                aria-label={`Modul ${label} untuk ${item.name}`}
                                disabled={isBusy}
                                onClick={() =>
                                  handleModuleToggle(item, moduleKey)
                                }
                                className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60 ${
                                  enabled
                                    ? "border-emerald-200 bg-white text-slate-900"
                                    : "border-slate-200 bg-white/60 text-slate-500"
                                }`}
                              >
                                <span className="min-w-0">
                                  <span className="flex items-center gap-1.5 text-xs font-bold">
                                    <span className="truncate">{label}</span>
                                    {meta.phase === 2 ? (
                                      <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-500">
                                        F2
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="block truncate text-[10px] font-medium text-slate-400">
                                    {enabled ? "Aktif" : "Nonaktif"}
                                  </span>
                                </span>

                                <span
                                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                                    enabled ? "bg-emerald-600" : "bg-slate-300"
                                  }`}
                                >
                                  {isBusy ? (
                                    <Loader2
                                      aria-hidden="true"
                                      className="mx-auto h-3.5 w-3.5 animate-spin text-white"
                                    />
                                  ) : (
                                    <span
                                      className={`inline-block size-4 rounded-full bg-white shadow-xs transition-transform ${
                                        enabled
                                          ? "translate-x-6"
                                          : "translate-x-1"
                                      }`}
                                    />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>

                {/* Actions Footer */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                  <Link
                    href={`/k/${item.slug}`}
                    className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:flex-none"
                  >
                    <span>Buka Workspace</span>
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <Pencil aria-hidden="true" className="h-4 w-4 text-slate-600" />
                    <span>Edit Profil</span>
                  </button>

                  <button
                    type="button"
                    disabled={isActiveBusy}
                    onClick={() => {
                      if (item.isActive) {
                        setConfirmToggleTarget(item);
                      } else {
                        executeActiveToggle(item, true);
                      }
                    }}
                    className={`inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${
                      item.isActive
                        ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 focus-visible:outline-amber-600"
                        : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 focus-visible:outline-emerald-600"
                    }`}
                  >
                    {isActiveBusy ? (
                      <Loader2
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin"
                      />
                    ) : (
                      <Power aria-hidden="true" className="h-4 w-4" />
                    )}
                    <span>{item.isActive ? "Nonaktifkan" : "Aktifkan"}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* + Tambah KDKMP Modal */}
      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isCreatePending) setIsCreateOpen(false);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-koperasi-modal-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="create-koperasi-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Tambah KDKMP Baru
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Modul Dokumen &amp; Surat (STB) aktif secara bawaan.
                </p>
              </div>
              <button
                type="button"
                disabled={isCreatePending}
                onClick={() => setIsCreateOpen(false)}
                aria-label="Tutup dialog tambah KDKMP"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 p-5 sm:p-6">
              {createError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{createError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="create-koperasi-name"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Nama KDKMP
                </label>
                <input
                  id="create-koperasi-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={createName}
                  onChange={(e) => {
                    const value = e.target.value;
                    setCreateName(value);
                    if (!createSlugTouched) {
                      setCreateSlug(slugifyKoperasiName(value));
                    }
                  }}
                  placeholder="Contoh: KDKMP Suato Baru"
                  disabled={isCreatePending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-koperasi-slug"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Slug URL
                </label>
                <input
                  id="create-koperasi-slug"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={createSlug}
                  onChange={(e) => {
                    setCreateSlugTouched(true);
                    setCreateSlug(e.target.value);
                  }}
                  placeholder="suato-baru"
                  disabled={isCreatePending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <p className="text-xs text-slate-500">
                  URL workspace:{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">
                    /k/{createSlug.trim() || "slug-desa"}
                  </code>
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-koperasi-address"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Alamat (Opsional)
                </label>
                <input
                  id="create-koperasi-address"
                  type="text"
                  maxLength={300}
                  value={createAddress}
                  onChange={(e) => setCreateAddress(e.target.value)}
                  placeholder="Alamat kantor desa / kelurahan"
                  disabled={isCreatePending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="create-koperasi-timezone"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Zona Waktu
                  </label>
                  <select
                    id="create-koperasi-timezone"
                    value={createTimezone}
                    onChange={(e) =>
                      setCreateTimezone(e.target.value as KoperasiTimezone)
                    }
                    disabled={isCreatePending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-koperasi-logo"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    URL Logo (Opsional)
                  </label>
                  <input
                    id="create-koperasi-logo"
                    type="text"
                    maxLength={500}
                    value={createLogoUrl}
                    onChange={(e) => setCreateLogoUrl(e.target.value)}
                    placeholder="https://... atau /assets/..."
                    disabled={isCreatePending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isCreatePending}
                  onClick={() => setIsCreateOpen(false)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreatePending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                >
                  {isCreatePending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>
                    {isCreatePending ? "Menyimpan..." : "Simpan KDKMP"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Edit Profil KDKMP Modal */}
      {editingKoperasi ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isEditPending) setEditingKoperasi(null);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-koperasi-modal-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="edit-koperasi-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Edit Profil KDKMP
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {editingKoperasi.name}
                </p>
              </div>
              <button
                type="button"
                disabled={isEditPending}
                onClick={() => setEditingKoperasi(null)}
                aria-label="Tutup dialog edit profil KDKMP"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 p-5 sm:p-6">
              {editError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  />
                  <span>{editError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-koperasi-name"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Nama KDKMP
                </label>
                <input
                  id="edit-koperasi-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={isEditPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-koperasi-slug"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Slug URL
                </label>
                <input
                  id="edit-koperasi-slug"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={editSlug}
                  onChange={(e) => setEditSlug(e.target.value)}
                  disabled={isEditPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                {slugModifiedInEdit ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-950"
                  >
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    />
                    <span>
                      <strong>Perhatian:</strong> Mengubah slug akan membuat
                      tautan lama{" "}
                      <code className="rounded bg-amber-100 px-1 py-0.5 font-mono font-bold">
                        /k/{editingKoperasi.slug}
                      </code>{" "}
                      mengembalikan halaman <strong>404</strong> (tidak ada
                      pengalihan otomatis dari slug lama).
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-koperasi-address"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Alamat
                </label>
                <input
                  id="edit-koperasi-address"
                  type="text"
                  maxLength={300}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  disabled={isEditPending}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-koperasi-timezone"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Zona Waktu
                  </label>
                  <select
                    id="edit-koperasi-timezone"
                    value={editTimezone}
                    onChange={(e) =>
                      setEditTimezone(e.target.value as KoperasiTimezone)
                    }
                    disabled={isEditPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-koperasi-logo"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    URL Logo
                  </label>
                  <input
                    id="edit-koperasi-logo"
                    type="text"
                    maxLength={500}
                    value={editLogoUrl}
                    onChange={(e) => setEditLogoUrl(e.target.value)}
                    placeholder="https://... atau /assets/..."
                    disabled={isEditPending}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isEditPending}
                  onClick={() => setEditingKoperasi(null)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isEditPending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                >
                  {isEditPending ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : null}
                  <span>
                    {isEditPending ? "Menyimpan..." : "Simpan Perubahan"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Confirm Deactivate Modal */}
      {confirmToggleTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              if (!isTogglePending) setConfirmToggleTarget(null);
            }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-deactivate-koperasi-title"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="confirm-deactivate-koperasi-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Nonaktifkan KDKMP?
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Seluruh anggota{" "}
                  <strong className="text-slate-900">
                    {confirmToggleTarget.name}
                  </strong>{" "}
                  tidak akan bisa mengakses workspace dan akan diarahkan ke
                  halaman ditangguhkan hingga KDKMP diaktifkan kembali.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isTogglePending}
                onClick={() => setConfirmToggleTarget(null)}
                className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isTogglePending}
                onClick={() => executeActiveToggle(confirmToggleTarget, false)}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {isTogglePending ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : null}
                <span>Ya, Nonaktifkan</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Global Theme Switcher Modal */}
      {isThemeModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-app-theme-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isThemePending) {
              setIsThemeModalOpen(false);
            }
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-white shadow-xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Palette className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="modal-app-theme-title"
                    className="text-base font-bold text-ink"
                  >
                    Tema Warna KDKMP Hub
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Perubahan berlaku langsung untuk seluruh pengguna.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal tema"
                disabled={isThemePending}
                onClick={() => setIsThemeModalOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-field text-ink-muted transition-colors hover:bg-field-hover hover:text-ink disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5 p-5">
              {APP_THEME_KEYS.map((key) => {
                const preset = APP_THEME_PRESETS[key];
                const isSelected = activeTheme === key;
                const isSavingThis = savingThemeKey === key;

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isThemePending}
                    onClick={() => handleSelectTheme(key)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors disabled:opacity-70 ${
                      isSelected
                        ? "border-brand bg-brand-soft/60"
                        : "border-line bg-canvas hover:bg-field-hover"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex shrink-0 items-center -space-x-1.5"
                      >
                        <span
                          className="size-7 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: preset.swatchBrand }}
                        />
                        <span
                          className="size-6 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: preset.swatchAccent }}
                        />
                        <span
                          className="size-5 rounded-full border border-black/10"
                          style={{ backgroundColor: preset.swatchCanvas }}
                        />
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">
                          {preset.label}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {preset.description}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0">
                      {isSavingThis ? (
                        <Loader2
                          aria-hidden="true"
                          className="h-4 w-4 animate-spin text-brand"
                        />
                      ) : isSelected ? (
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white">
                          <Check aria-hidden="true" className="h-4 w-4" />
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
