import { audit, monthExpr, operationsEntities, qAll, qGet, qRun, trans } from '../../../db.mjs';
import { can, requireUser } from '../middleware/auth.mjs';
import { body, fail, json } from '../utils/http.mjs';

const REPORT_ENTITIES = [...operationsEntities, 'rescue_cases'];
const DAY_MS = 24 * 60 * 60 * 1000;
const BASE = '/api/admin/reports/operations';
const HISTORY = `${BASE}/history`;
const HISTORY_LIMIT = 50;
const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function requireReportAccess(user) {
  if (!REPORT_ENTITIES.every((entity) => can(user, entity))) fail(403, 'Operations report access is restricted.');
}

function reportDate(params, field) {
  const values = params.getAll(field);
  const date = values[0];
  if (values.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-')) {
    fail(400, `Enter one ${field} date in YYYY-MM-DD format.`);
  }
  const midnight = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) {
    fail(400, `Enter a valid ${field} calendar date.`);
  }
  return date;
}

function reportRange(params) {
  const from = reportDate(params, 'from');
  const to = reportDate(params, 'to');
  if (from > to) fail(400, 'The end date must be on or after the start date.');
  const start = new Date(`${from}T00:00:00+05:30`).toISOString();
  const end = new Date(Date.parse(`${to}T00:00:00+05:30`) + DAY_MS).toISOString();
  return { from, to, start, end };
}

async function rowsInRange(start, end, monthly = false) {
  const month = monthly ? `, ${monthExpr('created_at')} AS month` : '';
  const grouping = monthly ? 'status, month' : 'status';
  const params = [];
  const query = REPORT_ENTITIES.map((entity) => {
    params.push(start, end);
    return `
    SELECT '${entity}' AS entity, status, COUNT(*) AS count${month}
    FROM ${entity}
    WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?
    GROUP BY ${grouping}`;
  }).join(' UNION ALL ');
  return qAll(`${query} ORDER BY ${grouping}`, ...params);
}

export async function operationsReport(user, params) {
  requireReportAccess(user);
  const { from, to, start, end } = reportRange(params);
  const rows = await rowsInRange(start, end);
  const sections = REPORT_ENTITIES.map((entity) => {
    const byStatus = rows.filter((row) => row.entity === entity).map(({ status, count }) => ({ status, count: Number(count) }));
    return { entity, total: byStatus.reduce((total, row) => total + row.count, 0), byStatus };
  });
  return { from, to, timeZone: 'Asia/Kolkata', generatedAt: new Date().toISOString(), sections };
}

const OUTCOMES = {
  applications: ['accepted', 'completed'],
  enquiries: ['resolved'],
  registrations: ['attended'],
  rescue_cases: ['released']
};

