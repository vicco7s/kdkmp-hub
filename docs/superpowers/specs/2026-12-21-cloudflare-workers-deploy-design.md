# Design: Deploy `kdkmp-hub` ke Cloudflare Workers (`@opennextjs/cloudflare`)

**Tanggal:** 2026-12-21  
**Status:** Menunggu persetujuan pemilik proyek  
**Ukuran pekerjaan:** Perubahan infrastruktur menengah (1 adaptor Cloudflare + refactor kecil driver DB & lazy auth + verifikasi preview lokal)

## 1. Tujuan & Alasan
Menjalankan seluruh aplikasi **kdkmp-hub** (`Next.js 16.5.3`, `React 19.3.1`, `TypeScript strict`, `Drizzle ORM`, `@neon/auth`, `exceljs`, `qrcode`) langsung di **Cloudflare Workers** menggunakan **`@opennextjs/cloudflare`**, supaya pemilik proyek bisa memasang subdomain langsung di dashboard Cloudflare yang sama dengan aplikasi-aplikasi lainnya.

## 2. Target, Non-Target, dan Anti-Goal
- **Target:**
  - Build OpenNext (`opennextjs-cloudflare build`) sukses di bawah batas Cloudflare Workers (64 MiB uncompressed).
  - Seluruh query runtime dan transaksi (`db.transaction` + `SELECT ... FOR UPDATE`/`FOR SHARE`) aman di isolate `workerd` tanpa error `"Cannot perform I/O on behalf of a different request"`.
  - Auth (`@neon/auth`), `proxy.ts`, Server Actions, cetak STB/Poster QR, ekspor/impor `.xlsx`, AI Vision/Text, dan `/desa/[slug]` tetap bekerja identik.
  - Migrasi Drizzle (`pnpm db:migrate`) dan skrip CLI (`bootstrap-superadmin.ts`) tetap memakai `pg` + `DATABASE_URL_UNPOOLED` dari mesin lokal/CI.
  - Subdomain kustom dipasang bersih dari dashboard Cloudflare Workers & Pages (tanpa menebak/hardcode nama domain di repo).
- **Non-Target:**
  - Tidak membuat bucket Cloudflare R2 tambahan pada tahap awal (semua rute terproteksi bersifat dinamis per request).
  - Tidak memasang Cloudflare Hyperdrive pada tahap awal (cukup `@neondatabase/serverless` langsung ke Neon pooled URL).
  - Tidak mengubah skema database, migrasi, atau aturan otorisasi multi-tenant.
- **Anti-Goal:**
  - Tidak boleh meng-commit `.dev.vars`, `.env.local`, API key, atau secret ke Git.
  - Tidak boleh memakai driver HTTP murni (`neon-http`) untuk `db.transaction` karena akan memutus atomisitas transaksi & row locking (`FOR UPDATE` pada saldo kredit AI, nomor urut STB, stok subsidi, dan poin jelantah).
  - Tidak boleh menyimpan `pg.Pool` atau koneksi WebSocket aktif di `globalThis` pada runtime Workers.

## 3. Batasan & Hasil Audit Repo
1. **Built-in Node.js:** Audit terhadap `app/`, `features/`, `components/`, `lib/`, dan `db/` menunjukkan **0** penggunaan `fs`, `path`, `net`, `tls`, atau `child_process`. Hanya `node:crypto` (`createHash`, `timingSafeEqual`) di `features/auth/signup-guards.ts` dan `features/documents/stb/vision-actions.ts`, yang didukung flag `nodejs_compat`.
2. **Database:** Semua 22 pemanggil runtime hanya mengimpor `{ db } from "@/db"` (tidak ada pemanggil `pool` langsung). Hanya `db/scripts/bootstrap-superadmin.ts` yang memakai `pg.Client` (CLI lokal).
3. **`next/image`:** Hanya dipakai di 4 file untuk `/assets/logo/kdkmp.png`. Tidak ada binding Cloudflare Images yang dibutuhkan jika `images: { unoptimized: true }` diaktifkan.
4. **Top-level `process.env` pada `lib/auth/server.ts`:** `createNeonAuth(...)` saat ini dievaluasi saat modul dimuat. Di Workers, nilai secret/env dari binding paling aman dibaca secara *lazy* saat request berjalan.
5. **Batas Worker:** Cloudflare sudah menghapus batas lama 3 MB/10 MB terkompresi dan memberlakukan batas **64 MiB uncompressed**, sehingga `exceljs` aman sepanjang bundle akhir tetap di bawah 64 MiB.
6. **Catatan Next.js 16:** `proxy.ts` dan `cacheComponents: true` di `@opennextjs/cloudflare` perlu diverifikasi secara nyata lewat `opennextjs-cloudflare preview` sebelum deploy produksi.

