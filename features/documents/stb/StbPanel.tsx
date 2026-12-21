"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  LoaderCircle,
  Plus,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { preprocessIdentityImageToGrayscale } from "@/features/subsidy/vision-client";
import { TIMEZONE_LABELS, type KoperasiTimezone } from "@/lib/auth/modules";
import {
  createStbDocumentAction,
  listStbDocumentsAction,
  updateStbDocumentAction,
  voidStbDocumentAction,
} from "./actions";
import { scanDeliveryOrderForStbAction } from "./vision-actions";
import {
  DEFAULT_STB_CONDITION,
  STB_CONDITION_SUGGESTIONS,
  STB_UNIT_SUGGESTIONS,
  formatStbDateIndonesian,
  formatStbQuantity,
  getDefaultDateAndTimeForTimezone,
  hasStbItemOptionalDetails,
  hasStbOptionalSectionDetails,
} from "./helpers";
import type { CreateStbResult, StbDocument } from "./types";

type StbPanelProps = {
  koperasiSlug: string;
  koperasiName: string;
  timezone: KoperasiTimezone;
  canEditOrVoid: boolean;
  aiScanEnabled?: boolean;
  aiScanCredits?: number;
};

type DraftItemRow = {
  itemName: string;
  specification: string;
  quantity: string;
  unit: string;
  condition: string;
  notes: string;
  expandedDetails: boolean;
};

type StbFormState = {
  noDo: string;
  noPo: string;
  receivedDate: string;
  receivedTime: string;
  senderName: string;
  senderAddress: string;
  receiverName: string;
  createdByName: string;
  receivedByName: string;
  items: DraftItemRow[];
};

function createEmptyItemRow(): DraftItemRow {
  return {
    itemName: "",
    specification: "",
    quantity: "",
    unit: "",
    condition: DEFAULT_STB_CONDITION,
    notes: "",
    expandedDetails: false,
  };
}

function createPlaceholderFormState(koperasiName: string): StbFormState {
  return {
    noDo: "",
    noPo: "",
    receivedDate: "",
    receivedTime: "",
    senderName: "",
    senderAddress: "",
    receiverName: koperasiName,
    createdByName: "",
    receivedByName: "",
    items: [createEmptyItemRow()],
  };
}

function createInitialFormState(
  koperasiName: string,
  timezone: KoperasiTimezone,
): StbFormState {
  const { receivedDate, receivedTime } =
    getDefaultDateAndTimeForTimezone(timezone);
  return {
    noDo: "",
    noPo: "",
    receivedDate,
    receivedTime,
    senderName: "",
    senderAddress: "",
    receiverName: koperasiName,
    createdByName: "",
    receivedByName: "",
    items: [createEmptyItemRow()],
  };
}

