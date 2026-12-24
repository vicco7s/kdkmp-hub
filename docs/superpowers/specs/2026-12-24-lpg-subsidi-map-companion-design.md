# Desain Peningkatan Penyaluran LPG 3 Kg Subsidi & Pendamping MAP Pertamina

**Tanggal:** 2026-12-24  
**Project:** `kdkmp-hub` (Multi-KDKMP SaaS)  
**Status:** Menunggu persetujuan akhir pemilik proyek  
**Referensi terkait:**
- [2026-12-20-kdkmp-hub-phase2a-subsidi-design.md](./2026-12-20-kdkmp-hub-phase2a-subsidi-design.md)
- [2026-12-20-kdkmp-hub-phase2b-ai-scan-design.md](./2026-12-20-kdkmp-hub-phase2b-ai-scan-design.md)

---

## 1. Latar Belakang & Masalah Lapangan

Saat penyaluran LPG 3 kg bersubsidi di lapangan, petugas KDKMP tetap wajib menginput data ke **Merchant Apps Pertamina (MAP)** (`https://subsiditepatlpg.mypertamina.id/merchant-login`) yang tidak menyediakan API terbuka. Empat masalah utama di lapangan:

1. Pendaftaran **warga baru** di MAP lambat dan memicu antrean karena harus mengetik manual NIK, No. KK, nama lengkap, alamat KTP, RT/RW, serta mengambil foto KTP fisik di tempat.
2. Rawan penyalahgunaan **"orang iseng" dalam 1 KK** yang datang bergantian menggunakan KTP anggota keluarga berbeda (atau mengaku tidak membawa KK) untuk mengakali kuota.
3. Kuota **Rumah Tangga** dibatasi **4 tabung per KK per bulan kalender** lintas batch, sedangkan **Usaha Mikro (UMKM)** memiliki batas kuota lebih besar dan NIB opsional.
4. Untuk **warga lama** yang sudah terdaftar di MAP, transaksi cukup memakai NIK tanpa foto KTP ulang — namun saat antrean ramai atau sinyal lemot tetap dibutuhkan alur rekap yang cepat dan tidak membingungkan.

---

## 2. Tujuan, Non-Target, dan Anti-Goal

### Tujuan
- Mempercepat pendaftaran warga baru ke MAP dari HP Android lewat Panel Salin Cepat (*1-tap Copy Chips*).
- Menutup celah beda KTP dalam 1 KK dan celah "KTP Saja tanpa KK" khusus komoditas yang mewajibkan KK resmi (`LPG_3KG`).
- Menegakkan batas kuota **bulanan kalender lintas batch** per KK di samping batas **per batch**.
- Memisahkan tegas alur **Mode 1 (Warga Baru MAP — wajib selesai saat itu juga)** vs **Mode 2 (Warga Lama MAP — boleh rekap nanti)**.
- Tetap mematuhi **UU PDP & Zero Data Retention (ZDR)** serta ringan di Cloudflare Workers (OpenNext) + Neon Free.

### Non-Target
- Tidak melakukan scraping, automasi browser, atau integrasi API tidak resmi ke MAP Pertamina.
- Tidak menyimpan foto KTP, foto KK, maupun foto tempat usaha UMKM di database, storage, filesystem, atau log server.
- Tidak menambah kolom wilayah dropdown (`provinsi`, `kabupaten`, `kecamatan`, `desa`) per warga.
- Tidak mengubah atau merusak modul eksisting: ledger kredit AI Scan, ekspor Excel/LPJ, impor warga Excel, Bank Jelantah, STB, maupun portal publik `/desa/[slug]`.

### Anti-Goal
- **Jangan** menambahkan constraint `UNIQUE(koperasi_id, no_kk)` pada `beneficiaries` karena akan merusak fitur *Daftar Sekeluarga* (beberapa anggota sah berbagi 1 `no_kk` dan 1 kuota).
- **Jangan** menampilkan `address`, `nib`, atau `no_kk` ke endpoint/halaman publik `/desa/[slug]`.
- **Jangan** melonggarkan Mode 1 (Warga Baru) agar bisa ditunda tanpa centang konfirmasi input & foto KTP di MAP.

---

## 3. Ringkasan 4 Keputusan Desain (Hasil Brainstorming)

