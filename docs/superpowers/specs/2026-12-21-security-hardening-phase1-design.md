# Security Hardening Phase 1 Design (`kdkmp-hub`)

Date: 2026-12-21
Status: Approved (Approach A + Option 3 for `/desa/[slug]`)

## Intent & Why

Before exposing `kdkmp-hub` to public internet traffic, close the highest-risk web application vulnerabilities identified during the initial security review without introducing third-party services or breaking existing multi-tenant workflows.

## Approaches Considered

1. **Approach A — Focused Critical Hardening (Zero New External Services)** *(Selected)*
   - Harden HTTP security headers/CSP, public portal `/desa/[slug]` rate limiting and NIK masking, invite auto-claim email verification, bulk PII export authorization/rate limits, QR poster origin/rendering, `.xlsx` zip-bomb safety checks, and Vision AI cooldown/ZDR compliance using existing Next.js + Neon Lakebase Postgres infrastructure.
   - *Trade-off:* Fast risk reduction with zero new infrastructure cost; deeper audits of remaining modules can follow separately.
2. **Approach B — Full Exhaustive Codebase Audit Before Any Fixes**
   - Audit 100% of remaining modules and dependency CVEs first before writing fixes.
   - *Trade-off:* Most comprehensive upfront, but leaves critical public-facing weaknesses open longer.
3. **Approach C — Approach A + External Anti-Bot / Edge Rate Limiting**
   - Add Cloudflare Turnstile and/or Upstash Redis alongside Approach A.
   - *Trade-off:* Strongest bot mitigation at high traffic, but requires third-party accounts, secrets, and setup.

## Public Portal `/desa/[slug]` Decision

- **Option 3 selected:** Keep lookup strictly by 16-digit NIK only (no public name search).
- Display `fullName` unmasked as requested, and display `nikMasked` (`••••••••••••XXXX`) so sensitive identifiers are never echoed back in full.

## Scope (6 Hardening Items)

1. **HTTP Security Headers & CSP** (`next.config.ts`): `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (allowing `camera=(self)` for Vision AI OCR), `Strict-Transport-Security`, `Content-Security-Policy` (omitting `'unsafe-eval'` in production), and `X-Robots-Tag: noindex, nofollow` for `/k/:path*`, `/superadmin/:path*`, and `/desa/:path*`.
2. **Public Portal Hardening** (`db/schema.ts`, `lib/security/rate-limit.ts`, `features/subsidy/actions.ts`, `features/subsidy/PublicQuotaChecker.tsx`): Replace in-memory `Map` with atomic Postgres `security_rate_limits` (8/min per IP+slug and 60/hour per IP), harden IP extraction, neutralize error messages, and return `nikMasked`.
3. **Invite Auto-Claim Hardening** (`lib/auth/guards.ts`, `features/auth/actions.ts`): Require `sessionUser.emailVerified === true` before auto-claiming `PENDING` village invites on sign-in/sign-up.
4. **Bulk PII Export Authorization & Rate Limit** (`app/api/k/[slug]/export/[kind]/route.ts`, `features/subsidy/SubsidiWorkspaceClient.tsx`, `features/subsidy/DataWargaTab.tsx`, `features/subsidy/RiwayatLpjTab.tsx`): Require `ADMIN` (or `SUPERADMIN`) for `warga` and `subsidi-lpj` exports, hide download buttons from `PEGAWAI`, and rate limit exports to 10 requests per 5 minutes per user.
5. **QR Poster Origin & Safe Rendering** (`app/k/[slug]/(print)/subsidi/poster-qr/page.tsx`, `features/subsidy/PosterQrPrintView.tsx`): Resolve canonical origin from validated `NEXT_PUBLIC_APP_URL` (never trust `x-forwarded-host`), and render QR as `<img>` from `QRCode.toDataURL` instead of `dangerouslySetInnerHTML`.
6. **`.xlsx` Import Zip-Bomb Protection & Vision AI ZDR/Cooldown** (`lib/export/import-warga.ts`, `features/subsidy/vision-actions.ts`): Validate ZIP magic bytes, entry count (max 200), and total uncompressed size (max 20 MB) before `ExcelJS` loads uploaded buffers. Remove Vision AI RAM cache of parsed NIK/KK PII (strict ZDR) and enforce cooldown via `security_rate_limits`.

## Non-Goals

- Adding external services (Turnstile, Redis, WAF).
- Rewriting unrelated modules outside the 6 critical items.
- Adding public name-based search on `/desa/[slug]`.