## 4. Pendekatan yang Dipertimbangkan
1. **Opsi 1 — Penuh di Cloudflare Workers via `@opennextjs/cloudflare` + `@neondatabase/serverless` *(Dipilih pemilik proyek)***
   - Semua dikelola dalam satu dashboard Cloudflare; subdomain dipasang langsung ke Worker.
   - Adaptasi repo kecil & terukur (`db/index.ts`, `lib/auth/server.ts`, `next.config.ts`, `wrangler.jsonc`, `open-next.config.ts`).
   - Trade-off: perlu uji ketat `proxy.ts` + `cacheComponents` + `exceljs` lewat `opennextjs-cloudflare preview`.
2. **Opsi 2 — Hybrid: Vercel + Subdomain via Cloudflare DNS**
   - Nol perubahan kode dan dukungan Next.js 16 paling native, namun pengelolaan aplikasi terbagi ke dua platform (Vercel + Cloudflare). Tidak dipilih karena pemilik proyek ingin semuanya langsung di Cloudflare.
3. **Opsi 3 — Cloudflare Workers + Hyperdrive (`pg`)**
   - Tetap memakai `pg`, tetapi menambah setup/konfigurasi Hyperdrive di luar Neon pooler serta tetap mengharuskan pool per request. Tidak diperlukan untuk tahap awal karena `@neondatabase/serverless` sudah resmi dari Neon dan lebih sederhana.

## 5. Rancangan Teknis
### A. Dependensi & Skrip (`package.json`)
- Tambah runtime dependency: `@neondatabase/serverless` (gunakan `pnpm`).
- Tambah devDependencies: `@opennextjs/cloudflare` (terbaru, `>= 1.20.3` untuk dukungan Next.js 16 & `proxy.ts`) dan `wrangler`.
- Tambah skrip:
  - `"cf:build": "opennextjs-cloudflare build"`
  - `"cf:preview": "opennextjs-cloudflare build && opennextjs-cloudflare preview"`
  - `"cf:deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy"`
  - `"cf:typegen": "wrangler types --env-interface CloudflareEnv cloudflare-env.d.ts"`

### B. Konfigurasi Cloudflare & Next.js
- **`wrangler.jsonc`:**
  - `name`: `"kdkmp-hub"`
  - `main`: `".open-next/worker.js"`
  - `compatibility_date`: tanggal stabil terbaru yang didukung versi `wrangler` terpasang
  - `compatibility_flags`: `["nodejs_compat", "global_fetch_strictly_public"]`
  - `assets`: `{ "directory": ".open-next/assets", "binding": "ASSETS" }`
  - `observability`: `{ "enabled": true }` (tanpa mencatat data sensitif)
- **`open-next.config.ts`:**
  - `defineCloudflareConfig({})` (minimal, tanpa R2/DO tambahan pada tahap awal).
