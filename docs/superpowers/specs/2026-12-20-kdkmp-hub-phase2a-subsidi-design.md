# Desain Fase 2A — Data Warga, Distribusi Subsidi & Halaman Publik `/desa/[slug]`

**Tanggal:** 2026-12-20  
**Project:** `kdkmp-hub` (Multi-KDKMP SaaS)  
**Branch:** `feat/phase2a`  
**Status:** Disetujui untuk implementasi

---

## 1. Tujuan & Ruang Lingkup

Fase 2A membangun fondasi wajib untuk seluruh fitur Fase 2 berikutnya (AI Vision OCR KTP/KK pada Fase 2B dan Bank Jelantah pada Fase 2C):

1. **Katalog Komoditas per KDKMP (`commodities`)** dengan auto-seed idempoten 4 komoditas default (*Gas LPG 3 Kg*, *Beras SPHP 5 Kg*, *Minyak Goreng 1 L*, *Pupuk Bersubsidi*). `ADMIN` dan `SUPERADMIN` dapat menambah atau mengubah harga default dan batas kuota RT/UMKM.
2. **Batch Stok Komoditas (`stock_batches`)** dengan maksimal 1 batch `OPEN` per komoditas di setiap KDKMP, mendukung mode kuota `per_kk` (berbagi 1 KK) maupun `per_ktp` (per NIK).
3. **Data Warga (`beneficiaries`)** terisolasi per `koperasi_id`, mendukung status **KK Terdaftar** (16 digit resmi) dan **KTP Saja** (placeholder `00000` + 11 digit terakhir NIK, jatah talangan maksimal 1x sebelum wajib melengkapi KK). Termasuk fitur tambah tunggal dan pendaftaran sekeluarga sekaligus (*Smart Family Auto-Merger*) yang otomatis meng-upgrade KTP Saja → KK Terdaftar tanpa menimpa KK resmi lain.
4. **Distribusi & Riwayat Subsidi (`subsidy_transactions`)** dengan penguncian baris atomik (`FOR UPDATE`) untuk mencegah *race condition* dan *double-dipping* anggota KK yang sama, serta **soft-void** (`voided_at`, `voided_by_email`, `void_reason`) yang memulihkan stok batch secara atomik untuk jejak audit LPJ.
5. **Antarmuka Workspace `/k/[slug]/subsidi`** dengan 4 sub-tab responsif: *Penyaluran*, *Data Warga*, *Batch & Komoditas*, dan *Riwayat & LPJ* (lengkap dengan grafik tren 7 hari mengikuti zona waktu KDKMP `WIB/WITA/WIT` dan ekspor CSV LPJ aman dari formula injection).
6. **Halaman Publik per Desa (`/desa/[slug]`)** menampilkan stok batch aktif real-time dan cek kuota mandiri berbasis 16 digit NIK dengan rate limit (`20/menit` per IP+slug), menampilkan nama lengkap, RT/RW, kategori, status KK, dan sisa kuota tiap batch aktif **tanpa** membocorkan No. KK, alamat lengkap, nama/NIK anggota keluarga lain, maupun riwayat transaksi.

---

## 2. Skema Database Multi-Tenant (4 Tabel Baru)

Semua tabel memakai:
- Primary key `uuid` dengan default `uuidv7()`
- `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
- Timestamp `timestamptz`
- Composite index dengan `koperasi_id` di posisi paling kiri

### 2.1 `commodities`
- `id`, `koperasi_id`, `code` (`UNIQUE(koperasi_id, code)`), `name`, `unit`, `default_price`, `rt_max_quota`, `umkm_max_quota`, `is_active`, `created_at`, `updated_at`.
- Checks: `code ~ '^[A-Z0-9_]{2,40}$'`, `default_price >= 0`, `rt_max_quota > 0`, `umkm_max_quota > 0`.

### 2.2 `stock_batches`
- `id`, `koperasi_id`, `commodity_id`, `batch_name`, `initial_stock`, `remaining_stock`, `price`, `status` (`OPEN` | `CLOSED`), `quota_mode` (`per_kk` | `per_ktp`), `opened_by_user_id`, `opened_by_email`, `closed_at`, `created_at`, `updated_at`.
- Checks: `initial_stock > 0`, `remaining_stock >= 0 AND remaining_stock <= initial_stock`, `price >= 0`.
- Partial unique index: `(koperasi_id, commodity_id) WHERE status = 'OPEN'`.

### 2.3 `beneficiaries`
- `id`, `koperasi_id`, `nik`, `no_kk`, `full_name`, `rt_rw`, `category` (`RUMAH_TANGGA` | `UMKM`), `weekly_quota`, `is_active`, `created_at`, `updated_at`.
- Checks: `nik ~ '^[0-9]{16}$'`, `no_kk ~ '^[0-9]{16}$'`, `weekly_quota > 0`.
- Unique index: `(koperasi_id, nik)`.

### 2.4 `subsidy_transactions`
- `id`, `koperasi_id`, `batch_id`, `beneficiary_id`, `quantity`, `unit_price`, `total_price`, `operator_user_id`, `operator_email`, `voided_at`, `voided_by_email`, `void_reason`, `created_at`.
- Checks: `quantity > 0`, `unit_price >= 0`, `total_price >= 0`.
- Partial indexes dengan predicate `WHERE voided_at IS NULL` untuk pembacaan cepat laporan dan pengecekan kuota.

---

## 3. Aturan Keamanan & Isolasi Multi-Tenant

- Seluruh route dan Server Action workspace wajib memanggil `requireKoperasiPageAccess` / `requireKoperasiActionAccess` dengan `requiredModule: "subsidi_warga"`.
- `koperasi_id` selalu diambil dari sesi server (`ctx.koperasi.id`), tidak pernah dari input client kecuali `SUPERADMIN` terverifikasi.
- Aksi manajemen komoditas dan batch (`createStockBatchAction`, `toggleBatchQuotaModeAction`, `closeStockBatchAction`, `upsertCommodityAction`) mensyaratkan `requiredRole: "ADMIN"` (diikuti `SUPERADMIN` secara otomatis).
- Seluruh Server Action penerima data sensitif (`nik`, `noKk`, pencarian warga, transaksi, void, batch, komoditas, cek kuota publik) menerima `formData: FormData`.
- Tidak ada log `nik`, `noKk`, atau PII ke console/server logs.
- Semua error yang dikembalikan ke client disanitasi dalam Bahasa Indonesia yang jelas.
- Route `/desa/[slug]` dibuka publik melalui `proxy.ts` (`publicRoutes: [..., "/desa"]`), tidak menggunakan `export const dynamic = "force-dynamic"`, dibungkus `<Suspense>` + `await connection()`.