| # | Keputusan | Pilihan Terkunci | Ringkasan |
|---|---|---|---|
| 1 | Aturan anti-duplikat 1 KK | **Opsi A** | Tetap boleh multi-NIK dalam 1 KK (berbagi 1 kuota via `FOR UPDATE`), ditambah peringatan konfirmasi tegas saat input tunggal menemukan `no_kk` yang sudah dipakai NIK lain. |
| 2 | Kuota bulanan, UMKM, & celah KTP Saja | **Opsi 2A** | Batas bulanan lintas batch (`LPG_3KG`: RT `4`, UMKM `16`), rumus `MIN(sisa_batch, sisa_bulan)`, wajib KK resmi (`require_official_kk = true` untuk `LPG_3KG`, tanpa talangan 1x), plus kolom teks opsional `nib` untuk UMKM. |
| 3 | Alamat & perluasan AI Vision OCR | **Opsi 3B** | Tambah 1 kolom opsional `address` di `beneficiaries`, pertahankan `rt_rw`, pecah `RT`/`RW` otomatis untuk Copy Chips, dan perluas OCR KTP/KK untuk mengekstrak `address` (tetap ZDR & 1 kredit multi-anggota KK). |
| 4 | Alur Pendamping MAP Mode 1 vs Mode 2 | **Opsi 4A** | Mode 1 (Warga Baru): tombol simpan **dikunci** sampai centang *"Sudah input & foto KTP di MAP"*. Mode 2 (Warga Lama): boleh simpan langsung atau masuk antrean **"Belum Input MAP"** untuk rekap nanti. |

---

## 4. Rincian Desain Teknis

### 4.1 Validasi Anti-Duplikat 1 KK (Opsi A)
- Pada `upsertBeneficiaryAction` dan `updateBeneficiaryAction`, ketika `no_kk` yang masuk adalah 16 digit resmi (`isValidNoKk(noKk)`):
  - Cek baris `beneficiaries` lain di `koperasi_id` yang sama dengan `no_kk` sama dan `nik <> incomingNik`.
  - Jika ditemukan dan request **belum** menyertakan `confirmJoinExistingKk = "true"`:
    - Jangan menyimpan dulu.
    - Kembalikan respons peringatan terstruktur berisi daftar nama singkat anggota yang sudah terdaftar pada KK tersebut (tanpa membocorkan NIK penuh bila tidak diperlukan).
    - UI (`BeneficiaryModal`) menampilkan kartu peringatan dengan dua pilihan jelas: **"Gabungkan ke KK ini"** (mengirim ulang form dengan `confirmJoinExistingKk = "true"`, sehingga tetap memotong 1 kuota KK gabungan) atau **"Batal / Perbaiki No. KK"**.
- Pada *Daftar Sekeluarga* (`addFamilyBulkAction`), perilaku *Smart Family Auto-Merger* yang sudah ada dipertahankan: anggota baru ditambahkan ke `no_kk` sama, status *KTP Saja* di-upgrade ke KK resmi, dan NIK yang sudah tercatat di KK resmi lain tetap dilewati (`skippedOtherKk`).
- **Admin KDKMP / Superadmin** tetap dapat mengedit atau memecah KK (mis. anggota menikah dan pindah ke No. KK baru) lewat modal edit warga (`DataWargaTab` → `BeneficiaryModal`).

### 4.2 Kuota Bulanan Lintas Batch, Wajib KK Resmi, & NIB UMKM (Opsi 2A)
- **Pengaturan per komoditas (`commodities`):**
  - `rt_monthly_quota`: `integer` nullable (`CHECK > 0`). Default `LPG_3KG`: **`4`**. Komoditas lain: `NULL` (hanya pakai batas per batch).
  - `umkm_monthly_quota`: `integer` nullable (`CHECK > 0`). Default `LPG_3KG`: **`16`**. Komoditas lain: `NULL`.
  - `require_official_kk`: `boolean NOT NULL DEFAULT false`. Default `LPG_3KG`: **`true`**.
  - `enable_map_companion`: `boolean NOT NULL DEFAULT false`. Default `LPG_3KG`: **`true`**.
  - Keempat pengaturan dapat diubah Admin KDKMP / Superadmin melalui modal edit komoditas di tab **Batch & Komoditas** (`BatchKomoditasTab`).
