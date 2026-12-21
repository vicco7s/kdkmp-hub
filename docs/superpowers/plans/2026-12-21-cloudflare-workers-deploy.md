# Cloudflare Workers Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyiapkan dan memverifikasi `kdkmp-hub` (Next.js 16.5.3 + Drizzle + Neon Auth + `exceljs`) agar berjalan bersih di Cloudflare Workers melalui `@opennextjs/cloudflare` dengan `@neondatabase/serverless`.

**Architecture:** Runtime query tunggal memakai `drizzle-orm/neon-http` (stateless HTTP, bebas error lintas-request di `workerd`), sedangkan `db.transaction` membuat WebSocket `Pool` dari `@neondatabase/serverless` khusus per transaksi dan selalu memanggil `pool.end()` di `finally`. `lib/auth/server.ts` diubah menjadi lazy `Proxy` agar secret Neon Auth dibaca saat request berjalan, dan `next.config.ts` mengaktifkan `images: { unoptimized: true }` tanpa mengubah 22 file pemanggil `@/db`.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, TypeScript `strict: true`, `pnpm`, Drizzle ORM `^0.45.4`, `@neondatabase/serverless`, `@opennextjs/cloudflare` (`>= 1.20.3`), `wrangler`, `@neon/auth ^0.9.0`.

**Spec:** `docs/superpowers/specs/2026-12-21-cloudflare-workers-deploy-design.md`

## Global Constraints
- Gunakan `pnpm` (bukan `npm` atau `yarn`).
- `strict: true` — tanpa `any` atau cast yang menonaktifkan validasi.
- Migrasi (`drizzle.config.ts`) dan skrip CLI (`db/scripts/bootstrap-superadmin.ts`) tetap memakai `pg` + `DATABASE_URL_UNPOOLED` (tidak dibundel ke Worker).
- Zero perubahan pada 22 file pemanggil `import { db } from "@/db"` dan `proxy.ts` / `app/api/auth/[...path]/route.ts`.
- Jangan gunakan `neon-http` untuk `db.transaction` karena memutus atomisitas dan `SELECT ... FOR UPDATE`/`FOR SHARE`.
- Jangan commit `.env.local`, `.dev.vars`, `/.open-next/`, `/.wrangler/`, atau secret apa pun.
- Batas bundle akhir `@opennextjs/cloudflare build`: `< 64 MiB` uncompressed.
- Jika `cacheComponents: true` atau `proxy.ts` memunculkan error runtime di `opennextjs-cloudflare preview`, berhenti dan laporkan ke pemilik proyek sebelum mengubah `next.config.ts`.

## Review Focus
1. **Import `db` tanpa `DATABASE_URL` saat build/evaluasi modul:** `import { db } from "@/db"` tidak boleh throw saat modul baru di-load; `DATABASE_URL` hanya dibaca saat query/transaksi dijalankan.
2. **Kebocoran WebSocket `Pool` saat callback transaksi melempar error:** jika callback `db.transaction(fn)` throw, `wsPool.end()` tetap wajib terpanggil di `finally`.
3. **Ketiadaan secret saat module-evaluation di `lib/auth/server.ts`:** `import { auth } from "@/lib/auth/server"` tidak boleh langsung memanggil `createNeonAuth` sebelum properti/metode `auth` diakses pada runtime request.
4. **Build artifact & secret bocor ke Git:** `.open-next/`, `.wrangler/`, dan `.dev.vars` harus tercantum di `.gitignore` sebelum build Cloudflare dijalankan.
5. **Kompatibilitas `proxy.ts`, `cacheComponents`, dan `exceljs` di `workerd`:** `pnpm cf:build` dan `pnpm cf:preview` harus diverifikasi secara nyata (bukan hanya `next build` biasa).

---

### Task 1: Cloudflare Dependencies, Config Files, and `.gitignore`

**Files:**
- Modify: `package.json`
- Modify: `.gitignore`
- Modify: `next.config.ts`
- Create: `wrangler.jsonc`
- Create: `open-next.config.ts`

**Interfaces:**
- Produces: `@neondatabase/serverless` runtime dep, `@opennextjs/cloudflare` & `wrangler` devDeps, skrip `cf:build`, `cf:preview`, `cf:deploy`, `cf:typegen`, serta konfigurasi Worker (`main: ".open-next/worker.js"`, `nodejs_compat`, `global_fetch_strictly_public`, binding `ASSETS`).

- [ ] **Step 1: Pasang dependensi dengan `pnpm`**
  Run: `pnpm add @neondatabase/serverless; pnpm add -D @opennextjs/cloudflare wrangler`
  Expected: Exit `0`, `@opennextjs/cloudflare` versi `>= 1.20.3` tercatat di `package.json` dan `pnpm-lock.yaml`.

