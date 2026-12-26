# Memory — jpf-backend-security

## Domain Ownership
- `src/server/middleware/*`, `src/server/services/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Extracted `security.mjs` (`headers`, `hostAllowed` with `JPF_ALLOWED_HOSTS`, `verifyOrigin`, `rate` with 60s stale-entry sweep, conditional `Strict-Transport-Security`).
- Extracted `auth.mjs` (`analyst` granted read-only access to `contentEntities` and `campaigns`, blocked from PII/users/exports).
- Extracted `logger.mjs` (structured JSON request logs, silenced when `JPF_QUIET=1`) and `services/export.mjs` (redacted CSV exports including `rescue_cases` & `campaigns`).
- Added `multipart/form-data` upload support and orphan upload cleanup on `DELETE /api/admin/media/:id`.
