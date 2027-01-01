import { audit, qAll } from '../../../db.mjs';
import { can, requireUser } from '../middleware/auth.mjs';
import { rate } from '../middleware/security.mjs';
import { body, fail } from '../utils/http.mjs';

export const exportColumns = {
  programs: ['id', 'title', 'slug', 'published', 'created_at'],
  projects: ['id', 'title', 'program_id', 'date', 'status', 'published', 'created_at'],
  events: ['id', 'title', 'program_id', 'date', 'capacity', 'status', 'published', 'created_at'],
  media: ['id', 'type', 'program_id', 'consent_confirmed', 'published', 'created_at'],
  stories: ['id', 'published', 'consent_confirmed', 'created_at'],
  metrics: ['id', 'label', 'value', 'unit', 'period', 'published', 'created_at'],
  documents: ['id', 'published', 'created_at'],
  team: ['id', 'published', 'consent_confirmed', 'created_at'],
  policies: ['id', 'slug', 'published', 'created_at'],
  rescue_cases: ['id', 'case_code', 'urgency', 'status', 'consent_confirmed', 'published', 'created_at'],
  campaigns: ['id', 'slug', 'title', 'program_id', 'goal_amount', 'raised_amount', 'status', 'published', 'created_at'],
  applications: ['id', 'role', 'program_id', 'status', 'consent', 'created_at'],
  enquiries: ['id', 'status', 'consent', 'created_at'],
  registrations: ['id', 'event_id', 'status', 'consent', 'created_at'],
  donations: ['id', 'amount', 'currency', 'status', 'created_at']
};

export function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^\s*[=+\-@\t\r\n]/.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}

export async function exportCsv(req, res, user, entity) {
  if (!Object.hasOwn(exportColumns, entity) || !can(user, entity) || user.role === 'analyst') {
    fail(403, 'Export permission required.');
  }
  rate(req, 'exports', 10, 60 * 1000);
  const input = await body(req, 512 * 1024);
  const currentUser = await requireUser(req);
  if (currentUser.id !== user.id || !can(currentUser, entity) || currentUser.role === 'analyst') {
    fail(403, 'Export permission required.');
  }
  if (
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > 10000 ||
    input.ids.some((id) => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))
  ) {
    fail(400, 'Select between 1 and 10,000 valid record IDs.');
  }

  const ids = [...new Set(input.ids)];
  const cols = exportColumns[entity];
  const rows = new Map();

  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    for (const row of await qAll(
      `SELECT ${cols.join(',')} FROM ${entity} WHERE deleted_at IS NULL AND id IN (${batch.map(() => '?').join(',')})`,
      ...batch
    )) {
      rows.set(row.id, row);
    }
  }

  if (!rows.size) {
    fail(404, 'No matching records. Refresh the list and try again.');
  }

  const lines = [cols.map(csvCell).join(',')];
  for (const id of ids) {
    const row = rows.get(id);
    if (row) {
      lines.push(
        cols
          .map((key) =>
            csvCell(
              key === 'amount'
                ? row[key] / 100
                : ['published', 'consent', 'consent_confirmed'].includes(key)
                  ? row[key]
                    ? 'Yes'
                    : 'No'
                  : row[key]
            )
          )
          .join(',')
      );
    }
  }

  await audit(currentUser, 'export', entity, null, JSON.stringify({ rows: rows.size, redacted: true }));
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="jpf-${entity}-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
    'X-Export-Rows': String(rows.size)
  });
  res.end('\uFEFF' + lines.join('\r\n'));
}
