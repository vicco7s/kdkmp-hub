# Peningkatan Penyaluran LPG 3 Kg Subsidi & Pendamping MAP Pertamina Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasikan validasi anti-duplikat 1 KK, kuota bulanan lintas batch + wajib KK resmi + NIB UMKM, kolom alamat ringkas & perluasan AI Vision OCR ZDR, serta Pendamping MAP Pertamina (Mode 1 ketat untuk warga baru & Mode 2 cepat + antrean "Belum Input MAP" untuk warga lama) pada modul Subsidi & Warga `kdkmp-hub`.

**Architecture:** Additive Drizzle schema migration (`0005`) dengan backfill aman untuk `LPG_3KG`, kalkulasi kuota efektif `MIN(sisa_batch, sisa_bulan)` berbasis zona waktu KDKMP (`Asia/Jakarta`, `Asia/Makassar`, `Asia/Jayapura`) yang dijalankan seragam di pencarian kasir, `/desa/[slug]`, dan transaksi atomik `FOR UPDATE` (`db/subsidy-operations.ts`), perluasan ekstraksi `address` pada AI Vision ZDR, serta UI mobile-first 1-tap Copy Chips & antrean rekap MAP pada `features/subsidy/`.

**Tech Stack:** Next.js 16.5.3 (App Router, `cacheComponents: false`), React 19.3.1, TypeScript `strict: true`, Tailwind CSS v4 (semantic theme tokens `merah`), Drizzle ORM + Neon Lakebase Postgres 18 (`neon-http` + per-tx WebSocket `Pool`), `node:test`, `pnpm`, Cloudflare Workers (`@opennextjs/cloudflare`).

**Spec:** [2026-12-24-lpg-subsidi-map-companion-design.md](../specs/2026-12-24-lpg-subsidi-map-companion-design.md)

## Global Constraints

- Always use `pnpm` (never `npm` or `yarn`).
- TypeScript `strict: true` mandatory (no `any`, no unsafe casts bypassing validation).
- Keep `cacheComponents: false` in `next.config.ts` (Cloudflare Workers compatibility); wrap dynamic Server Components in `<Suspense>` and call `await connection()`.
- Every Server Action accepting `nik`, `noKk`, `address`, `nib`, or `base64Image` must accept `formData: FormData`, call `requireKoperasiActionAccess` with `requiredModule: "subsidi_warga"`, and scope every query explicitly by server-resolved `koperasi_id`.
- Zero PII or image logging via `console.log`/`console.error` (never log `nik`, `noKk`, `address`, `nib`, or images).
- OpenRouter ZDR policy unchanged: client-side grayscale `<canvas>`, `provider: { data_collection: "deny", zdr: true }`, never store KTP/KK/business photos in DB, storage, filesystem, or logs.
- **Never** add `UNIQUE(koperasi_id, no_kk)` on `beneficiaries` (breaks multi-member family quota sharing).
- **Never** expose `address`, `nib`, or `no_kk` on `/desa/[slug]` (`checkPublicQuotaAction` / `PublicQuotaFound`).
- Use centralized semantic theme tokens in `app/globals.css` (`bg-canvas`, `bg-surface`, `bg-field`, `text-ink`, `text-ink-muted`, `border-line`, `bg-brand`, `bg-brand-soft`, `bg-brand-accent`, `rounded-3xl`, `h-12 rounded-full` CTAs); UI copy and sanitized error messages in Bahasa Indonesia.
- Windows PowerShell 5.1 shell (`;` + `$LASTEXITCODE`, no `&&`/`||`).

## Review Focus

1. **Cross-midnight month boundary across WIB/WITA/WIT** — e.g. `2026-01-31T16:30:00Z` is already `2026-02-01 00:30` in WITA/WIT but still `2026-01-31 23:30` in WIB, plus Feb 29 leap year and Dec → Jan rollover; pinned in Task 2 (`buildMonthRangeBoundsIso`).
2. **Multi-batch monthly quota exhaustion vs per-batch quota** — Batch A allows 1/batch, Batch B allows 2/batch, monthly quota is 4, family already took 3 across earlier batches this month → effective remaining on Batch B must be `MIN(2, 1) = 1`, and voided transactions (`voided_at IS NOT NULL`) must NOT count; pinned in Task 2 (`resolveEffectiveQuota`) and Task 3 (`processSubsidyTransactionTx`).
3. **Server-side bypass attempt on Mode 1 (Warga Baru MAP)** — client calls `createSubsidyTransactionAction` without `mapConfirmed = "true"` or with `mapAction = "PENDING"` when `enableMapCompanion = true` and `beneficiary.isRegisteredMap = false` → server must reject atomically inside `processSubsidyTransactionTx` without deducting stock or mutating `isRegisteredMap`; pinned in Task 3 and Task 4.
4. **`updateBeneficiaryAction` editing own row with same `no_kk` vs moving to another family's `no_kk`** — editing an existing citizen without changing their `no_kk` must NOT trigger a false-positive duplicate-KK warning against themselves, while changing `no_kk` to another family's official 16-digit KK MUST return `DUPLICATE_KK_CONFIRM_REQUIRED`; pinned in Task 4.
5. **`parseRtRwParts` messy real-world Indonesian strings & length sanitization** — `"RT 003 / RW 002"`, `"003/002"`, `"RT 3 RW 2"`, `"RT.01/RW.05"`, `"03"`, `""`, plus `address` > 200 chars and `nib` > 40 chars; pinned in Task 2.

