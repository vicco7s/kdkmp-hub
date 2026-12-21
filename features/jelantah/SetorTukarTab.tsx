"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Coins,
  Droplets,
  Gift,
  History,
  LoaderCircle,
  Search,
} from "lucide-react";
import type { KoperasiTimezone } from "@/lib/auth/modules";
import { formatDateTimeIndonesia } from "@/lib/format";
import {
  recordJelantahDepositAction,
  redeemJelantahRewardAction,
  searchJelantahMembersAction,
} from "./actions";
import {
  calculateDepositPoints,
  evaluateRedeemEligibility,
  formatLiters,
  formatPoints,
  parseLitersInput,
} from "./helpers";
import type {
  JelantahLedgerEntry,
  JelantahMemberResult,
  JelantahRewardItem,
  JelantahSettingsData,
  JelantahSummaryStats,
} from "./types";

type SetorTukarTabProps = {
  slug: string;
  timezone: KoperasiTimezone;
  settings: JelantahSettingsData;
  rewards: JelantahRewardItem[];
  summary: JelantahSummaryStats;
  recentEntries: JelantahLedgerEntry[];
  onChanged: (message: string) => void;
  onOpenBukuBesar: () => void;
};

export function SetorTukarTab({
  slug,
  timezone,
  settings,
  rewards,
  summary,
  recentEntries,
  onChanged,
  onOpenBukuBesar,
}: SetorTukarTabProps) {
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<JelantahMemberResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [litersInput, setLitersInput] = useState("");
  const [submittingDeposit, setSubmittingDeposit] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const selectedMember = members.find((m) => m.id === selectedId) ?? null;
  const activeRewards = rewards.filter((r) => r.isActive);
  const parsedLiters = litersInput ? parseLitersInput(litersInput) : null;
  const previewPoints =
    parsedLiters && parsedLiters.ok
      ? calculateDepositPoints(parsedLiters.value, settings.pointsPerLiter)
      : 0;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setError("");
      try {
        const fd = new FormData();
        fd.set("requestedSlug", slug);
        fd.set("query", trimmed);
        const res = await searchJelantahMembersAction(fd);
        if (cancelled) return;
        if (!res.success) {
          setError(res.message);
          setMembers([]);
          return;
        }
        setMembers(res.data);
        if (res.data.length === 1) {
          setSelectedId(res.data[0]?.id ?? "");
        }
      } catch {
        if (!cancelled) setError("Gagal mencari nasabah.");
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, query]);

  async function handleDeposit() {
    if (!selectedMember) return;
    setSubmittingDeposit(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("beneficiaryId", selectedMember.id);
      fd.set("liters", litersInput);
      const res = await recordJelantahDepositAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.id === selectedMember.id
            ? { ...m, pointBalance: res.data.newBalance }
            : m,
        ),
      );
      setLitersInput("");
      onChanged(res.message);
    } catch {
      setError("Gagal mencatat setoran jelantah.");
    } finally {
      setSubmittingDeposit(false);
    }
  }

  async function handleRedeem(reward: JelantahRewardItem) {
    if (!selectedMember) return;
    setRedeemingId(reward.id);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("beneficiaryId", selectedMember.id);
      fd.set("rewardItemId", reward.id);
      fd.set("quantity", "1");
      const res = await redeemJelantahRewardAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.id === selectedMember.id
            ? { ...m, pointBalance: res.data.newBalance }
            : m,
        ),
      );
      onChanged(res.message);
    } catch {
      setError("Gagal menukar poin.");
    } finally {
      setRedeemingId(null);
    }
  }

  const latestActiveEntries = recentEntries
    .filter((entry) => !entry.voidedAt)
    .slice(0, 4);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500">
            <span className="text-[11px] font-bold sm:text-xs">
              Tangki Gudang
            </span>
            <Droplets
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-emerald-600"
            />
          </div>
          <p className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {formatLiters(summary.warehouseLiters)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500">
            <span className="text-[11px] font-bold sm:text-xs">
              Poin Beredar
            </span>
            <Coins
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-brand"
            />
          </div>
          <p className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {summary.circulatingPoints.toLocaleString("id-ID")}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          Cari Warga / Nasabah Jelantah
        </p>

        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
            {searching ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-5 w-5 animate-spin text-brand"
              />
            ) : (
              <Search aria-hidden="true" className="h-5 w-5" />
            )}
          </span>
          <input
            aria-label="Cari nasabah berdasarkan nama atau NIK"
            className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-11 pr-4 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-500 focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim().length < 2) {
                setMembers([]);
                setSelectedId("");
                setError("");
              }
            }}
            placeholder="Ketik nama warga atau 16 digit NIK (min. 2 karakter)..."
            type="search"
            value={query}
          />
        </div>

        {error ? (
          <div
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {members.length > 0 ? (
          <div className="mt-3 space-y-2">
            {members.map((m) => {
              const active = m.id === selectedId;
              return (
                <button
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? "border-brand bg-brand-soft/60 ring-1 ring-brand"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                  key={m.id}
                  onClick={() => {
                    setSelectedId(m.id);
                    setError("");
                  }}
                  type="button"
                >
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      {m.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      NIK ••{m.nikLastFour} • {m.rtRw}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold tabular-nums text-emerald-800">
                    {formatPoints(m.pointBalance)}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {selectedMember ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Droplets aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Setor Minyak Jelantah
                </h2>
                <p className="text-xs text-slate-600">
                  Atas nama <strong>{selectedMember.fullName}</strong>
                </p>
              </div>
            </div>

            <div>
              <label
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                htmlFor="jelantah-liters"
              >
                Jumlah Liter (maks. 50 L)
              </label>
              <input
                className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-4 text-base font-bold text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
                id="jelantah-liters"
                inputMode="decimal"
                onChange={(e) => setLitersInput(e.target.value)}
                placeholder="Contoh: 1,5 atau 2"
                type="text"
                value={litersInput}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <span className="text-xs font-bold text-emerald-800">
                Estimasi Poin Didapat
              </span>
              <span className="text-lg font-extrabold tabular-nums text-emerald-900">
                +{formatPoints(previewPoints)}
              </span>
            </div>

            <button
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-50"
              disabled={submittingDeposit || previewPoints <= 0}
              onClick={handleDeposit}
              type="button"
            >
              {submittingDeposit ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Catat Setoran</span>
            </button>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Gift aria-hidden="true" className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Tukar Poin ke Barang
                  </h2>
                  <p className="text-xs text-slate-600">
                    Min. tukar: {formatPoints(settings.minRedeemPoints)}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold tabular-nums text-white">
                {formatPoints(selectedMember.pointBalance)}
              </span>
            </div>

            {activeRewards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                Belum ada barang hadiah aktif di katalog.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeRewards.map((reward) => {
                  const check = evaluateRedeemEligibility({
                    balance: selectedMember.pointBalance,
                    minRedeemPoints: settings.minRedeemPoints,
                    pointsCost: reward.pointsCost,
                    quantity: 1,
                    stock: reward.stock,
                    isActive: reward.isActive,
                  });
                  return (
                    <div
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center"
                      key={reward.id}
                    >
                      <div>
                        <p className="text-sm font-extrabold text-slate-900">
                          {reward.name}
                        </p>
                        <p className="text-xs text-slate-600">
                          {formatPoints(reward.pointsCost)} / {reward.unit} •
                          Stok: {reward.stock}
                        </p>
                        {check.reason ? (
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-800">
                            {check.reason}
                          </p>
                        ) : null}
                      </div>
                      <button
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-45"
                        disabled={!check.eligible || redeemingId === reward.id}
                        onClick={() => handleRedeem(reward)}
                        type="button"
                      >
                        {redeemingId === reward.id ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 animate-spin"
                          />
                        ) : null}
                        <span>Tukar 1</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : members.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History aria-hidden="true" className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-extrabold text-slate-900">
                Mutasi Terakhir
              </h2>
            </div>
            <button
              className="text-xs font-bold text-brand hover:underline"
              onClick={onOpenBukuBesar}
              type="button"
            >
              Lihat Semua
            </button>
          </div>

          {latestActiveEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Belum ada setoran atau penukaran poin.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cari nama atau NIK warga di atas untuk mulai mencatat transaksi.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {latestActiveEntries.map((entry) => (
                <li
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  key={entry.id}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {entry.fullName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {entry.entryType === "DEPOSIT"
                        ? `Setoran ${formatLiters(entry.liters ?? 0)}`
                        : `Tukar ${entry.rewardQty ?? 1}x ${entry.rewardItemName ?? "Barang"}`}{" "}
                      · {formatDateTimeIndonesia(entry.createdAt, timezone)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-extrabold tabular-nums ${
                      entry.points > 0 ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {entry.points > 0 ? "+" : ""}
                    {entry.points.toLocaleString("id-ID")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
