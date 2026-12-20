# Desain Arsitektur Fase 1 & AGENTS.md: Platform Multi-KDKMP (`kdkmp-hub`)

Tanggal: 2026-12-20 · Skala: Proyek (Fondasi Multi-Tenant + Superadmin + Modul Dokumen STB) · Status: Menunggu persetujuan pemilik proyek

---

## 1. Tujuan & Alasan

**kdkmp-hub** adalah platform web Multi-KDKMP (banyak koperasi desa dalam satu aplikasi) yang dibangun di atas **Next.js 16 (App Router) + TypeScript strict + pnpm + Tailwind CSS v4 + Neon (Lakebase Postgres & Neon Auth)**.

Peluncuran dimulai dari **1–2 KDKMP desa sekitar** (kebutuhan paling mendesak: mencatat & mencetak Surat Terima Barang/STB resmi Agrinas Pangan Nusantara saat kiriman pupuk/barang datang), lalu dirancang sejak hari pertama agar siap berkembang ke **5+ hingga puluhan KDKMP** tanpa perombakan arsitektur.

Pembangunan dipecah menjadi dua fase agar cepat dipakai di lapangan dengan minim bug:
- **Fase 1 (dokumen ini):** Aturan kerja `AGENTS.md`, fondasi multi-tenant & autentikasi ketat, Dashboard Superadmin (kelola KDKMP, akun, saklar modul On/Off, saldo & ledger kredit AI Scan berbayar, serta mode pendampingan membuka workspace desa), manajemen pegawai oleh Admin desa, dan modul aktif pertama **Dokumen & Surat (STB Agrinas)**.
- **Fase 2 (disiapkan fondasinya saja di Fase 1):** Data Warga & Distribusi Subsidi, halaman publik per desa `/desa/[slug]`, Bank Jelantah, serta AI Vision OCR KTP/KK berbasis kredit dengan kebijakan *Zero Data Retention (ZDR)*.

---

## 2. Sasaran, Bukan Sasaran, dan Anti-Sasaran

### 2.1 Sasaran (Fase 1)
1. **`AGENTS.md` yang tegas dan operasional:** Mempertahankan blok bawaan Next.js (`nextjs-agent-rules`, `nextjs-agent-upgrade`) serta menetapkan aturan isolasi tenant, pengecekan modul & kuota AI di server, aturan Next.js 16 (`async params/searchParams/cookies()/headers()`, `cacheComponents: true` + `<Suspense>`, `proxy.ts`), `FormData` untuk Server Action sensitif, nol log data sensitif, kebijakan ZDR Vision AI untuk Fase 2, standar Neon pooled vs unpooled, dan penggunaan `pnpm`.
2. **Konfigurasi Lingkungan Neon:** Menyediakan `.env.example` (di-commit) dan `.env.local` (gitignored) terhubung ke project Neon **`KDKMP-HUB`** (`aws-ap-southeast-1`, Postgres 18), dengan placeholder kosong `AI_VISION_*` agar pemilik bebas mengisi provider/API key pilihan di Fase 2.
3. **Autentikasi & Kontrol Akses Multi-Tenant (`SUPERADMIN`, `ADMIN`, `PEGAWAI`):**
   - Memakai **Neon Auth (Managed Better Auth)** khusus untuk identitas & sesi (`neon_auth.user`).
   - Memegang seluruh data tenant (`koperasis`, `user_profiles`, `koperasi_memberships`, `koperasi_invites`, `ai_credit_ledger`, `stb_sequences`, `stb_documents`) di skema `public` agar tidak terbentur batas 10 organisasi & role kaku plugin `organization` Neon Auth.
   - Superadmin memegang kendali masuk penuh: akun yang mendaftar mandiri masuk ke layar **`/pending` (Menunggu Aktivasi)** tanpa melihat data desa mana pun, sampai disetujui Superadmin atau otomatis cocok dengan undangan/pre-assign email dari Superadmin / Admin desa.
4. **Dashboard Superadmin (`/superadmin`):**
   - Tambah & ubah profil KDKMP (`name`, `slug` dengan peringatan tautan lama 404 saat diubah, `address`, `logo_url` opsional, `timezone`, `is_active`). Profil KDKMP hanya dikelola oleh Superadmin.
   - Saklar On/Off modul per KDKMP: `dokumen` (default `true`), `subsidi_warga` (default `false`), `bank_jelantah` (default `false`), `ai_scan` (default `false`).
   - Pengaturan kuota kredit AI Scan berbayar per KDKMP: top-up & penyesuaian saldo atomik lengkap dengan riwayat ledger (`ai_credit_ledger`) berisi nominal, saldo akhir, catatan, dan operator.
   - Manajemen pengguna: menyetujui pengguna pending dan menghubungkannya ke KDKMP + role (`ADMIN`/`PEGAWAI`), membuat akun baru langsung (email + password awal + nama + KDKMP + role) melalui Neon Auth Admin Plugin, mengubah role/status membership, memindahkan pengguna antar-KDKMP secara atomik, serta reset password / ban akun via Admin Plugin.
   - **Mode Pendampingan (Opsi B):** Tombol **"Buka Workspace"** pada tiap KDKMP yang membuka `/k/[slug]/dokumen` dengan banner penanda tegas (*"Mode Superadmin — Sedang mengakses [Nama KDKMP]"* + tautan cepat kembali ke `/superadmin`, termasuk untuk KDKMP berstatus nonaktif guna kebutuhan inspeksi/cetak arsip).
5. **Manajemen Tim Desa (`/k/[slug]/tim`) & Profil/Keamanan Akun (`/k/[slug]/pengaturan`):**
   - `ADMIN` desa (dan `SUPERADMIN` dalam mode pendampingan) dapat melihat daftar pengurus & pegawai di desanya, menambahkan/pre-assign email + nama **`PEGAWAI`** baru (langsung aktif bila email sedang menunggu di `/pending`, atau otomatis aktif saat daftar/login pertama), membatalkan undangan pending, serta menonaktifkan **dan mengaktifkan kembali** `PEGAWAI` di desanya sendiri (hanya mengubah `koperasi_memberships.status`, tanpa menyentuh akun global Neon Auth).
   - Halaman `/k/[slug]/pengaturan` menampilkan profil KDKMP (baca-saja), status modul aktif, info saldo kredit AI Scan, serta form **Ganti Password opsional** (`auth.changePassword`) bagi semua pengguna yang sudah login tanpa memaksa ganti password saat login pertama.
