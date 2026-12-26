# Memory — jpf-ui-ux-designer

## Domain Ownership
- `public/site.css`, `public/index.html`, `public/public-hero.jpg`, `public/media/*`, `public/js/i18n.js`

## Worklog
### 2026-12-26 — Initial Baseline
- Optimized `public-hero.png` (2.74 MB) to `public-hero.jpg` (184.5 KB, 1440px wide, JPEG quality 78).
- Formatted `public/site.css` into 11 sections; darkened `.eyebrow` and `.brand-name > span` to `#34541c` for WCAG AA contrast; improved `.page-breadcrumb` and `.footer-bottom` contrast on `--forest`.
- Switched cards to stretched-link headings (`.card-title-link::after`) for cleaner screen-reader navigation.
- Added SVG favicon, `og:image`, `og:url`, `twitter:card`, `JSON-LD` `NGO` schema, and `#langToggle` (`EN | हिं`) in `public/index.html` + `public/js/i18n.js`.