- **`next.config.ts`:**
  - Tambah `images: { unoptimized: true }`.
  - Pertahankan seluruh security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Robots-Tag`) serta `cacheComponents: true` & `partialPrefetching: true` terlebih dahulu (diverifikasi saat `cf:preview`).
- **`.gitignore`:**
  - Tambah `/.open-next/`, `/.wrangler/`, `.dev.vars`, `cloudflare-env.d.ts` (jika di-generate lokal).

### C. Refactor Runtime Database (`db/index.ts`)
Tujuan: **zero perubahan di 22 file pemanggil `@/db`**, zero TCP/WebSocket leak lintas-request, tetap mendukung transaksi penuh (`FOR UPDATE` / `FOR SHARE`).

- **Query tunggal (`select`, `insert`, `update`, `delete`, `execute`):**
  - Dibangun secara *lazy* memakai `neon(process.env.DATABASE_URL)` + `drizzle-orm/neon-http` (HTTP stateless — kebal dari error lintas-request di Workers).
- **Transaksi interaktif (`db.transaction(callback, config)`):**
  - Membuat `Pool({ connectionString: process.env.DATABASE_URL })` baru dari `@neondatabase/serverless` khusus untuk transaksi tersebut, menjalankan `drizzle(wsPool, { schema }).transaction(callback, config)`, lalu **selalu** memanggil `await wsPool.end()` di blok `finally`.
- **Tipe `DbTransaction` (`db/operations.ts`):**
  - Tetap diturunkan otomatis dari `Parameters<Parameters<typeof db.transaction>[0]>[0]`.
- **Unit test:**
  - Tambah tes kecil untuk memastikan wrapper `db` hanya memanggil `neon()` saat query dipakai (tidak throw saat modul di-import tanpa `DATABASE_URL`) dan `db.transaction` selalu memanggil `pool.end()` baik saat sukses maupun error.
- **Migrasi & CLI:**
  - `drizzle.config.ts` dan `db/scripts/bootstrap-superadmin.ts` tetap memakai `pg` + `DATABASE_URL_UNPOOLED`.

### D. Lazy Auth Wrapper (`lib/auth/server.ts`)
- Ubah `export const auth = createNeonAuth(...)` menjadi lazy singleton/getter per pemanggilan (`Proxy` di atas `getAuth()`), agar `NEON_AUTH_BASE_URL` dan `NEON_AUTH_COOKIE_SECRET` dibaca saat request masuk (bukan gagal saat module-evaluation di build/cold start Workers).
- Pertahankan bentuk ekspor `auth` agar `proxy.ts`, `app/api/auth/[...path]/route.ts`, `features/auth/actions.ts`, `features/superadmin/actions.ts`, dan `lib/auth/guards.ts` tidak perlu diubah.

### E. Environment Variables & Secrets (Cloudflare)
Daftar variabel yang wajib diisi di **Cloudflare Dashboard → Workers & Pages → kdkmp-hub → Settings → Variables and Secrets** (atau via `pnpm exec wrangler secret put <NAMA>`), serta di `.dev.vars` lokal saat `cf:preview` (tidak di-commit):
- `DATABASE_URL` (pooled `-pooler`) — **Secret**
- `NEON_AUTH_BASE_URL` — **Secret/Var**
- `NEON_AUTH_COOKIE_SECRET` — **Secret**
- `NEXT_PUBLIC_APP_URL` (`https://<subdomain-kamu>`) — **Plaintext var / build var**
- Opsional: `AI_VISION_PROVIDER`, `AI_VISION_API_KEY`, `AI_VISION_MODEL`, `AI_VISION_KK_MODEL`, `AI_TEXT_PROVIDER`, `AI_TEXT_API_KEY`, `AI_TEXT_MODEL`, `SIGNUP_REGISTRATION_CODE`.

## 6. Rencana Pengujian & Kriteria Sukses
1. `pnpm test` lulus (termasuk tes baru wrapper `db` / lazy auth jika ditambahkan).
2. `pnpm exec next typegen`, `pnpm exec tsc --noEmit`, `pnpm lint` exit `0`.
3. `pnpm cf:build` sukses dan ukuran bundle uncompressed `< 64 MiB`.
4. `pnpm cf:preview` berjalan di `workerd` lokal; smoke test minimal untuk:
   - `/` dan `/auth/sign-in` + login nyata ke Neon Auth
   - `/k/[slug]/dokumen` (list & buat/edit STB -> uji `db.transaction` + `nextStbNumberTx`)
   - `/api/k/[slug]/export/stb` (uji `exceljs` di Workers)
   - `/desa/[slug]` (portal publik)
   - `/superadmin/pengguna` (query `app_settings` + pending users)
5. Jika ditemukan error runtime `workerd` akibat `cacheComponents: true` atau `proxy.ts`, catat temuan pastinya dan minta konfirmasi pemilik proyek sebelum menonaktifkan/mengubah perilaku `next.config.ts`.

## 7. Keputusan yang Masih Diserahkan ke Implementer / Deploy
- Versi tepat `@opennextjs/cloudflare` & `wrangler` yang terpasang (`pnpm` mengambil versi terbaru yang kompatibel dengan Next.js 16.5.3).
- `compatibility_date` disesuaikan ke tanggal rilis stabil yang didukung `wrangler` terpasang.
- Pemasangan nama subdomain kustom (Custom Domain) dilakukan langsung di Cloudflare Dashboard setelah deploy pertama sukses.