6. **Modul Aktif Pertama — Dokumen & Surat (STB Agrinas) di `/k/[slug]/dokumen`:**
   - Mengadopsi penuh UX teruji dari `kopdessuba-app`: Riwayat Arsip STB tampil paling depan, tombol utama `+ Tambah STB` (`h-12`) membuka modal pop-up ringkas dengan lipatan opsional 1 tap (detail barang & alamat/penerima/penandatangan), pencarian cepat (nomor STB, No DO, No PO, pengirim, nama barang), filter tampilkan Void, `Edit` & `Void` (wajib alasan) khusus `ADMIN` (+ `SUPERADMIN` mode pendampingan).
   - Multi-tenant dinamis: default `Penerima Barang` otomatis terisi `koperasi.name`, zona waktu default mengikuti `koperasi.timezone` (default `Asia/Makassar`/WITA), dan nomor STB otomatis (`STB-YYYYMMDD-NNNN`) dihitung atomik terpisah per `koperasi_id`.
   - Halaman cetak 1 tab di `/k/[slug]/dokumen/stb/[id]/print` dengan tombol **Kembali** langsung ke `/k/[slug]/dokumen`, logo resmi Agrinas (`/assets/logo/agrinas.png`), pilihan kertas **A4 / F4 (Folio)**, mode **1/2 Lembar (2 Rangkap)** (`Lembar 1: Arsip [Nama KDKMP]` & `Lembar 2: Pengirim`, garis potong, peringatan overflow > 8 baris) dan **1 Lembar Penuh (Landscape)**, minimal baris kosong (6 untuk 1/2 lembar, 9 untuk 1 lembar penuh), serta watermark diagonal `DIBATALKAN / VOID` untuk dokumen yang dibatalkan.
7. **Tampilan UI/UX Seragam dengan `kopdessuba-app`:**
   - Latar `#F8FAFC`, kontras tinggi (`text-slate-900`), warna brand merah marun (`--brand: oklch(48.451% 0.19719 28.039)`), tombol utama `h-12`.
   - Navigasi responsif 3 tingkat: **Sidebar Kiri (`w-64`)** di Desktop (`lg+`), **Floating Pill Bottom Bar** 6 slot di Tablet (`sm`–`lg`), dan **Floating Pill Bottom Bar** 5 slot + pop-up `Lainnya` di HP (`< sm`).
   - Nama koperasi, logo (URL kustom atau fallback `/assets/logo/kdkmp.png`), dan daftar menu tampil dinamis mengikuti KDKMP yang aktif dan saklar `enabled_modules`.

### 2.2 Bukan Sasaran (Masuk Fase 2 atau Berikutnya)
- Tabel & UI modul Data Warga (`beneficiaries`), Distribusi Subsidi (`commodities`, `stock_batches`, `transactions`), dan Bank Jelantah.
- Halaman publik per desa `/desa/[slug]` (cek kuota mandiri & info stok).
- Endpoint OCR AI Vision KTP/KK, kamera scan, dan pemotongan saldo kredit otomatis (Fase 1 hanya menyiapkan saklar `ai_scan`, saldo + ledger kredit, dan placeholder env `AI_VISION_*`).
- Upload file logo ke Neon Object Storage (Fase 1 memakai field opsional `logo_url` dengan fallback `/assets/logo/kdkmp.png`).
- Generator file `.pdf` biner (`jspdf`/`pdf-lib`), tanda tangan digital di layar, ekspor CSV/Excel, serta konfigurasi SMTP kustom untuk email verifikasi.
- Satu akun `ADMIN`/`PEGAWAI` menjadi anggota aktif di lebih dari satu KDKMP sekaligus (di Fase 1, 1 pengguna biasa = maksimal 1 KDKMP aktif; akses lintas desa hanya milik `SUPERADMIN`).

### 2.3 Anti-Sasaran (Dianggap Gagal Walau "Berfungsi")
- Kebocoran data lintas desa: `ADMIN` atau `PEGAWAI` Desa A bisa melihat, membuat, mengubah, membatalkan, atau mencetak STB/tim Desa B melalui manipulasi URL `/k/[slug]`, parameter ID dokumen, atau panggilan Server Action langsung.
- Bypass saklar modul: route atau Server Action sebuah modul tetap berjalan walau `enabled_modules[modul] === false` di database.
- `ADMIN` desa diberi role `admin` global Neon Auth (yang akan memungkinkannya mengganggu user desa lain atau Superadmin).
- `PEGAWAI` berhasil mengubah/mem-void STB atau mengelola daftar tim lewat panggilan Server Action langsung.
- Hasil cetak STB ikut menampilkan sidebar, banner Mode Superadmin, floating bottom bar, atau mode 1/2 lembar 2 rangkap meluber ke halaman ke-2 untuk 1–8 baris barang normal.
- Kebocoran password, cookie, token, atau data sensitif di `console.log` maupun pesan error yang dikembalikan ke client.
- Penggunaan `export const dynamic = "force-dynamic"` (bentrok dengan `cacheComponents: true` di Next.js 16) atau akses sinkron `params`/`searchParams`/`cookies()`/`headers()`.

---

## 3. Batasan Teknis & Lingkungan

- **Framework & Toolchain:** Next.js `16.5.3` (App Router, `cacheComponents: true`, `partialPrefetching: true` di `next.config.ts`), React `19.3.1`, TypeScript `5` (`strict: true`), Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `pnpm@12.23.0`.
- **Database & Auth (Sudah Tersedia):** Project Neon **`KDKMP-HUB`** (`project_id: wispy-hill-86554262`, region `aws-ap-southeast-1`, PostgreSQL `18.7` dengan `uuidv7()` bawaan, default branch `production`). **Neon Auth (Managed Better Auth)** sudah aktif pada branch `production` (`email_password` aktif, `allow_sign_up: true`, `verify_email_on_sign_up: false`).
- **Standar Koneksi Neon:**
  - `DATABASE_URL` (pooled `-pooler`) dipakai runtime aplikasi Next.js.
  - `DATABASE_URL_UNPOOLED` (direct tanpa `-pooler`) dipakai khusus untuk migrasi Drizzle Kit & skrip bootstrap/admin CLI.
- **Aset Visual:** Logo `/assets/logo/agrinas.png` dan `/assets/logo/kdkmp.png` disalin dari `../kopdessuba-app/public/assets/logo/` ke `kdkmp-hub/public/assets/logo/`.
- **Struktur Direktori Root:** Mempertahankan struktur root `app/` yang sudah dibuat oleh `create-next-app` (`"@/*": ["./*"]` di `tsconfig.json`), dipadukan dengan folder modular `db/`, `lib/`, `components/`, dan `features/`.

