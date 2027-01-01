import { qGet, qRun } from '../../../db.mjs';

const MAX_ATTEMPTS = 3;
const ENTITY_KINDS = new Set(['applications', 'enquiries', 'registrations', 'rescue_cases']);
const KINDS = new Set(['acknowledgement', 'registration_confirmation', 'rescue_report', 'status_update']);

export function activateNotifications(database, ids) {
  if (!Array.isArray(ids) || ids.length > 100) throw new TypeError('Select up to 100 notification IDs.');
  const now = new Date().toISOString();
  const statement = database.prepare(
    "UPDATE notification_outbox SET status='queued', updated_at=? WHERE id=? AND status='pending_configuration'"
  );
  return [...new Set(ids)].reduce((count, id) => count + Number(statement.run(now, id).changes), 0);
}

export async function activateNotificationsAsync(ids) {
  if (!Array.isArray(ids) || ids.length > 100) throw new TypeError('Select up to 100 notification IDs.');
  const now = new Date().toISOString();
  let count = 0;
  for (const id of [...new Set(ids)]) {
    const res = await qRun(
      "UPDATE notification_outbox SET status='queued', updated_at=? WHERE id=? AND status='pending_configuration'",
      now,
      id
    );
    count += Number(res?.changes || 0);
  }
  return count;
}

export async function processNotificationBatch(databaseOrUnused, { send, limit = 20, now = () => new Date() } = {}) {
  if (typeof send !== 'function') return { configured: false, sent: 0, failed: 0, retrying: 0 };
  const result = { configured: true, sent: 0, failed: 0, retrying: 0 };
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Invalid batch size.');
  const useRaw = databaseOrUnused && typeof databaseOrUnused.prepare === 'function';

  const claimSql = `UPDATE notification_outbox
    SET status='processing', attempts=attempts+1, claimed_at=?, updated_at=?
    WHERE id=(SELECT id FROM notification_outbox WHERE status='queued' AND attempts<?
      AND (next_attempt_at IS NULL OR next_attempt_at<=?) ORDER BY created_at,id LIMIT 1)
    RETURNING id, kind, entity, entity_id, payload, attempts`;
  const finishSql = `UPDATE notification_outbox SET status=?, last_error=?,
    next_attempt_at=?, sent_at=?, claimed_at=NULL, updated_at=? WHERE id=? AND status='processing'`;

  const claimStmt = useRaw ? databaseOrUnused.prepare(claimSql) : null;
  const finishStmt = useRaw ? databaseOrUnused.prepare(finishSql) : null;

  for (let i = 0; i < limit; i++) {
    const started = now().toISOString();
    const row = useRaw
      ? claimStmt.get(started, started, MAX_ATTEMPTS, started)
      : await qGet(claimSql, started, started, MAX_ATTEMPTS, started);
    if (!row) break;
    let outcome;
    try {
      if (!ENTITY_KINDS.has(row.entity) || !KINDS.has(row.kind)) throw new Error('Unsupported notification');
      const payload = JSON.parse(row.payload || '{}');
      const safe = {};
      if (typeof payload.status === 'string' && /^[a-z_]{1,32}$/.test(payload.status)) safe.status = payload.status;
      if (typeof payload.case_code === 'string' && /^JPF-RES-[A-F0-9]+$/.test(payload.case_code)) safe.case_code = payload.case_code;
      outcome = await send({
        idempotencyKey: row.id,
        kind: row.kind,
        entity: row.entity,
        entityId: row.entity_id,
        payload: safe
      });
    } catch {
      outcome = null;
    }
    const timestamp = now().toISOString();
    if (outcome?.delivered === true) {
      if (useRaw) finishStmt.run('sent', '', null, timestamp, timestamp, row.id);
      else await qRun(finishSql, 'sent', '', null, timestamp, timestamp, row.id);
      result.sent++;
    } else if (outcome?.delivered === false && outcome.retryable === true && row.attempts < MAX_ATTEMPTS) {
      const next = new Date(Date.parse(timestamp) + 60_000 * 2 ** (row.attempts - 1)).toISOString();
      if (useRaw) finishStmt.run('queued', 'Temporary delivery failure', next, null, timestamp, row.id);
      else await qRun(finishSql, 'queued', 'Temporary delivery failure', next, null, timestamp, row.id);
      result.retrying++;
    } else {
      if (useRaw) finishStmt.run('failed', 'Delivery not confirmed; review before retrying', null, null, timestamp, row.id);
      else await qRun(finishSql, 'failed', 'Delivery not confirmed; review before retrying', null, null, timestamp, row.id);
      result.failed++;
    }
  }
  return result;
}
