"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Edit3,
  LoaderCircle,
  Lock,
  Minus,
  Plus,
  X,
} from "lucide-react";
import {
  adjustJelantahRewardStockAction,
  updateJelantahSettingsAction,
  upsertJelantahRewardAction,
} from "./actions";
import { formatPoints } from "./helpers";
import type { JelantahRewardItem, JelantahSettingsData } from "./types";

type KatalogTarifTabProps = {
  slug: string;
  canManage: boolean;
  settings: JelantahSettingsData;
  rewards: JelantahRewardItem[];
  onChanged: (message: string) => void;
};

export function KatalogTarifTab({
  slug,
  canManage,
  settings,
  rewards,
  onChanged,
}: KatalogTarifTabProps) {
  const [pointsPerLiter, setPointsPerLiter] = useState(
    String(settings.pointsPerLiter),
  );
  const [minRedeemPoints, setMinRedeemPoints] = useState(
    String(settings.minRedeemPoints),
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<JelantahRewardItem | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemUnit, setItemUnit] = useState("");
  const [itemCost, setItemCost] = useState("10000");
  const [itemStock, setItemStock] = useState("0");
  const [itemActive, setItemActive] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function openNewModal() {
    setEditing(null);
    setItemName("");
    setItemUnit("");
    setItemCost("10000");
    setItemStock("0");
    setItemActive(true);
    setError("");
    setShowModal(true);
  }

  function openEditModal(item: JelantahRewardItem) {
    setEditing(item);
    setItemName(item.name);
    setItemUnit(item.unit);
    setItemCost(String(item.pointsCost));
    setItemStock(String(item.stock));
    setItemActive(item.isActive);
    setError("");
    setShowModal(true);
  }

  async function handleSaveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingSettings(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("pointsPerLiter", pointsPerLiter);
      fd.set("minRedeemPoints", minRedeemPoints);
      const res = await updateJelantahSettingsAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onChanged(res.message);
    } catch {
      setError("Gagal menyimpan pengaturan tarif.");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveReward(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusyId("save-reward");
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      if (editing) fd.set("id", editing.id);
      fd.set("name", itemName.trim());
      fd.set("unit", itemUnit.trim());
      fd.set("pointsCost", itemCost);
      fd.set("stock", itemStock);
      fd.set("isActive", itemActive ? "true" : "false");
      const res = await upsertJelantahRewardAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setShowModal(false);
      onChanged(res.message);
    } catch {
      setError("Gagal menyimpan barang hadiah.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdjustStock(item: JelantahRewardItem, delta: number) {
    setBusyId(`stock-${item.id}`);
    setError("");
    try {
      const fd = new FormData();
      fd.set("requestedSlug", slug);
      fd.set("itemId", item.id);
      fd.set("delta", String(delta));
      const res = await adjustJelantahRewardStockAction(fd);
      if (!res.success) {
        setError(res.message);
        return;
      }
      onChanged(res.message);
    } catch {
      setError("Gagal mengubah stok barang.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {!canManage ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
          <span>
            Mode lihat saja. Perubahan tarif poin dan katalog hadiah hanya dapat
            dilakukan oleh Admin KDKMP atau Superadmin.
          </span>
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold text-slate-900">
          Pengaturan Tarif Poin
        </h2>
        <form
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={handleSaveSettings}
        >
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-slate-700"
              htmlFor="jl-rate"
            >
              Poin per 1 Liter
            </label>
            <input
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-bold text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
              disabled={!canManage}
              id="jl-rate"
              min={1}
              onChange={(e) => setPointsPerLiter(e.target.value)}
              required
              type="number"
              value={pointsPerLiter}
            />
          </div>
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-slate-700"
              htmlFor="jl-min-redeem"
            >
              Minimal Poin Penukaran
            </label>
            <input
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-sm font-bold text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
              disabled={!canManage}
              id="jl-min-redeem"
              min={0}
              onChange={(e) => setMinRedeemPoints(e.target.value)}
              required
              type="number"
              value={minRedeemPoints}
            />
          </div>
          {canManage ? (
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
              disabled={savingSettings}
              type="submit"
            >
              {savingSettings ? (
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              )}
              <span>Simpan Tarif</span>
            </button>
          ) : null}
        </form>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Katalog Barang Penukaran
            </h2>
            <p className="text-xs text-slate-600">
              Warga dapat menukar poin yang terkumpul dengan barang berikut.
            </p>
          </div>
          {canManage ? (
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
              onClick={openNewModal}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Tambah Barang</span>
            </button>
          ) : null}
        </div>

        {rewards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
            Belum ada barang di katalog hadiah.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4">Barang</th>
                  <th className="py-3 pr-4">Harga Poin</th>
                  <th className="py-3 pr-4">Stok</th>
                  <th className="py-3 pr-4">Status</th>
                  {canManage ? <th className="py-3 text-right">Aksi</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rewards.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500">{item.unit}</p>
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {formatPoints(item.pointsCost)}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="inline-flex items-center gap-1.5">
                        {canManage ? (
                          <button
                            aria-label={`Kurangi stok ${item.name}`}
                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                            disabled={
                              item.stock <= 0 || busyId === `stock-${item.id}`
                            }
                            onClick={() => handleAdjustStock(item, -1)}
                            type="button"
                          >
                            <Minus aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <span className="min-w-[2rem] text-center font-bold tabular-nums">
                          {item.stock}
                        </span>
                        {canManage ? (
                          <button
                            aria-label={`Tambah stok ${item.name}`}
                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                            disabled={busyId === `stock-${item.id}`}
                            onClick={() => handleAdjustStock(item, 1)}
                            type="button"
                          >
                            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          item.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {item.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    {canManage ? (
                      <td className="py-3 text-right">
                        <button
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          onClick={() => openEditModal(item)}
                          type="button"
                        >
                          <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Ubah</span>
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showModal && canManage ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editing ? "Ubah Barang Hadiah" : "Tambah Barang Hadiah"}
              </h3>
              <button
                aria-label="Tutup modal barang"
                className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setShowModal(false)}
                type="button"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <form className="space-y-4 p-5" onSubmit={handleSaveReward}>
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="rw-name"
                >
                  Nama Barang
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="rw-name"
                  maxLength={80}
                  onChange={(e) => setItemName(e.target.value)}
                  required
                  type="text"
                  value={itemName}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="rw-unit"
                  >
                    Satuan
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="rw-unit"
                    maxLength={30}
                    onChange={(e) => setItemUnit(e.target.value)}
                    placeholder="Kg / Botol / Pack"
                    required
                    type="text"
                    value={itemUnit}
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-slate-700"
                    htmlFor="rw-cost"
                  >
                    Harga Poin
                  </label>
                  <input
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    id="rw-cost"
                    min={1}
                    onChange={(e) => setItemCost(e.target.value)}
                    required
                    type="number"
                    value={itemCost}
                  />
                </div>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-bold text-slate-700"
                  htmlFor="rw-stock"
                >
                  Stok
                </label>
                <input
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  id="rw-stock"
                  min={0}
                  onChange={(e) => setItemStock(e.target.value)}
                  required
                  type="number"
                  value={itemStock}
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <span className="text-sm font-bold text-slate-900">
                  Barang Aktif
                </span>
                <input
                  checked={itemActive}
                  className="size-5 rounded border-slate-300 text-brand focus:ring-brand"
                  onChange={(e) => setItemActive(e.target.checked)}
                  type="checkbox"
                />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  onClick={() => setShowModal(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                  disabled={busyId === "save-reward"}
                  type="submit"
                >
                  {busyId === "save-reward" ? (
                    <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Simpan Barang</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
