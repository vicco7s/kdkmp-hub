# kdkmp-hub Fase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun fondasi Multi-KDKMP (`AGENTS.md`, konfigurasi Neon + Drizzle, autentikasi Neon Auth & guard isolasi tenant, Dashboard Superadmin dengan saklar modul & kredit AI Scan, manajemen tim desa, shell navigasi 3-tier responsif, serta modul aktif pertama Dokumen & Surat STB Agrinas) pada `kdkmp-hub`.

**Architecture:** Next.js 16 App Router berbasis route slug `/k/[slug]/(workspace)/*` untuk workspace tiap desa, route group terpisah `/k/[slug]/(print)/dokumen/stb/[id]/print` agar shell tidak bocor ke cetakan, dan `/superadmin/*` untuk manajemen master data + mode pendampingan (Opsi B). Neon Auth (Managed Better Auth) dipakai khusus identitas/sesi (`neon_auth.user`), sedangkan seluruh data tenant, role (`SUPERADMIN`/`ADMIN`/`PEGAWAI`), `enabled_modules`, `ai_credit_ledger`, dan `stb_documents` dikelola di skema `public` Lakebase Postgres lewat Drizzle ORM.

**Tech Stack:** Next.js `16.5.3` (`cacheComponents: true`, `proxy.ts`), React `19.3.1`, TypeScript `5` (`strict: true`), Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `pnpm@12.23.0`, Node `v26` (`node --test`), `@neon/auth`, `drizzle-orm`, `drizzle-kit`, `pg`, `zod`, `lucide-react`.

**Spec:** `docs/superpowers/specs/2026-12-20-kdkmp-hub-phase1-design.md`

## Global Constraints

- **Next.js 16:** Wajib membaca `node_modules/next/dist/docs/` sebelum menulis route/layout/proxy/actions; `params`, `searchParams`, `cookies()`, `headers()` wajib di-`await`; DILARANG memakai `export const dynamic = "force-dynamic"` (bentrok dengan `cacheComponents: true`) — selalu bungkus komponen dinamis dengan `<Suspense>` + `await connection()`; gunakan `proxy.ts` (bukan `middleware.ts`).
- **Package Manager & TypeScript:** Wajib `pnpm` (bukan `npm`/`yarn`), TypeScript `strict: true`, tanpa `any` dan tanpa placeholder yang memotong logika.
- **Neon Postgres (`KDKMP-HUB`, `project_id: wispy-hill-86554262`, PG 18.7):** Runtime memakai `DATABASE_URL` (pooled `-pooler`), migrasi & CLI memakai `DATABASE_URL_UNPOOLED` (direct). Semua PK pakai `uuid` dengan `DEFAULT uuidv7()`. Dilarang membuat FK lintas skema ke `neon_auth`.
- **Isolasi Tenant & Modul:** `koperasi_id` wajib berasal dari membership server (`lib/auth/guards.ts`), tidak pernah dari input client kecuali `SUPERADMIN` terverifikasi; setiap query/mutasi tabel tenant wajib menyertakan `eq(table.koperasiId, ctx.koperasi.id)`; saklar `enabled_modules` wajib dicek di server (tetap berlaku untuk `SUPERADMIN` di mode pendampingan).
- **Keamanan & Privasi:** Semua Server Action sensitif wajib menerima `formData: FormData`; nol `console.log` berisi password, token, cookie, NIK, KK, atau citra; error ke client berbahasa Indonesia yang disanitasi; `.env.local` tidak pernah di-commit; `AI_VISION_*` dibiarkan placeholder kosong.
- **UI/UX:** Latar `#F8FAFC`, teks kontras tinggi `text-slate-900`, token `--brand: oklch(48.451% 0.19719 28.039)`, tombol aksi utama minimal `h-12`, desktop sidebar `w-64`, tablet floating pill 6 slot, HP floating pill 5 slot + pop-up `Lainnya`, logo cetak resmi `/assets/logo/agrinas.png`.

## Review Focus

1. **Manipulasi slug / `koperasi_id` lintas desa oleh `ADMIN`/`PEGAWAI`:** Mengakses `/k/desa-lain/...` atau mengirim `koperasiSlug` desa lain di `FormData` wajib ditolak / dialihkan balik ke desa milik sesi sendiri → dipin oleh test di **Task 4**.
2. **Pembajakan auto-claim oleh akun berstatus `DISABLED`:** Pengguna yang pernah dinonaktifkan di Desa A (`koperasi_memberships.status = 'DISABLED'`, `user_profiles.is_active = true`) namun mendapat undangan `PENDING` di Desa B wajib diarahkan ke `/suspended` dan diblokir dari auto-claim → dipin oleh test di **Task 4**.
3. **Semua modul KDKMP dimatikan (`dokumen: false` dan lainnya `false`):** Masuk ke `/k/[slug]` tidak boleh menyebabkan redirect loop ke `/k/[slug]/dokumen`, melainkan jatuh aman ke `/k/[slug]/pengaturan` → dipin oleh test di **Task 2**.
4. **Injeksi skema berbahaya pada `logo_url` (`javascript:`, `data:`, `http://`, `//evil.com`):** Validasi hanya mengizinkan kosong/`null`, `https://...`, atau path relatif `/assets/...` → dipin oleh test di **Task 2**.
5. **Penyesuaian saldo kredit AI menjadi negatif atau tanpa alasan audit:** Saldo tidak boleh < 0, `delta` tidak boleh 0, dan `note` wajib minimal 3 karakter → dipin oleh test di **Task 7**.

---

## File Structure Overview

- **Konfigurasi & Dokumen Aturan:** `AGENTS.md`, `.gitignore`, `.env.example`, `.env.local` *(gitignored)*, `package.json`, `drizzle.config.ts`, `proxy.ts`, `app/globals.css`, `app/layout.tsx`, `public/assets/logo/{agrinas,kdkmp}.png`.
- **Database (`db/`):** `db/schema.ts` (7 tabel + indeks + check constraints), `db/index.ts` (pooled Pool), `db/operations.ts` (helper transaksi atomik saldo kredit AI & nomor urut STB), `db/migrations/*`, `db/scripts/bootstrap-superadmin.ts`.
- **Core Auth & Domain Helpers (`lib/`):** `lib/auth/modules.ts`, `lib/auth/server.ts`, `lib/auth/client.ts`, `lib/auth/state-machine.ts`, `lib/auth/guards.ts`, `lib/format.ts`, `lib/navigation.ts`.
- **Shell UI (`components/`):** `components/FloatingWorkspaceNav.tsx`, `components/WorkspaceShell.tsx`, `components/SuperadminShell.tsx`.
- **Fitur Domain (`features/`):**
  - `features/auth/{actions,AuthFormCard,ChangePasswordCard,SignOutButton}.ts(x)`
  - `features/superadmin/{types,helpers,actions,KoperasiManagerPanel,UserManagerPanel,CreditManagerPanel}.ts(x)`
  - `features/team/{types,helpers,actions,TeamPanel}.ts(x)`
  - `features/documents/stb/{types,helpers,actions,StbPanel,StbPrintDocument,StbPrintView}.ts(x)`
- **App Router (`app/`):**
  - `app/api/auth/[...path]/route.ts`
  - `app/page.tsx`, `app/auth/{sign-in,sign-up}/page.tsx`, `app/pending/page.tsx`, `app/suspended/page.tsx`
  - `app/superadmin/{layout,page,pengguna/page,kredit-ai/page}.tsx`
  - `app/k/[slug]/(workspace)/{layout,page,dokumen/page,tim/page,pengaturan/page,subsidi/page,jelantah/page}.tsx`
  - `app/k/[slug]/(print)/dokumen/stb/[id]/print/page.tsx`