---

## 4. Pendekatan Arsitektur yang Dipertimbangkan

| Pendekatan | Ringkasan | Trade-off |
|---|---|---|
| **1. Workspace Berbasis Slug (`/k/[slug]/...`) + Drizzle ORM *(DIPILIH)*** | Route internal per desa di `/k/[slug]/*` + `/superadmin/*`, modul terpisah per folder/route, Drizzle ORM + `drizzle-kit` migrasi SQL di Neon | Superadmin aman buka 2 desa di 2 tab berbeda tanpa state bentrok; URL rapi berdampingan dengan `/desa/[slug]` di Fase 2; memutus file monolith 4.000 baris seperti `AdminPanel.tsx`; skema & query 100% *type-safe* di TypeScript strict. Menambah dependensi ringan `drizzle-orm` + `drizzle-kit` + `pg`. |
| 2. Route Datar (`/dokumen`) + Cookie Switcher Superadmin + Drizzle ORM | Semua user pakai `/dokumen`; Superadmin pakai cookie `HttpOnly` untuk pindah konteks desa | URL lebih pendek, tetapi membuka 2 desa di 2 tab bersamaan saling menimpa konteks cookie — rawan salah input STB saat mendampingi beberapa desa. |
| 3. Workspace Berbasis Slug (`/k/[slug]/...`) + Raw SQL Tanpa ORM | Route sama seperti Pendekatan 1, tetapi memakai SQL mentah + skrip migrasi `.sql` manual | Tanpa abstraksi ORM, tetapi tipe TypeScript hasil query harus disinkronkan manual — lebih rawan typo & *schema drift* saat tabel Fase 2 bertambah. |

Pemilik proyek memilih **Pendekatan 1**.

---

## 5. Desain `AGENTS.md` & Standar Keamanan

File `AGENTS.md` di root workspace akan mempertahankan blok `nextjs-agent-rules` dan `nextjs-agent-upgrade` secara utuh, lalu menambahkan aturan proyek **kdkmp-hub**:

1. **Aturan Next.js 16:**
   - Wajib membaca dokumentasi relevan di `node_modules/next/dist/docs/` sebelum menulis `page.tsx`, `layout.tsx`, `proxy.ts`, atau Server Actions.
   - `params`, `searchParams`, `cookies()`, dan `headers()` wajib di-`await`.
   - Karena `cacheComponents: true` aktif, dilarang menulis `export const dynamic = "force-dynamic"`. Setiap komponen dinamis yang membaca sesi/DB wajib dibungkus `<Suspense>` (dan memanggil `await connection()` bila perlu memaksa render per-request).
   - Gunakan `proxy.ts` (bukan `middleware.ts`).
2. **Standar Toolchain & Kode:**
   - Wajib `pnpm` (dilarang `npm`/`yarn`). TypeScript `strict: true`, tanpa `any` atau komentar placeholder yang memotong logika.
   - Pisahkan kode per domain di `features/` (dilarang menggabungkan semua modul dalam satu file raksasa).
3. **Standar Neon Lakebase Postgres & Drizzle:**
   - Runtime memakai `DATABASE_URL` (pooled); migrasi (`drizzle.config.ts`) dan skrip CLI memakai `DATABASE_URL_UNPOOLED` (direct).
   - Semua perubahan skema dikelola lewat `db/schema.ts` + migrasi Drizzle (`pnpm db:generate`, `pnpm db:migrate`). Dilarang membuat FK lintas skema ke `neon_auth`.
4. **Isolasi Tenant & Otorisasi Server (WAJIB):**
   - Setiap Server Component dan Server Action terproteksi wajib memanggil helper guard terpusat (`lib/auth/guards.ts`) di baris pertama.
   - `koperasi_id` wajib diambil dari sesi/membership server, tidak pernah dari input client — kecuali untuk `SUPERADMIN` terverifikasi (`global_role = 'SUPERADMIN'`) pada konteks `/k/[slug]` atau manajemen Superadmin.
   - Setiap query `SELECT`/`INSERT`/`UPDATE` pada tabel tenant wajib menyertakan filter `koperasi_id`.
   - Pengecekan `enabled_modules` wajib dilakukan di server (baik di route maupun Server Action), bukan sekadar menyembunyikan menu di UI.
   - Pengecekan & pengurangan saldo kredit AI Scan wajib dilakukan secara atomik dalam transaksi DB di sisi server.
5. **Keamanan Data & Zero Data Retention (ZDR):**
   - Semua Server Action yang menerima data sensitif (`password`, `email`, `nik`, `no_kk`, `base64Image`, dll.) wajib memakai parameter `formData: FormData`.
   - Dilarang menulis `console.log` berisi password, token, cookie, NIK, Nomor KK, atau citra mentah. Error ke client wajib disanitasi dalam bahasa Indonesia.
   - Kebijakan ZDR untuk Fase 2 AI Scan: foto KTP/KK dikonversi Grayscale di `<canvas>` client, dikirim ke provider Vision AI dengan opsi ZDR / tanpa retensi data, dan **dilarang keras** disimpan ke database, Object Storage, maupun log server.

---

## 6. Arsitektur Sistem Fase 1

