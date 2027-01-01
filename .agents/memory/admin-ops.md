# Memory — jpf-admin-ops

## Domain Ownership
- `admin/index.html`, `admin/admin.css`, `admin/admin.js`, `admin/js/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Modularized `admin/admin.js` into 14 ES modules under `admin/js/` and formatted `admin/admin.css` with `<760px` card-rows (`data-label`).
- Fixed `exportCsv()` missing `X-CSRF-Token` via `apiBlob()` and fixed `analyst` role permissions in `admin/js/rbac.js`.
- Added `rescue_cases` (Operations), `campaigns` (Content), 80G `donations` fields + `Receipt` link, and `Download DB Backup` in Settings.
- Added inline SVG analytics charts in `overview.js`, server-side search/filter/pagination + bulk actions toolbar in `table.js`/`collection.js`, `.image-preview` + `FormData` upload + `Save & next unread` + structured `audit` diff in `editor.js`, and keyboard shortcuts in `shortcuts.js`.

### 2026-12-30 — Phase 2 Admin UX & Security Parity
- Added self-service **My account & password** card (`PATCH /api/admin/profile`) for all logged-in staff roles in `admin/js/views/settings.js`.
- Added admin **Notification outbox** table (`GET /api/admin/notifications`) and **Process / Retry outbox** trigger (`POST /api/admin/notifications/retry`) in `settings.js`.
- Added `#filterEvent` on `#registrations` and `#filterUrgency` on `#rescue_cases` in `admin/js/views/collection.js` + `admin/js/state.js`.
- Added `receipt_number`, `donor_pan`, `donor_address` to `CONFIG.donations.fields` in `admin/js/config/collections.js`.
- Added `<progress>` funding bar on `campaigns` rows in `admin/js/components/table.js`, **Print roster** button in `admin/js/views/event-workspace.js`, and replaced `window.confirm()` with `askConfirm()` in `admin/js/views/staff-access.js`.
