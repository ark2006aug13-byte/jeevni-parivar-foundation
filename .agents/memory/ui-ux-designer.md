# Memory — jpf-ui-ux-designer

## Domain Ownership
- `public/site.css`, `public/index.html`, `public/public-hero.jpg`, `public/media/*`, `public/js/i18n.js`

## Worklog
### 2026-12-26 — Initial Baseline
- Optimized `public-hero.png` (2.74 MB) to `public-hero.jpg` (184.5 KB, 1440px wide, JPEG quality 78).
- Formatted `public/site.css` into 11 sections; darkened `.eyebrow` and `.brand-name > span` to `#34541c` for WCAG AA contrast; improved `.page-breadcrumb` and `.footer-bottom` contrast on `--forest`.
- Switched cards to stretched-link headings (`.card-title-link::after`) for cleaner screen-reader navigation.
- Added SVG favicon, `og:image`, `og:url`, `twitter:card`, `JSON-LD` `NGO` schema, and `#langToggle` (`EN | हिं`) in `public/index.html` + `public/js/i18n.js`.


### 2026-12-30 — Full Hindi (HI) Localization & Hero Asset Cleanup
- **Task**: Complete Hindi (`hi`) translations across all public views/forms/dialogs/footer and remove unused `public/public-hero.png`.
- **Files Changed**:
  - `public/js/i18n.js`: Expanded `en`/`hi` dictionary for all views (`about`, `programs`, `content`, `rescue`, `donate`, `static`), `forms.js`, `dialogs.js`, and footer/dialog labels; added `data-i18n-placeholder` support in `applyStaticTranslations()`.
  - `public/index.html`: Added `data-i18n` / `data-i18n-placeholder` attributes to footer links, `#searchDialog`, and `#lightbox`.
  - `public/public-hero.png`: Deleted unused 2.74 MB PNG asset (retained optimized `public/public-hero.jpg`).
- **Key Decisions**: Preserved all English fallback defaults in `t(key, fallback)` so `test/public-render.test.mjs` and SSR/default rendering remain identical in English.
- **Open Risks/Next Steps**: None; `node --check` and `npm test` (51/51) pass.