---

### Task 1: Schema Drizzle, Migrasi `0005`, Default Seed, & Kontrak Tipe Subsidi

**Files:**
- Modify: `db/schema.ts`
- Create: `drizzle/0005_*.sql` (generated via `pnpm db:generate`, dengan backfill `LPG_3KG` di dalam migrasi)
- Modify: `db/subsidy-operations.ts` (`DefaultCommoditySeed`, `DEFAULT_KOPERASI_COMMODITIES`, `ensureDefaultCommoditiesForKoperasi`)
- Modify: `features/subsidy/types.ts`
- Modify: `features/subsidy/vision-types.ts`

**Interfaces:**
- Consumes: skema eksisting `commodities`, `beneficiaries`, `subsidyTransactions` di `db/schema.ts`.
- Produces:
  - `MapSyncStatus = "NOT_REQUIRED" | "PENDING" | "SYNCED"` diekspor dari `db/schema.ts` dan di-re-export dari `features/subsidy/types.ts`.
  - Kolom baru `commodities`: `rtMonthlyQuota`, `umkmMonthlyQuota`, `requireOfficialKk`, `enableMapCompanion`.
  - Kolom baru `beneficiaries`: `address`, `nib`, `isRegisteredMap`.
  - Kolom baru `subsidyTransactions`: `mapSyncStatus`, `mapSyncedAt`, `mapSyncedByEmail` + partial index `subsidy_transactions_koperasi_map_pending_idx`.
  - Tipe baru `PendingMapTransactionItem` dan field additive pada `CommodityItem`, `ActiveBatchItem`, `AdminBeneficiarySearchItem`, `ManagedBeneficiaryItem`, `SubsidyTransactionItem`, `SubsidyWorkspaceInitialData`, `PublicCommodityQuota`, serta `IdentityDocumentScanResult` (`address: string`).

- [ ] **Step 1: Perbarui `db/schema.ts` sesuai Bagian 5 Spec**

Tambahkan:
- Pada `commodities`:
  - `rtMonthlyQuota: integer("rt_monthly_quota")` + check `rt_monthly_quota IS NULL OR rt_monthly_quota > 0`
  - `umkmMonthlyQuota: integer("umkm_monthly_quota")` + check `umkm_monthly_quota IS NULL OR umkm_monthly_quota > 0`
  - `requireOfficialKk: boolean("require_official_kk").notNull().default(false)`
  - `enableMapCompanion: boolean("enable_map_companion").notNull().default(false)`
- Pada `beneficiaries`:
  - `address: text("address").notNull().default("")`
  - `nib: text("nib").notNull().default("")`
  - `isRegisteredMap: boolean("is_registered_map").notNull().default(false)`
- Pada `subsidyTransactions`:
  - Tipe `export type MapSyncStatus = "NOT_REQUIRED" | "PENDING" | "SYNCED";`
  - `mapSyncStatus: text("map_sync_status").$type<MapSyncStatus>().notNull().default("NOT_REQUIRED")` + check `map_sync_status IN ('NOT_REQUIRED', 'PENDING', 'SYNCED')`
  - `mapSyncedAt: timestamp("map_synced_at", { withTimezone: true })`
  - `mapSyncedByEmail: text("map_synced_by_email")`
  - Partial index: `subsidy_transactions_koperasi_map_pending_idx` on `(koperasi_id, created_at DESC)` `WHERE map_sync_status = 'PENDING' AND voided_at IS NULL`.
- Jangan menambahkan `UNIQUE(koperasi_id, no_kk)` pada `beneficiaries`.

- [ ] **Step 2: Perbarui `DEFAULT_KOPERASI_COMMODITIES` & `ensureDefaultCommoditiesForKoperasi` di `db/subsidy-operations.ts`**

Tambahkan field `rtMonthlyQuota: number | null`, `umkmMonthlyQuota: number | null`, `requireOfficialKk: boolean`, `enableMapCompanion: boolean` ke `DefaultCommoditySeed`.
- `LPG_3KG`: `rtMonthlyQuota: 4`, `umkmMonthlyQuota: 16`, `requireOfficialKk: true`, `enableMapCompanion: true`.
- `BERAS_SPHP`, `MINYAK_GORENG`, `PUPUK_SUBSIDI`: `rtMonthlyQuota: null`, `umkmMonthlyQuota: null`, `requireOfficialKk: false`, `enableMapCompanion: false`.

- [ ] **Step 3: Perbarui `features/subsidy/types.ts` dan `features/subsidy/vision-types.ts`**