---

### Task 1: `AGENTS.md`, Environment Neon (`KDKMP-HUB`), Dependencies, Assets & Theme Foundation

**Files:**
- Modify: `AGENTS.md`
- Modify: `.gitignore`
- Modify: `package.json`
- Modify: `app/globals.css`
- Modify: `app/layout.tsx`
- Create: `.env.example`
- Create (gitignored): `.env.local`
- Copy assets: `public/assets/logo/agrinas.png`, `public/assets/logo/kdkmp.png` (from `../kopdessuba-app/public/assets/logo/`)

**Interfaces:**
- Consumes: Neon MCP `get_connection_string` & `get_neon_auth_config` for `project_id: "wispy-hill-86554262"`.
- Produces: Package scripts `pnpm test`, `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:bootstrap-superadmin`; CSS theme tokens `--brand`, `--brand-hover`, `--brand-soft`, `--brand-border`, `--brand-foreground`; verified `.env.local` & `AGENTS.md`.

- [ ] **Step 1: Update `AGENTS.md` preserving both Next.js auto-generated blocks**
  Keep lines 1–17 (`nextjs-agent-rules` and `nextjs-agent-upgrade`) verbatim at the top of `AGENTS.md`, and append complete **kdkmp-hub** project rules matching Spec §5: Next.js 16 async/`cacheComponents`/`proxy.ts`, `pnpm` + TypeScript `strict: true`, Neon pooled (`DATABASE_URL`) vs direct (`DATABASE_URL_UNPOOLED`) + Drizzle migrations + no cross-schema FK to `neon_auth`, strict server-side `koperasi_id` isolation + `enabled_modules` + atomic AI credit checks, `FormData` for sensitive Server Actions, zero sensitive `console.log`, Fase 2 Vision AI ZDR policy, and `#F8FAFC` / `h-12` / modular `features/` UI conventions.

- [ ] **Step 2: Configure `.gitignore`, `.env.example`, and `.env.local`**
  - Append `!.env.example` right after `.env*` in `.gitignore`.
  - Create `.env.example` with the exact keys from Spec §6.7 (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `NEXT_PUBLIC_APP_URL=http://localhost:3000`, and empty placeholders `AI_VISION_PROVIDER=`, `AI_VISION_API_KEY=`, `AI_VISION_MODEL=`).
  - Fetch the `KDKMP-HUB` (`wispy-hill-86554262`) connection string via Neon MCP `get_connection_string`: derive `DATABASE_URL_UNPOOLED` (hostname without `-pooler`) and `DATABASE_URL` (hostname with `-pooler` suffix before `.c-5.ap-southeast-1.aws.neon.tech`), set `NEON_AUTH_BASE_URL` from `get_neon_auth_config`, generate a 32-byte random base64 `NEON_AUTH_COOKIE_SECRET` using Node `crypto.randomBytes(32).toString("base64")`, and write `.env.local` (never printing secret values in logs/chat).

- [ ] **Step 3: Install dependencies via `pnpm` and add scripts to `package.json`**
  Run:
  ```powershell
  pnpm add @neon/auth drizzle-orm pg lucide-react zod
  pnpm add -D drizzle-kit @types/pg dotenv
  ```
  Add to `package.json` `scripts`:
  - `"test": "node --test \"lib/**/*.test.ts\" \"features/**/*.test.ts\" \"components/**/*.test.ts\""`
  - `"db:generate": "drizzle-kit generate"`
  - `"db:migrate": "drizzle-kit migrate"`
  - `"db:bootstrap-superadmin": "node --env-file=.env.local db/scripts/bootstrap-superadmin.ts"`

- [ ] **Step 4: Copy Agrinas & KDKMP logos and align `app/globals.css` & `app/layout.tsx`**
  - Copy `../kopdessuba-app/public/assets/logo/agrinas.png` and `kdkmp.png` to `public/assets/logo/`.
  - Update `app/globals.css` with exact brand variables from `kopdessuba-app` (`--background: #F8FAFC`, `--foreground: #0f172a`, `--brand: oklch(48.451% 0.19719 28.039)`, `--brand-hover`, `--brand-soft`, `--brand-border`, `--brand-foreground`, `@theme inline` mappings, removing dark-mode override).
  - Update `app/layout.tsx`: `lang="id"`, metadata title `"KDKMP Hub — Platform Multi-KDKMP"`, description in Indonesian, body `bg-[#F8FAFC] text-slate-900`.

- [ ] **Step 5: Verify setup and commit**
  Run: `pnpm exec tsc --noEmit; pnpm lint; git status --short`
  Expected: TypeScript & ESLint exit 0; `.env.local` does NOT appear in `git status --short`.
  Commit:
  ```powershell
  git add AGENTS.md .gitignore .env.example package.json pnpm-lock.yaml app/globals.css app/layout.tsx public/assets/logo/
  git commit -m "chore: setup AGENTS.md, Neon env template, dependencies, logos, and base theme"
  ```

---

### Task 2: Domain Primitives, Module Switches, Format/Slug/Logo Validators & Navigation Helpers (TDD)

**Files:**
- Create: `lib/auth/modules.ts`
- Create: `lib/format.ts`
- Create: `lib/navigation.ts`
- Test: `lib/auth/modules.test.ts`
- Test: `lib/format.test.ts`
- Test: `lib/navigation.test.ts`

