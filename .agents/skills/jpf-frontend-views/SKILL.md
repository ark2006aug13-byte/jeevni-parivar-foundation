---
name: jpf-frontend-views
description: >-
  Public website routes, forms, search/lightbox dialogs, rescue portal, and
  impact/donation views specialist for Jeevni Parivar Foundation.
---

# Public Routes, Forms & Interactive Views Specialist (`jpf-frontend-views`)

## Owned Files
- `public/site.js`, `public/js/main.js`, `public/js/state.js`, `public/js/api.js`, `public/js/utils.js`, `public/js/router.js`, `public/js/forms.js`, `public/js/dialogs.js`, `public/js/views/*`

## Rules
1. Always read `.agents/memory/frontend-views.md` before starting.
2. Preserve `public/site.js` as the ES module entrypoint and re-export pure functions used by `test/public-render.test.mjs`.
3. Escape all user/DB content with `esc()` and validate external URLs with `safeUrl()` / `instagramUrl()`.
4. Keep `donationsEnabled: false` safety notice intact on `#/donate`.
5. Verify with `node --check public/site.js` and `npm test`, then append to `.agents/memory/frontend-views.md`.
