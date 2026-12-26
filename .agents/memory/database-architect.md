# Memory — jpf-database-architect

## Domain Ownership
- `db.mjs`, `data/*`

## Worklog
### 2026-12-26 — Initial Baseline
- Implemented versioned migrations (`v1` baseline, `v2` indexes + `audit` immutability triggers, `v3` NGO domain tables + `FTS5` `search_index` + `deleted_at` soft-deletes).
- Enforced table/column allowlists (`assertTable`, `assertWritableColumns`, `assertQueryableColumn`) in all query helpers.
- Fixed `seedDefaults()` to safely `ALTER TABLE settings ADD COLUMN instagramReelUrl / hero_alt` if upgrading an older v1 `data/jpf.sqlite`.
- Added `queryList()`, `softDelete()`, and `backupDatabase()` (`VACUUM INTO`).