**Interfaces:**
- Consumes: `zod` (for strict schema validation where helpful).
- Produces:
  - `lib/auth/modules.ts`:
    - `export type ModuleKey = "dokumen" | "subsidi_warga" | "bank_jelantah" | "ai_scan"`
    - `export type EnabledModules = Record<ModuleKey, boolean>`
    - `export const MODULE_KEYS: readonly ModuleKey[]`
    - `export const DEFAULT_ENABLED_MODULES: EnabledModules` (`{ dokumen: true, subsidi_warga: false, bank_jelantah: false, ai_scan: false }`)
    - `export const MODULE_META: Record<ModuleKey, { label: string; shortLabel: string; subtitle: string; phase: 1 | 2; pathSegment?: string }>`
    - `export type KoperasiRole = "ADMIN" | "PEGAWAI"`
    - `export type GlobalRole = "SUPERADMIN" | "USER"`
    - `export type MembershipStatus = "ACTIVE" | "DISABLED"`
    - `export type InviteStatus = "PENDING" | "CLAIMED" | "REVOKED"`
    - `export type CreditEntryType = "TOPUP" | "ADJUSTMENT" | "SCAN_USAGE" | "REFUND"`
    - `export type KoperasiTimezone = "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura"`
    - `export const TIMEZONE_LABELS: Record<KoperasiTimezone, string>` (`WIB`, `WITA`, `WIT`)
    - `export function parseEnabledModules(raw: unknown): EnabledModules`
    - `export function isModuleEnabled(modules: EnabledModules, key: ModuleKey): boolean`
  - `lib/format.ts`:
    - `export type ActionResult<T> = { success: true; message: string; data: T } | { success: false; message: string; data: null }`
    - `export function normalizeEmail(raw: string): string`
    - `export function isValidEmail(raw: string): boolean`
    - `export function slugifyKoperasiName(name: string): string`
    - `export function isValidSlug(slug: string): boolean` (matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`, length 2–60)
    - `export function validateLogoUrl(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false; message: string }`
    - `export function isValidUuid(raw: string): boolean`
    - `export function formatDateTimeIndonesia(iso: string, timezone?: KoperasiTimezone): string`
  - `lib/navigation.ts`:
    - `export function resolveWorkspaceLandingPath(slug: string, modules: EnabledModules): string`
    - `export function partitionBottomNavItems<T>(items: readonly T[], maxSlots: number): { directItems: T[]; overflowItems: T[]; hasOverflow: boolean }`
    - `export function isOverflowTabActive<T extends { id: string }>(activeId: string, overflowItems: readonly T[]): boolean`

- [ ] **Step 1: Write failing unit tests for modules, format/validators, and navigation**
  - `lib/auth/modules.test.ts`: test `DEFAULT_ENABLED_MODULES` (`dokumen: true`, others `false`), `parseEnabledModules(null/undefined/{ dokumen: false, subsidi_warga: "yes" })` safely preserving booleans and defaulting missing/invalid keys.
  - `lib/format.test.ts`:
    - `normalizeEmail("  Admin@Desa.ID ") === "admin@desa.id"`
    - `slugifyKoperasiName("KDKMP Suato Baru!") === "kdkmp-suato-baru"`
    - `isValidSlug` accepts `"suato-baru"`, rejects `"a"`, `"Suato"`, `"a--b"`, `"-abc"`, `"abc-"`, 61+ chars.
    - **[Review Focus #4]** `validateLogoUrl` tests:
      ```ts
      assert.deepEqual(validateLogoUrl(""), { ok: true, value: null });
      assert.deepEqual(validateLogoUrl("/assets/logo/kdkmp.png"), { ok: true, value: "/assets/logo/kdkmp.png" });
      assert.deepEqual(validateLogoUrl("https://cdn.example.com/logo.png"), { ok: true, value: "https://cdn.example.com/logo.png" });
      assert.equal(validateLogoUrl("javascript:alert(1)").ok, false);
      assert.equal(validateLogoUrl("data:image/svg+xml,<svg/>").ok, false);
      assert.equal(validateLogoUrl("http://insecure.example.com/a.png").ok, false);
      assert.equal(validateLogoUrl("//evil.example.com/a.png").ok, false);
      ```
  - `lib/navigation.test.ts`:
    - **[Review Focus #3]** `resolveWorkspaceLandingPath` tests:
      ```ts
      assert.equal(resolveWorkspaceLandingPath("suato-baru", { dokumen: true, subsidi_warga: false, bank_jelantah: false, ai_scan: false }), "/k/suato-baru/dokumen");
      assert.equal(resolveWorkspaceLandingPath("suato-baru", { dokumen: false, subsidi_warga: true, bank_jelantah: false, ai_scan: false }), "/k/suato-baru/subsidi");
      assert.equal(resolveWorkspaceLandingPath("suato-baru", { dokumen: false, subsidi_warga: false, bank_jelantah: true, ai_scan: false }), "/k/suato-baru/jelantah");
      assert.equal(resolveWorkspaceLandingPath("suato-baru", { dokumen: false, subsidi_warga: false, bank_jelantah: false, ai_scan: false }), "/k/suato-baru/pengaturan");
      ```
    - `partitionBottomNavItems` tests for 5-slot mobile (5 items -> no overflow; 6 items -> 4 direct + 2 overflow) and 6-slot tablet (6 items -> no overflow; 7 items -> 5 direct + 2 overflow).

- [ ] **Step 2: Run tests to verify failure**
  Run: `node --test lib/auth/modules.test.ts lib/format.test.ts lib/navigation.test.ts`
  Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `lib/auth/modules.ts`, `lib/format.ts`, and `lib/navigation.ts`**
  Implement exact exported types and functions with zero Next.js runtime dependencies so Node native test runner executes cleanly.

- [ ] **Step 4: Run tests to verify pass and commit**
  Run: `pnpm test; pnpm exec tsc --noEmit`
  Expected: All tests PASS, `tsc` exits 0.
  Commit:
  ```powershell
  git add lib/auth/modules.ts lib/auth/modules.test.ts lib/format.ts lib/format.test.ts lib/navigation.ts lib/navigation.test.ts
  git commit -m "feat: add core module config, validators, and navigation helpers"
  ```

---

### Task 3: Lakebase Postgres Schema (`db/schema.ts`), Pooled Runtime Connection, Drizzle Migrations & Superadmin CLI Bootstrap

**Files:**
- Create: `drizzle.config.ts`
- Create: `db/schema.ts`
- Create: `db/index.ts`
- Create: `db/operations.ts`
- Create: `db/scripts/bootstrap-superadmin.ts`
- Generated: `db/migrations/*`

**Interfaces:**
- Consumes: `lib/auth/modules.ts` (`EnabledModules`, `DEFAULT_ENABLED_MODULES`, `KoperasiRole`, `GlobalRole`, `MembershipStatus`, `InviteStatus`, `CreditEntryType`, `KoperasiTimezone`).
- Produces:
  - `db/index.ts`: `export const db: NodePgDatabase<typeof schema>` (pooled via `DATABASE_URL`, singleton on `globalThis` in dev).
  - `db/schema.ts`: Drizzle `pgTable` exports `koperasis`, `userProfiles`, `koperasiMemberships`, `koperasiInvites`, `aiCreditLedger`, `stbSequences`, `stbDocuments`, plus inferred types (`KoperasiRow`, `UserProfileRow`, `KoperasiMembershipRow`, `KoperasiInviteRow`, `AiCreditLedgerRow`, `StbDocumentRow`, `StbItemJson`).
  - `db/operations.ts`:
    - `export async function nextStbNumberTx(tx: DbTransaction, koperasiId: string, receivedDateIso: string): Promise<string>` (atomic `INSERT ... ON CONFLICT (koperasi_id, date_key) DO UPDATE SET last_seq = stb_sequences.last_seq + 1 RETURNING last_seq` -> `"STB-YYYYMMDD-NNNN"`)
    - `export async function adjustAiScanCreditsTx(tx: DbTransaction, input: { koperasiId: string; delta: number; entryType: CreditEntryType; note: string; actorUserId: string | null; actorEmail: string }): Promise<{ ok: true; balanceAfter: number; ledgerId: string } | { ok: false; message: string }>`

- [ ] **Step 1: Create `drizzle.config.ts` targeting `DATABASE_URL_UNPOOLED`**
  Configure `schema: "./db/schema.ts"`, `out: "./db/migrations"`, `dialect: "postgresql"`, `schemaFilter: ["public"]` (so Drizzle Kit never touches `neon_auth`!), loading `.env.local` via `dotenv` and reading `process.env.DATABASE_URL_UNPOOLED!`. Fail fast if `DATABASE_URL_UNPOOLED` contains `-pooler`.

- [ ] **Step 2: Create `db/schema.ts` with all 7 tables, `uuidv7()`, checks, and indexes**
  Implement the exact schema from Spec §6.2:
  - `koperasis`: `id` (`uuid().default(sql\`uuidv7()\`).primaryKey()`), `name`, `slug` (unique + check `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 60`), `address`, `logoUrl` (`logo_url`), `timezone` (default `'Asia/Makassar'`, check in 3 Indonesian timezones), `isActive` (`is_active`), `enabledModules` (`enabled_modules` jsonb default `DEFAULT_ENABLED_MODULES`), `aiScanCredits` (`ai_scan_credits` integer default 0, check `>= 0`), `createdAt`, `updatedAt`.
  - `userProfiles` (`user_profiles`): `userId` (`user_id` uuid PK — NO FK to `neon_auth`), `email` (unique text), `fullName` (`full_name`), `globalRole` (`global_role` default `'USER'`, check `IN ('SUPERADMIN', 'USER')`), `isActive`, `createdAt`, `updatedAt`.
  - `koperasiMemberships` (`koperasi_memberships`): `id` (`uuidv7()`), `koperasiId` (FK `koperasis.id` `onDelete: "restrict"`), `userId` (FK `user_profiles.user_id` `onDelete: "cascade"`), `role` (`CHECK IN ('ADMIN', 'PEGAWAI')`), `status` (`CHECK IN ('ACTIVE', 'DISABLED')`), `assignedByUserId` (nullable FK `user_profiles.user_id` `onDelete: "set null"`), `createdAt`, `updatedAt`, plus `uniqueIndex` on `(koperasi_id, user_id)`, partial `uniqueIndex` on `(user_id)` `WHERE status = 'ACTIVE'`, and composite `index` on `(koperasi_id, status, role)`.
  - `koperasiInvites` (`koperasi_invites`): `id` (`uuidv7()`), `koperasiId`, `email`, `fullName`, `role`, `status` (`CHECK IN ('PENDING', 'CLAIMED', 'REVOKED')`), `invitedByUserId`, `claimedByUserId`, `claimedAt`, `createdAt`, plus partial `uniqueIndex` on `(email)` `WHERE status = 'PENDING'`, and composite `index` on `(koperasi_id, status, created_at DESC)`.
  - `aiCreditLedger` (`ai_credit_ledger`): `id` (`uuidv7()`), `koperasiId`, `delta` (`CHECK <> 0`), `balanceAfter` (`CHECK >= 0`), `entryType` (`CHECK IN ('TOPUP', 'ADJUSTMENT', 'SCAN_USAGE', 'REFUND')`), `note`, `actorUserId`, `actorEmail`, `createdAt`, composite index `(koperasi_id, created_at DESC)`.
  - `stbSequences` (`stb_sequences`): composite PK `(koperasi_id, date_key)`, `lastSeq` (`CHECK >= 0`).
  - `stbDocuments` (`stb_documents`): `id` (`uuidv7()`), `koperasiId`, `stbNumber`, `noDo`, `noPo`, `receivedDate` (`date`), `receivedTime`, `senderName`, `senderAddress`, `receiverName`, `items` (`jsonb().$type<StbItemJson[]>()`, check `jsonb_typeof(items) = 'array' AND jsonb_array_length(items) >= 1`), `createdByName`, `receivedByName`, `operatorUserId`, `operatorEmail`, `updatedByEmail`, `createdAt`, `updatedAt`, `voidedAt`, `voidedByEmail`, `voidReason`, plus `uniqueIndex` on `(koperasi_id, stb_number)`, composite index `(koperasi_id, received_date DESC, created_at DESC)`, and partial index `(koperasi_id, created_at DESC) WHERE voided_at IS NULL`.

- [ ] **Step 3: Create `db/index.ts`, `db/operations.ts`, and `db/scripts/bootstrap-superadmin.ts`**
  - `db/index.ts`: pooled `pg.Pool({ connectionString: process.env.DATABASE_URL })` wrapped in `drizzle(pool, { schema })` with global dev cache.
  - `db/operations.ts`: exact atomic SQL operations `nextStbNumberTx` and `adjustAiScanCreditsTx` (using `UPDATE koperasis SET ai_scan_credits = ai_scan_credits + delta, updated_at = now() WHERE id = $1 AND ai_scan_credits + delta >= 0 RETURNING ai_scan_credits` inside the transaction before inserting `ai_credit_ledger`).
  - `db/scripts/bootstrap-superadmin.ts`: reads email from `process.argv[2]`, normalizes lowercase, connects via `DATABASE_URL_UNPOOLED`, queries `SELECT id, name, email, role FROM neon_auth."user" WHERE lower(email) = $1`, exits non-zero with clear instruction if user hasn't signed up yet, otherwise upserts `public.user_profiles` with `global_role = 'SUPERADMIN', is_active = true`, and logs whether `neon_auth."user".role` is already `'admin'` (with instruction to run `Make admin` in Neon Console if not).

- [ ] **Step 4: Generate and apply Drizzle migration to Neon `KDKMP-HUB` and verify**
  Run:
  ```powershell
  pnpm db:generate
  pnpm db:migrate
  pnpm exec tsc --noEmit
  ```
  Verify with Neon MCP `get_database_tables` (`project_id: "wispy-hill-86554262"`) that all 7 `public` tables exist alongside `neon_auth` untouched.

- [ ] **Step 5: Commit**
  ```powershell
  git add drizzle.config.ts db/
  git commit -m "feat: add Drizzle Lakebase Postgres schema, migrations, and superadmin bootstrap CLI"
  ```

---

### Task 4: Neon Auth Setup, Next.js 16 `proxy.ts`, Session State Machine & Server Guards (TDD)

**Files:**
- Create: `lib/auth/server.ts`
- Create: `lib/auth/client.ts`
- Create: `lib/auth/state-machine.ts`
- Create: `lib/auth/guards.ts`
- Create: `proxy.ts`
- Create: `app/api/auth/[...path]/route.ts`
- Test: `lib/auth/state-machine.test.ts`

**Interfaces:**
- Consumes: `db/index.ts`, `db/schema.ts`, `lib/auth/modules.ts`, `lib/format.ts`, `lib/navigation.ts`, `@neon/auth/next/server`, `@neon/auth/next`.
- Produces:
  - `lib/auth/server.ts`: `export const auth = createNeonAuth({ baseUrl: process.env.NEON_AUTH_BASE_URL!, cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! } })`
  - `lib/auth/client.ts`: `export const authClient = createAuthClient()`
  - `lib/auth/state-machine.ts`:
    - `export type AuthResolutionDecision = { kind: "UNAUTHENTICATED"; redirectTo: "/auth/sign-in" } | { kind: "SUSPENDED"; reason: "USER_BANNED" | "KOPERASI_INACTIVE" | "MEMBERSHIP_DISABLED" } | { kind: "SUPERADMIN" } | { kind: "ACTIVE_MEMBER"; koperasiSlug: string; koperasiId: string; role: KoperasiRole } | { kind: "CLAIM_INVITE"; inviteId: string; koperasiId: string; koperasiSlug: string; role: KoperasiRole } | { kind: "PENDING" }`
    - `export function evaluateAuthState(input: AuthStateInput): AuthResolutionDecision`
    - `export function evaluateKoperasiGuard(input: KoperasiGuardInput): { ok: true; effectiveRole: "SUPERADMIN" | KoperasiRole; isSuperadminView: boolean } | { ok: false; code: "FORBIDDEN_TENANT" | "KOPERASI_INACTIVE" | "FORBIDDEN_ROLE" | "MODULE_DISABLED" | "NOT_FOUND"; redirectTo?: string; message: string }`
  - `lib/auth/guards.ts`:
    - `export type AuthenticatedUser = { userId: string; email: string; fullName: string; globalRole: GlobalRole; isActive: boolean }`
    - `export type KoperasiAccessContext = { user: AuthenticatedUser; koperasi: KoperasiContext; effectiveRole: "SUPERADMIN" | KoperasiRole; isSuperadminView: boolean }`
    - `export async function getResolvedAuthState(): Promise<{ user: AuthenticatedUser; decision: AuthResolutionDecision } | null>` (runs `auth.getSession()`, upserts `user_profiles`, atomically executes `CLAIM_INVITE` when `evaluateAuthState` returns `CLAIM_INVITE`!)
    - `export async function requireSuperadminPage(): Promise<AuthenticatedUser>` (redirects on fail)
    - `export async function requireSuperadminAction(): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; response: ActionResult<null> }>`
    - `export async function requireKoperasiPageAccess(opts: { slug: string; requiredRole?: KoperasiRole; requiredModule?: ModuleKey }): Promise<KoperasiPageAccessResult>`
    - `export async function requireKoperasiActionAccess(opts: { requestedSlug?: string | null; requiredRole?: KoperasiRole; requiredModule?: ModuleKey }): Promise<{ ok: true; ctx: KoperasiAccessContext } | { ok: false; response: ActionResult<null> }>`

- [ ] **Step 1: Write failing unit tests in `lib/auth/state-machine.test.ts`**
  Cover EVERY branch of Spec §6.3 + Review Focus #1 & #2:
  - Unauthenticated -> `UNAUTHENTICATED`.
  - `user_profiles.is_active === false` (even with pending invite) -> `SUSPENDED (USER_BANNED)`.
  - `globalRole === "SUPERADMIN"` -> `SUPERADMIN`.
  - `ACTIVE` membership + `koperasi.isActive === false` -> `SUSPENDED (KOPERASI_INACTIVE)`.
  - **[Review Focus #2]** `DISABLED` membership + NO `ACTIVE` membership + `PENDING` invite in another active KDKMP -> MUST return `SUSPENDED (MEMBERSHIP_DISABLED)` (never `CLAIM_INVITE`!).
  - No memberships + `PENDING` invite on active KDKMP -> `CLAIM_INVITE`.
  - No memberships + no invite (or invite on inactive KDKMP) -> `PENDING`.
  - **[Review Focus #1]** `evaluateKoperasiGuard`:
    - `ADMIN` of `desa-a` requesting `slug: "desa-b"` -> `{ ok: false, code: "FORBIDDEN_TENANT", redirectTo: "/k/desa-a/..." }`.
    - `PEGAWAI` requesting `requiredRole: "ADMIN"` -> `{ ok: false, code: "FORBIDDEN_ROLE" }`.
    - `SUPERADMIN` accessing inactive KDKMP with `dokumen: true` -> `{ ok: true, effectiveRole: "SUPERADMIN", isSuperadminView: true }`.
    - `SUPERADMIN` accessing KDKMP with `dokumen: false` and `requiredModule: "dokumen"` -> `{ ok: false, code: "MODULE_DISABLED" }` (never bypassed!).

- [ ] **Step 2: Run test to verify failure**
  Run: `node --test lib/auth/state-machine.test.ts`
  Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `lib/auth/state-machine.ts`, `lib/auth/server.ts`, `lib/auth/client.ts`, `lib/auth/guards.ts`, `proxy.ts`, and `app/api/auth/[...path]/route.ts`**
  - Before writing `proxy.ts` and `route.ts`, read `node_modules/next/dist/docs/app/getting-started/proxy.md` & `route-handlers.md`.
  - `proxy.ts` uses `auth.middleware({ loginUrl: "/auth/sign-in", publicRoutes: ["/", "/auth/sign-in", "/auth/sign-up"] })` with matcher `["/((?!_next/static|_next/image|favicon.ico|assets/).*)"]`.
  - `app/api/auth/[...path]/route.ts` exports `GET, POST, PUT, PATCH, DELETE = auth.handler()`.
  - `requireKoperasiActionAccess` strictly ignores `requestedSlug` for non-`SUPERADMIN` (only checks mismatch if provided and rejects with `"Akses ditolak."`; always resolves `koperasi_id` from the user's own `ACTIVE` membership!).

- [ ] **Step 4: Run tests & typecheck, then commit**
  Run: `pnpm test; pnpm exec tsc --noEmit`
  Expected: All tests PASS, `tsc` exits 0.
  Commit:
  ```powershell
  git add lib/auth/ proxy.ts app/api/auth/
  git commit -m "feat: add Neon Auth integration, Next.js 16 proxy, and tenant/module guards"
  ```

---

### Task 5: Auth Portal Pages (`/`, `/auth/sign-in`, `/auth/sign-up`, `/pending`, `/suspended`) & Optional Change Password

**Files:**
- Create: `features/auth/actions.ts`
- Create: `features/auth/AuthFormCard.tsx`
- Create: `features/auth/ChangePasswordCard.tsx`
- Create: `features/auth/SignOutButton.tsx`
- Create: `app/auth/sign-in/page.tsx`
- Create: `app/auth/sign-up/page.tsx`
- Create: `app/pending/page.tsx`
- Create: `app/suspended/page.tsx`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `lib/auth/server.ts`, `lib/auth/guards.ts`, `lib/navigation.ts`, `lib/format.ts`.
- Produces:
  - `features/auth/actions.ts`: `signInAction(formData: FormData): Promise<ActionResult<{ redirectTo: string }>>`, `signUpAction(formData: FormData): Promise<ActionResult<{ redirectTo: string }>>`, `signOutAction(): Promise<ActionResult<null>>`, `changePasswordAction(formData: FormData): Promise<ActionResult<null>>`.
  - `features/auth/ChangePasswordCard.tsx`: Reusable optional password-change card (`currentPassword`, `newPassword` min 8 chars, `confirmPassword`) calling `changePasswordAction` (`auth.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })`).
  - `features/auth/SignOutButton.tsx`: Reusable logout button calling `signOutAction` and redirecting to `/auth/sign-in`.

- [ ] **Step 1: Implement `features/auth/actions.ts`**
  - All 4 actions strictly take `FormData` (except `signOutAction()` which takes no sensitive input).
  - Never log `password`, `email`, or upstream raw error objects to `console.log`. Map upstream Neon Auth errors to clean Indonesian messages (invalid credentials -> `"Email atau password salah."`, duplicate email -> `"Email ini sudah terdaftar. Silakan masuk."`, `NETWORK_*` -> `"Gagal terhubung ke server autentikasi. Coba beberapa saat lagi."`).
  - After successful `signInAction` / `signUpAction`, call `getResolvedAuthState()` to compute exact post-login destination (`/superadmin`, `/k/[slug]/...`, `/pending`, or `/suspended`).

- [ ] **Step 2: Build auth UI components (`AuthFormCard`, `ChangePasswordCard`, `SignOutButton`) and pages**
  - Style cleanly matching `kopdessuba-app`: `#F8FAFC` canvas, white card `rounded-2xl border-slate-200`, logo `/assets/logo/kdkmp.png`, high-contrast `text-slate-900`, inputs `min-h-12`, primary buttons `h-12 bg-brand`.
  - Every dynamic page (`app/page.tsx`, `app/pending/page.tsx`, `app/suspended/page.tsx`, `app/auth/sign-in/page.tsx`, `app/auth/sign-up/page.tsx`) wraps its dynamic Server Component inside `<Suspense>` and calls `await connection()` — NO `export const dynamic = "force-dynamic"`.
  - `/pending` displays the user's email, explains the account is awaiting Superadmin activation, provides a `"Cek Status Lagi"` refresh button and `SignOutButton`.
  - `/suspended` displays a clear Indonesian reason (`USER_BANNED` / `KOPERASI_INACTIVE` / `MEMBERSHIP_DISABLED`) and `SignOutButton`.

- [ ] **Step 3: Verify TypeScript, lint, and Next.js 16 production build, then commit**
  Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm build`
  Expected: All exit 0 (specifically verifying `cacheComponents: true` passes static/dynamic prerender with zero `Dynamic server usage` errors!).
  Commit:
  ```powershell
  git add features/auth/ app/page.tsx app/auth/ app/pending/ app/suspended/
  git commit -m "feat: add auth portal, pending/suspended screens, and optional change password"
  ```

---

### Task 6: Shared 3-Tier Responsive Navigation Shells (`FloatingWorkspaceNav`, `WorkspaceShell`, `SuperadminShell`)

**Files:**
- Create: `components/FloatingWorkspaceNav.tsx`
- Create: `components/WorkspaceShell.tsx`
- Create: `components/SuperadminShell.tsx`

**Interfaces:**
- Consumes: `lib/navigation.ts` (`partitionBottomNavItems`, `isOverflowTabActive`), `features/auth/SignOutButton.tsx`, `features/auth/ChangePasswordCard.tsx`, `lib/auth/modules.ts`.
- Produces:
  - `export type NavIconName = "building" | "users" | "sparkles" | "file-text" | "flame" | "recycle" | "user-cog" | "settings"`
  - `export type WorkspaceNavItem = { id: string; href: string; label: string; shortLabel: string; subtitle: string; iconName: NavIconName }`
  - `components/FloatingWorkspaceNav.tsx`: `<FloatingWorkspaceNav items={...} activeId={...} ariaLabel={...} />`
  - `components/WorkspaceShell.tsx`: `<WorkspaceShell koperasi={...} user={...} effectiveRole={...} isSuperadminView={...} navItems={...}>{children}</WorkspaceShell>`
  - `components/SuperadminShell.tsx`: `<SuperadminShell user={...} pendingCount={...}>{children}</SuperadminShell>`

- [ ] **Step 1: Implement `components/FloatingWorkspaceNav.tsx`**
  Adapt `../kopdessuba-app/src/components/FloatingAdminNav.tsx` to use Next.js `<Link href={item.href}>` and string `iconName` mapping to Lucide icons, preserving:
  - Mobile (`sm:hidden`): 5-slot floating pill (`partitionBottomNavItems(items, 5)`) + `Lainnya` popup above pill.
  - Tablet (`hidden sm:block lg:hidden`): 6-slot floating pill (`partitionBottomNavItems(items, 6)`) + `Lainnya` popup if > 6.
  - `Escape` key, resize, and backdrop click close the `Lainnya` popup; `bottom-[max(0.75rem,env(safe-area-inset-bottom))]`.

- [ ] **Step 2: Implement `components/WorkspaceShell.tsx` and `components/SuperadminShell.tsx`**
  - `WorkspaceShell`:
    - Conditional top banner when `isSuperadminView`: amber-50/border-amber-200 bar showing *"Mode Superadmin — Sedang mengakses [koperasi.name]"* (or *"KDKMP Nonaktif — Mode Arsip Superadmin"* when `!koperasi.isActive`) + `<Link href="/superadmin">Kembali ke Superadmin</Link>`.
    - Desktop (`lg+`) fixed left sidebar `w-64` (`border-r border-slate-200/80 bg-white p-5`): dynamic KDKMP logo (`koperasi.logoUrl || "/assets/logo/kdkmp.png"`), `koperasi.name`, active nav `<Link>` list, optional AI Scan credit pill if `enabledModules.ai_scan`, user role badge (`Admin` / `Pegawai` / `Superadmin`), and `SignOutButton`.
    - Mobile/Tablet (`< lg`): slim sticky header + `FloatingWorkspaceNav` + main content wrapper `pb-28 lg:pb-8`.
  - `SuperadminShell`:
    - Same visual system (`#F8FAFC`, desktop `w-64` sidebar + mobile/tablet floating pill) for the 3 Superadmin routes: `Koperasi` (`/superadmin`), `Pengguna` (`/superadmin/pengguna`, with pending count badge), and `Kredit AI` (`/superadmin/kredit-ai`), plus modal trigger `"Ganti Password"` rendering `ChangePasswordCard` and `SignOutButton`.

- [ ] **Step 3: Verify TypeScript & lint, then commit**
  Run: `pnpm exec tsc --noEmit; pnpm lint`
  Expected: Exit 0.
  Commit:
  ```powershell
  git add components/
  git commit -m "feat: add 3-tier responsive WorkspaceShell, FloatingWorkspaceNav, and SuperadminShell"
  ```

---

### Task 7: Dashboard Superadmin (`/superadmin`, `/superadmin/pengguna`, `/superadmin/kredit-ai`) (TDD)

**Files:**
- Create: `features/superadmin/types.ts`
- Create: `features/superadmin/helpers.ts`
- Create: `features/superadmin/actions.ts`
- Create: `features/superadmin/KoperasiManagerPanel.tsx`
- Create: `features/superadmin/UserManagerPanel.tsx`
- Create: `features/superadmin/CreditManagerPanel.tsx`
- Create: `app/superadmin/layout.tsx`
- Create: `app/superadmin/page.tsx`
- Create: `app/superadmin/pengguna/page.tsx`
- Create: `app/superadmin/kredit-ai/page.tsx`
- Test: `features/superadmin/helpers.test.ts`

**Interfaces:**
- Consumes: `db/index.ts`, `db/schema.ts`, `db/operations.ts` (`adjustAiScanCreditsTx`), `lib/auth/server.ts` (`auth.admin.*`), `lib/auth/guards.ts` (`requireSuperadminPage`, `requireSuperadminAction`), `lib/auth/modules.ts`, `lib/format.ts`, `components/SuperadminShell.tsx`.
- Produces:
  - `features/superadmin/helpers.ts`: `validateKoperasiInput(...)`, `validateCreditAdjustmentInput(...)`, `validateCreateUserInput(...)`.
  - `features/superadmin/actions.ts` (all `FormData`, all guarded by `requireSuperadminAction()`):
    - `createKoperasiAction`, `updateKoperasiAction`, `toggleKoperasiModuleAction`, `toggleKoperasiActiveAction`
    - `approvePendingUserAction`, `createManagedUserAction`, `updateMembershipRoleAction`, `toggleMembershipStatusAction`, `transferUserKoperasiAction`, `resetUserPasswordAction`, `toggleUserBanAction`
    - `adjustAiScanCreditsAction`

- [ ] **Step 1: Write failing unit tests in `features/superadmin/helpers.test.ts`**
  - Test `validateKoperasiInput`: accepts valid name/slug/address/logoUrl/timezone; rejects invalid slug, invalid timezone, bad `logoUrl` (`javascript:...`).
  - **[Review Focus #5]** Test `validateCreditAdjustmentInput`:
    ```ts
    assert.equal(validateCreditAdjustmentInput({ currentBalance: 50, deltaRaw: "0", entryType: "TOPUP", note: "Top up" }).ok, false);
    assert.equal(validateCreditAdjustmentInput({ currentBalance: 50, deltaRaw: "-60", entryType: "ADJUSTMENT", note: "Koreksi" }).ok, false);
    assert.equal(validateCreditAdjustmentInput({ currentBalance: 50, deltaRaw: "100", entryType: "TOPUP", note: "ok" }).ok, false); // note < 3 chars
    assert.equal(validateCreditAdjustmentInput({ currentBalance: 50, deltaRaw: "-10", entryType: "TOPUP", note: "Harus positif" }).ok, false);
    assert.deepEqual(validateCreditAdjustmentInput({ currentBalance: 50, deltaRaw: "100", entryType: "TOPUP", note: "Transfer BCA" }), { ok: true, data: { delta: 100, entryType: "TOPUP", note: "Transfer BCA" } });
    ```
  - Test `validateCreateUserInput`: rejects password < 8 chars, invalid email, missing name, invalid role (`SUPERADMIN` rejected in UI flow).

- [ ] **Step 2: Run test to verify failure**
  Run: `node --test features/superadmin/helpers.test.ts`
  Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `features/superadmin/types.ts`, `helpers.ts`, and `actions.ts`**
  - `createManagedUserAction`: calls `auth.admin.createUser({ email, password, name, role: "user" })` (never assigns Neon Auth `"admin"`), then inserts `user_profiles` + `koperasi_memberships` (`ACTIVE`). If `auth.admin.createUser` fails with 403/permission error, return clean Indonesian message reminding to mark the Superadmin user as `admin` in Neon Console.
  - `transferUserKoperasiAction`: runs atomic `db.transaction` setting existing `ACTIVE` memberships for `userId` to `DISABLED`, upserting target `(targetKoperasiId, userId)` to `ACTIVE` with selected role, and revoking any `PENDING` invites for that user's email.
  - `toggleUserBanAction`: updates `user_profiles.is_active` AND calls `auth.admin.banUser` / `auth.admin.unbanUser` (rejecting self-ban!).
  - `adjustAiScanCreditsAction`: calls `adjustAiScanCreditsTx` atomically and calls `revalidatePath("/superadmin/kredit-ai")` & `revalidatePath("/superadmin")`.

- [ ] **Step 4: Implement Superadmin UI panels and App Router pages**
  - `app/superadmin/layout.tsx`: `<Suspense>` + `requireSuperadminPage()` + `SuperadminShell`.
  - `app/superadmin/page.tsx` + `KoperasiManagerPanel.tsx`: metric summary cards, `+ Tambah KDKMP` modal, per-KDKMP cards with 4 live module toggles (`Dokumen`, `Subsidi & Warga`, `Bank Jelantah`, `AI Scan`), credit badge, member/STB counts, Edit Profil modal (with explicit warning when `slug` is modified that `/k/[slug-lama]` returns 404), Active/Nonaktif toggle, and `"Buka Workspace"` link to `/k/[slug]`.
  - `app/superadmin/pengguna/page.tsx` + `UserManagerPanel.tsx`: Pending approval queue, `+ Buat Akun Langsung` modal, active/disabled users table with KDKMP filter, role switch, status toggle, `"Pindah KDKMP"` modal, `"Reset Password"` modal, and Ban/Unban button.
  - `app/superadmin/kredit-ai/page.tsx` + `CreditManagerPanel.tsx`: per-KDKMP credit balance cards, Top-Up / Penyesuaian form (`h-12`), and immutable ledger history table filterable by KDKMP.

- [ ] **Step 5: Verify tests, typecheck, and lint, then commit**
  Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
  Expected: All tests PASS, `tsc` & `eslint` exit 0.
  Commit:
  ```powershell
  git add features/superadmin/ app/superadmin/
  git commit -m "feat: add Superadmin dashboard for KDKMP, modules, users, and AI credit ledger"
  ```

---

### Task 8: KDKMP Dynamic Workspace Shell, Team Management (`/k/[slug]/tim`) & Profile (`/k/[slug]/pengaturan`) (TDD)

**Files:**
- Create: `features/team/types.ts`
- Create: `features/team/helpers.ts`
- Create: `features/team/actions.ts`
- Create: `features/team/TeamPanel.tsx`
- Create: `app/k/[slug]/(workspace)/layout.tsx`
- Create: `app/k/[slug]/(workspace)/page.tsx`
- Create: `app/k/[slug]/(workspace)/tim/page.tsx`
- Create: `app/k/[slug]/(workspace)/pengaturan/page.tsx`
- Create: `app/k/[slug]/(workspace)/subsidi/page.tsx`
- Create: `app/k/[slug]/(workspace)/jelantah/page.tsx`
- Test: `features/team/helpers.test.ts`

**Interfaces:**
- Consumes: `db/index.ts`, `db/schema.ts`, `lib/auth/guards.ts` (`requireKoperasiPageAccess`, `requireKoperasiActionAccess`), `lib/auth/modules.ts`, `lib/navigation.ts`, `components/WorkspaceShell.tsx`, `features/auth/ChangePasswordCard.tsx`.
- Produces:
  - `features/team/helpers.ts`: `evaluateTeamInviteTarget(input: TeamInviteTargetInput): TeamInviteDecision` (pure decision helper for Spec §6.3 rules).
  - `features/team/actions.ts` (all `FormData`, guarded with `requiredRole: "ADMIN"`):
    - `invitePegawaiAction(formData: FormData)`
    - `revokeInviteAction(formData: FormData)`
    - `togglePegawaiMembershipAction(formData: FormData)`

- [ ] **Step 1: Write failing unit tests in `features/team/helpers.test.ts`**
  Pin EVERY invite edge case from Spec §6.3:
  - Unknown email, no pending invite -> `CREATE_PENDING_INVITE`.
  - Existing `/pending` user (`USER`, `isActive: true`, zero memberships) -> `ACTIVATE_IMMEDIATELY`.
  - Existing `DISABLED` `PEGAWAI` in the **same** KDKMP -> `REJECT_SAME_KOPERASI_DISABLED` with explicit reactivate hint.
  - Existing `ACTIVE` member in the **same** KDKMP -> `REJECT_ALREADY_MEMBER`.
  - `SUPERADMIN`, or `ACTIVE`/`DISABLED` member in **another** KDKMP, or `PENDING` invite in **another** KDKMP -> `REJECT_GENERIC` returning the EXACT anti-enumeration message `"Email ini tidak dapat ditambahkan saat ini. Hubungi Superadmin jika perlu memindahkan akun dari KDKMP lain."`.

- [ ] **Step 2: Run test to verify failure**
  Run: `node --test features/team/helpers.test.ts`
  Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `features/team/types.ts`, `helpers.ts`, `actions.ts`, and `TeamPanel.tsx`**
  - `invitePegawaiAction`: executes `evaluateTeamInviteTarget` inside a `db.transaction` scoped to `ctx.koperasi.id` (always assigns `role: "PEGAWAI"`).
  - `revokeInviteAction`: updates `koperasi_invites` `WHERE id = $1 AND koperasi_id = $ctx.koperasi.id AND status = 'PENDING'`.
  - `togglePegawaiMembershipAction`: updates `koperasi_memberships.status` (`ACTIVE` ↔ `DISABLED`) strictly `WHERE id = $1 AND koperasi_id = $ctx.koperasi.id AND role = 'PEGAWAI'` (never touches `ADMIN`, `user_profiles.is_active`, or Neon Auth `banUser`).
  - `TeamPanel.tsx`: clean mobile-first UI showing active/disabled village members (with claim/join date & Nonaktifkan / Aktifkan Kembali buttons for `PEGAWAI`), pending invites list (with Batalkan button), and `+ Tambah Pegawai` modal (`h-12`).

- [ ] **Step 4: Build `/k/[slug]/(workspace)/*` layout and pages**
  - `app/k/[slug]/(workspace)/layout.tsx`: wraps `<Suspense>` + `await connection()`, awaits `params`, calls `requireKoperasiPageAccess({ slug })`, dynamically builds `navItems` from `ctx.koperasi.enabledModules` + `ctx.effectiveRole`, and renders `WorkspaceShell`.
  - `app/k/[slug]/(workspace)/page.tsx`: redirects to `resolveWorkspaceLandingPath(ctx.koperasi.slug, ctx.koperasi.enabledModules)`.
  - `app/k/[slug]/(workspace)/tim/page.tsx`: enforces `requiredRole: "ADMIN"`, queries members & invites for `ctx.koperasi.id`, renders `TeamPanel`.
  - `app/k/[slug]/(workspace)/pengaturan/page.tsx`: read-only KDKMP profile card (`name`, `slug`, `address`, `logo`, `timezone` label, active module badges, AI Scan credit balance when `ai_scan` ON, note that profile changes are managed by Superadmin) + `ChangePasswordCard`.
  - `app/k/[slug]/(workspace)/subsidi/page.tsx` & `jelantah/page.tsx`: enforce `requiredModule` server guard (`"subsidi_warga"` / `"bank_jelantah"`); show clean `"Modul Fase 2 — Segera Hadir"` state when ON, or `"Modul belum diaktifkan"` (+ `/superadmin` link for Superadmin) when OFF.

- [ ] **Step 5: Verify tests, typecheck, and lint, then commit**
  Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
  Expected: All tests PASS, `tsc` & `eslint` exit 0.
  Commit:
  ```powershell
  git add features/team/ "app/k/[slug]/(workspace)/"
  git commit -m "feat: add dynamic KDKMP workspace shell, team management, and profile settings"
  ```

---

### Task 9: Modul Dokumen & Surat — STB Agrinas (`/dokumen` & 1-Tab Print) + Final Verification (TDD)

**Files:**
- Create: `features/documents/stb/types.ts`
- Create: `features/documents/stb/helpers.ts`
- Create: `features/documents/stb/actions.ts`
- Create: `features/documents/stb/StbPanel.tsx`
- Create: `features/documents/stb/StbPrintDocument.tsx`
- Create: `features/documents/stb/StbPrintView.tsx`
- Create: `app/k/[slug]/(workspace)/dokumen/page.tsx`
- Create: `app/k/[slug]/(print)/dokumen/stb/[id]/print/page.tsx`
- Test: `features/documents/stb/helpers.test.ts`

**Interfaces:**
- Consumes: `db/index.ts`, `db/schema.ts`, `db/operations.ts` (`nextStbNumberTx`), `lib/auth/guards.ts`, `lib/auth/modules.ts` (`KoperasiTimezone`, `TIMEZONE_LABELS`), `lib/format.ts`, `public/assets/logo/agrinas.png`.
- Produces:
  - `features/documents/stb/helpers.ts`: `getDefaultDateAndTimeForTimezone(timezone: KoperasiTimezone, now?: Date)`, `formatStbNumber(dateKey: string, seq: number)`, `parseQuantityInput`, `formatStbQuantity`, `normalizeStbTime`, `formatStbDateIndonesian`, `validateStbPayload`, `matchesStbSearch`, `computePrintRowCount`, `shouldWarnHalfSheetOverflow`, `buildStbPrintPageTitle`, `parsePaperSize`, `parsePrintLayout`, `mapRowToStbDocument`, `sanitizeStbSearchQuery`, `getPrintSheetFrameClasses`, `hasStbItemOptionalDetails`, `hasStbOptionalSectionDetails(doc, defaultReceiverName)`.
  - `features/documents/stb/actions.ts` (all `FormData`, all enforce `requiredModule: "dokumen"`):
    - `listStbDocumentsAction(formData: FormData)`
    - `createStbDocumentAction(formData: FormData)` (`PEGAWAI`, `ADMIN`, `SUPERADMIN`)
    - `updateStbDocumentAction(formData: FormData)` (`ADMIN`, `SUPERADMIN`)
    - `voidStbDocumentAction(formData: FormData)` (`ADMIN`, `SUPERADMIN`)

- [ ] **Step 1: Write failing unit tests in `features/documents/stb/helpers.test.ts`**
  Port all assertions from `../kopdessuba-app/src/features/documents/stb/helpers.test.ts` AND add multi-tenant assertions:
  - `getDefaultDateAndTimeForTimezone` accurately computes UTC midnight rollover across `Asia/Jakarta` (+7), `Asia/Makassar` (+8), and `Asia/Jayapura` (+9).
  - `formatStbNumber("20261220", 1) === "STB-20261220-0001"` and `formatStbNumber("20261220", 42) === "STB-20261220-0042"`.
  - `hasStbOptionalSectionDetails(doc, "KDKMP Desa Maju")` returns `false` when `receiverName === "KDKMP Desa Maju"` and `true` when changed to another receiver.

- [ ] **Step 2: Run test to verify failure**
  Run: `node --test features/documents/stb/helpers.test.ts`
  Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `features/documents/stb/types.ts`, `helpers.ts`, and `actions.ts`**
  - `listStbDocumentsAction`: queries `stb_documents` scoped strictly to `eq(stbDocuments.koperasiId, ctx.koperasi.id)` with case-insensitive search across `stb_number`, `no_do`, `no_po`, `sender_name`, `receiver_name`, and `items::text` (via parameterized `ILIKE`), plus exact `totalActive` & `totalVoided` counts for `ctx.koperasi.id`.
  - `createStbDocumentAction`: validates `FormData` payload, runs `db.transaction` calling `nextStbNumberTx(tx, ctx.koperasi.id, validated.data.receivedDate)` and inserting into `stb_documents` with `koperasiId: ctx.koperasi.id`, `operatorUserId: ctx.user.userId`, `operatorEmail: ctx.user.email`.
  - `updateStbDocumentAction` & `voidStbDocumentAction`: require `requiredRole: "ADMIN"`, filter `and(eq(stbDocuments.id, id), eq(stbDocuments.koperasiId, ctx.koperasi.id), isNull(stbDocuments.voidedAt))`, preserve `stb_number` on update, require `voidReason.length >= 3` on void.

- [ ] **Step 4: Implement `StbPanel.tsx`, `StbPrintDocument.tsx`, `StbPrintView.tsx`, and the 2 App Router pages**
  - `StbPanel.tsx`: Adapt `../kopdessuba-app/src/features/documents/stb/StbPanel.tsx` cleanly for multi-tenant props (`koperasiSlug`, `koperasiName`, `timezone`, `canEditOrVoid`):
    - Riwayat Arsip STB paling depan, `+ Tambah STB` (`h-12`) compact modal with 1-tap collapsible optional details (item spec/condition/notes + sender address/receiver/signers), auto-expand on Edit, quick unit & condition chips, 1-tab `<Link href={`/k/${koperasiSlug}/dokumen/stb/${doc.id}/print`}>`, hidden `koperasiSlug` passed in `FormData` (used only for verified `SUPERADMIN`, verified/ignored for `ADMIN`/`PEGAWAI`).
  - `StbPrintDocument.tsx` & `StbPrintView.tsx`: Preserve exact Agrinas print format (`/assets/logo/agrinas.png`, `SURAT TERIMA BARANG`, 2-col info, 7-col table, 6/9 min rows, Void watermark, dynamic `@page` A4/F4 `half2`/`full`, overflow warning > 8 rows, `Lembar 1: Arsip ${koperasiName}` & `Lembar 2: Pengirim`, `Kembali` link to `/k/${koperasiSlug}/dokumen`).
  - `app/k/[slug]/(workspace)/dokumen/page.tsx`: `<Suspense>` + `await connection()`, `requireKoperasiPageAccess({ slug, requiredModule: "dokumen" })`, renders Documents header + `StbPanel` (or clear module-disabled state with `/superadmin` link if Superadmin).
  - `app/k/[slug]/(print)/dokumen/stb/[id]/print/page.tsx`: Lives OUTSIDE `(workspace)` route group so ZERO sidebar/pill/banner ever appears! Wraps `<Suspense>` + `await connection()`, awaits `params` & `searchParams`, enforces `requireKoperasiPageAccess({ slug, requiredModule: "dokumen" })`, queries `stb_documents` `WHERE id = $id AND koperasi_id = $ctx.koperasi.id`, renders `StbPrintView` or clean `StbNotFound`.

- [ ] **Step 5: Run full Phase 1 verification suite and commit**
  Run:
  ```powershell
  pnpm test
  pnpm exec tsc --noEmit
  pnpm lint
  pnpm build
  ```
  Expected: ALL unit tests PASS, TypeScript strict exits 0, ESLint exits 0, and `next build` exits 0 with zero errors or `cacheComponents` violations.
  Commit:
  ```powershell
  git add features/documents/ "app/k/[slug]/(workspace)/dokumen/" "app/k/[slug]/(print)/"
  git commit -m "feat: add multi-tenant Dokumen STB Agrinas module and 1-tab precision print"
  ```
