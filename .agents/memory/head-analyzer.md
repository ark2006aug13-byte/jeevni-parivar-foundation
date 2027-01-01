# Head Agent Memory — Jeevni Parivar Foundation

## System Baseline (2026-12-26)
- **Architecture**: Zero-dependency Node.js (>=24) + `node:sqlite` (WAL mode, `user_version = 3`) + modular vanilla ES modules.
- **Core Constraint**: Online payments (`donationsEnabled`) are hard-gated off (`0`) until legal/merchant onboarding is approved.
- **Health Status**:
  - `npm run check`: Passing
  - `npm test`: 23/23 passing (`test/integration.test.mjs` + `test/public-render.test.mjs`)
  - `npm run test:backend`: Passing (`backend-smoke.mjs`)
  - Live local server verified on `http://127.0.0.1:3210` (note: port `4173` may be occupied if another preview instance is running).

## Recent Cross-Layer Worklog
### 2026-12-26 — Initial 4-Layer Modernization & Agent Team Setup
- Upgraded `db.mjs` to versioned migrations (v1–v3), added missing indexes, append-only `audit` triggers, `FTS5` search, `rescue_cases`, `campaigns`, and 80G-ready `donations` fields.
- Modularized `server.mjs` into `src/server/*` with `/health`, `/ready`, `/sitemap.xml`, `/api/rescue-reports`, `/api/admin/analytics`, `/api/admin/bulk/:entity`, `/api/admin/donations/:id/receipt`, and `/api/admin/backup`.
- Modularized `admin/admin.js` into `admin/js/*`, fixed `exportCsv()` CSRF & `analyst` role permissions, added SVG charts, bulk actions, image previews, audit diff viewer, and keyboard shortcuts.
- Modularized `public/site.js` into `public/js/*`, optimized hero image (`public-hero.jpg`, ~184.5 KB), fixed WCAG AA contrast & `postForm()` validation, added `#/rescue`, `#/donate` impact calculator, and `EN | हिं` toggle.
- Created persistent `.agents/` Head + 7-Specialist team with per-agent memory.

### 2026-12-26 — Cloud Provisioning & 8th Permanent Agent (`jpf-devops-deploy`)
- Added `jpf-devops-deploy` as the permanent 8th specialist in `.agents/registry.json`.
- GitHub repo live at `https://github.com/ark2006aug13-byte/jeevni-parivar-foundation`.
- Supabase Postgres (`oueplyykbmlvalobpqdw`, `ap-south-1`) provisioned and migrated cleanly.
- Railway deployment ready in repo (`Dockerfile`, `railway.json`), blocked only by Railway account trial expiry (`"Your trial has expired. Please select a plan to continue using Railway."`).

### 2026-12-30 — Phase 2 Full-Stack Audit & Improvements Completed
- Synced Supabase Postgres (`oueplyykbmlvalobpqdw`) with `db.mjs` v9 via `supabase/migrations/004_sync_v4_to_v9.sql` and added `.github/workflows/ci.yml`.
- Added `PATCH /api/admin/profile`, `GET/POST /api/admin/notifications*`, `ETag`/`304` on `/api/public`, `JPF_TRUST_PROXY=1` rate limiting, and `POST /api/rescue-reports` photo upload.
- Upgraded Admin Panel (self-service password, outbox viewer/retry, `#filterEvent`, `#filterUrgency`, 80G donation fields, campaign progress bars, Print Roster, `askConfirm()`) and Public Frontend (rescue photo upload, campaign progress cards, search indexing, removed unused `public-hero.png`).
- Verified `npm run check` (73 files), `npm test` (51/51), `npm run test:backend`, and `npm run test:restore` all passing.