- **Kalkulasi kuota efektif (berjalan seragam di pencarian kasir, `/desa/[slug]`, dan transaksi atomik `processSubsidyTransactionTx`):**
  - Batas bulan kalender dihitung berdasarkan **zona waktu KDKMP** (`Asia/Jakarta`, `Asia/Makassar`, atau `Asia/Jayapura`), dari tanggal `1` pukul `00:00:00.000` sampai akhir bulan kalender berjalan (mengecualikan transaksi `voided_at IS NOT NULL`).
  - Jika komoditas memiliki `require_official_kk = true` dan warga berstatus *KTP Saja* (`00000*` / belum KK 16 digit):
    - **Tolak penyaluran** (tidak ada jatah talangan 1x) dengan pesan Bahasa Indonesia jelas: *"Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu."*
  - Jika batas bulanan (`rt_monthly_quota` / `umkm_monthly_quota`) terisi:
    - Hitung `usedInBatch` (pada `batch_id` aktif) dan `usedInMonth` (seluruh batch milik **komoditas yang sama** di bulan kalender KDKMP berjalan — menjumlahkan seluruh `beneficiary_id` dalam 1 `no_kk` bila mode `per_kk`, atau per `beneficiary_id` bila mode `per_ktp`).
    - Sisa kuota efektif:
      ```text
      remainingBatch  = max(0, maxBatchQuota - usedInBatch)
      remainingMonth  = max(0, maxMonthlyQuota - usedInMonth)
      effectiveRemain = min(remainingBatch, remainingMonth)
      ```
    - Di UI kasir (`PenyaluranTab`), tampilkan ringkasan keduanya bila batas bulanan aktif, misalnya: `Sisa Batch: 1/1 • Sisa Bulan: 3/4 Tabung`.
- **NIB UMKM (`beneficiaries.nib`):**
  - Kolom teks opsional (`text NOT NULL DEFAULT ''`, dibersihkan & dibatasi maks. 40 karakter).
  - Ditampilkan hanya saat kategori `UMKM` dipilih pada form warga (`BeneficiaryModal`), disimpan sebagai teks saja tanpa upload foto usaha.

### 4.3 Alamat Ringkas & AI Vision OCR ZDR (Opsi 3B)
- **Data alamat (`beneficiaries.address`):**
  - Tambah kolom opsional `address` (`text NOT NULL DEFAULT ''`, maks. 200 karakter — jalan/dusun/blok).
  - Kolom `rt_rw` tetap dipertahankan agar tidak merusak skema impor/ekspor Excel & LPJ yang sudah ada.
  - Tambah helper murni `parseRtRwParts(rtRw: string): { rt: string; rw: string }` di `features/subsidy/helpers.ts` untuk memecah string seperti `"RT 003 / RW 002"`, `"003/002"`, atau `"RT 3 RW 2"` menjadi chip `RT` dan chip `RW` yang rapi di Panel Salin Cepat.
- **AI Vision OCR (`features/subsidy/vision-helpers.ts` & `vision-actions.ts`):**
  - Perluas `IDENTITY_DOCUMENT_PROMPT` dan `classifyScannedIdentityDocument` untuk mengekstrak `address` (maks. 200 karakter) pada scan **KTP** maupun **KK**.
  - Scan 1 lembar KK tetap mengekstrak seluruh anggota keluarga (`family_members`) dalam **1 kredit** (`-1` atomik + auto-refund jika gagal).
  - Kebijakan **ZDR ketat** tidak berubah: grayscale `<canvas>` di sisi client, `provider: { data_collection: "deny", zdr: true }`, tanpa menyimpan foto KTP/KK ke DB, storage, filesystem, atau log server.
- **Privasi publik `/desa/[slug]`:**
  - `address` dan `nib` **tidak** dikembalikan pada query/Server Action halaman publik `/desa/[slug]`.

### 4.4 Pendamping MAP Pertamina (Opsi 4A)
Aktif hanya untuk transaksi pada batch yang komoditasnya memiliki `enable_map_companion = true` (default: `LPG_3KG`). Untuk komoditas lain, `map_sync_status` otomatis tersimpan sebagai `'NOT_REQUIRED'` dan panel MAP tidak ditampilkan.

#### Mode 1 — Warga Baru (`is_registered_map = false`)
Ditampilkan di **Tab Penyaluran** saat warga dipilih:
- Banner peringatan tegas: *"Warga belum terdaftar di MAP — wajib input & foto KTP di MAP sekarang saat warga masih di loket."*
- **Panel Salin Cepat (1-tap Copy Chips)** berurutan sesuai form MAP:
  1. `NIK`
  2. `No. KK`
  3. `Nama`
  4. `Alamat` *(disembunyikan/ditandai kosong jika belum diisi, dengan pintas edit cepat)*
  5. `RT` *(hasil `parseRtRwParts`)*
  6. `RW` *(hasil `parseRtRwParts`)*
  7. `NIB` *(tampil khusus jika `category === "UMKM"` dan terisi)*
  - Setiap chip menampilkan indikator centang hijau setelah diketuk/disalin (state lokal sementara di layar kasir).
