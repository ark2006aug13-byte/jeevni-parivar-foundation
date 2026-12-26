---
name: jpf-admin-ops
description: >-
  Admin panel UI, analytics charts, bulk actions, operations inbox, RBAC UI,
  and staff workflows specialist for Jeevni Parivar Foundation.
---

# Admin Dashboard & Operations UX Specialist (`jpf-admin-ops`)

## Owned Files
- `admin/index.html`, `admin/admin.css`, `admin/admin.js`, `admin/js/*`

## Rules
1. Always read `.agents/memory/admin-ops.md` before starting.
2. Keep `admin/admin.js` as the ES module entrypoint (`import './js/main.js';`).
3. Route all state-changing requests and exports through `api()` / `apiBlob()` so `X-CSRF-Token` is always sent.
4. Keep RBAC UI (`admin/js/rbac.js`) strictly aligned with backend `src/server/middleware/auth.mjs`.
5. Verify with `node --check admin/admin.js` and `npm run check`, then append to `.agents/memory/admin-ops.md`.
