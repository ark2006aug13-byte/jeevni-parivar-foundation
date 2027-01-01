# Memory — jpf-backend-api

## Domain Ownership
- `server.mjs`, `src/server/app.mjs`, `src/server/utils/http.mjs`, `src/server/routes/*`, `src/server/validators/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Split `server.mjs` into modular ES modules under `src/server/` with graceful `SIGINT`/`SIGTERM` shutdown.
- Added `GET /health`, `GET /ready`, `GET /sitemap.xml`, `POST /api/rescue-reports` (`JPF-RES-XXXX` + deduplication), and PII-stripped `rescue_cases` + `campaigns` in `GET /api/public`.
- Added queryable `GET /api/admin/:entity` (`queryList`), `POST /api/admin/bulk/:entity`, `GET /api/admin/analytics`, `GET /api/admin/donations/:id/receipt`, and `POST /api/admin/backup`.

### 2026-12-29 — Profile, Notification Outbox, Public ETag & Rescue Photo Upload
- **Files Changed**: `src/server/utils/upload.mjs`, `src/server/routes/admin.mjs`, `src/server/routes/public.mjs`, `test/integration.test.mjs`
- **Key Decisions**:
  - Added `PATCH /api/admin/profile` for any active authenticated staff user to update `password_hash` (15–128 chars) and optional `name`, rotating the session token and revoking prior sessions.
  - Added `GET /api/admin/notifications` (paginated `notification_outbox` items + status counts) and `POST /api/admin/notifications/retry` (admin-only, optional `ids`/`resetFailed` reset + `processNotificationBatch(db)`).
  - Added strong `ETag` (`hash(payload).slice(0, 32)`) and `304 Not Modified` handling with `Cache-Control: public, max-age=0, must-revalidate` on `GET /api/public`.
  - Extended `POST /api/rescue-reports` to accept `multipart/form-data` or JSON base64 `photo` (PNG/JPEG/WEBP, max 5 MB), storing into `UPLOAD_DIR` + `uploads` and setting `rescue_cases.image_url` while keeping JSON-only submissions identical.
- **Open Risks/Next Steps**: None; all 51 tests and `test:backend` pass.


### 2027-01-01 — Async DB Conversion & Serverless Static/Upload Serving
- **Task**: Converted HTTP routing and backend domain/service modules to async/await for dual-engine DB compatibility and verified Vercel production request paths.
- **Files Changed**: `server.mjs`, `src/server/app.mjs`, `src/server/routes/public.mjs`, `src/server/routes/admin.mjs`, `src/server/validators/content.mjs`, `src/server/services/*`.
- **Key Decisions**:
  - Converted all DB-calling route handlers, validators, and background/export helpers to `await` async `db.mjs` methods.
  - Updated `/uploads/` handling in `src/server/app.mjs` to stream from database-backed upload storage when running on Postgres.
  - Verified live Vercel routes (`/`, `/admin/`, `/health`, `/ready`, `/api/public`, `POST /api/enquiries`, admin login/overview/analytics/users/enquiries/delete/logout).
- **Open Risks/Next Steps**: Email delivery (`POST /api/enquiries`) logs/reports that email delivery is not configured until SMTP credentials are supplied; no blocking API issues.