- Tombol pintas **`↗ Buka MAP Pertamina`** (`https://subsiditepatlpg.mypertamina.id/merchant-login`, `target="_blank" rel="noopener noreferrer"`).
- Checkbox wajib: **"Saya sudah input & foto KTP warga ini di MAP"**.
- **Penguncian ketat (Opsi 4A):**
  - Tombol simpan transaksi **disabled** selama checkbox belum dicentang.
  - Validasi **server-side** di `processSubsidyTransactionTx` / `createSubsidyTransactionAction`: jika `enable_map_companion === true` dan `beneficiary.is_registered_map === false`, tolak request bila `mapConfirmed !== "true"`.
- Saat transaksi berhasil disimpan:
  - `subsidy_transactions.map_sync_status = 'SYNCED'`
  - `subsidy_transactions.map_synced_at = now()`
  - `subsidy_transactions.map_synced_by_email = operatorEmail`
  - `beneficiaries.is_registered_map = true` (atomik di transaksi DB yang sama).
- **Warga eksisting yang sudah lama terdaftar di MAP:**
  - Karena default kolom baru `is_registered_map` adalah `false`, disediakan tombol cepat **"Tandai Sudah MAP"** di kartu warga (`DataWargaTab`) serta toggle di `BeneficiaryModal` (server action `setBeneficiaryMapStatusAction` ter-guard `subsidi_warga` & tenant-scoped) agar petugas dapat menandai warga lama tanpa harus mengulang alur pendaftaran baru.

#### Mode 2 — Warga Lama (`is_registered_map = true`)
Ditampilkan di **Tab Penyaluran** saat warga dipilih:
- Tombol besar 1-tap **`Salin NIK`** + **`↗ Buka MAP Pertamina`**.
- Dua tombol simpan transaksi:
  1. **`Simpan & Sudah Input MAP`** → `map_sync_status = 'SYNCED'` (mengisi `map_synced_at` & `map_synced_by_email`).
  2. **`Simpan Dulu — Rekap Nanti`** → `map_sync_status = 'PENDING'` (stok & kuota tetap langsung terpotong secara atomik, transaksi masuk ke antrean **Belum Input MAP**).

#### Antrean "Belum Input MAP"
- Ditampilkan sebagai kartu/lipatan dengan **badge jumlah** transaksi `PENDING` (yang belum di-void) di tab **Penyaluran** (dan filter status MAP opsional di **Riwayat & LPJ**).
- Setiap item menampilkan: Nama warga, jumlah & komoditas, waktu transaksi, tombol 1-tap **`Salin NIK`**, **`↗ Buka MAP`**, dan **`✓ Selesai MAP`** (`markTransactionMapSyncedAction` yang memvalidasi `koperasi_id`, `subsidi_warga`, dan `voided_at IS NULL`).
- Transaksi `PENDING` yang di-void (`soft-void`) otomatis keluar dari antrean **"Belum Input MAP"**.

---

## 5. Perubahan Skema Database & Migrasi Drizzle

Semua perubahan dilakukan lewat `db/schema.ts` + `pnpm db:generate` + `pnpm db:migrate` (tanpa SQL ad-hoc manual):

### 5.1 Tabel `commodities`
| Kolom baru | Tipe | Default | Constraint |
|---|---|---|---|
| `rt_monthly_quota` | `integer` nullable | `NULL` | `CHECK (rt_monthly_quota IS NULL OR rt_monthly_quota > 0)` |
| `umkm_monthly_quota` | `integer` nullable | `NULL` | `CHECK (umkm_monthly_quota IS NULL OR umkm_monthly_quota > 0)` |
| `require_official_kk` | `boolean` | `false` | `NOT NULL` |
| `enable_map_companion` | `boolean` | `false` | `NOT NULL` |

- **Backfill dalam migrasi SQL untuk baris eksisting `code = 'LPG_3KG'`:**
  `SET rt_monthly_quota = 4, umkm_monthly_quota = 16, require_official_kk = true, enable_map_companion = true`.
- **Seed default baru (`DEFAULT_KOPERASI_COMMODITIES` di `db/subsidy-operations.ts`):** menyesuaikan nilai default `LPG_3KG` yang sama.

### 5.2 Tabel `beneficiaries`
| Kolom baru | Tipe | Default | Constraint |
|---|---|---|---|
| `address` | `text` | `''` | `NOT NULL` |
| `nib` | `text` | `''` | `NOT NULL` |
| `is_registered_map` | `boolean` | `false` | `NOT NULL` |