- `features/subsidy/types.ts`:
  - Re-export `MapSyncStatus`.
  - `CommodityItem` & `ActiveBatchItem`: tambah `rtMonthlyQuota: number | null`, `umkmMonthlyQuota: number | null`, `requireOfficialKk: boolean`, `enableMapCompanion: boolean`.
  - `AdminBeneficiarySearchItem`: tambah `address: string`, `nib: string`, `isRegisteredMap: boolean`, `maxMonthlyQuota: number | null`, `usedInMonth: number`, `remainingMonth: number | null`, `limitedBy: "batch" | "month" | "none"`, `enableMapCompanion: boolean`, `requireOfficialKk: boolean`, `requiresOfficialKkBlocked: boolean`.
  - `ManagedBeneficiaryItem`: tambah `address: string`, `nib: string`, `isRegisteredMap: boolean`.
  - `SubsidyTransactionItem`: tambah `mapSyncStatus: MapSyncStatus`, `mapSyncedAt: string | null`, `mapSyncedByEmail: string | null`.
  - Tambah `PendingMapTransactionItem`:
    ```ts
    export type PendingMapTransactionItem = {
      id: string;
      beneficiaryId: string;
      fullName: string;
      nik: string;
      commodityName: string;
      unit: string;
      quantity: number;
      createdAt: string;
    };
    ```
  - `SubsidyWorkspaceInitialData`: tambah `pendingMapTransactions: PendingMapTransactionItem[]`.
  - `PublicCommodityQuota`: tambah `maxMonthlyQuota: number | null`, `usedInMonth: number`, `remainingMonth: number | null`, `requiresOfficialKkBlocked: boolean`. **Pastikan `PublicQuotaFound` tetap bebas dari `address`, `nib`, dan `noKk`.**
- `features/subsidy/vision-types.ts`:
  - `IdentityDocumentScanResult`: tambah `address: string`.

- [ ] **Step 4: Generate & tambahkan backfill `LPG_3KG` ke migrasi Drizzle, lalu jalankan migrasi**

Run: `pnpm db:generate`
Tambahkan pernyataan berikut di akhir file `drizzle/0005_*.sql` yang dihasilkan:
```sql
UPDATE "commodities"
SET "rt_monthly_quota" = 4,
    "umkm_monthly_quota" = 16,
    "require_official_kk" = true,
    "enable_map_companion" = true
WHERE "code" = 'LPG_3KG';
```
Lalu jalankan:
Run: `pnpm db:migrate; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }`
Expected: migrasi selesai tanpa error dan `tsc --noEmit` exit `0`.

- [ ] **Step 5: Commit**

```powershell
git add db/schema.ts db/subsidy-operations.ts drizzle/ features/subsidy/types.ts features/subsidy/vision-types.ts
git commit -m "feat(subsidy): add schema migration 0005 and types for LPG monthly quota and MAP companion"
```

---

### Task 2: Pure Helpers & AI Vision OCR Extraction + Unit Tests (TDD)

**Files:**
- Modify: `features/subsidy/helpers.ts`
- Modify: `features/subsidy/helpers.test.ts`
- Modify: `features/subsidy/vision-helpers.ts`
- Modify: `features/subsidy/vision-helpers.test.ts`

**Interfaces:**
- Consumes: `BeneficiaryCategory`, `KoperasiTimezone` dari `features/subsidy/types.ts`.
- Produces:
  - `parseRtRwParts(rtRw: string | null | undefined): { rt: string; rw: string }`
  - `buildMonthRangeBoundsIso(tz: KoperasiTimezone, now?: Date): { monthStartIso: string; monthEndIso: string; monthLabel: string }`
  - `resolveMonthlyQuota(category: BeneficiaryCategory, commodity: { rtMonthlyQuota: number | null; umkmMonthlyQuota: number | null } | null): number | null`
  - `resolveEffectiveQuota(input: { maxBatchQuota: number; usedInBatch: number; maxMonthlyQuota: number | null; usedInMonth: number }): { remainingBatch: number; remainingMonth: number | null; effectiveRemaining: number; limitedBy: "batch" | "month" | "none" }`
  - `sanitizeBeneficiaryAddress(raw: string | null | undefined): string`
  - `sanitizeBeneficiaryNib(raw: string | null | undefined): string`
  - `IDENTITY_DOCUMENT_PROMPT` dan `classifyScannedIdentityDocument` (menambahkan `rawAddress?: unknown` → `address: string`).

- [ ] **Step 1: Tulis unit test yang gagal di `features/subsidy/helpers.test.ts` dan `features/subsidy/vision-helpers.test.ts`**