### 6.1 Struktur Direktori & Peta Route
```text
kdkmp-hub/
├── AGENTS.md
├── proxy.ts                              # Neon Auth route protection (Next.js 16)
├── drizzle.config.ts                     # Menggunakan DATABASE_URL_UNPOOLED
├── db/
│   ├── index.ts                          # Pool Postgres runtime (DATABASE_URL pooled)
│   ├── schema.ts                         # Definisi tabel Drizzle skema public
│   ├── migrations/                       # File migrasi SQL hasil drizzle-kit
│   └── scripts/
│       └── bootstrap-superadmin.ts       # CLI promosi Superadmin pertama (unpooled)
├── lib/
│   ├── auth/
│   │   ├── server.ts                     # createNeonAuth() server SDK
│   │   ├── client.ts                     # createAuthClient() browser SDK
│   │   ├── guards.ts                     # requireAuthenticatedUser, requireSuperadmin, requireKoperasiAccess
│   │   └── modules.ts                    # Definisi tipe & default enabled_modules
│   └── format.ts                         # Helper format tanggal/waktu/slug
├── components/
│   ├── WorkspaceShell.tsx                # Layout 3-tier (Desktop sidebar + Tablet/Mobile pill + Banner Superadmin)
│   ├── FloatingWorkspaceNav.tsx          # Adaptasi FloatingAdminNav (5-slot HP + Lainnya, 6-slot Tablet)
│   └── SuperadminShell.tsx               # Shell navigasi Dashboard Superadmin (gaya visual sama)
├── features/
│   ├── auth/                             # Komponen login/sign-up & aksi auth
│   ├── superadmin/                       # Actions & panel kelola KDKMP, modul, kredit AI, pengguna
│   ├── team/                             # Actions & panel kelola PEGAWAI oleh ADMIN desa
│   └── documents/
│       └── stb/                          # types, helpers, helpers.test.ts, actions, StbPanel, StbPrintDocument, StbPrintView
├── public/assets/logo/
│   ├── agrinas.png                       # Disalin dari kopdessuba-app
│   └── kdkmp.png                         # Disalin dari kopdessuba-app
└── app/
    ├── api/auth/[...path]/route.ts       # auth.handler() (GET, POST, PUT, PATCH, DELETE)
    ├── page.tsx                          # Portal masuk / auto-redirect sesuai role
    ├── auth/
    │   ├── sign-in/page.tsx              # Halaman login (email + password)
    │   └── sign-up/page.tsx              # Halaman daftar mandiri (email + password + nama)
    ├── pending/page.tsx                  # Layar "Menunggu Aktivasi" (user tanpa membership aktif)
    ├── suspended/page.tsx                # Layar "Koperasi / Akun Dinonaktifkan"
    ├── superadmin/
    │   ├── layout.tsx                    # Guard requireSuperadmin + SuperadminShell
    │   ├── page.tsx                      # Redirect atau ringkasan + daftar KDKMP & saklar modul
    │   ├── pengguna/page.tsx             # Persetujuan pending, buat akun langsung, kelola semua user
    │   └── kredit-ai/page.tsx            # Saldo kredit AI per KDKMP, form top-up/penyesuaian, riwayat ledger
    └── k/[slug]/
        ├── layout.tsx                    # Guard requireKoperasiAccess + WorkspaceShell (dinamis sesuai enabled_modules)
        ├── page.tsx                      # Redirect ke modul aktif pertama (default: /k/[slug]/dokumen)
        ├── dokumen/
        │   ├── page.tsx                  # Guard module 'dokumen' + StbPanel (Riwayat STB paling depan)
        │   └── stb/[id]/print/page.tsx   # Halaman cetak 1 tab bersih (tanpa WorkspaceShell!)
        ├── tim/page.tsx                  # Guard role ADMIN/SUPERADMIN + manajemen PEGAWAI desa
        ├── pengaturan/page.tsx           # Profil KDKMP, status modul aktif, info saldo kredit AI Scan
        ├── subsidi/page.tsx              # Guard module 'subsidi_warga' — placeholder Fase 2 jika saklar ON
        └── jelantah/page.tsx             # Guard module 'bank_jelantah' — placeholder Fase 2 jika saklar ON
```

> **Catatan penting untuk halaman cetak:** `app/k/[slug]/dokumen/stb/[id]/print/page.tsx` harus dirender **di luar** `WorkspaceShell` (agar sidebar, floating pill, dan banner Superadmin tidak pernah bocor ke layar cetak). Di App Router, ini dicapai dengan Route Group: `app/k/[slug]/(workspace)/layout.tsx` (membungkus `dokumen/page.tsx`, `tim/`, `pengaturan/`, dll.) dan `app/k/[slug]/(print)/dokumen/stb/[id]/print/page.tsx` (hanya melakukan guard server tanpa shell dashboard).

### 6.2 Skema Database Lakebase Postgres (`public` via Drizzle ORM)

Semua primary key menggunakan `uuid` dengan default `uuidv7()` bawaan PostgreSQL 18 (unik global + terurut waktu untuk mencegah fragmentasi indeks B-tree), semua timestamp memakai `timestamptz`, dan semua kolom string memakai `text`.

1. **`koperasis`**
   - `id uuid PRIMARY KEY DEFAULT uuidv7()`
   - `name text NOT NULL`
   - `slug text NOT NULL UNIQUE` (`CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 60)`)
   - `address text NOT NULL DEFAULT ''`
   - `logo_url text` (opsional; hanya menerima URL `https://` atau path relatif `/assets/...`)
   - `timezone text NOT NULL DEFAULT 'Asia/Makassar'` (`CHECK (timezone IN ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'))`)
   - `is_active boolean NOT NULL DEFAULT true`
   - `enabled_modules jsonb NOT NULL DEFAULT '{"dokumen": true, "subsidi_warga": false, "bank_jelantah": false, "ai_scan": false}'::jsonb`
   - `ai_scan_credits integer NOT NULL DEFAULT 0 CHECK (ai_scan_credits >= 0)`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`

2. **`user_profiles`** *(1:1 dengan `neon_auth.user.id`, tanpa FK lintas skema)*
   - `user_id uuid PRIMARY KEY`
   - `email text NOT NULL UNIQUE` *(disimpan huruf kecil hasil `trim().toLowerCase()`)*
   - `full_name text NOT NULL DEFAULT ''`
   - `global_role text NOT NULL DEFAULT 'USER' CHECK (global_role IN ('SUPERADMIN', 'USER'))`
   - `is_active boolean NOT NULL DEFAULT true`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`

3. **`koperasi_memberships`**
   - `id uuid PRIMARY KEY DEFAULT uuidv7()`
   - `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
   - `user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE`
   - `role text NOT NULL CHECK (role IN ('ADMIN', 'PEGAWAI'))`
   - `status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED'))`
   - `assigned_by_user_id uuid REFERENCES user_profiles(user_id) ON DELETE SET NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
   - Indeks & constraint:
     - `UNIQUE (koperasi_id, user_id)`
     - Partial unique index: `UNIQUE (user_id) WHERE status = 'ACTIVE'` *(menjamin 1 pengguna biasa = maksimal 1 KDKMP aktif sehingga penentuan `koperasi_id` dari sesi selalu deterministik)*
     - Composite index: `(koperasi_id, status, role)`

4. **`koperasi_invites`** *(pre-assign email sebelum registrasi / login pertama)*
   - `id uuid PRIMARY KEY DEFAULT uuidv7()`
   - `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
   - `email text NOT NULL` *(normalized lowercase)*
   - `full_name text NOT NULL DEFAULT ''`
   - `role text NOT NULL CHECK (role IN ('ADMIN', 'PEGAWAI'))`
   - `status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CLAIMED', 'REVOKED'))`
   - `invited_by_user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE RESTRICT`
   - `claimed_by_user_id uuid REFERENCES user_profiles(user_id) ON DELETE SET NULL`
   - `claimed_at timestamptz`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - Indeks & constraint:
     - Partial unique index: `UNIQUE (email) WHERE status = 'PENDING'`
     - Composite index: `(koperasi_id, status, created_at DESC)`