export default function StbPanel({
  koperasiSlug,
  koperasiName,
  timezone,
  canEditOrVoid,
  aiScanEnabled = false,
  aiScanCredits = 0,
}: StbPanelProps) {
  const timezoneLabel = TIMEZONE_LABELS[timezone];
  const [isPending, startTransition] = useTransition();
  const listRequestSeqRef = useRef(0);
  const doInputRef = useRef<HTMLInputElement>(null);
  const [isScanningDo, setIsScanningDo] = useState(false);
  const [scanDoNotice, setScanDoNotice] = useState<string | null>(null);
  const [creditsRemaining, setCreditsRemaining] = useState(aiScanCredits);
  const [prevPropCredits, setPrevPropCredits] = useState(aiScanCredits);
  if (prevPropCredits !== aiScanCredits) {
    setPrevPropCredits(aiScanCredits);
    setCreditsRemaining(aiScanCredits);
  }

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [showOptionalSection, setShowOptionalSection] = useState(false);
  const [formState, setFormState] = useState<StbFormState>(() =>
    createPlaceholderFormState(koperasiName),
  );
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editingStbNumber, setEditingStbNumber] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<CreateStbResult | null>(null);

  const [documents, setDocuments] = useState<StbDocument[]>([]);
  const [totalActive, setTotalActive] = useState(0);
  const [totalVoided, setTotalVoided] = useState(0);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [includeVoid, setIncludeVoid] = useState(false);

  const [voidingDocId, setVoidingDocId] = useState<string | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const loadDocuments = useCallback(
    async (queryText: string, showVoid: boolean) => {
      const requestId = listRequestSeqRef.current + 1;
      listRequestSeqRef.current = requestId;
      setIsLoadingList(true);

      const fd = new FormData();
      fd.set("koperasiSlug", koperasiSlug);
      fd.set("q", queryText);
      fd.set("includeVoid", showVoid ? "true" : "false");

      try {
        const res = await listStbDocumentsAction(fd);
        if (listRequestSeqRef.current !== requestId) {
          return;
        }
        if (res.success) {
          setDocuments(res.data.items);
          setTotalActive(res.data.totalActive);
          setTotalVoided(res.data.totalVoided);
          setListError(null);
        } else {
          setListError(res.message);
        }
      } catch {
        if (listRequestSeqRef.current === requestId) {
          setListError(
            "Gagal memuat arsip STB karena gangguan jaringan. Silakan coba lagi.",
          );
        }
      } finally {
        if (listRequestSeqRef.current === requestId) {
          setIsLoadingList(false);
        }
      }
    },
    [koperasiSlug],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDocuments(searchQuery, includeVoid);
    }, 200);
    return () => clearTimeout(timer);
  }, [includeVoid, loadDocuments, searchQuery]);

  const handleCloseModal = useCallback(() => {
    if (isPending) return;
    setIsFormModalOpen(false);
    setFormError(null);
    setEditingDocId(null);
    setEditingStbNumber(null);
    setShowOptionalSection(false);
  }, [isPending]);

  useEffect(() => {
    if (!isFormModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        handleCloseModal();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [handleCloseModal, isFormModalOpen]);

  function updateHeaderField<K extends keyof Omit<StbFormState, "items">>(
    key: K,
    value: StbFormState[K],
  ) {
    setFormState((prev) => ({ ...prev, [key]: value }));
  }

  function updateItemField<K extends keyof DraftItemRow>(
    index: number,
    key: K,
    value: DraftItemRow[K],
  ) {
    setFormState((prev) => ({
      ...prev,
      items: prev.items.map((row, idx) =>
        idx === index ? { ...row, [key]: value } : row,
      ),
    }));
  }

  function handleAddItemRow() {
    setFormState((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyItemRow()],
    }));
  }

  function handleRemoveItemRow(index: number) {
    setFormState((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((_, idx) => idx !== index),
      };
    });
  }

  function handleResetToNew() {
    setEditingDocId(null);
    setEditingStbNumber(null);
    setShowOptionalSection(false);
    setFormState(createInitialFormState(koperasiName, timezone));
    setFormError(null);
  }

  function handleOpenCreateModal() {
    setNotice(null);
    setLastCreated(null);
    setVoidingDocId(null);
    setVoidError(null);
    handleResetToNew();
    setIsFormModalOpen(true);
  }

  function handleStartEdit(doc: StbDocument) {
    if (!canEditOrVoid || doc.voidedAt) return;
    setNotice(null);
    setFormError(null);
    setLastCreated(null);
    setVoidingDocId(null);
    setVoidError(null);
    setEditingDocId(doc.id);
    setEditingStbNumber(doc.stbNumber);
    setShowOptionalSection(hasStbOptionalSectionDetails(doc, koperasiName));
    setFormState({
      noDo: doc.noDo,
      noPo: doc.noPo,
      receivedDate: doc.receivedDate,
      receivedTime: doc.receivedTime,
      senderName: doc.senderName,
      senderAddress: doc.senderAddress,
      receiverName: doc.receiverName,
      createdByName: doc.createdByName,
      receivedByName: doc.receivedByName,
      items:
        doc.items.length > 0
          ? doc.items.map((item) => ({
              itemName: item.itemName,
              specification: item.specification,
              quantity: formatStbQuantity(item.quantity),
              unit: item.unit,
              condition: item.condition,
              notes: item.notes,
              expandedDetails: hasStbItemOptionalDetails(item),
            }))
          : [createEmptyItemRow()],
    });
    setIsFormModalOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setFormError(null);

    const fd = new FormData();
    fd.set("koperasiSlug", koperasiSlug);
    if (editingDocId) {
      fd.set("id", editingDocId);
    }
    fd.set("noDo", formState.noDo);
    fd.set("noPo", formState.noPo);
    fd.set("receivedDate", formState.receivedDate);
    fd.set("receivedTime", formState.receivedTime);
    fd.set("senderName", formState.senderName);
    fd.set("senderAddress", formState.senderAddress);
    fd.set("receiverName", formState.receiverName);
    fd.set("createdByName", formState.createdByName);
    fd.set("receivedByName", formState.receivedByName);
    fd.set(
      "itemsJson",
      JSON.stringify(
        formState.items.map((item) => ({
          itemName: item.itemName,
          specification: item.specification,
          quantity: item.quantity,
          unit: item.unit,
          condition: item.condition,
          notes: item.notes,
        })),
      ),
    );

    startTransition(async () => {
      const handleError = (message: string) => {
        setFormError(message);
        if (message.toLowerCase().includes("nama penerima")) {
          setShowOptionalSection(true);
        }
      };

      try {
        if (editingDocId) {
          const res = await updateStbDocumentAction(fd);
          if (!res.success) {
            handleError(res.message);
            return;
          }
          setNotice(res.message);
          setLastCreated(res.data);
          setIsFormModalOpen(false);
          setEditingDocId(null);
          setEditingStbNumber(null);
          setShowOptionalSection(false);
          setFormState(createInitialFormState(koperasiName, timezone));
          await loadDocuments(searchQuery, includeVoid);
          return;
        }

        const res = await createStbDocumentAction(fd);
        if (!res.success) {
          handleError(res.message);
          return;
        }

        setNotice(res.message);
        setLastCreated(res.data);
        setIsFormModalOpen(false);
        setShowOptionalSection(false);
        setFormState(createInitialFormState(koperasiName, timezone));
        await loadDocuments(searchQuery, includeVoid);
      } catch {
        setFormError(
          "Gagal menyimpan STB karena gangguan jaringan. Silakan coba lagi.",
        );
      }
    });
  }

  function handleConfirmVoid(docId: string) {
    if (!canEditOrVoid) return;
    setNotice(null);
    setVoidError(null);

    const fd = new FormData();
    fd.set("koperasiSlug", koperasiSlug);
    fd.set("id", docId);
    fd.set("voidReason", voidReasonInput);

    startTransition(async () => {
      try {
        const res = await voidStbDocumentAction(fd);
        if (!res.success) {
          setVoidError(res.message);
          return;
        }
        setNotice(res.message);
        setVoidingDocId(null);
        setVoidReasonInput("");
        setVoidError(null);
        if (editingDocId === docId) {
          setIsFormModalOpen(false);
          handleResetToNew();
        }
        await loadDocuments(searchQuery, includeVoid);
      } catch {
        setVoidError(
          "Gagal membatalkan STB karena gangguan jaringan. Silakan coba lagi.",
        );
      }
    });
  }

  async function handleScanDeliveryOrder(file: File | undefined) {
    if (!file) return;
    setIsScanningDo(true);
    setScanDoNotice(null);
    setFormError(null);
    try {
      const base64Image = await preprocessIdentityImageToGrayscale(file, "kk");
      const fd = new FormData();
      fd.set("requestedSlug", koperasiSlug);
      fd.set("base64Image", base64Image);
      const res = await scanDeliveryOrderForStbAction(fd);
      if (!res.success) {
        setFormError(res.message);
        return;
      }
      setCreditsRemaining(res.data.creditsRemaining);
      setScanDoNotice(res.message);
      setFormState((prev) => ({
        ...prev,
        noDo: res.data.noDo || prev.noDo,
        noPo: res.data.noPo || prev.noPo,
        receivedDate: res.data.receivedDate || prev.receivedDate,
        senderName: res.data.senderName || prev.senderName,
        senderAddress: res.data.senderAddress || prev.senderAddress,
        items:
          res.data.items.length > 0
            ? res.data.items.map((item) => ({
                itemName: item.itemName,
                specification: item.specification,
                quantity: String(item.quantity),
                unit: item.unit,
                condition: item.condition || DEFAULT_STB_CONDITION,
                notes: item.notes,
                expandedDetails: Boolean(item.specification || item.notes),
              }))
            : prev.items,
      }));
      if (res.data.noDo || res.data.noPo || res.data.senderAddress) {
        setShowOptionalSection(true);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Gagal memindai foto Surat Jalan. Silakan coba lagi.",
      );
    } finally {
      setIsScanningDo(false);
    }
  }

  return (
    <div className="space-y-4">
      <datalist id="stb-unit-suggestions">
        {STB_UNIT_SUGGESTIONS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <datalist id="stb-condition-suggestions">
        {STB_CONDITION_SUGGESTIONS.map((cond) => (
          <option key={cond} value={cond} />
        ))}
      </datalist>

      {/* ================================================================== */}
      {/*           TAMPILAN UTAMA: RIWAYAT ARSIP STB PALING DEPAN           */}
      {/* ================================================================== */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
              <History aria-hidden="true" size={18} />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                Riwayat Arsip STB
              </h2>
              <p className="text-xs text-slate-500">
                {totalActive} aktif
                {totalVoided > 0 ? ` · ${totalVoided} dibatalkan (Void)` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/k/${koperasiSlug}/export/stb?includeVoided=${includeVoid ? "true" : "false"}`}
              download
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-100 sm:px-4 sm:text-sm"
            >
              <FileSpreadsheet aria-hidden="true" size={16} />
              <span>Excel</span>
            </a>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-brand-hover sm:px-5"
            >
              <Plus aria-hidden="true" size={17} />
              <span>Tambah STB</span>
            </button>
          </div>
        </div>

        {notice ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-950">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2
                aria-hidden="true"
                className="shrink-0 text-emerald-600"
                size={16}
              />
              <span>{notice}</span>
            </div>
            {lastCreated ? (
              <Link
                href={`/k/${koperasiSlug}/dokumen/stb/${lastCreated.id}/print`}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <Printer aria-hidden="true" size={16} />
                <span>Cetak / Simpan PDF ({lastCreated.stbNumber})</span>
              </Link>
            ) : null}
          </div>
        ) : null}

        {listError ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-900">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-red-600"
              size={15}
            />
            <span>{listError}</span>
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
              size={16}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor STB, No DO, No PO, pengirim, atau nama barang (mis. pupuk)..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-3 pl-10 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
            />
          </div>

          <label className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={includeVoid}
              onChange={(e) => setIncludeVoid(e.target.checked)}
              className="size-4 accent-brand"
            />
            <span>Tampilkan Void</span>
          </label>
        </div>

        {isLoadingList ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-10 text-xs font-semibold text-slate-500">
            <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
            <span>Memuat arsip Surat Terima Barang...</span>
          </div>
        ) : documents.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
            <p className="text-sm font-bold text-slate-700">
              Belum ada Surat Terima Barang yang cocok
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Klik tombol <strong>Tambah STB</strong> di atas saat kiriman
              barang datang untuk mencatat &amp; mencetak STB.
            </p>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="mt-4 inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-extrabold text-white shadow-xs transition hover:bg-brand-hover"
            >
              <Plus aria-hidden="true" size={16} />
              <span>Tambah STB Pertama</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {documents.map((doc) => {
              const isVoided = doc.voidedAt !== null;
              const isVoidingThis = voidingDocId === doc.id;
              const firstItem = doc.items[0];
              const summaryItemLabel = firstItem
                ? `${firstItem.itemName} (${formatStbQuantity(firstItem.quantity)} ${firstItem.unit})`
                : "-";

              return (
                <article
                  key={doc.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isVoided
                      ? "border-red-200 bg-red-50/40"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-extrabold text-slate-900">
                          {doc.stbNumber}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {formatStbDateIndonesian(doc.receivedDate)}
                          {doc.receivedTime
                            ? ` · ${doc.receivedTime} ${timezoneLabel}`
                            : ""}
                        </span>
                        {isVoided ? (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-extrabold text-red-800">
                            VOID
                          </span>
                        ) : null}
                      </div>

                      <p className="text-sm font-extrabold text-slate-900">
                        {doc.senderName}
                      </p>

                      <p className="text-xs text-slate-600">
                        {doc.items.length} jenis barang · {summaryItemLabel}
                        {doc.items.length > 1
                          ? ` (+${doc.items.length - 1} lainnya)`
                          : ""}
                      </p>

                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        {doc.noDo ? <span>No DO: {doc.noDo}</span> : null}
                        {doc.noPo ? <span>No PO: {doc.noPo}</span> : null}
                        {doc.operatorEmail ? (
                          <span>Dibuat: {doc.operatorEmail}</span>
                        ) : null}
                      </div>

                      {isVoided && doc.voidReason ? (
                        <p className="rounded-lg bg-red-100/80 px-2.5 py-1 text-[11px] font-semibold text-red-900">
                          Alasan Void: {doc.voidReason}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/k/${koperasiSlug}/dokumen/stb/${doc.id}/print`}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-extrabold text-white shadow-2xs transition hover:bg-brand-hover"
                      >
                        <Printer aria-hidden="true" size={14} />
                        <span>Cetak / PDF</span>
                      </Link>

                      {canEditOrVoid && !isVoided ? (
                        <>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStartEdit(doc)}
                            className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                          >
                            <Edit3 aria-hidden="true" size={13} />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setVoidingDocId(isVoidingThis ? null : doc.id);
                              setVoidReasonInput("");
                              setVoidError(null);
                            }}
                            className="inline-flex h-10 items-center gap-1 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            <Ban aria-hidden="true" size={13} />
                            <span>Void</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {canEditOrVoid && !isVoided && isVoidingThis ? (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={voidReasonInput}
                          onChange={(e) => {
                            setVoidReasonInput(e.target.value);
                            if (voidError) setVoidError(null);
                          }}
                          placeholder="Tuliskan alasan pembatalan STB (minimal 3 karakter)..."
                          className="h-10 min-w-52 flex-1 rounded-xl border border-red-200 bg-red-50/40 px-3 text-xs text-slate-900 outline-none focus:border-red-400"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleConfirmVoid(doc.id)}
                          className="inline-flex h-10 items-center gap-1 rounded-xl bg-red-600 px-3.5 text-xs font-extrabold text-white transition hover:bg-red-700 disabled:opacity-50"
                        >
                          <span>Konfirmasi Void</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setVoidingDocId(null);
                            setVoidReasonInput("");
                            setVoidError(null);
                          }}
                          className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          Batal
                        </button>
                      </div>
                      {voidError ? (
                        <p className="flex items-center gap-1.5 text-xs font-bold text-red-700">
                          <AlertTriangle aria-hidden="true" size={13} />
                          <span>{voidError}</span>
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ================================================================== */}
      {/*         MODAL POP-UP RINGKAS: BUAT / EDIT STB                      */}
      {/* ================================================================== */}
      {isFormModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isPending) {
              handleCloseModal();
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="stb-modal-title"
            className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-2xl"
          >
            {/* Header Modal 1 Baris Ringkas */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h3
                id="stb-modal-title"
                className="truncate text-base font-extrabold text-slate-900"
              >
                {editingDocId
                  ? `Edit STB (${editingStbNumber})`
                  : "Buat STB Baru"}
              </h3>

              <button
                type="button"
                disabled={isPending}
                onClick={handleCloseModal}
                aria-label="Tutup form STB"
                className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>

            {/* Body Scrollable + Sticky Footer */}
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={handleSubmit}
            >
              <input type="hidden" name="koperasiSlug" value={koperasiSlug} />

              <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-4 sm:p-5">
                {aiScanEnabled && !editingDocId ? (
                  <div className="space-y-2.5 rounded-2xl border border-brand-border bg-brand-soft/40 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand">
                        <ScanLine aria-hidden="true" size={14} />
                        <span>Scan Surat Jalan / DO (AI)</span>
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          creditsRemaining > 0
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Sisa Kredit: {creditsRemaining}
                      </span>
                    </div>
                    <input
                      ref={doInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        void handleScanDeliveryOrder(file);
                      }}
                    />
                    <button
                      type="button"
                      disabled={isScanningDo || creditsRemaining <= 0}
                      onClick={() => doInputRef.current?.click()}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isScanningDo ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="animate-spin"
                          size={15}
                        />
                      ) : (
                        <Camera aria-hidden="true" size={15} />
                      )}
                      <span>
                        {isScanningDo
                          ? "Memindai Surat Jalan..."
                          : creditsRemaining <= 0
                            ? "Kredit AI Scan Habis"
                            : "Foto / Upload Surat Jalan (1 Kredit)"}
                      </span>
                    </button>
                    {scanDoNotice ? (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                        {scanDoNotice}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* Field Inti Kiriman */}
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">
                    Pengirim Barang <span className="text-red-600">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={formState.senderName}
                    onChange={(e) =>
                      updateHeaderField("senderName", e.target.value)
                    }
                    placeholder="Nama PT / Distributor / Ekspedisi"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-700">
                      Tanggal <span className="text-red-600">*</span>
                    </span>
                    <input
                      type="date"
                      required
                      value={formState.receivedDate}
                      onChange={(e) =>
                        updateHeaderField("receivedDate", e.target.value)
                      }
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-700">
                      Jam ({timezoneLabel})
                    </span>
                    <input
                      type="text"
                      value={formState.receivedTime}
                      onChange={(e) =>
                        updateHeaderField("receivedTime", e.target.value)
                      }
                      placeholder="11.07"
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-700">
                      No DO{" "}
                      <span className="font-normal text-slate-400">(ops.)</span>
                    </span>
                    <input
                      type="text"
                      value={formState.noDo}
                      onChange={(e) =>
                        updateHeaderField("noDo", e.target.value)
                      }
                      placeholder="DO-12345"
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-700">
                      No PO{" "}
                      <span className="font-normal text-slate-400">(ops.)</span>
                    </span>
                    <input
                      type="text"
                      value={formState.noPo}
                      onChange={(e) =>
                        updateHeaderField("noPo", e.target.value)
                      }
                      placeholder="P354871"
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white"
                    />
                  </label>
                </div>

                {/* Daftar Barang Ringkas */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Barang Diterima ({formState.items.length})
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-brand/30 bg-brand-soft/60 px-2.5 text-xs font-extrabold text-brand transition hover:bg-brand-soft"
                    >
                      <Plus aria-hidden="true" size={14} />
                      <span>Baris</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {formState.items.map((row, idx) => (
                      <div
                        key={`item-row-${idx}`}
                        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-700">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={formState.items.length <= 1}
                            onClick={() => handleRemoveItemRow(idx)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <Trash2 aria-hidden="true" size={12} />
                            <span>Hapus</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          required
                          aria-label={`Nama barang baris ${idx + 1}`}
                          value={row.itemName}
                          onChange={(e) =>
                            updateItemField(idx, "itemName", e.target.value)
                          }
                          placeholder="Nama barang * (mis. Pupuk Urea Subsidi)"
                          className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                        />

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            required
                            aria-label={`Jumlah barang baris ${idx + 1}`}
                            value={row.quantity}
                            onChange={(e) =>
                              updateItemField(idx, "quantity", e.target.value)
                            }
                            placeholder="Jumlah * (mis. 40)"
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-brand"
                          />
                          <input
                            type="text"
                            required
                            list="stb-unit-suggestions"
                            aria-label={`Satuan barang baris ${idx + 1}`}
                            value={row.unit}
                            onChange={(e) =>
                              updateItemField(idx, "unit", e.target.value)
                            }
                            placeholder="Satuan * (sak)"
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                          />
                        </div>

                        {/* Strip chip satuan 1 baris yang bisa di-scroll horizontal */}
                        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                          {STB_UNIT_SUGGESTIONS.map((unit) => (
                            <button
                              key={unit}
                              type="button"
                              onClick={() => updateItemField(idx, "unit", unit)}
                              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                                row.unit === unit
                                  ? "bg-brand text-white"
                                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                              }`}
                            >
                              {unit}
                            </button>
                          ))}
                        </div>

                        {/* Lipatan Detail Opsional Barang */}
                        <button
                          type="button"
                          onClick={() =>
                            updateItemField(
                              idx,
                              "expandedDetails",
                              !row.expandedDetails,
                            )
                          }
                          aria-expanded={row.expandedDetails}
                          className="flex w-full items-center gap-1.5 pt-0.5 text-left text-[11px] font-semibold text-slate-600 transition hover:text-brand"
                        >
                          {row.expandedDetails ? (
                            <ChevronDown aria-hidden="true" size={14} />
                          ) : (
                            <ChevronRight aria-hidden="true" size={14} />
                          )}
                          <span>
                            Spesifikasi · Kondisi (
                            {row.condition || DEFAULT_STB_CONDITION}) · Catatan
                          </span>
                        </button>

                        {row.expandedDetails ? (
                          <div className="space-y-2 border-t border-slate-200/80 pt-2.5">
                            <input
                              type="text"
                              aria-label={`Spesifikasi barang baris ${idx + 1}`}
                              value={row.specification}
                              onChange={(e) =>
                                updateItemField(
                                  idx,
                                  "specification",
                                  e.target.value,
                                )
                              }
                              placeholder="Spesifikasi (mis. 50 kg / karung)"
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                            />

                            <div className="space-y-1.5">
                              <input
                                type="text"
                                list="stb-condition-suggestions"
                                aria-label={`Kondisi barang baris ${idx + 1}`}
                                value={row.condition}
                                onChange={(e) =>
                                  updateItemField(
                                    idx,
                                    "condition",
                                    e.target.value,
                                  )
                                }
                                placeholder="Kondisi (default: Baik)"
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                              />
                              <div className="flex flex-wrap gap-1">
                                {STB_CONDITION_SUGGESTIONS.map((cond) => (
                                  <button
                                    key={cond}
                                    type="button"
                                    onClick={() =>
                                      updateItemField(idx, "condition", cond)
                                    }
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                                      row.condition === cond
                                        ? "bg-brand text-white"
                                        : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                                    }`}
                                  >
                                    {cond}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <input
                              type="text"
                              aria-label={`Keterangan barang baris ${idx + 1}`}
                              value={row.notes}
                              onChange={(e) =>
                                updateItemField(idx, "notes", e.target.value)
                              }
                              placeholder="Keterangan / catatan kemasan"
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                            />
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Lipatan Opsional: Alamat, Penerima & Tanda Tangan */}
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/50">
                  <button
                    type="button"
                    aria-expanded={showOptionalSection}
                    onClick={() => setShowOptionalSection((prev) => !prev)}
                    className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-xs font-bold text-slate-700 transition hover:text-brand"
                  >
                    {showOptionalSection ? (
                      <ChevronDown aria-hidden="true" size={15} />
                    ) : (
                      <ChevronRight aria-hidden="true" size={15} />
                    )}
                    <span className="truncate">
                      Alamat, Penerima (
                      {formState.receiverName.trim() || "Belum diisi"}) &amp;
                      Tanda Tangan
                    </span>
                  </button>

                  {showOptionalSection ? (
                    <div className="space-y-3 border-t border-slate-200/80 p-3">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-600">
                            Alamat Pengirim
                          </span>
                          <input
                            type="text"
                            value={formState.senderAddress}
                            onChange={(e) =>
                              updateHeaderField("senderAddress", e.target.value)
                            }
                            placeholder="Gudang / Kota asal"
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-600">
                            Penerima Barang{" "}
                            <span className="text-red-600">*</span>
                          </span>
                          <input
                            type="text"
                            required
                            value={formState.receiverName}
                            onChange={(e) =>
                              updateHeaderField("receiverName", e.target.value)
                            }
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-600">
                            Dibuat Oleh
                          </span>
                          <input
                            type="text"
                            value={formState.createdByName}
                            onChange={(e) =>
                              updateHeaderField("createdByName", e.target.value)
                            }
                            placeholder="Kosongkan untuk tulis tangan"
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-600">
                            Diterima Oleh
                          </span>
                          <input
                            type="text"
                            value={formState.receivedByName}
                            onChange={(e) =>
                              updateHeaderField(
                                "receivedByName",
                                e.target.value,
                              )
                            }
                            placeholder="Kosongkan untuk tulis tangan"
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand"
                          />
                        </label>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Nama penandatangan boleh dikosongkan untuk ditulis
                        tangan saat tanda tangan basah &amp; stempel.
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Footer Modal Sticky */}
              <div className="shrink-0 space-y-2.5 border-t border-slate-100 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-3.5">
                {formError ? (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-red-600"
                      size={15}
                    />
                    <span>{formError}</span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {!editingDocId ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleResetToNew}
                      aria-label="Reset form STB"
                      title="Reset Form"
                      className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                    >
                      <RotateCcw aria-hidden="true" size={15} />
                      <span className="hidden sm:inline">Reset</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleCloseModal}
                    className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex h-12 min-w-40 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-extrabold text-white shadow-xs transition hover:bg-brand-hover disabled:opacity-60 sm:flex-none"
                  >
                    {isPending ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="animate-spin"
                        size={17}
                      />
                    ) : (
                      <FileText aria-hidden="true" size={17} />
                    )}
                    <span>
                      {editingDocId ? "Simpan Perubahan" : "Simpan STB"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </div>
  );
}
