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
