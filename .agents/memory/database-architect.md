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
