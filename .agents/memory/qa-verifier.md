# Memory — jpf-qa-verifier

## Domain Ownership
- `test/*`, `backend-smoke.mjs`, `package.json`

## Worklog
### 2026-12-26 — Initial Baseline
- Updated `test/public-render.test.mjs` to import modular `public/site.js` ES exports directly (6/6 tests passing, including `rescue()` and `donate()`).
- Extended `test/integration.test.mjs` to cover `/health`, `/ready`, `/sitemap.xml`, `/api/rescue-reports` + PII stripping, `/api/admin/analytics`, `/api/admin/bulk/enquiries`, `/api/admin/donations/:id/receipt`, and `/api/admin/backup` (17/17 tests passing).
- Verified `npm run check`, `npm test` (23/23), and `npm run test:backend` all pass.
