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


### 2027-01-01 — Vercel Production Deployment, Neon Postgres & Custom Domain Wiring
- **Task**: Deployed `jeevni-parivar-foundation` from GitHub `main` to Vercel (`prj_6kp6mKXpu27oEP4XoATJGRuJrBuK`, team `team_DhKiqs5JMlaG9WvwTDeLhKcx`), provisioned managed Postgres, configured production env vars, and attached `jeevniparivarfoundation.org`.
- **Files Changed**: `vercel.json`, `package.json`.
- **Key Decisions**:
  - Set `vercel.json` `functions["server.mjs"]` with `maxDuration: 30` and `includeFiles: "{admin/**,public/**}"` because Vercel builds `server.mjs` as the root entrypoint directly (rewrites to `api/index.mjs` were avoided so `/api/*` and static routes stay unified).
  - Provisioned free Neon Postgres `jpf-postgres` (`store_mBzIiLeTbFvbDb2w`, `region=sin1`, `plan=free_v3`) linked to the Vercel project.
  - Set `production` and `preview` environment variables (`JPF_ADMIN_EMAIL`, `JPF_ADMIN_PASSWORD`, `JPF_SECURE_COOKIE=1`, `JPF_TRUST_PROXY=1`, `JPF_ALLOWED_HOSTS` including `jeevniparivarfoundation.org`, `www.jeevniparivarfoundation.org`, `jeevni-parivar-foundation.vercel.app`, and team alias).
  - Attached and verified `jeevniparivarfoundation.org` and `www.jeevniparivarfoundation.org` (`308` redirect to apex) on the project.
  - Verified live production E2E on `https://jeevni-parivar-foundation.vercel.app` (static assets, `/health`, `/ready`, `/api/public`, enquiry submit -> admin login -> Neon Postgres read -> enquiry delete cleanup -> logout).
- **Open Risks/Next Steps**: `get_domain_config` shows external Hostinger nameservers (`lunar.dns-parking.com`, `solar.dns-parking.com`) still pointing `A` to `2.57.91.91` (`misconfigured: true`); the domain owner must update DNS at Hostinger (`@` A `216.198.79.1` / `64.29.17.1`, `www` CNAME `6ffa093733f49d82.vercel-dns-017.com.`) for `jeevniparivarfoundation.org` to resolve to Vercel and provision SSL.
