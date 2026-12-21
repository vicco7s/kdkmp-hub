<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## kdkmp-hub Project Rules

These rules complement the Next.js blocks above and are mandatory across all tasks in `kdkmp-hub`.

### 1. Next.js 16 Conventions
- Read the relevant documentation under `node_modules/next/dist/docs/` before writing or modifying `page.tsx`, `layout.tsx`, `route.ts`, `proxy.ts`, or Server Actions.
- Always `await` dynamic request APIs: `params`, `searchParams`, `cookies()`, and `headers()`.
- `cacheComponents: false` in `next.config.ts` is intentionally disabled for Cloudflare Workers (`workerd` / `@opennextjs/cloudflare`) compatibility (Cache Components trigger `setTimeout()` request hangs on Workers). Keep `partialPrefetching` omitted (Next.js rejects it without `cacheComponents: true`). Still wrap dynamic Server Components that read session/DB/request data in `<Suspense>` and call `await connection()` when per-request rendering is required, and avoid `export const dynamic = "force-dynamic"`.
- Use `proxy.ts` for request/auth routing guards (do **not** create `middleware.ts`).

### 2. Toolchain, Language & Modularity
- Always use `pnpm` (never `npm` or `yarn`).
- TypeScript `strict: true` is mandatory. Do **not** use `any`, unsafe casts that bypass validation, or placeholder comments that omit required logic.
- Organize domain logic cleanly under `features/` (e.g., `features/auth`, `features/superadmin`, `features/team`, `features/documents/stb`) instead of monolithic single-file panels.
- Shared infrastructure lives in `db/`, `lib/`, and `components/`.

### 3. Neon Lakebase Postgres & Drizzle ORM
- **Runtime queries** (`db/index.ts`) must use `DATABASE_URL` (pooled `-pooler` hostname).
- **Migrations & CLI scripts** (`drizzle.config.ts`, `db/scripts/*`) must use `DATABASE_URL_UNPOOLED` (direct hostname without `-pooler`).
- Manage all schema changes via `db/schema.ts` and Drizzle migrations (`pnpm db:generate`, `pnpm db:migrate`). Never run ad-hoc SQL schema edits against Postgres.
- Never create cross-schema foreign keys referencing `neon_auth` tables. Mirror identities in `public.user_profiles` using `user_id uuid PRIMARY KEY`.
- Use `uuid` primary keys with PostgreSQL 18 `uuidv7()`, `timestamptz` for timestamps, and `text` for string columns.

### 4. Multi-Tenant Isolation & Server Authorization (MANDATORY)
- Every protected Server Component, Route Handler, and Server Action must call a centralized guard from `lib/auth/guards.ts` (`requireAuthenticatedUser`, `requireSuperadmin`, or `requireKoperasiAccess`) as its first operation.
- `koperasi_id` must always be resolved server-side from the authenticated session's active `koperasi_memberships` row — **never** trust client-supplied `koperasi_id`, except for verified `SUPERADMIN` (`global_role = 'SUPERADMIN'`) operating in `/k/[slug]` companion mode or `/superadmin/*`.
- Every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on tenant-scoped tables must explicitly filter by `koperasi_id`.
- Enforce `enabled_modules` checks on the server (in both routes and Server Actions). Hiding navigation items in the UI is never sufficient authorization.
- Check and update AI Scan credit balances atomically inside a single `db.transaction` (`UPDATE koperasis SET ai_scan_credits = ai_scan_credits + $delta, updated_at = now() WHERE id = $1 AND ai_scan_credits + $delta >= 0 RETURNING ai_scan_credits` followed by an immutable insert into `ai_credit_ledger`).
- Never grant global Neon Auth `admin` role to village `ADMIN` accounts. Village `ADMIN` accounts may only manage `PEGAWAI` memberships inside their own `koperasi_id`.
- Keep all protected reads fresh from Postgres (never rely solely on cached auth session claims for `is_active`, `role`, `enabled_modules`, or `ai_scan_credits`).

### 5. Security, Sensitive Server Actions & Data Protection
- Every Server Action accepting sensitive data (`password`, `email`, `nik`, `no_kk`, `base64Image`, tokens, etc.) must accept `formData: FormData` rather than plain object arguments.
- Never log passwords, tokens, cookies, connection strings, NIK, Nomor KK, or raw images via `console.log`/`console.error`.
- Sanitize all errors returned to clients in clear Indonesian; never leak stack traces, SQL errors, or cross-tenant account existence (anti-enumeration).
- Keep print routes (e.g., `/k/[slug]/dokumen/stb/[id]/print`) outside `WorkspaceShell` using Route Groups so sidebars, floating navs, and Superadmin banners never appear on printed output.

### 6. Phase 2 Vision AI Zero Data Retention (ZDR) Policy
- Any future AI Vision OCR flow for KTP/KK must convert images to grayscale in a client-side `<canvas>` before upload.
- Send requests only to a Vision AI provider configured for Zero Data Retention (no training/no retention).
- **Strictly forbidden:** storing KTP/KK images in the database, Object Storage, filesystem, or server logs.

### 7. UI & Visual Conventions
- Use centralized semantic theme tokens defined in `app/globals.css` (`bg-canvas`, `bg-surface`, `bg-field`, `hover:bg-field-hover`, `text-ink`, `text-ink-muted`, `border-line`, `bg-brand`, `bg-brand-soft`, `bg-brand-accent`, `shadow-card`, `shadow-cta`, etc.) instead of hardcoded hex codes or brand-tinted `rgba(...)` shadows inside components.
- Built-in theme presets in `app/globals.css` (`merah` active, `forest` default CSS root, `biru`) are switched via a single `data-theme` attribute on `<html>` in `app/layout.tsx` (keep `app/manifest.ts` colors synced when switching).
- Active preset (`merah`): canvas `#FAF7F6`, surface `#FFFFFF` (`rounded-3xl`, hairline `border-line` `#EBE4E2`), soft-filled inputs `#F4EFEE`, text `#1B1213`, `--brand: #5C141E` (maroon burgundy), `--brand-accent: #F5D9A8` (soft warm gold).
- Primary CTA buttons use height `h-12` (`rounded-full`).
- 3-tier responsive navigation inside workspaces: Desktop (`lg+`) left sidebar `w-64`, Tablet (`sm`–`lg`) floating pill bottom bar (6 slots), Mobile (`< sm`) floating pill bottom bar (5 slots + `Lainnya` overflow menu). Active bottom nav icon uses the solid brand pill (`bg-brand text-white`).
- Keep KDKMP branding dynamic (`koperasi.name`, `logo_url` fallback to `/assets/logo/kdkmp.png`) and UI copy in Indonesian.
