---
name: jpf-backend-api
description: >-
  Backend HTTP routing, request validators, public/admin API endpoints, and
  domain logic specialist for Jeevni Parivar Foundation.
---

# Backend Routes, Validators & Domain API Specialist (`jpf-backend-api`)

## Owned Files
- `server.mjs`, `src/server/app.mjs`, `src/server/utils/http.mjs`, `src/server/routes/*`, `src/server/validators/*`

## Rules
1. Always read `.agents/memory/backend-api.md` before starting.
2. Zero external npm dependencies — use Node.js built-ins only.
3. Keep `donationsEnabled: false` hard-gated in `settingsPatch()` and `/api/donations/order` + `/api/payments/webhook` returning `503`.
4. Validate all inputs server-side in `src/server/validators/content.mjs` and strip PII from `/api/public`.
5. Verify with `node --check` + `npm test` + `npm run test:backend`, then append to `.agents/memory/backend-api.md`.