5. **`ai_credit_ledger`** *(catatan audit immutable untuk saldo kredit AI Scan)*
   - `id uuid PRIMARY KEY DEFAULT uuidv7()`
   - `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
   - `delta integer NOT NULL CHECK (delta <> 0)`
   - `balance_after integer NOT NULL CHECK (balance_after >= 0)`
   - `entry_type text NOT NULL CHECK (entry_type IN ('TOPUP', 'ADJUSTMENT', 'SCAN_USAGE', 'REFUND'))`
   - `note text NOT NULL`
   - `actor_user_id uuid REFERENCES user_profiles(user_id) ON DELETE SET NULL`
   - `actor_email text NOT NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - Composite index: `(koperasi_id, created_at DESC)`
   - **Invarian atomik:** Top-up/penyesuaian (Fase 1) dan pemotongan scan (Fase 2) selalu berjalan dalam 1 `db.transaction`: `UPDATE koperasis SET ai_scan_credits = ai_scan_credits + $delta, updated_at = now() WHERE id = $1 AND ai_scan_credits + $delta >= 0 RETURNING ai_scan_credits`, lalu langsung `INSERT` baris `ai_credit_ledger` dengan `balance_after`.

6. **`stb_sequences`** *(penghitung nomor STB atomik per KDKMP per hari)*
   - `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
   - `date_key text NOT NULL` *(format `YYYYMMDD` dari `received_date`)*
   - `last_seq integer NOT NULL DEFAULT 0 CHECK (last_seq >= 0)`
   - `PRIMARY KEY (koperasi_id, date_key)`
   - Di-increment dengan `INSERT ... ON CONFLICT (koperasi_id, date_key) DO UPDATE SET last_seq = stb_sequences.last_seq + 1 RETURNING last_seq` di dalam transaksi pembuatan STB, menghasilkan `STB-YYYYMMDD-NNNN`.

7. **`stb_documents`**
   - `id uuid PRIMARY KEY DEFAULT uuidv7()`
   - `koperasi_id uuid NOT NULL REFERENCES koperasis(id) ON DELETE RESTRICT`
   - `stb_number text NOT NULL`
   - `no_do text NOT NULL DEFAULT ''`
   - `no_po text NOT NULL DEFAULT ''`
   - `received_date date NOT NULL`
   - `received_time text NOT NULL DEFAULT ''`
   - `sender_name text NOT NULL`
   - `sender_address text NOT NULL DEFAULT ''`
   - `receiver_name text NOT NULL`
   - `items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) >= 1)`
   - `created_by_name text NOT NULL DEFAULT ''`
   - `received_by_name text NOT NULL DEFAULT ''`
   - `operator_user_id uuid REFERENCES user_profiles(user_id) ON DELETE SET NULL`
   - `operator_email text`
   - `updated_by_email text`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
   - `voided_at timestamptz`
   - `voided_by_email text`
   - `void_reason text`
   - Indeks & constraint:
     - `UNIQUE (koperasi_id, stb_number)`
     - Composite index: `(koperasi_id, received_date DESC, created_at DESC)`
     - Partial index: `(koperasi_id, created_at DESC) WHERE voided_at IS NULL`

### 6.3 Autentikasi, Bootstrap Superadmin, Onboarding & Guard Server

- **Neon Auth Setup:**
  - `lib/auth/server.ts` memanggil `createNeonAuth({ baseUrl: process.env.NEON_AUTH_BASE_URL!, cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! } })`.
  - `app/api/auth/[...path]/route.ts` mengekspor `GET, POST, PUT, PATCH, DELETE = auth.handler()`.
  - `proxy.ts` mengekspor `auth.middleware({ loginUrl: "/auth/sign-in", publicRoutes: ["/", "/auth/sign-in", "/auth/sign-up"] })`.
- **Bootstrap & Pengelolaan Superadmin:**
  - Pemilik proyek mendaftar satu akun pertama melalui `/auth/sign-up`, lalu:
    1. Menandai akun tersebut sebagai `admin` di Neon Auth (lewat Neon Console **Auth → Users → Make admin** atau CLI/MCP `update_auth_user_role`), agar pemanggilan Neon Auth Admin Plugin (`createUser`, `setUserPassword`, `banUser`) diizinkan.
    2. Menjalankan skrip CLI idempoten `pnpm db:bootstrap-superadmin <email>` (memakai `DATABASE_URL_UNPOOLED`) untuk mengatur `public.user_profiles.global_role = 'SUPERADMIN'`.
  - Aplikasi web **tidak pernah** otomatis mempromosikan pendaftar pertama menjadi Superadmin. Di Fase 1, penambahan atau pencabutan akun `SUPERADMIN` tambahan juga dibatasi hanya melalui CLI (tidak lewat UI web).
- **State Machine Resolusi Sesi, Status Nonaktif & Auto-Claim Undangan (`lib/auth/guards.ts`):**
  Urutan evaluasi di `requireAuthenticatedUser()` / resolver pasca-login bersifat deterministik:
  1. Tidak ada sesi valid dari `await auth.getSession()` → halaman redirect ke `/auth/sign-in`, Server Action menolak (`401`).
  2. Upsert `user_profiles` (`user_id`, `email` lowercase, `full_name`) dari `session.user`. Jika `user_profiles.is_active === false` (diban/dinonaktifkan global oleh Superadmin) → redirect ke `/suspended` dan **blokir** auto-claim undangan.
  3. Jika `global_role === 'SUPERADMIN'` → izinkan masuk `/superadmin/*` dan mode pendampingan `/k/[slug]/*` (termasuk KDKMP dengan `is_active = false`, dengan banner penanda *"KDKMP Nonaktif — Mode Arsip Superadmin"* agar arsip STB tetap dapat diperiksa/dicetak).
  4. Jika user memiliki 1 membership `ACTIVE` di `koperasi_memberships`:
     - Bila `koperasis.is_active === false` → redirect ke `/suspended` (*"KDKMP sedang dinonaktifkan — hubungi Superadmin"*); semua Server Action bisnis ditolak.
     - Bila `koperasis.is_active === true` → arahkan ke `/k/[slug]`.
  5. Jika user **tidak** memiliki membership `ACTIVE`, periksa apakah user memiliki riwayat membership `DISABLED`:
     - Bila **ada** membership `DISABLED` → redirect ke `/suspended` (*"Akses Anda ke KDKMP sedang dinonaktifkan — hubungi Admin KDKMP atau Superadmin"*) dan **blokir** auto-claim undangan (mencegah pegawai yang dinonaktifkan di satu desa mengklaim undangan desa lain tanpa persetujuan Superadmin).
     - Bila **tidak ada** membership sama sekali → periksa `koperasi_invites` (`email = lower(email)` & `status = 'PENDING'` pada `koperasis.is_active = true`):
       - Jika ada → dalam 1 transaksi tandai undangan `CLAIMED` dan buat `koperasi_memberships` (`ACTIVE`, role dari undangan), lalu arahkan ke `/k/[slug]`.
       - Jika tidak ada → redirect ke `/pending` (*"Menunggu Aktivasi oleh Superadmin"*); semua Server Action bisnis ditolak.
  6. **Catatan keamanan:** Karena saat ini `verify_email_on_sign_up` di branch Neon masih `false`, `ADMIN` desa selalu melihat daftar pegawai aktif & tanggal klaim di `/k/[slug]/tim` dengan tombol instan **Nonaktifkan**. Saat mulai go-public luas, disarankan mengaktifkan verifikasi email + custom SMTP di Neon Auth.
- **Aturan Undangan / Pre-Assign `PEGAWAI` oleh `ADMIN` Desa (`/k/[slug]/tim`):**
  - Jika email sudah ada di `user_profiles` (`global_role = 'USER'`, `is_active = true`) dan belum punya membership apa pun (sedang menunggu di `/pending`): dalam 1 transaksi langsung buat `koperasi_memberships` (`ACTIVE`, `role = 'PEGAWAI'`) dan catat undangan berstatus `CLAIMED` (pegawai langsung aktif tanpa menunggu login ulang).
  - Jika email sudah memiliki membership `DISABLED` sebagai `PEGAWAI` di **KDKMP yang sama**: tolak pembuatan duplikat dengan pesan eksplisit *"Pegawai ini sudah terdaftar dalam status Nonaktif di tim Anda — klik tombol Aktifkan Kembali pada daftar tim."*
  - Jika email milik `SUPERADMIN`, atau memiliki membership (`ACTIVE`/`DISABLED`) di **KDKMP lain**, atau sudah memiliki undangan `PENDING` di **KDKMP lain**: kembalikan pesan error generik anti-enumerasi (*"Email ini tidak dapat ditambahkan saat ini. Hubungi Superadmin jika perlu memindahkan akun dari KDKMP lain."*). Pemindahan atau re-aktivasi lintas desa khusus `SUPERADMIN`.
- **Kontrak `requireKoperasiAccess({ slug, requiredRole, requiredModule })`:**
  - **Untuk `ADMIN` / `PEGAWAI`:** Selalu mengambil `koperasi_id` dari baris `ACTIVE` di `koperasi_memberships` milik sesi (dengan `koperasis.is_active = true`). Jika `slug` URL atau `koperasiSlug` dari `FormData` tidak cocok dengan `membership.koperasi.slug`, halaman me-redirect ke slug milik sendiri dan Server Action langsung menolak akses.
  - **Untuk `SUPERADMIN`:** Wajib memiliki `global_role === 'SUPERADMIN'`, memuat target KDKMP berdasarkan `slug` yang valid (baik aktif maupun nonaktif), menandai `isSuperadminView = true`, dan tetap menghormati `requiredModule` (tidak mem-bypass saklar modul; jika modul OFF, tampilkan pesan terarah beserta tautan ke `/superadmin` untuk mengaktifkannya).
  - Karena status `is_active`, `role`, `enabled_modules`, dan `ai_scan_credits` selalu dibaca segar dari Postgres (bukan dari cookie cache sesi Neon Auth), mematikan modul atau menonaktifkan akun langsung berlaku seketika.

### 6.4 Dashboard Superadmin (`/superadmin/*`)

Memakai gaya visual bersih yang sama (`#F8FAFC`, sidebar kiri desktop, floating pill mobile/tablet) dengan 3 area utama:
1. **Daftar KDKMP & Saklar Modul (`/superadmin`):**
   - Ringkasan kartu metrik (total KDKMP aktif, pengguna aktif, pengguna menunggu aktivasi, total STB lintas desa).
   - Tombol `+ Tambah KDKMP` (modal form: nama koperasi, slug desa otomatis dari nama & bisa diedit, alamat, URL logo opsional, zona waktu default WITA, saklar modul awal dengan default `Dokumen = ON`, lainnya `OFF`).
   - Kartu/baris tiap KDKMP menampilkan: nama, slug, status aktif/nonaktif, 4 saklar modul interaktif (`Dokumen`, `Subsidi & Warga`, `Bank Jelantah`, `AI Scan`), sisa saldo kredit AI, jumlah anggota & STB, tombol **Edit Profil** (perubahan `slug` menampilkan peringatan bahwa tautan `/k/[slug-lama]` sebelumnya akan mengembalikan 404 — tanpa tabel redirect slug di Fase 1), dan tombol **"Buka Workspace"** (mengarah ke `/k/[slug]/dokumen` dalam Mode Superadmin).
2. **Pengguna & Persetujuan Aktivasi (`/superadmin/pengguna`):**
   - **Tab/Bagian 1 — Menunggu Aktivasi:** Daftar akun dari `user_profiles` yang belum punya membership apa pun (`ACTIVE` maupun `DISABLED`) dan bukan `SUPERADMIN`. Superadmin memilih KDKMP + role (`ADMIN` / `PEGAWAI`) lalu klik **Setujui & Hubungkan**.
   - **Tab/Bagian 2 — Buat Akun Langsung (`+ Buat Akun`):** Form (Nama, Email, Password awal min 8 karakter, pilih KDKMP, pilih Role `ADMIN`/`PEGAWAI`) yang memanggil Neon Auth Admin API (`auth.admin.createUser`) lalu langsung membuat `user_profiles` + `koperasi_memberships` (`ACTIVE`) sehingga pengurus desa bisa langsung login tanpa langkah pendaftaran.
   - **Tab/Bagian 3 — Daftar Pengguna & Undangan:** Filter per KDKMP/status, ubah role (`ADMIN` ↔ `PEGAWAI`), nonaktifkan/aktifkan membership, **Pindah KDKMP** secara atomik (dalam 1 transaksi menonaktifkan membership lama `DISABLED`, mengaktifkan/upsert membership pada KDKMP tujuan `ACTIVE`, dan mencabut undangan `PENDING` lama jika ada), reset password awal (via `auth.admin.setUserPassword`), serta ban/unban akun (`user_profiles.is_active` + `auth.admin.banUser` / `unbanUser`).
3. **Kredit AI Scan (`/superadmin/kredit-ai`):**
   - Daftar saldo kredit AI Scan per KDKMP beserta status saklar `ai_scan`.
   - Form **Top-Up / Penyesuaian Kredit** (pilih KDKMP, jenis `TOPUP` / `ADJUSTMENT`, jumlah kredit, catatan wajib) yang memperbarui `koperasis.ai_scan_credits` dan mencatat ke `ai_credit_ledger` secara atomik.
   - Tabel **Riwayat Transaksi Kredit** (filter per KDKMP) untuk audit kredit berbayar.

### 6.5 Workspace Dinamis KDKMP & Navigasi Responsif 3-Tier

- **Banner Mode Superadmin:** Muncul tipis di bagian paling atas halaman hanya jika `ctx.isSuperadminView === true` (warna kontras amber/slate lembut): *"Mode Superadmin — Sedang mengakses [Nama KDKMP]"* + tombol **"Kembali ke Superadmin"** (`/superadmin`). Tidak tampil di halaman cetak.
- **Menu Dinamis per KDKMP & Role:**
  - `Dokumen` (`/k/[slug]/dokumen`) — tampil jika `enabled_modules.dokumen === true`.
  - `Subsidi` (`/k/[slug]/subsidi`) — tampil jika `enabled_modules.subsidi_warga === true` (Fase 1: layar informasi "Modul Fase 2 — Segera Hadir").
  - `Jelantah` (`/k/[slug]/jelantah`) — tampil jika `enabled_modules.bank_jelantah === true` (Fase 1: layar informasi "Modul Fase 2 — Segera Hadir").
  - `Tim Desa` (`/k/[slug]/tim`) — tampil untuk `ADMIN` & `SUPERADMIN` (lihat anggota desa, undang/pre-assign `PEGAWAI`, batalkan undangan pending, serta nonaktifkan/aktifkan kembali `PEGAWAI` di KDKMP tersebut).
  - `Profil` (`/k/[slug]/pengaturan`) — tampil untuk semua anggota aktif: menampilkan profil KDKMP **baca-saja** (nama, slug, alamat, logo, zona waktu — perubahan profil hanya oleh Superadmin), daftar modul aktif, saldo kredit AI Scan (jika modul `ai_scan` aktif), serta form opsional **Ganti Password** (`auth.changePassword` dengan `revokeOtherSessions: true`, tanpa memaksa ganti saat login pertama). Form Ganti Password opsional yang sama juga tersedia di menu akun Superadmin.
- **Navigasi 3 Tingkat:**
  - **Desktop (`>= lg`):** Sidebar kiri `w-64` menampilkan logo KDKMP (`logo_url || /assets/logo/kdkmp.png`), `koperasi.name`, daftar menu aktif, info petugas + badge role (`Admin` / `Pegawai` / `Superadmin`), dan tombol Keluar.
  - **HP (`< sm`):** Header tipis atas + **Floating Pill Bottom Bar** mengambang di bawah (maks 5 slot; jika menu > 5, slot ke-5 otomatis menjadi `Lainnya` dengan pop-up di atas kapsul). Konten diberi `pb-28 lg:pb-8`.
  - **Tablet (`sm`–`lg`):** **Floating Pill Bottom Bar** lebih lebar (maks 6 slot; overflow otomatis ke `Lainnya` jika > 6).

### 6.6 Modul Dokumen & Surat — STB Agrinas (`/k/[slug]/dokumen`)

Mengadaptasi secara presisi fitur STB dari `kopdessuba-app` ke arsitektur multi-tenant:
- **Halaman Riwayat paling depan:** Header dengan jumlah aktif & void, tombol utama **`+ Tambah STB`** (`h-12`), pencarian cepat (nomor STB, No DO, No PO, pengirim, penerima, nama/spesifikasi barang), checkbox `Tampilkan Void`, daftar kartu riwayat (maks 50 terbaru per query), dan banner sukses setelah simpan dengan tombol langsung **`Cetak / Simpan PDF`**.
- **Modal Pop-up Ringkas (`+ Tambah STB` / `Edit`):**
  - Bagian inti langsung tampil: `Pengirim Barang *`, `Tanggal *` | `Jam` (2 kolom, default zona waktu KDKMP), `No DO (ops.)` | `No PO (ops.)` (2 kolom), dan kartu barang dinamis (`Nama Barang *`, `Jumlah *` | `Satuan *` + chip satuan cepat `sak`, `karung`, `kg`, `ctn`, `dus`, `tabung`, `liter`, `pcs`).
  - Lipatan opsional 1 tap per baris barang: `Spesifikasi`, `Kondisi` (default `Baik` + chip saran), `Catatan`.
  - Lipatan opsional 1 tap bagian bawah: `Alamat Pengirim`, `Penerima Barang *` (default otomatis `koperasi.name`), `Dibuat Oleh`, `Diterima Oleh` (boleh kosong untuk tulis tangan & stempel basah).
  - Saat mode `Edit` (khusus `ADMIN` & `SUPERADMIN`, hanya dokumen non-void): lipatan opsional yang berisi data non-default otomatis terbuka.
- **Halaman Cetak 1 Tab (`/k/[slug]/dokumen/stb/[id]/print`):**
  - Tanpa `target="_blank"`; tombol **Kembali** langsung mengarah ke `/k/[slug]/dokumen`.
  - Guard server memverifikasi sesi, akses `koperasi_id`, modul `dokumen === true`, serta query `WHERE id = $1 AND koperasi_id = $2`.
  - Kop resmi: logo `/assets/logo/agrinas.png` + judul `SURAT TERIMA BARANG` (tanpa logo KDKMP di kop; stempel fisik KDKMP dibubuhkan manual di tanda tangan).
  - Pilihan toolbar (`print:hidden`): Kertas **A4** (default) / **F4 (Folio)**, Format **1/2 Lembar (2 Rangkap)** (default portrait, garis potong, `Lembar 1: Arsip [Nama KDKMP]` & `Lembar 2: Pengirim`, peringatan overflow bila > 8 baris barang) / **1 Lembar Penuh (Landscape)**, tombol `Cetak / Simpan PDF`, dan tips mematikan *Headers and footers*.
  - Aturan `@page` presisi, minimal 6 baris kosong (1/2 lembar) / 9 baris (1 lembar penuh), watermark `DIBATALKAN / VOID` untuk STB yang dibatalkan, serta `document.title = "<stbNumber> - <senderName>"`.

### 6.7 Kontrak Environment Variables (`.env.example` & `.env.local`)

```env
# Neon Lakebase Postgres
DATABASE_URL=                          # Pooled (-pooler) — runtime aplikasi
DATABASE_URL_UNPOOLED=                 # Direct (tanpa -pooler) — migrasi Drizzle & CLI

# Neon Auth (Managed Better Auth)
NEON_AUTH_BASE_URL=                    # URL Auth branch Neon
NEON_AUTH_COOKIE_SECRET=               # Minimal 32 karakter acak (openssl rand -base64 32)

# Aplikasi
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Fase 2 — AI Vision OCR (Diisi pemilik proyek sesuai provider ZDR pilihan)
AI_VISION_PROVIDER=
AI_VISION_API_KEY=
AI_VISION_MODEL=
```

---

## 7. Diserahkan ke Builder

- Detail micro-interaction UI, animasi transisi modal/pop-up, pemilihan ikon Lucide, dan responsivitas padding/grid selama memenuhi aturan warna `#F8FAFC`, kontras tinggi, `--brand`, tombol utama `h-12`, dan 3-tier navigation.
- Implementasi unit test untuk helper validasi & pemformatan (`features/documents/stb/helpers.test.ts`, helper slug/modul/navigasi, serta helper guard tenant) menggunakan test runner yang cocok dengan TypeScript/Next.js (`vitest` atau `node --test`).
- Struktur komponen kecil internal pada tiap panel (mis. pemisahan modal form, kartu KDKMP, tabel ledger) agar setiap file tetap ramping dan mudah dirawat.
- Pembuatan file `.env.local` (dari kredensial project Neon `KDKMP-HUB` + secret acak) saat tahap implementasi dimulai, tanpa pernah meng-commit `.env.local`.

---

## 8. Panggilan Perancang (Mohon Dicek Pemilik Proyek)

1. **Format Nomor STB per KDKMP (`STB-YYYYMMDD-NNNN`):** Nomor urut dihitung atomik terpisah per KDKMP per hari lewat tabel `stb_sequences` (sehingga setiap desa mulai rapi dari `0001` pada hari tersebut tanpa saling memengaruhi).
2. **Label Salinan Cetak 2 Rangkap Dinamis:** `Lembar 1: Arsip [Nama KDKMP]` dan `Lembar 2: Pengirim` (mengganti teks statis `Arsip KDKMP`), serta default `Penerima Barang` otomatis mengikuti `koperasi.name`.
3. **Zona Waktu Default per KDKMP:** Kolom `timezone` disimpan di tabel `koperasis` dengan default `'Asia/Makassar'` (WITA), mendukung pilihan WIB (`Asia/Jakarta`), WITA (`Asia/Makassar`), dan WIT (`Asia/Jayapura`) saat platform berkembang lintas wilayah.
4. **Logo KDKMP Opsional di Fase 1:** Menggunakan kolom teks opsional `logo_url` dengan fallback otomatis ke `/assets/logo/kdkmp.png` (upload file ke Neon Object Storage ditunda sampai benar-benar dibutuhkan di fase berikutnya).
5. **1 Pengguna Biasa = 1 KDKMP Aktif:** `ADMIN` dan `PEGAWAI` hanya memiliki maksimal 1 membership `ACTIVE` agar resolusi `koperasi_id` dari sesi selalu tunggal dan bebas ambiguitas; hanya `SUPERADMIN` yang dapat berpindah antar-KDKMP.
6. **Bootstrap Superadmin Pertama via CLI:** Promosi akun pertama menjadi `SUPERADMIN` dilakukan lewat skrip CLI `pnpm db:bootstrap-superadmin <email>` (plus menandai role `admin` di Neon Auth), bukan otomatis dari pendaftaran web pertama, untuk mencegah pengambilalihan akun saat deploy awal.
7. **Saklar Modul & KDKMP Nonaktif di Mode Superadmin:** Saat Superadmin membuka workspace suatu KDKMP (Opsi B), saklar `enabled_modules` tetap dihormati (tidak di-bypass), disertai tautan cepat kembali ke `/superadmin` bila ingin mengaktifkan modul tersebut. Untuk KDKMP berstatus nonaktif (`is_active = false`), `ADMIN`/`PEGAWAI` diarahkan ke `/suspended`, sementara `SUPERADMIN` tetap dapat masuk dengan banner *"KDKMP Nonaktif — Mode Arsip Superadmin"* untuk memeriksa atau mencetak arsip STB lama.
8. **State Machine `DISABLED` vs `/suspended` & Re-aktivasi `PEGAWAI`:** Menonaktifkan `PEGAWAI` oleh `ADMIN` desa hanya mengubah `koperasi_memberships.status = 'DISABLED'` (tanpa mem-ban global di Neon Auth), dan `ADMIN` desa juga dapat mengaktifkan kembali `PEGAWAI` nonaktif di desanya sendiri. Pengguna dengan membership `DISABLED` tanpa membership `ACTIVE` diarahkan ke `/suspended` dan diblokir dari auto-claim undangan desa lain.
9. **Aturan Undangan & Anti-Enumerasi Lintas Desa:** Jika `ADMIN` desa mengundang email yang sudah menunggu di `/pending`, akun itu langsung diaktifkan sebagai `PEGAWAI` dalam 1 transaksi. Jika email sudah terikat (aktif/nonaktif/pending invite) di KDKMP lain atau milik `SUPERADMIN`, server mengembalikan pesan error generik agar tidak membocorkan keberadaan akun desa lain; pemindahan lintas desa hanya boleh lewat aksi atomik **Pindah KDKMP** oleh `SUPERADMIN`.
10. **Edit `slug` Tanpa Tabel Redirect Riwayat (Fase 1):** Superadmin dapat mengubah `slug` KDKMP dengan peringatan jelas bahwa bookmark `/k/[slug-lama]` akan mengembalikan 404 (karena Fase 1 belum memiliki URL publik `/desa/[slug]`).
11. **Promosi `SUPERADMIN` Tambahan Khusus CLI:** Di Fase 1, penambahan/pencabutan `SUPERADMIN` selain bootstrap tetap melalui CLI (bukan UI web) untuk meminimalkan permukaan eskalasi hak akses.
