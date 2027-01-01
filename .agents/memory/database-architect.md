# Memory — jpf-database-architect

## Domain Ownership
- `db.mjs`, `data/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Implemented versioned migrations (`v1` baseline, `v2` indexes + `audit` immutability triggers, `v3` NGO domain tables + `FTS5` `search_index` + `deleted_at` soft-deletes).
- Enforced table/column allowlists (`assertTable`, `assertWritableColumns`, `assertQueryableColumn`) in all query helpers.
- Fixed `seedDefaults()` to safely `ALTER TABLE settings ADD COLUMN instagramReelUrl / hero_alt` if upgrading an older v1 `data/jpf.sqlite`.
- Added `queryList()`, `softDelete()`, and `backupDatabase()` (`VACUUM INTO`).

### 2026-12-29 — Supabase v4–v9 Schema Parity Audit
- **Task**: Inspected `db.mjs` (`v4`–`v9` migrations) against `supabase/migrations/001_initial_schema.sql` to design Postgres-compatible parity migration `supabase/migrations/004_sync_v4_to_v9.sql`.
- **Files Changed**: Read `db.mjs` (no changes to SQLite schema; migration authored in `supabase/migrations/004_sync_v4_to_v9.sql`).
- **Key Decisions**: Mapped SQLite `TEXT` timestamps/JSON-checked columns to Postgres `TIMESTAMPTZ` and `JSONB`, preserved `COLLATE NOCASE` uniqueness via `lower(...)` functional unique indexes (`volunteer_attendance`, `staff_invitations`), and ported `rescue_first_acknowledgement`, `owner_protect_*`, and `homepage_revisions_no_*` triggers to PL/pgSQL.
- **Open Risks/Next Steps**: Apply `004_sync_v4_to_v9.sql` to Supabase project `oueplyykbmlvalobpqdw` via `supabase_mcp`.


### 2027-01-01 — Dual-Engine SQLite + Neon Postgres Adapter
- **Task**: Enabled seamless dual-database execution so local development/tests continue using zero-dependency `node:sqlite` while Vercel serverless runs against Neon Postgres (`pg`).
- **Files Changed**: `src/db/postgres.mjs`, `db.mjs`, `package.json`.
- **Key Decisions**:
  - Kept local `node:sqlite` default whenever `DATABASE_URL` / `POSTGRES_URL` is absent; added lazy-loaded `pg` Pool (`^8.13.1`) + `AsyncLocalStorage` transaction context when Postgres is configured.
  - Added Postgres `upload_blobs` (`BYTEA`) storage helpers (`saveUploadBytes`, `readUploadBytes`, `uploadExists`, `deleteUploadBytes`) so uploaded media persists across stateless serverless invocations.
  - Added `convertRow()` normalization in `db.mjs` to restore camelCase column names (`instagramUrl`, `instagramReelUrl`, `donationsEnabled`) folded to lowercase by Postgres, keeping `donationsEnabled: false`.
- **Open Risks/Next Steps**: None; local tests and live Neon Postgres E2E checks pass.
