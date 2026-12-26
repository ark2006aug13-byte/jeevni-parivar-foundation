# Memory — jpf-backend-api

## Domain Ownership
- `server.mjs`, `src/server/app.mjs`, `src/server/utils/http.mjs`, `src/server/routes/*`, `src/server/validators/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Split `server.mjs` into modular ES modules under `src/server/` with graceful `SIGINT`/`SIGTERM` shutdown.
- Added `GET /health`, `GET /ready`, `GET /sitemap.xml`, `POST /api/rescue-reports` (`JPF-RES-XXXX` + deduplication), and PII-stripped `rescue_cases` + `campaigns` in `GET /api/public`.
- Added queryable `GET /api/admin/:entity` (`queryList`), `POST /api/admin/bulk/:entity`, `GET /api/admin/analytics`, `GET /api/admin/donations/:id/receipt`, and `POST /api/admin/backup`.