Kasus uji wajib (mencakup Review Focus #1, #2, dan #5):
- `parseRtRwParts`:
  - `"RT 003 / RW 002"` → `{ rt: "003", rw: "002" }`
  - `"003/002"` → `{ rt: "003", rw: "002" }`
  - `"RT 3 RW 2"` → `{ rt: "003", rw: "002" }`
  - `"RT.01/RW.05"` → `{ rt: "001", rw: "005" }`
  - `"03"` → `{ rt: "003", rw: "" }`
  - `""` / `null` → `{ rt: "", rw: "" }`
- `buildMonthRangeBoundsIso`:
  - `now = new Date("2026-01-31T16:30:00Z")`:
    - `Asia/Jakarta` (WIB, UTC+7 → masih `2026-01-31 23:30`): `monthStartIso = "2025-12-31T17:00:00.000Z"`, `monthEndIso = "2026-01-31T17:00:00.000Z"`.
    - `Asia/Makassar` (WITA, UTC+8 → sudah `2026-02-01 00:30`): `monthStartIso = "2026-01-31T16:00:00.000Z"`, `monthEndIso = "2026-02-28T16:00:00.000Z"`.
    - `Asia/Jayapura` (WIT, UTC+9 → sudah `2026-02-01 01:30`): `monthStartIso = "2026-01-31T15:00:00.000Z"`, `monthEndIso = "2026-02-28T15:00:00.000Z"`.
  - Kabisat `2028-02-15T05:00:00Z` (`Asia/Jakarta`): `monthEndIso = "2028-02-29T17:00:00.000Z"`.
  - Pergantian tahun `2026-12-20T05:00:00Z` (`Asia/Makassar`): `monthStartIso = "2026-11-30T16:00:00.000Z"`, `monthEndIso = "2026-12-31T16:00:00.000Z"`.
- `resolveEffectiveQuota`:
  - `maxBatchQuota: 2, usedInBatch: 0, maxMonthlyQuota: 4, usedInMonth: 3` → `{ remainingBatch: 2, remainingMonth: 1, effectiveRemaining: 1, limitedBy: "month" }`.
  - `maxBatchQuota: 1, usedInBatch: 0, maxMonthlyQuota: 4, usedInMonth: 1` → `{ remainingBatch: 1, remainingMonth: 3, effectiveRemaining: 1, limitedBy: "batch" }`.
  - `maxBatchQuota: 2, usedInBatch: 0, maxMonthlyQuota: null, usedInMonth: 10` → `{ remainingBatch: 2, remainingMonth: null, effectiveRemaining: 2, limitedBy: "batch" }`.
- `sanitizeBeneficiaryAddress` (spasi ganda di-collapse, dipotong 200 karakter) dan `sanitizeBeneficiaryNib` (trim, dipotong 40 karakter).
- `classifyScannedIdentityDocument`:
  - KTP mengembalikan `address` yang dibersihkan dan tetap mengosongkan `noKk: ""`.
  - KK mengembalikan `address` yang dibersihkan serta tetap mengurutkan `familyMembers` mulai dari Kepala Keluarga.

- [ ] **Step 2: Jalankan test untuk memverifikasi gagal**

Run: `pnpm test`
Expected: FAIL karena fungsi baru belum diekspor.

- [ ] **Step 3: Implementasikan helper di `features/subsidy/helpers.ts` dan perluas `features/subsidy/vision-helpers.ts`**

- Implementasikan `parseRtRwParts`, `buildMonthRangeBoundsIso`, `resolveMonthlyQuota`, `resolveEffectiveQuota`, `sanitizeBeneficiaryAddress`, dan `sanitizeBeneficiaryNib` di `features/subsidy/helpers.ts`.
- Di `features/subsidy/vision-helpers.ts`:
  - Tambahkan instruksi & field `"address": "JL. / DUSUN / BLOK (tanpa provinsi/kab/kec)"` pada `IDENTITY_DOCUMENT_PROMPT`.
  - Tambahkan `rawAddress?: unknown` (opsional agar pemanggil lama tidak langsung rusak) ke parameter `classifyScannedIdentityDocument` dan kembalikan `address: toCleanText(input.rawAddress, 200)`.

- [ ] **Step 4: Jalankan test untuk memverifikasi lulus**

Run: `pnpm test`
Expected: PASS semua test eksisting dan baru.

- [ ] **Step 5: Commit**

```powershell
git add features/subsidy/helpers.ts features/subsidy/helpers.test.ts features/subsidy/vision-helpers.ts features/subsidy/vision-helpers.test.ts
git commit -m "feat(subsidy): add RT/RW parser, timezone month bounds, effective quota, and OCR address helpers"
```

---

### Task 3: Transaksi Atomik Subsidi (`db/subsidy-operations.ts`) — Wajib KK Resmi, Kuota Bulanan Lintas Batch, & Kunci Mode 1 MAP

**Files:**
- Modify: `db/subsidy-operations.ts`
- Create/Modify: `features/subsidy/subsidy-guards.test.ts` (uji logika validasi murni dari aturan `requireOfficialKk`, Mode 1 lock, dan `mapSyncStatus` tanpa perlu DB live)

**Interfaces:**
- Consumes: `buildMonthRangeBoundsIso`, `resolveEffectiveQuota`, `resolveMonthlyQuota` dari `features/subsidy/helpers.ts`.
- Produces:
  - Helper murni `evaluateMapAndKkGate(input)` di `db/subsidy-operations.ts` (atau di `features/subsidy/helpers.ts` lalu di-import oleh `db/subsidy-operations.ts`) untuk memvalidasi `requireOfficialKk` dan penguncian Mode 1 MAP secara teruji.
  - `processSubsidyTransactionTx(tx, input)` dengan field baru opsional:
    - `koperasiTimezone?: KoperasiTimezone` (default `"Asia/Makassar"`)
    - `mapAction?: "SYNCED" | "PENDING"`
    - `mapConfirmed?: boolean`
  - Return sukses `processSubsidyTransactionTx` menambah `mapSyncStatus: MapSyncStatus` dan `beneficiaryMarkedMap: boolean`.

- [ ] **Step 1: Tulis unit test untuk `evaluateMapAndKkGate` (Review Focus #3)**

Kasus uji:
- `requireOfficialKk = true`, `hasValidKk = false` → ditolak dengan pesan *"Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu."*
- `enableMapCompanion = true`, `isRegisteredMap = false`, `mapConfirmed = false` → ditolak (termasuk saat `mapAction = "PENDING"`).
- `enableMapCompanion = true`, `isRegisteredMap = false`, `mapConfirmed = true` → `{ ok: true, mapSyncStatus: "SYNCED", shouldMarkRegisteredMap: true }`.
- `enableMapCompanion = true`, `isRegisteredMap = true`, `mapAction = "PENDING"` → `{ ok: true, mapSyncStatus: "PENDING", shouldMarkRegisteredMap: false }`.
- `enableMapCompanion = false` → `{ ok: true, mapSyncStatus: "NOT_REQUIRED", shouldMarkRegisteredMap: false }`.

- [ ] **Step 2: Jalankan test untuk memverifikasi gagal**

Run: `pnpm test`
Expected: FAIL karena `evaluateMapAndKkGate` belum ada.

- [ ] **Step 3: Implementasikan `evaluateMapAndKkGate` dan perbarui `processSubsidyTransactionTx` di `db/subsidy-operations.ts`**

Urutan eksekusi di dalam `processSubsidyTransactionTx` (pertahankan urutan lock `stock_batches` → `beneficiaries` `id ASC`):
1. Select `rtMonthlyQuota`, `umkmMonthlyQuota`, `requireOfficialKk`, `enableMapCompanion` dari `commodities`.
2. Select `isRegisteredMap` dari `beneficiaries`.
3. Jalankan `evaluateMapAndKkGate` sebelum mengubah stok. Jika gagal, return `{ ok: false, message }`.
4. Hitung `usedInBatch` seperti sebelumnya (mengecualikan `voided_at IS NOT NULL`).
5. Jika `maxMonthlyQuota !== null`, hitung `usedInMonth` dengan join `stock_batches` milik `commodityId` yang sama, `created_at >= monthStartIso AND created_at < monthEndIso` (berdasarkan `koperasiTimezone`), `voided_at IS NULL`, difilter ke `familyIds` (mode `per_kk`) atau `beneficiary.id` (mode `per_ktp`).
6. Terapkan `resolveEffectiveQuota`; tolak bila `input.quantity > effectiveRemaining` dengan pesan Indonesia yang menyebut sisa batch dan sisa bulan.
7. Insert `subsidyTransactions` dengan `mapSyncStatus`, `mapSyncedAt: mapSyncStatus === "SYNCED" ? sql\`now()\` : null`, dan `mapSyncedByEmail: mapSyncStatus === "SYNCED" ? normalizedEmail : null`.
8. Jika `shouldMarkRegisteredMap === true`, jalankan `UPDATE beneficiaries SET is_registered_map = true, updated_at = now() WHERE id = $1 AND koperasi_id = $2`.

- [ ] **Step 4: Verifikasi test & typecheck**

Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }`
Expected: PASS semua test dan `tsc --noEmit` exit `0`.

- [ ] **Step 5: Commit**

```powershell
git add db/subsidy-operations.ts features/subsidy/subsidy-guards.test.ts
git commit -m "feat(subsidy): enforce official KK, monthly cross-batch quota, and Mode 1 MAP lock atomically"
```

---

### Task 4: Server Actions & Queries (`actions.ts`, `queries.ts`, `vision-actions.ts`)

**Files:**
- Modify: `features/subsidy/actions.ts`
- Modify: `features/subsidy/queries.ts`
- Modify: `features/subsidy/vision-actions.ts`
- Modify: `features/subsidy/subsidy-guards.test.ts` (tambah test helper cek konflik `no_kk` untuk edit sendiri vs KK lain — Review Focus #4)

**Interfaces:**
- Consumes: helper dari Task 2 & `processSubsidyTransactionTx` dari Task 3.
- Produces:
  - `upsertBeneficiaryAction(formData: FormData)`: menerima `address`, `nib`, `isRegisteredMap`, `confirmJoinExistingKk`; dapat mengembalikan `{ ok: false; code: "DUPLICATE_KK_CONFIRM_REQUIRED"; existingMembers: string[]; message: string }`.
  - `updateBeneficiaryAction(formData: FormData)`: perilaku yang sama dengan mengecualikan baris dirinya sendiri (`ne(beneficiaries.id, existingId)`).
  - `addFamilyBulkAction(formData: FormData)`: menerima `address` opsional.
  - `upsertCommodityAction(formData: FormData)`: menerima `rtMonthlyQuota`, `umkmMonthlyQuota`, `requireOfficialKk`, `enableMapCompanion`.
  - `createSubsidyTransactionAction(formData: FormData)`: meneruskan `ctx.koperasi.timezone`, `mapAction`, `mapConfirmed` ke `processSubsidyTransactionTx`.
  - `setBeneficiaryMapStatusAction(formData: FormData)`: toggle `is_registered_map` dengan guard `subsidi_warga` & `koperasi_id`.
  - `markTransactionMapSyncedAction(formData: FormData)`: ubah `map_sync_status` dari `PENDING` → `SYNCED` (hanya untuk `voided_at IS NULL`) dengan guard `subsidi_warga` & `koperasi_id`.
  - `searchBeneficiariesForCashierAction` & `checkPublicQuotaAction`: seragam memakai kuota bulanan lintas batch + `requireOfficialKk` (tanpa membocorkan `address`, `nib`, atau `noKk` di `checkPublicQuotaAction`).
  - `loadSubsidyWorkspaceData`: mengembalikan field baru + `pendingMapTransactions`.
  - `scanIdentityDocumentAction` (`vision-actions.ts`): mengembalikan `address` dari OCR.

- [ ] **Step 1: Tulis helper & unit test cek duplikat KK (Review Focus #4)**

Tambahkan fungsi murni `hasOtherFamilyMembersForKk` (atau evaluasi query hasil) yang memastikan edit warga dengan `no_kk` miliknya sendiri tidak memicu peringatan palsu, sedangkan pindah ke `no_kk` resmi milik NIK lain mengembalikan daftar nama singkat anggota eksisting tanpa NIK penuh.

- [ ] **Step 2: Perbarui `features/subsidy/actions.ts`**

- Implementasikan `address`, `nib`, `isRegisteredMap`, dan `confirmJoinExistingKk` pada `upsertBeneficiaryAction`, `updateBeneficiaryAction`, dan `addFamilyBulkAction`.
- Implementasikan `rtMonthlyQuota`, `umkmMonthlyQuota`, `requireOfficialKk`, `enableMapCompanion` pada `upsertCommodityAction` (validasi integer positif atau kosong/`null`).
- Implementasikan `setBeneficiaryMapStatusAction` dan `markTransactionMapSyncedAction` (semua memakai `FormData`, `requireKoperasiActionAccess` dengan `requiredModule: "subsidi_warga"`, dan filter `koperasiId`).
- Teruskan `koperasiTimezone`, `mapAction`, `mapConfirmed` di `createSubsidyTransactionAction`.
- Perbarui `searchBeneficiariesForCashierAction` dan `checkPublicQuotaAction` untuk menghitung `usedInMonth` lintas batch milik `commodityId` yang sama dalam `koperasi.timezone` serta mengembalikan `requiresOfficialKkBlocked`. **Pastikan `checkPublicQuotaAction` tidak pernah mengembalikan `address`, `nib`, atau `noKk`.**

- [ ] **Step 3: Perbarui `features/subsidy/queries.ts` dan `features/subsidy/vision-actions.ts`**

- `queries.ts`: select kolom baru pada `commodities`, `activeBatches`, `managedBeneficiaries`, dan `subsidyTransactions`; tambahkan query `pendingMapTransactions` memanfaatkan partial index `map_sync_status = 'PENDING' AND voided_at IS NULL`.
- `vision-actions.ts`: teruskan `rawAddress: parsed.address` ke `classifyScannedIdentityDocument` dan sertakan `address` di hasil yang dikembalikan (tanpa `console.log` PII).

- [ ] **Step 4: Verifikasi test & typecheck**

Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }`
Expected: PASS semua test dan `tsc --noEmit` exit `0`.

- [ ] **Step 5: Commit**

```powershell
git add features/subsidy/actions.ts features/subsidy/queries.ts features/subsidy/vision-actions.ts features/subsidy/subsidy-guards.test.ts
git commit -m "feat(subsidy): wire monthly quota, duplicate KK confirmation, OCR address, and MAP sync actions"
```

---

### Task 5: UI Pengaturan Komoditas, Form Warga, Anti-Duplikat KK, & Quick Toggle MAP

**Files:**
- Modify: `features/subsidy/BatchKomoditasTab.tsx`
- Modify: `features/subsidy/BeneficiaryModal.tsx`
- Modify: `features/subsidy/DataWargaTab.tsx`

**Interfaces:**
- Consumes: `upsertCommodityAction`, `upsertBeneficiaryAction`, `updateBeneficiaryAction`, `setBeneficiaryMapStatusAction` dari Task 4; tipe dari Task 1.
- Produces: UI lengkap untuk mengatur kuota bulanan/wajib KK/MAP per komoditas, input `address` + `nib` (UMKM) + toggle `isRegisteredMap` + kartu konfirmasi duplikat KK, dan tombol cepat **"Tandai Sudah MAP"** di `DataWargaTab`.

- [ ] **Step 1: Perbarui `features/subsidy/BatchKomoditasTab.tsx`**

- Tambahkan input pada form/modal tambah & edit komoditas:
  - `Kuota Bulanan RT` (angka opsional, kosongkan jika hanya per batch)
  - `Kuota Bulanan UMKM` (angka opsional)
  - Toggle `Wajib KK Resmi 16 Digit`
  - Toggle `Aktifkan Pendamping MAP`
- Tampilkan badge ringkas di kartu komoditas bila kuota bulanan, wajib KK, atau Pendamping MAP aktif.

- [ ] **Step 2: Perbarui `features/subsidy/BeneficiaryModal.tsx`**

- Tambahkan field `Alamat (Jalan/Dusun/Blok)` (maks. 200 karakter, otomatis terisi dari hasil AI Vision OCR KTP maupun KK).
- Tambahkan field kondisional `NIB (Opsional, teks saja)` yang hanya muncul saat `category === "UMKM"`.
- Tambahkan toggle `Sudah terdaftar di MAP Pertamina` (`isRegisteredMap`).
- Saat Server Action mengembalikan `code === "DUPLICATE_KK_CONFIRM_REQUIRED"`, tampilkan kartu peringatan jelas berisi daftar `existingMembers` dengan dua tombol:
  - **"Gabungkan ke KK ini"** (kirim ulang `FormData` dengan `confirmJoinExistingKk = "true"`)
  - **"Batal / Perbaiki No. KK"** (fokus kembali ke input No. KK)

- [ ] **Step 3: Perbarui `features/subsidy/DataWargaTab.tsx`**

- Tampilkan badge status MAP (`Sudah MAP` / `Belum MAP`) dan ringkasan `address`/`nib` bila terisi.
- Tambahkan tombol cepat **"Tandai Sudah MAP"** (atau batal tandai) pada kartu warga yang memanggil `setBeneficiaryMapStatusAction`.

- [ ] **Step 4: Verifikasi typecheck & lint**

Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }`
Expected: exit `0` tanpa error.

- [ ] **Step 5: Commit**

```powershell
git add features/subsidy/BatchKomoditasTab.tsx features/subsidy/BeneficiaryModal.tsx features/subsidy/DataWargaTab.tsx
git commit -m "feat(subsidy-ui): add commodity MAP settings, address/NIB fields, duplicate KK confirm, and quick MAP toggle"
```

---

### Task 6: UI Tab Penyaluran (Mode 1 Copy Chips, Mode 2 Fast Flow, Antrean Belum Input MAP) & Riwayat LPJ

**Files:**
- Create: `features/subsidy/MapCompanionPanel.tsx`
- Modify: `features/subsidy/PenyaluranTab.tsx`
- Modify: `features/subsidy/SubsidiWorkspaceClient.tsx`
- Modify: `features/subsidy/RiwayatLpjTab.tsx`

**Interfaces:**
- Consumes: `parseRtRwParts` dari `features/subsidy/helpers.ts`; `createSubsidyTransactionAction`, `markTransactionMapSyncedAction` dari Task 4; `PendingMapTransactionItem` dan field baru `AdminBeneficiarySearchItem` dari Task 1.
- Produces: Panel Pendamping MAP mobile-first dengan 1-tap Copy Chips + fallback clipboard, antrean **"Belum Input MAP"** dengan badge counter, serta tampilan status MAP di **Riwayat & LPJ**.

- [ ] **Step 1: Buat `features/subsidy/MapCompanionPanel.tsx`**

- Gunakan semantic theme tokens dari `app/globals.css`, target sentuh `h-11`/`h-12`, dan fungsi copy clipboard dengan fallback `document.execCommand("copy")` bila `navigator.clipboard` diblokir di HP.
- Konstanta URL: `https://subsiditepatlpg.mypertamina.id/merchant-login`.
- **Mode 1 (`!isRegisteredMap`):**
  - Banner peringatan tegas: *"Warga belum terdaftar di MAP — wajib input & foto KTP di MAP sekarang saat warga masih di loket."*
  - Grid **1-tap Copy Chips** berurutan: `NIK`, `No. KK`, `Nama`, `Alamat` (dengan tanda kosong + pintas edit jika belum diisi), `RT`, `RW` (hasil `parseRtRwParts`), dan `NIB` (khusus `UMKM` bila terisi). Setiap chip menampilkan centang hijau setelah disalin.
  - Tombol pintas **`↗ Buka MAP Pertamina`** (`target="_blank" rel="noopener noreferrer"`).
  - Checkbox wajib: **"Saya sudah input & foto KTP warga ini di MAP"**.
