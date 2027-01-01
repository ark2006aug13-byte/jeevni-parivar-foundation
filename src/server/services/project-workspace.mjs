import { randomUUID } from 'node:crypto';
import { assignmentEligibleSql, audit, qAll, qGet, qRun, trans } from '../../../db.mjs';
import { requireUser } from '../middleware/auth.mjs';
import { body, fail, json } from '../utils/http.mjs';

const base = '/api/admin/project-workspace';
const validId = /^[a-f0-9-]{36}$/i;
const statusValues = ['planned', 'ongoing', 'completed', 'archived'];
const trackingFields = ['progress', 'deadline', 'assigned_to'];
const milestoneFields = ['title', 'due_date', 'completed'];

function checkFields(payload, allowed) {
  if (!Object.keys(payload).length || Object.keys(payload).some((key) => !allowed.includes(key))) {
    fail(400, 'Provide only supported workspace fields.');
  }
}

function date(value, label) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, `${label} must be a valid date.`);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail(400, `${label} must be a valid date.`);
  return value;
}

async function eligibleAssignee(id) {
  return typeof id === 'string' && validId.test(id) && (await qGet(`SELECT id FROM users WHERE id=? AND ${assignmentEligibleSql()}`, id));
}

async function assignees() {
  return qAll(`SELECT id,name,role FROM users WHERE ${assignmentEligibleSql()} ORDER BY name,id`);
}

const projection = `SELECT p.id,p.title,p.status,p.program_id,p.location,p.date,p.published,
  pr.title AS program_title,t.progress,t.deadline,t.assigned_to,t.updated_at AS tracking_updated_at,
  u.name AS assignee_name,CASE WHEN ${assignmentEligibleSql('u')} THEN 1 ELSE 0 END AS assignee_active,
  (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id=p.id) AS milestone_count,
  (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id=p.id AND m.completed=1) AS completed_count
  FROM projects p LEFT JOIN project_tracking t ON t.project_id=p.id
  LEFT JOIN programs pr ON pr.id=p.program_id AND pr.deleted_at IS NULL
  LEFT JOIN users u ON u.id=t.assigned_to`;

async function project(id) {
  const row = await qGet(`${projection} WHERE p.id=? AND p.deleted_at IS NULL`, id);
  if (!row) fail(404, 'Project not found.');
  return row;
}

async function detail(id) {
  const [item, milestones, assigneeRows] = await Promise.all([
    project(id),
    qAll(
      'SELECT id,project_id,title,due_date,completed,created_at,updated_at FROM project_milestones WHERE project_id=? ORDER BY completed,due_date IS NULL,due_date,created_at,id',
      id
    ),
    assignees()
  ]);
  return { item, milestones, assignees: assigneeRows };
}

async function list(req) {
  const params = new URL(req.url, 'http://localhost').searchParams;
  const limit = Number(params.get('limit') || 100);
  const offset = Number(params.get('offset') || 0);
  if (!Number.isInteger(limit) || limit < 1 || limit > 250 || !Number.isSafeInteger(offset) || offset < 0) fail(400, 'Invalid pagination.');
  const search = (params.get('search') || '').trim();
  if (search.length > 150) fail(400, 'Search is too long.');
  const status = params.get('status') || '';
  if (status && !statusValues.includes(status)) fail(400, 'Invalid project status.');
  const where = ['p.deleted_at IS NULL'];
  const bind = [];
  if (search) {
    where.push('lower(p.title) LIKE ?');
    bind.push(`%${search.toLowerCase()}%`);
  }
  if (status) {
    where.push('p.status=?');
    bind.push(status);
  }
  const clause = where.join(' AND ');
  const [items, assigneeRows, countRow] = await Promise.all([
    qAll(`${projection} WHERE ${clause} ORDER BY p.updated_at DESC,p.id LIMIT ? OFFSET ?`, ...bind, limit, offset),
    assignees(),
    qGet(`SELECT COUNT(*) AS n FROM projects p WHERE ${clause}`, ...bind)
  ]);
  return {
    items,
    assignees: assigneeRows,
    total: Number(countRow?.n || 0),
    limit,
    offset
  };
}

