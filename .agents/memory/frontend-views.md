# Memory — jpf-frontend-views

## Domain Ownership
- `public/site.js`, `public/js/main.js`, `state.js`, `api.js`, `utils.js`, `router.js`, `forms.js`, `dialogs.js`, `views/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Split monolithic `public/site.js` into 14 ES modules under `public/js/` while keeping `public/site.js` as entrypoint + re-exporter.
- Cached `searchIndex()` in `state.searchCache` and debounced `#siteSearch`, `#contentSearch`, `#rescueSearch` at 180ms.
- Fixed `postForm()` so `form.checkValidity()` runs before disabling submit button, with field-level `aria-invalid`.
- Added `#/rescue` view (`POST /api/rescue-reports` + filterable `rescue_cases` cards), `#/donate` interactive Impact Calculator + Fund Transparency bars, and `#toast` feedback.

### 2026-12-30 — Phase 2 Public Frontend Enhancements
- Added optional rescue photo upload (`<input type="file" name="photo">`) to `rescueForm()` in `public/js/views/rescue.js` and `FormData` multipart submission in `public/js/forms.js`.
- Added `campaignsProgressHtml()` on `#/donate` (`public/js/views/donate.js`) and indexed `campaigns` + `rescue_cases` in `searchIndex()` (`public/js/dialogs.js`).
- Removed unused 2.74 MB `public/public-hero.png` (replaced by optimized `public/public-hero.jpg`).


### 2026-12-30 — Bilingual Views, Campaign Progress Cards, Search Indexing & Rescue Photo Upload
- **Task**: Wire Hindi i18n across all views/utils/forms, render active campaign progress cards on `#/donate` & `#/impact`, index campaigns/rescue cases in search, and add optional multipart rescue photo upload.
- **Files Changed**:
  - `public/js/utils.js`: Updated `formatDate()` to use `getLang() === 'hi' ? 'hi-IN' : 'en-IN'` and localized `banner()`, `conceptImage()`, `instagramPanel()`, `contactDetails()`.
  - `public/js/api.js`: Extracted `parseSubmitResponse()` and added `submitFormData()` for `multipart/form-data` submissions without setting `Content-Type` manually.
  - `public/js/forms.js`: Localized form labels/consent/validation/status messages and updated `postForm()` to submit `FormData` via `submitFormData()` when `rescue` has a selected `photo` file.
  - `public/js/dialogs.js`: Indexed `campaigns` (`#/donate`) and published `rescue_cases` (`#/rescue`) in `searchIndex()`, and localized search empty state / lightbox fallback.
  - `public/js/views/home.js`, `programs.js`, `content.js`, `static.js`: Wired `t()` across all templates and filters.
  - `public/js/views/rescue.js`: Added optional `<input type="file" name="photo" accept="image/png,image/jpeg,image/webp">` to `rescueForm()` and localized filters/labels while preserving status filter option values.
  - `public/js/views/donate.js`: Added `campaignsSectionHtml()` rendering active published `state.data.campaigns` with INR progress bars on `#/donate` and `#/impact`.
- **Key Decisions**: Reused `.calc-card`, `.fund-bar-track`, `.fund-bar-fill`, and `.content-grid` for campaign cards; kept JSON submission path when no rescue photo is selected.
- **Open Risks/Next Steps**: None; `node --check` and `npm test` (51/51) pass.