- [ ] **Step 2: Tambah skrip Cloudflare ke `package.json`**
  Tambahkan ke blok `"scripts"`:
  - `"cf:build": "opennextjs-cloudflare build"`
  - `"cf:preview": "opennextjs-cloudflare build && opennextjs-cloudflare preview"`
  - `"cf:deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy"`
  - `"cf:typegen": "wrangler types --env-interface CloudflareEnv cloudflare-env.d.ts"`

- [ ] **Step 3: Perbarui `.gitignore`**
  Tambahkan baris:
  - `/.open-next/`
  - `/.wrangler/`
  - `.dev.vars`
  - `cloudflare-env.d.ts`

- [ ] **Step 4: Perbarui `next.config.ts`**
  Tambahkan `images: { unoptimized: true }` ke objek `nextConfig`. Pertahankan seluruh `headers()`, `cacheComponents: true`, `partialPrefetching: true`, `experimental.serverActions`, dan `turbopack`.

- [ ] **Step 5: Buat `open-next.config.ts`**
  Ekspor default `defineCloudflareConfig({})` dari `@opennextjs/cloudflare`.

- [ ] **Step 6: Buat `wrangler.jsonc`**
  Isi dengan `$schema` Wrangler, `"name": "kdkmp-hub"`, `"main": ".open-next/worker.js"`, `"compatibility_date"` (tanggal stabil terbaru yang didukung versi `wrangler` terpasang), `"compatibility_flags": ["nodejs_compat", "global_fetch_strictly_public"]`, `"assets": { "directory": ".open-next/assets", "binding": "ASSETS" }`, `"observability": { "enabled": true }`.

- [ ] **Step 7: Verifikasi sintaks & status git**
  Run: `pnpm exec tsc --noEmit; git status --short`
  Expected: Exit `0`; tidak ada error tipe.

---

### Task 2: Refactor Runtime DB Driver (`db/index.ts`) dengan Unit Test

**Files:**
- Create: `db/client-factory.ts`
- Create: `db/client-factory.test.ts`
- Modify: `db/index.ts`
- Verify: `db/operations.ts` (pastikan `DbTransaction` tetap terinferensi dengan benar tanpa perubahan atau penyesuaian minimal)

**Interfaces:**
- Produces in `db/client-factory.ts`:
  - `createLazyNeonDb(deps?: { getConnectionString?: () => string; createHttpDb?: (url: string) => HttpDb; createWsPool?: (url: string) => WsPoolLike; createWsDb?: (pool: WsPoolLike) => WsDb })` (dengan relative `.ts` imports agar kompatibel dengan `node --test`).
- Produces in `db/index.ts`:
  - `export const db` dengan antarmuka Drizzle yang sama (`select`, `insert`, `update`, `delete`, `execute`, `transaction`, `query`, dll.) yang kompatibel dengan semua 22 file pemanggil dan `DbTransaction` di `db/operations.ts`.

- [ ] **Step 1: Tulis unit test yang gagal terlebih dahulu di `db/client-factory.test.ts`**
  Uji 4 perilaku:
  1. Memanggil `createLazyNeonDb(deps)` tidak langsung memanggil `getConnectionString`, `createHttpDb`, atau `createWsPool` saat inisialisasi (aman saat module-load tanpa `DATABASE_URL`).
  2. Query non-transaksi (mis. `db.select`) memanggil `createHttpDb` menggunakan URL terbaru dari `getConnectionString()`.
  3. `db.transaction(cb)` membuat WebSocket pool baru via `createWsPool`, meneruskan `tx` ke callback, mengembalikan hasil callback, dan memanggil `wsPool.end()` tepat 1 kali.
  4. Jika callback `db.transaction(cb)` melempar error, error tetap diteruskan dan `wsPool.end()` tetap terpanggil tepat 1 kali di `finally`.

- [ ] **Step 2: Jalankan tes untuk memastikan gagal sebelum implementasi**
  Run: `node --test db/client-factory.test.ts`
  Expected: FAIL karena `db/client-factory.ts` belum ada.

- [ ] **Step 3: Implementasi `db/client-factory.ts` dan perbarui `db/index.ts`**
  - `db/client-factory.ts` menyediakan factory murni tanpa top-level `process.env` side effects; melempar pesan jelas bila `DATABASE_URL` kosong saat query/transaksi dijalankan; menggunakan `Proxy` untuk meneruskan akses properti non-transaksi ke `httpDb` dan mencegat `transaction` agar membuat WebSocket pool per transaksi lalu `await wsPool.end()` di `finally`.
  - `db/index.ts` memanggil `createLazyNeonDb` dengan `neon(url)` + `drizzleHttp(sql, { schema })` dan `new Pool({ connectionString: url })` + `drizzleWs(wsPool, { schema })`. Hapus `pg.Pool` singleton di `globalThis`.

