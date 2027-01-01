# Memory — jpf-backend-security

## Domain Ownership
- `src/server/middleware/*`, `src/server/services/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Extracted `security.mjs` (`headers`, `hostAllowed` with `JPF_ALLOWED_HOSTS`, `verifyOrigin`, `rate` with 60s stale-entry sweep, conditional `Strict-Transport-Security`).
- Extracted `auth.mjs` (`analyst` granted read-only access to `contentEntities` and `campaigns`, blocked from PII/users/exports).
- Extracted `logger.mjs` (structured JSON request logs, silenced when `JPF_QUIET=1`) and `services/export.mjs` (redacted CSV exports including `rescue_cases` & `campaigns`).
- Added `multipart/form-data` upload support and orphan upload cleanup on `DELETE /api/admin/media/:id`.

### 2026-12-29 — Trusted Proxy Rate Limiting & Rescue Upload Validation
- **Files Changed**: `src/server/middleware/security.mjs`, `src/server/utils/upload.mjs`, `test/security-controls.test.mjs`
- **Key Decisions**:
  - Updated `rate()` in `security.mjs` with `clientIp(req)` using `node:net` `isIP()` to extract the first valid IP from `X-Forwarded-For` only when `JPF_TRUST_PROXY=1`.
  - Extracted shared `detectUpload`, `parseMultipartForm`, and `parseMultipartUpload` into `src/server/utils/upload.mjs` so both admin media uploads and public rescue photo uploads share identical magic-byte validation.
  - Preserved private-by-default access on `rescue_cases.image_url` (`/uploads/` restricted to `admin`/`coordinator` with `Cache-Control: no-store`).
- **Open Risks/Next Steps**: None; all 51 tests and `test:backend` pass.


### 2027-01-01 — Vercel Host Allowlist, Proxy Trust & HTTPS Session Cookie Hardening
- **Task**: Updated host, origin, and cookie security middleware for Vercel deployments and custom domain `jeevniparivarfoundation.org`.
- **Files Changed**: `src/server/middleware/security.mjs`, `src/server/middleware/auth.mjs`.
- **Key Decisions**:
  - Extended `hostAllowed()` and origin checks for `VERCEL=1`, `jeevniparivarfoundation.org`, `www.jeevniparivarfoundation.org`, and configured `JPF_ALLOWED_HOSTS`.
  - Ensured HTTPS `Secure` cookies (`JPF_SECURE_COOKIE=1`) and proxy IP extraction (`JPF_TRUST_PROXY=1`) work cleanly behind Vercel's edge proxy.
  - Verified admin cookie auth + CSRF token + origin validation live on `https://jeevni-parivar-foundation.vercel.app`.
- **Open Risks/Next Steps**: Advise owner to rotate the initial bootstrap admin password (`JPF_ADMIN_PASSWORD` / in-app profile) after first login; once Hostinger DNS points to Vercel, confirm `jeevniparivarfoundation.org` TLS + cookie domain behavior.