async function saveTracking(id, payload, user) {
  checkFields(payload, trackingFields);
  return trans(async () => {
    const current = await project(id);
    let progress = current.progress;
    let deadline = current.deadline;
    let assignedTo = current.assigned_to;
    if (Object.hasOwn(payload, 'progress')) {
      progress = payload.progress;
      if (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)) {
        fail(400, 'Progress must be a whole number from 0 to 100, or blank.');
      }
    }
    if (Object.hasOwn(payload, 'deadline')) deadline = date(payload.deadline, 'Deadline');
    if (Object.hasOwn(payload, 'assigned_to')) {
      assignedTo = payload.assigned_to === '' ? null : payload.assigned_to;
      if (assignedTo !== null && assignedTo !== current.assigned_to && !(await eligibleAssignee(assignedTo))) {
        fail(400, 'Select an active administrator or coordinator.');
      }
      if (assignedTo !== null && typeof assignedTo !== 'string') fail(400, 'Invalid assignee.');
    }
    const now = new Date().toISOString();
    await qRun(
      `INSERT INTO project_tracking(project_id,progress,deadline,assigned_to,updated_at) VALUES(?,?,?,?,?)
       ON CONFLICT(project_id) DO UPDATE SET progress=excluded.progress,deadline=excluded.deadline,assigned_to=excluded.assigned_to,updated_at=excluded.updated_at`,
      id,
      progress,
      deadline,
      assignedTo,
      now
    );
    await audit(user, 'update', 'project_tracking', id);
    return detail(id);
  });
}

function milestoneData(payload, current = null) {
  checkFields(payload, milestoneFields);
  const title = Object.hasOwn(payload, 'title') ? payload.title : current?.title;
  if (typeof title !== 'string' || !title.trim() || title.length > 200) fail(400, 'Milestone title must be 1–200 characters.');
  const dueDate = Object.hasOwn(payload, 'due_date') ? date(payload.due_date, 'Milestone due date') : current?.due_date ?? null;
  const completed = Object.hasOwn(payload, 'completed') ? payload.completed : Boolean(current?.completed);
  if (typeof completed !== 'boolean') fail(400, 'Completed must be true or false.');
  return { title: title.trim(), due_date: dueDate, completed: Number(completed) };
}

export async function handleProjectWorkspace(req, res, path, method) {
  const user = await requireUser(req);
  if (user.role !== 'admin') fail(403, 'Administrator access required.');
  if (path === base) {
    if (method !== 'GET') fail(405, 'Method not allowed.');
    return json(res, 200, await list(req));
  }
  const match = path.match(/^\/api\/admin\/project-workspace\/([^/]+)(?:\/(milestones)(?:\/([^/]+))?)?$/);
  if (!match) fail(404, 'Workspace route not found.');
  const [, id, section, milestoneId] = match;
  if (!validId.test(id) || (milestoneId && !validId.test(milestoneId))) fail(400, 'Invalid record ID.');
  await project(id);
  if (!section) {
    if (method === 'GET') return json(res, 200, await detail(id));
    if (method === 'PATCH') return json(res, 200, await saveTracking(id, await body(req), user));
    fail(405, 'Method not allowed.');
  }
  if (!milestoneId) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const data = milestoneData(await body(req));
    const newId = randomUUID();
    const result = await trans(async () => {
      await project(id);
      await qRun(
        'INSERT INTO project_milestones(id,project_id,title,due_date,completed) VALUES(?,?,?,?,?)',
        newId,
        id,
        data.title,
        data.due_date,
        data.completed
      );
      await audit(user, 'create', 'project_milestones', newId);
      return { id: newId, ...(await detail(id)) };
    });
    return json(res, 201, result);
  }
  if (method !== 'PATCH' && method !== 'DELETE') fail(405, 'Method not allowed.');
  const input = method === 'PATCH' ? await body(req) : null;
  return json(
    res,
    200,
    await trans(async () => {
      await project(id);
      const current = await qGet('SELECT * FROM project_milestones WHERE id=? AND project_id=?', milestoneId, id);
      if (!current) fail(404, 'Milestone not found.');
      if (method === 'DELETE') {
        await qRun('DELETE FROM project_milestones WHERE id=? AND project_id=?', milestoneId, id);
      } else {
        const data = milestoneData(input, current);
        await qRun(
          'UPDATE project_milestones SET title=?,due_date=?,completed=?,updated_at=? WHERE id=? AND project_id=?',
          data.title,
          data.due_date,
          data.completed,
          new Date().toISOString(),
          milestoneId,
          id
        );
      }
      await audit(user, method === 'DELETE' ? 'delete' : 'update', 'project_milestones', milestoneId);
      return detail(id);
    })
  );
}