### 5.3 Tabel `subsidy_transactions`
| Kolom baru | Tipe | Default | Constraint |
|---|---|---|---|
| `map_sync_status` | `text` | `'NOT_REQUIRED'` | `NOT NULL`, `CHECK (map_sync_status IN ('NOT_REQUIRED', 'PENDING', 'SYNCED'))` |
| `map_synced_at` | `timestamptz` nullable | `NULL` | — |
| `map_synced_by_email` | `text` nullable | `NULL` | — |

- **Partial index baru:**
  ```sql
  CREATE INDEX subsidy_transactions_koperasi_map_pending_idx
    ON subsidy_transactions (koperasi_id, created_at DESC)
    WHERE map_sync_status = 'PENDING' AND voided_at IS NULL;
  ```

---

## 6. Keamanan, UU PDP, & Kompatibilitas Cloudflare Workers

- Seluruh Server Action baru/diubah wajib memanggil `requireKoperasiActionAccess` dengan `requiredModule: "subsidi_warga"` dan memfilter eksplisit `koperasi_id` dari sesi server (`ctx.koperasi.id`).
- Seluruh Server Action penerima `nik`, `noKk`, `address`, `nib`, atau `base64Image` wajib menerima `formData: FormData`.
- **Dilarang keras** mencatat `nik`, `noKk`, `address`, `nib`, atau foto ke `console.log`/`console.error`.
- Pengecekan kuota bulanan lintas batch tetap dijalankan atomik di dalam `db.transaction` (WebSocket `Pool` per transaksi melalui `db/index.ts`) dengan row locking `FOR UPDATE` berurutan (`stock_batches` → `beneficiaries` diurutkan `id ASC`) untuk mencegah *race condition* & *deadlock*.
- Seluruh UI mobile-first (target sentuh tinggi `h-11`/`h-12`, copy chip mudah ditekan dengan satu tangan di HP Android, feedback *clipboard* fallback jika `navigator.clipboard` diblokir).
- Tetap kompatibel penuh dengan `cacheComponents: false` di Cloudflare Workers (`await connection()` + `<Suspense>`), serta menjaga ukuran bundle tetap ringan.

---

## 7. Rencana Pengujian & Kriteria Sukses

1. **Unit test (`pnpm test`):**
   - `parseRtRwParts`: berbagai format (`"RT 003 / RW 002"`, `"003/002"`, `"RT 3 RW 2"`, string kosong).
   - `buildMonthRangeBoundsIso`: batas tanggal `1` hingga akhir bulan lintas `Asia/Jakarta`, `Asia/Makassar`, dan `Asia/Jayapura` (termasuk pergantian bulan/tahun & Februari kabisat).
   - Perhitungan sisa efektif `MIN(remainingBatch, remainingMonth)` termasuk kasus batas bulanan lebih ketat daripada batas batch dan kasus `monthlyQuota = null`.
   - `classifyScannedIdentityDocument`: ekstraksi `address` pada KTP & KK, tetap mengosongkan `no_kk` untuk KTP, tetap memisahkan multi-anggota KK.
   - Validasi input `address` & `nib` (sanitasi spasi & batas panjang) serta pesan konflik `no_kk`.
2. **Validasi build & lint:** `pnpm exec next typegen`, `pnpm exec tsc --noEmit`, `pnpm lint`, dan `pnpm build` wajib exit `0`.
3. **Checklist uji lapangan (HP Android & desktop):**
   - Daftar warga tunggal dengan `no_kk` yang sudah dipakai anggota lain → muncul peringatan + opsi *Gabungkan ke KK ini* → kuota tetap terpotong bersama.
   - Warga *KTP Saja* mencoba ambil `LPG_3KG` → ditolak dengan pesan wajib melengkapi KK 16 digit.
   - Warga *Rumah Tangga* ambil LPG di batch berbeda dalam bulan yang sama → transaksi ke-5 dalam bulan tersebut ditolak oleh batas `4/bulan`.
   - Mode 1 (Warga Baru) → tombol simpan terkunci sebelum checkbox dicentang; setelah salin chip → buka MAP → centang → simpan, status warga berubah otomatis ke Warga Lama (`is_registered_map = true`).
   - Mode 2 (Warga Lama) → *Simpan Dulu — Rekap Nanti* masuk antrean **Belum Input MAP** dengan badge bertambah → klik `✓ Selesai MAP` menghapus dari antrean; void transaksi `PENDING` juga mengeluarkan dari antrean.
   - Scan KK & KTP lewat AI Vision → mengisi `address` & `rt_rw` dengan benar tanpa menyimpan foto; ekspor Excel/LPJ, Bank Jelantah, STB, dan `/desa/[slug]` tetap normal tanpa membocorkan `address`/`nib`/`no_kk`.