- **Mode 2 (`isRegisteredMap`):**
  - Tombol besar 1-tap **`Salin NIK`** + **`↗ Buka MAP Pertamina`**.

- [ ] **Step 2: Perbarui `features/subsidy/PenyaluranTab.tsx` & `features/subsidy/SubsidiWorkspaceClient.tsx`**

- Tampilkan kuota batch & bulan secara jelas bila aktif: `Sisa Batch: X/Y • Sisa Bulan: A/B [unit]`.
- Tampilkan pesan blokir tegas bila `requiresOfficialKkBlocked === true` (komoditas wajib KK resmi untuk warga *KTP Saja*).
- Integrasikan `MapCompanionPanel` ketika `selectedBatch.enableMapCompanion === true`:
  - Mode 1: kunci tombol simpan hingga checkbox dicentang; kirim `mapConfirmed = "true"` dan `mapAction = "SYNCED"`.
  - Mode 2: tampilkan dua tombol simpan **`Simpan & Sudah Input MAP`** (`mapAction = "SYNCED"`) dan **`Simpan Dulu — Rekap Nanti`** (`mapAction = "PENDING"`).
- Tambahkan kartu/lipatan **"Belum Input MAP"** dengan badge jumlah `pendingMapTransactions.length` di `PenyaluranTab.tsx`, lengkap dengan tombol 1-tap `Salin NIK`, `↗ Buka MAP`, dan `✓ Selesai MAP` (`markTransactionMapSyncedAction`).
- Pastikan `SubsidiWorkspaceClient.tsx` meneruskan `pendingMapTransactions` dan melakukan refresh state setelah transaksi baru atau sync MAP selesai.