export async function operationsAnalyticsData(user, params) {
  requireReportAccess(user);
  const { from, to, start, end } = reportRange(params);
  if (Date.parse(end) - Date.parse(start) > 366 * DAY_MS) fail(400, 'Choose an analytics range of at most 366 days.');
  const rows = await rowsInRange(start, end, true);
  const series = [];
  const cursor = new Date(`${from.slice(0, 7)}-01T00:00:00.000Z`);
  let month = from.slice(0, 7);
  while (month <= to.slice(0, 7)) {
    series.push({
      month,
      sections: REPORT_ENTITIES.map((entity) => {
        const records = rows.filter((row) => row.month === month && row.entity === entity);
        return {
          entity,
          submitted: records.reduce((sum, row) => sum + Number(row.count), 0),
          outcome: records.reduce((sum, row) => sum + (OUTCOMES[entity].includes(row.status) ? Number(row.count) : 0), 0)
        };
      })
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    if (cursor.getUTCFullYear() > 9999) break;
    month = cursor.toISOString().slice(0, 7);
  }
  return { from, to, timeZone: 'Asia/Kolkata', outcomes: OUTCOMES, series, traffic: 'unconfigured', performance: 'unconfigured' };
}

const savedRow = (id) => qGet('SELECT * FROM operations_report_snapshots WHERE id=?', id);
const canDelete = (user, row) => user.role === 'admin' || user.id === row.saved_by;

function presentSnapshot(user, row) {
  const { from, to, generatedAt } = JSON.parse(row.snapshot_json);
  return { id: row.id, from, to, generatedAt, canDelete: canDelete(user, row) };
}

function reportJson(res, status, payload) {
  json(res, status, payload);
  return true;
}

export async function handleOperationsReportRoutes(req, res, path, method, url) {
  const item = path.startsWith(`${HISTORY}/`);
  if (path !== BASE && path !== HISTORY && path !== '/api/admin/reports/analytics' && !item) return false;
  const user = await requireUser(req);
  requireReportAccess(user);

  if (path === BASE || path === '/api/admin/reports/analytics') {
    if (method !== 'GET') fail(405, 'Method not allowed.');
    const payload = path === BASE ? await operationsReport(user, url.searchParams) : await operationsAnalyticsData(user, url.searchParams);
    return reportJson(res, 200, payload);
  }

  if (path === HISTORY) {
    if (method === 'GET') {
      const rows = await qAll('SELECT * FROM operations_report_snapshots ORDER BY created_at DESC,id DESC LIMIT ?', HISTORY_LIMIT);
      return reportJson(res, 200, { limit: HISTORY_LIMIT, items: rows.map((row) => presentSnapshot(user, row)) });
    }
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const { id, from, to } = await body(req);
    if (typeof id !== 'string' || !ID.test(id) || typeof from !== 'string' || typeof to !== 'string') {
      fail(400, 'Provide a report ID and date range.');
    }
    const current = await requireUser(req);
    requireReportAccess(current);
    const result = await trans(async () => {
      const existing = await savedRow(id);
      if (existing) {
        const snapshot = JSON.parse(existing.snapshot_json);
        if (existing.saved_by !== current.id || snapshot.from !== from || snapshot.to !== to) fail(409, 'This report ID was already used.');
        return { status: 200, payload: { ...presentSnapshot(current, existing), snapshot } };
      }
      if (((await qGet('SELECT COUNT(*) AS count FROM operations_report_snapshots'))?.count || 0) >= HISTORY_LIMIT) {
        fail(409, 'Saved report history is full. Delete a saved report or ask an administrator to free space.');
      }
      const snapshot = await operationsReport(current, new URLSearchParams({ from, to }));
      await qRun(
        'INSERT INTO operations_report_snapshots(id,saved_by,snapshot_json,created_at) VALUES (?,?,?,?)',
        id,
        current.id,
        JSON.stringify(snapshot),
        snapshot.generatedAt
      );
      await audit(current, 'create', 'operations_report_snapshots', id);
      return { status: 201, payload: { id, from, to, generatedAt: snapshot.generatedAt, canDelete: true, snapshot } };
    });
    return reportJson(res, result.status, result.payload);
  }

  const id = path.slice(HISTORY.length + 1);
  if (!ID.test(id)) fail(404, 'Saved report not found.');
  if (method === 'GET') {
    const row = await savedRow(id);
    if (!row) fail(404, 'Saved report not found.');
    return reportJson(res, 200, { ...presentSnapshot(user, row), snapshot: JSON.parse(row.snapshot_json) });
  }
  if (method !== 'DELETE') fail(405, 'Method not allowed.');
  await trans(async () => {
    const row = await savedRow(id);
    if (!row) fail(404, 'Saved report not found.');
    if (!canDelete(user, row)) fail(403, 'Only the report creator or an administrator can delete this report.');
    await qRun('DELETE FROM operations_report_snapshots WHERE id=?', id);
    await audit(user, 'delete', 'operations_report_snapshots', id);
  });
  return reportJson(res, 200, { ok: true });
}
