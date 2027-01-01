# Memory — jpf-devops-deploy

## Domain Ownership
- `railway.json`, `Dockerfile`, `.gitignore`, `.env.example`, `supabase/migrations/*`, `.github/*`

## Worklog
### 2026-12-26 — Initialized as Permanent 8th Specialist
- Created by `jpf-head-analyzer` to handle GitHub repo setup, Supabase Postgres schema/migrations, Railway backend deployment, and future Vercel frontend integration.

### 2026-12-26 — GitHub, Supabase & Railway Setup
- **GitHub**: Initialized `main` branch and pushed 94 files to `https://github.com/ark2006aug13-byte/jeevni-parivar-foundation`.
- **Supabase**: Created active project `jeevni-parivar-foundation` (`oueplyykbmlvalobpqdw`, region `ap-south-1`, URL `https://oueplyykbmlvalobpqdw.supabase.co`). Applied `001_initial_schema.sql`, `002_indexes_rls_triggers.sql`, and `003_seed_defaults.sql` (22 tables, indexes, append-only `audit` triggers, RLS policies, and 5 core programs; `donationsEnabled = 0`).
- **Railway**: Added `Dockerfile` and `railway.json`, updated `server.mjs` (`PORT`/`0.0.0.0`) and `security.mjs` (`RAILWAY_PUBLIC_DOMAIN`). Blocked at `create-project`: Railway returned `"Your trial has expired. Please select a plan to continue using Railway."`

### 2026-12-29 — Supabase v4–v9 Sync Migration & GitHub Actions CI
- **Task**: Created `supabase/migrations/004_sync_v4_to_v9.sql` for Postgres schema parity (`v4`–`v9`) and `.github/workflows/ci.yml` for automated Node.js 24 verification.
- **Files Changed**: `supabase/migrations/004_sync_v4_to_v9.sql`, `.github/workflows/ci.yml`.
- **Key Decisions**:
  - `004_sync_v4_to_v9.sql` uses idempotent `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ON CONFLICT (id) DO NOTHING`, PL/pgSQL triggers, and enables RLS on all 14 new tables (with public read-only policy only for enabled `featured_event`).
  - `.github/workflows/ci.yml` runs on `push` and `pull_request` to `main` with Node.js 24, executing `npm run check`, `npm test`, `npm run test:backend`, and `npm run test:restore`.
- **Open Risks/Next Steps**: `004_sync_v4_to_v9.sql` is ready to apply to Supabase (`oueplyykbmlvalobpqdw`) via `supabase_mcp`.
