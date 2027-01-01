import { randomUUID } from 'node:crypto';
import { ownerId, qAll, qGet, qRun, trans } from '../../../db.mjs';
import { requireUser } from '../middleware/auth.mjs';
import { rate } from '../middleware/security.mjs';
import { body, fail, json } from '../utils/http.mjs';
import { getAssistants, runAssistant } from './assistants.mjs';
import { aggregateModelInput } from './local-model.mjs';

const pathRoot = '/api/admin/assistant-tasks';
const days = 24 * 60 * 60 * 1000;
const retentionMs = 30 * days;
const proposalMs = 15 * 60_000;
const historyLimit = 50;
const summaryIntent = 'save_operations_summary';
const intents = [
  { id: 'operations_briefing', label: 'Prepare an operations briefing', agent: 'head' },
  { id: 'rescue_queue', label: 'Review the rescue queue', agent: 'rescue' },
  { id: 'volunteer_follow_up', label: 'Review volunteer applications', agent: 'volunteer' },
  { id: 'enquiry_follow_up', label: 'Review enquiry follow-ups', agent: 'communication' },
  { id: 'operational_analytics', label: 'Review operational analytics', agent: 'analytics' },
  { id: 'content_readiness', label: 'Review content readiness', agent: 'content' },
  { id: summaryIntent, label: 'Propose saving an internal operations summary', agent: 'analytics' }
];

async function isOwner(user) {
  return user.role === 'admin' && (await ownerId()) === user.id;
}

async function availableIntents(user) {
  const agents = new Set(getAssistants(user).map((agent) => agent.id));
  const ownerFlag = await isOwner(user);
  return intents.filter((intent) => agents.has(intent.agent) && (intent.id !== summaryIntent || ownerFlag));
}

async function authorize(req) {
  const user = await requireUser(req);
  if (!getAssistants(user).length) fail(403, 'Assistant tasks are unavailable for this role.');
  return user;
}

async function cleanHistory(user, now) {
  await qRun('DELETE FROM assistant_tasks WHERE created_at < ?', now - retentionMs);
  await qRun(
    `DELETE FROM assistant_tasks WHERE created_by=? AND id NOT IN (
      SELECT id FROM assistant_tasks WHERE created_by=? ORDER BY created_at DESC, id DESC LIMIT ?
    )`,
    user.id,
    user.id,
    historyLimit
  );
}

function taskRecord(id, userId) {
  return qGet('SELECT * FROM assistant_tasks WHERE id=? AND created_by=?', id, userId);
}

function publicTask(row, now, owner) {
  const intent = intents.find((item) => item.id === row.intent);
  const status = row.status === 'pending' && row.expires_at <= now ? 'expired' : row.status;
  return {
    id: row.id,
    intent: row.intent,
    label: intent?.label ?? 'Assistant task',
    status,
    selectedAgents: JSON.parse(row.agent_ids_json),
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: row.expires_at === null ? null : new Date(row.expires_at).toISOString(),
    resolvedAt: row.resolved_at === null ? null : new Date(row.resolved_at).toISOString(),
    ...(status === 'approved' && owner ? { summary: JSON.parse(row.summary_json) } : {})
  };
}

async function taskList(user) {
  const now = Date.now();
  const owner = await isOwner(user);
  const allowedIntents = await availableIntents(user);
  const allowedIds = new Set(allowedIntents.map((intent) => intent.id));
  const rows = await qAll(
    `SELECT * FROM assistant_tasks WHERE created_by=? AND created_at>=?
     ORDER BY created_at DESC, id DESC LIMIT ?`,
    user.id,
    now - retentionMs,
    historyLimit
  );
  return {
    intents: allowedIntents,
    history: rows.filter((row) => allowedIds.has(row.intent)).map((row) => publicTask(row, now, owner))
  };
}

async function startTask(req, intentId) {
  return trans(async () => {
    const user = await authorize(req);
    const allowedIntents = await availableIntents(user);
    const intent = allowedIntents.find((item) => item.id === intentId);
    if (!intent) fail(403, 'This task is unavailable for your staff role.');
    const report = await runAssistant(user, intent.agent);
    const now = Date.now();
    const id = randomUUID();
    const proposed = intent.id === summaryIntent;
    const expires = proposed ? now + proposalMs : null;
    const summary = proposed ? aggregateModelInput(report) : null;
    await qRun(
      `INSERT INTO assistant_tasks (id,created_by,intent,agent_ids_json,status,created_at,expires_at,summary_json)
       VALUES (?,?,?,?,?,?,?,?)`,
      id,
      user.id,
      intent.id,
      JSON.stringify(report.selectedAgents),
      proposed ? 'pending' : 'completed',
      now,
      expires,
      summary === null ? null : JSON.stringify(summary)
    );
    await cleanHistory(user, now);
    const ownerFlag = await isOwner(user);
    return {
      report,
      task: publicTask(await taskRecord(id, user.id), now, ownerFlag),
      ...(proposed ? { proposal: { action: summaryIntent, summary } } : {})
    };
  });
}

async function decideTask(req, id, decision) {
  return trans(async () => {
    const user = await authorize(req);
    if (!(await isOwner(user))) fail(403, 'Only the enrolled owner can decide proposals.');
    const row = await taskRecord(id, user.id);
    const now = Date.now();
    if (!row || row.intent !== summaryIntent || row.created_at < now - retentionMs) fail(404, 'Proposal not found.');
    const status = decision === 'approve' ? 'approved' : 'dismissed';
    if (row.status === status) return { task: publicTask(row, now, true) };
    if (row.status !== 'pending') fail(409, 'This proposal already has a decision.');
    if (decision === 'approve') {
      if (row.expires_at <= now) fail(409, 'This proposal has expired. Generate a new one.');
      const current = aggregateModelInput(await runAssistant(user, 'analytics'));
      if (JSON.stringify(current) !== row.summary_json) fail(409, 'The summary totals changed. Generate a new proposal.');
    }
    await qRun(
      'UPDATE assistant_tasks SET status=?,resolved_at=?,summary_json=? WHERE id=?',
      status,
      now,
      decision === 'approve' ? row.summary_json : null,
      row.id
    );
    await cleanHistory(user, now);
    return { task: publicTask(await taskRecord(id, user.id), now, true) };
  });
}

export async function handleAssistantTasks(req, res, path, method) {
  const user = await authorize(req);
  if (path === pathRoot) {
    if (method === 'GET') return json(res, 200, await taskList(user));
    if (method !== 'POST') fail(405, 'Method not allowed.');
    rate(req, 'assistant-tasks:' + user.id, 20, 60_000);
    const input = await body(req, 1024);
    if (Object.keys(input).length !== 1 || !intents.some((intent) => intent.id === input.intent)) {
      fail(400, 'Choose a supported assistant task.');
    }
    return json(res, 201, await startTask(req, input.intent));
  }
  const match = /^\/api\/admin\/assistant-tasks\/([a-f0-9-]{36})\/decision$/.exec(path);
  if (!match) fail(404, 'Assistant task route not found.');
  if (method !== 'POST') fail(405, 'Method not allowed.');
  if (!(await isOwner(user))) fail(403, 'Only the enrolled owner can decide proposals.');
  rate(req, 'assistant-decisions:' + user.id, 20, 60_000);
  const input = await body(req, 1024);
  if (Object.keys(input).length !== 2 || input.confirm !== true || !['approve', 'dismiss'].includes(input.decision)) {
    fail(400, 'Confirm approval or dismissal for this proposal.');
  }
  return json(res, 200, await decideTask(req, match[1], input.decision));
}
