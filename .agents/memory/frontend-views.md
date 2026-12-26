# Memory — jpf-frontend-views

## Domain Ownership
- `public/site.js`, `public/js/main.js`, `state.js`, `api.js`, `utils.js`, `router.js`, `forms.js`, `dialogs.js`, `views/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Split monolithic `public/site.js` into 14 ES modules under `public/js/` while keeping `public/site.js` as entrypoint + re-exporter.
- Cached `searchIndex()` in `state.searchCache` and debounced `#siteSearch`, `#contentSearch`, `#rescueSearch` at 180ms.
- Fixed `postForm()` so `form.checkValidity()` runs before disabling submit button, with field-level `aria-invalid`.
- Added `#/rescue` view (`POST /api/rescue-reports` + filterable `rescue_cases` cards), `#/donate` interactive Impact Calculator + Fund Transparency bars, and `#toast` feedback.