- [ ] **Step 4: Jalankan tes & typecheck**
  Run: `node --test db/client-factory.test.ts; pnpm test; pnpm exec tsc --noEmit`
  Expected: Seluruh tes di `db/client-factory.test.ts` dan `pnpm test` lulus (`0` fail), `tsc` exit `0`.

- [ ] **Step 5: Cek apakah `db/client-factory.test.ts` perlu dicantumkan di skrip `test` `package.json`**
  Perbarui skrip `"test"` di `package.json` menjadi `node --test "lib/**/*.test.ts" "features/**/*.test.ts" "components/**/*.test.ts" "db/**/*.test.ts"` agar ikut dijalankan otomatis di `pnpm test`.

---

### Task 3: Lazy Auth Wrapper (`lib/auth/server.ts`)

**Files:**
- Modify: `lib/auth/server.ts`
- Create: `lib/auth/server-lazy.ts`
- Create: `lib/auth/server-lazy.test.ts`

**Interfaces:**
- Produces in `lib/auth/server-lazy.ts`:
  - `createLazyAuth<T extends object>(factory: () => T): T` (mengembalikan `Proxy` yang hanya memanggil `factory()` saat properti pertama kali diakses, lalu menyimpan instance jika `baseUrl` & `secret` sudah tersedia — atau per-pemanggilan aman).
- Produces in `lib/auth/server.ts`:
  - `export const auth` tetap bertipe `ReturnType<typeof createNeonAuth>` sehingga `proxy.ts`, `route.ts`, `actions.ts`, dan `guards.ts` tidak berubah.

- [ ] **Step 1: Tulis unit test yang gagal di `lib/auth/server-lazy.test.ts`**
  Uji bahwa:
  1. `createLazyAuth(factory)` tidak memanggil `factory` saat dibuat.
  2. Akses properti/metode pertama memanggil `factory` tepat sekali dan meneruskan argumen/konteks `this` dengan benar.

- [ ] **Step 2: Jalankan tes untuk memastikan gagal**
  Run: `node --test lib/auth/server-lazy.test.ts`
  Expected: FAIL karena `lib/auth/server-lazy.ts` belum ada.

- [ ] **Step 3: Implementasi `lib/auth/server-lazy.ts` dan perbarui `lib/auth/server.ts`**
  - `lib/auth/server.ts` membaca `process.env.NEON_AUTH_BASE_URL` dan `process.env.NEON_AUTH_COOKIE_SECRET` di dalam callback `factory()` dengan validasi eksplisit bila kosong (tanpa non-null assertion di module top-level).
  - Cache instance berdasarkan pasangan `(baseUrl, secret)` sehingga aman bila env berubah antar konteks isolate/testing.

- [ ] **Step 4: Jalankan tes & typecheck**
  Run: `pnpm test; pnpm exec next typegen; pnpm exec tsc --noEmit; pnpm lint`
  Expected: Semua lulus (`0` fail, `0` error, `0` warning).

---

### Task 4: OpenNext Cloudflare Build, Bundle Audit, dan Smoke Test `preview`

**Files:**
- Tidak ada file fitur baru (hanya perbaikan konfigurasi bila ditemukan error kompatibilitas nyata saat build/preview).

- [ ] **Step 1: Jalankan `pnpm cf:build` dan ukur ukuran bundle**
  Run: `pnpm cf:build`
  Expected: Exit `0`; catat ukuran uncompressed `.open-next/worker.js` / handler utama (harus `< 64 MiB`).

- [ ] **Step 2: Jalankan `next build`, `pnpm test`, `tsc`, dan `lint`**
  Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint; pnpm build`
  Expected: Semuanya exit `0`.

- [ ] **Step 3: Uji `opennextjs-cloudflare preview` lokal**
  - Buat `.dev.vars` sementara hanya jika diperlukan untuk uji runtime lokal (jangan di-commit — pastikan ter-ignore oleh `.gitignore`, hapus atau beritahu pemilik setelah selesai).
  - Uji akses `/`, `/auth/sign-in`, `/desa/[slug]`, login + `/k/[slug]/dokumen`, `/api/k/[slug]/export/stb`, dan `/superadmin/pengguna`.
  - Jika muncul error terkait `cacheComponents: true` atau `proxy.ts` di `workerd`, berhenti dan laporkan pesan error pastinya ke pemilik proyek sebelum mengubah `next.config.ts`.

- [ ] **Step 4: Audit keamanan & commit lokal (tanpa push)**
  - Pastikan `.env.local`, `.dev.vars`, `.open-next/`, `.wrangler/` tidak masuk staging (`git status --short`).
  - Commit bersih agar pemilik proyek bisa langsung push dari GitHub Desktop dan menghubungkan repo ke Cloudflare Workers.
