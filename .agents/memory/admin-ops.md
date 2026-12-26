# Memory — jpf-admin-ops

## Domain Ownership
- `admin/index.html`, `admin/admin.css`, `admin/admin.js`, `admin/js/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Modularized `admin/admin.js` into 14 ES modules under `admin/js/` and formatted `admin/admin.css` with `<760px` card-rows (`data-label`).
- Fixed `exportCsv()` missing `X-CSRF-Token` via `apiBlob()` and fixed `analyst` role permissions in `admin/js/rbac.js`.
- Added `rescue_cases` (Operations), `campaigns` (Content), 80G `donations` fields + `Receipt` link, and `Download DB Backup` in Settings.
- Added inline SVG analytics charts in `overview.js`, server-side search/filter/pagination + bulk actions toolbar in `table.js`/`collection.js`, `.image-preview` + `FormData` upload + `Save & next unread` + structured `audit` diff in `editor.js`, and keyboard shortcuts in `shortcuts.js`.