- [ ] **Step 3: Perbarui `features/subsidy/RiwayatLpjTab.tsx`**

- Tampilkan badge status MAP (`Selesai MAP` / `Belum MAP`) untuk transaksi yang `mapSyncStatus !== "NOT_REQUIRED"` dan tambahkan filter opsional **"Belum Input MAP"**.

- [ ] **Step 4: Verifikasi typecheck & lint**

Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }`
Expected: exit `0` tanpa error.

- [ ] **Step 5: Commit**

```powershell
git add features/subsidy/MapCompanionPanel.tsx features/subsidy/PenyaluranTab.tsx features/subsidy/SubsidiWorkspaceClient.tsx features/subsidy/RiwayatLpjTab.tsx
git commit -m "feat(subsidy-ui): add MAP companion copy chips, Mode 1 lock, Mode 2 queue, and history badge"
```

---

### Task 7: Verifikasi Menyeluruh & Audit Akhir

**Files:**
- Modify: tidak ada (kecuali perbaikan kecil bila ada kegagalan test/lint/build).

- [ ] **Step 1: Jalankan seluruh rangkaian verifikasi**

```powershell
pnpm db:migrate
if ($LASTEXITCODE -eq 0) { pnpm test }
if ($LASTEXITCODE -eq 0) { pnpm exec next typegen }
if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }
if ($LASTEXITCODE -eq 0) { pnpm lint }
if ($LASTEXITCODE -eq 0) { pnpm build }
```
Expected: semua perintah exit `0`.

- [ ] **Step 2: Audit cepat privasi & kebersihan git**

- Pastikan tidak ada `console.log`/`console.error` baru yang mencetak `nik`, `noKk`, `address`, `nib`, atau gambar di `features/subsidy/` maupun `db/`.
- Pastikan `PublicQuotaFound` dan `checkPublicQuotaAction` tidak mengembalikan `address`, `nib`, atau `noKk`.
- Pastikan tidak ada constraint `UNIQUE(koperasi_id, no_kk)` pada `db/schema.ts` maupun `drizzle/0005_*.sql`.
- Cek `git status` & `git log -n 7 --oneline` (jangan jalankan `git push`).

---

## Ringkasan Cakupan Spec vs Plan

- Bagian 4.1 (Anti-duplikat 1 KK, Opsi A) → Task 4 & Task 5.
- Bagian 4.2 (Kuota bulanan lintas batch, wajib KK resmi, NIB UMKM, Opsi 2A) → Task 1, Task 2, Task 3, Task 4, Task 5, & Task 6.
- Bagian 4.3 (Alamat ringkas, `parseRtRwParts`, AI Vision OCR ZDR, privasi `/desa/[slug]`, Opsi 3B) → Task 1, Task 2, Task 4, & Task 5.
- Bagian 4.4 (Pendamping MAP Mode 1, Mode 2, antrean Belum Input MAP, toggle warga eksisting, Opsi 4A) → Task 1, Task 3, Task 4, Task 5, & Task 6.
- Bagian 5 (Skema DB, migrasi `0005`, backfill `LPG_3KG`, partial index) → Task 1.
- Bagian 6 & 7 (Keamanan, Cloudflare Workers, verifikasi) → Global Constraints, Review Focus, & Task 7.
