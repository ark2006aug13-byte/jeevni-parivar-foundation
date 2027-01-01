import { randomUUID } from 'node:crypto';
import { audit, qAll, qGet, qRun, trans } from '../../../db.mjs';
import { body, fail, json } from '../utils/http.mjs';
import { requireUser } from '../middleware/auth.mjs';
import { choice, str } from '../validators/content.mjs';

const root = '/api/admin/volunteer-workspace';
const sourceAvailable = "a.deleted_at IS NULL AND a.status='accepted' AND a.role='volunteer' AND a.consent=1";
const profileFrom = `FROM volunteer_profiles v JOIN applications a ON a.id=v.application_id
  LEFT JOIN programs p ON p.id=a.program_id AND p.deleted_at IS NULL`;
const profileSelect = `SELECT v.id,v.application_id,v.status,v.notes,v.created_at,v.updated_at,
  CASE WHEN ${sourceAvailable} THEN 1 ELSE 0 END AS source_available,
  CASE WHEN ${sourceAvailable} THEN a.name ELSE 'Application unavailable' END AS name,
  CASE WHEN ${sourceAvailable} THEN a.email ELSE '' END AS email,
  CASE WHEN ${sourceAvailable} THEN a.phone ELSE '' END AS phone,
  CASE WHEN ${sourceAvailable} THEN a.program_id ELSE NULL END AS program_id,
  CASE WHEN ${sourceAvailable} THEN p.title ELSE NULL END AS program_title,
  (SELECT COUNT(*) FROM volunteer_attendance t WHERE t.volunteer_id=v.id) AS attendance_count,
  (SELECT COUNT(*) FROM volunteer_attendance t WHERE t.volunteer_id=v.id AND t.status='present') AS present_count
  ${profileFrom}`;

function only(input, allowed, required = []) {
  const keys = Object.keys(input);
  if (!keys.length || keys.some((key) => !allowed.includes(key)) || required.some((key) => !Object.hasOwn(input, key))) {
    fail(400, 'Invalid or missing fields.');
  }
}

function recordId(value) {
  const id = str(value, 'Record ID', 80, true);
  if (!/^[a-z0-9-]+$/i.test(id)) fail(400, 'Invalid record ID.');
  return id;
}

async function profile(id) {
  const row = await qGet(`${profileSelect} WHERE v.id=?`, id);
  if (!row) fail(404, 'Volunteer profile not found.');
  return { ...row, source_available: Boolean(row.source_available) };
}

async function detail(id) {
  return {
    profile: await profile(id),
    attendance: await qAll(
      'SELECT id,volunteer_id,activity_date,activity,status,notes,created_at,updated_at FROM volunteer_attendance WHERE volunteer_id=? ORDER BY activity_date DESC,created_at DESC,id DESC',
      id
    )
  };
}

async function attendanceRow(profileId, id) {
  const row = await qGet(
    'SELECT id,volunteer_id,activity_date,activity,status,notes,created_at,updated_at FROM volunteer_attendance WHERE volunteer_id=? AND id=?',
    profileId,
    id
  );
  if (!row) fail(404, 'Attendance record not found.');
  return row;
}

async function duplicateActive(email, exclude = '') {
  return qGet(
    `SELECT 1 AS ok FROM volunteer_profiles v JOIN applications a ON a.id=v.application_id
     WHERE v.status='active' AND lower(trim(a.email))=lower(trim(?)) AND v.id<>?`,
    email,
    exclude
  );
}

async function eligibleApplication(id) {
  const row = await qGet(`SELECT a.id,a.email FROM applications a WHERE a.id=? AND ${sourceAvailable}`, id);
  if (!row) fail(409, 'Only an accepted, consented volunteer application can be enrolled.');
  return row;
}

function validDate(input) {
  const date = str(input, 'Activity date', 10, true);
  const instant = Date.parse(date + 'T00:00:00Z');
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(instant) || new Date(instant).toISOString().slice(0, 10) !== date) {
    fail(400, 'Enter a valid activity date (YYYY-MM-DD).');
  }
  return date;
}

function boundedInt(raw, fallback, maximum) {
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > maximum) fail(400, 'Invalid pagination value.');
  return Number(raw);
}

async function directory(req) {
  const url = new URL(req.url || root, 'http://localhost');
  const q = str(url.searchParams.get('q'), 'Search', 160).toLowerCase();
  const candidateQ = str(url.searchParams.get('candidate_q'), 'Application search', 160).toLowerCase();
  const filter = url.searchParams.get('status') || 'all';
  if (!['all', 'active', 'inactive', 'unavailable'].includes(filter)) fail(400, 'Invalid profile filter.');
  const limit = Math.max(1, boundedInt(url.searchParams.get('limit'), 100, 200));
  const offset = boundedInt(url.searchParams.get('offset'), 0, 1_000_000);
  const candidateOffset = boundedInt(url.searchParams.get('candidate_offset'), 0, 1_000_000);
  const profileFilter = ['1=1'];
  const params = [];
  if (filter === 'active') profileFilter.push(`v.status='active' AND (${sourceAvailable})`);
  if (filter === 'inactive') profileFilter.push(`v.status='inactive' AND (${sourceAvailable})`);
  if (filter === 'unavailable') profileFilter.push(`NOT (${sourceAvailable})`);
  if (q) {
    profileFilter.push(`(${sourceAvailable}) AND lower(a.name||' '||a.email||' '||coalesce(p.title,'')) LIKE ?`);
    params.push(`%${q}%`);
  }
  const where = `WHERE ${profileFilter.join(' AND ')}`;
  const profileTotal = Number((await qGet(`SELECT COUNT(*) AS n ${profileFrom} ${where}`, ...params))?.n || 0);
  const profiles = (
    await qAll(`${profileSelect} ${where} ORDER BY v.created_at DESC,v.id DESC LIMIT ? OFFSET ?`, ...params, limit, offset)
  ).map((row) => ({ ...row, source_available: Boolean(row.source_available) }));

  const candidatesWhere = `WHERE ${sourceAvailable} AND NOT EXISTS (SELECT 1 FROM volunteer_profiles v WHERE v.application_id=a.id)
    AND NOT EXISTS (SELECT 1 FROM volunteer_profiles v JOIN applications existing ON existing.id=v.application_id
      WHERE v.status='active' AND lower(trim(existing.email))=lower(trim(a.email)))
    ${candidateQ ? "AND lower(a.name||' '||a.email||' '||coalesce(p.title,'')) LIKE ?" : ''}`;
  const candidateFrom = 'FROM applications a LEFT JOIN programs p ON p.id=a.program_id AND p.deleted_at IS NULL';
  const candidateParams = candidateQ ? [`%${candidateQ}%`] : [];
  const eligibleTotal = Number((await qGet(`SELECT COUNT(*) AS n ${candidateFrom} ${candidatesWhere}`, ...candidateParams))?.n || 0);
  const eligibleApplications = await qAll(
    `SELECT a.id,a.name,a.email,a.program_id,p.title AS program_title,a.updated_at
     ${candidateFrom} ${candidatesWhere} ORDER BY a.updated_at DESC,a.id DESC LIMIT ? OFFSET ?`,
    ...candidateParams,
    limit,
    candidateOffset
  );
  const counts = await qGet(
    `SELECT COUNT(*) AS total,
      COUNT(CASE WHEN v.status='active' AND (${sourceAvailable}) THEN 1 END) AS active,
      COUNT(CASE WHEN v.status='inactive' AND (${sourceAvailable}) THEN 1 END) AS inactive,
      COUNT(CASE WHEN NOT (${sourceAvailable}) THEN 1 END) AS unavailable ${profileFrom}`
  );
  return {
    profiles,
    eligible_applications: eligibleApplications,
    counts,
    profile_total: profileTotal,
    eligible_total: eligibleTotal,
    limit,
    offset,
    candidate_offset: candidateOffset
  };
}

export async function handleVolunteerWorkspace(req, res, path, method) {
  const user = await requireUser(req);
  if (!['admin', 'coordinator'].includes(user.role)) fail(403, 'Volunteer workspace requires authorized operations access.');
  if (path === root) {
    if (method === 'GET') return json(res, 200, await directory(req));
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const input = await body(req);
    only(input, ['application_id'], ['application_id']);
    const applicationId = recordId(input.application_id);
    const id = randomUUID();
    await trans(async () => {
      const application = await eligibleApplication(applicationId);
      if (await qGet('SELECT 1 AS ok FROM volunteer_profiles WHERE application_id=?', applicationId)) {
        fail(409, 'This application already has a volunteer profile.');
      }
      if (await duplicateActive(application.email)) fail(409, 'An active volunteer profile already exists for this email.');
      await qRun('INSERT INTO volunteer_profiles(id,application_id) VALUES(?,?)', id, applicationId);
      await audit(user, 'create', 'volunteer_profiles', id);
    });
    return json(res, 201, { profile: await profile(id) });
  }
  const segments = path.startsWith(root + '/') ? path.slice(root.length + 1).split('/') : [];
  if (!segments.length || segments.length > 3 || (segments.length > 1 && segments[1] !== 'attendance')) {
    fail(404, 'Volunteer workspace route not found.');
  }
  const id = recordId(segments[0]);
  if (segments.length === 1) {
    if (method === 'GET') return json(res, 200, await detail(id));
    if (method !== 'PATCH') fail(405, 'Method not allowed.');
    const input = await body(req);
    only(input, ['status', 'notes']);
    await trans(async () => {
      const current = await profile(id);
      const status = Object.hasOwn(input, 'status') ? choice(input.status, 'Status', ['active', 'inactive']) : current.status;
      const notes = Object.hasOwn(input, 'notes') ? str(input.notes, 'Notes', 4000) : current.notes;
      if (status === 'active') {
        const application = await eligibleApplication(current.application_id);
        if (await duplicateActive(application.email, id)) fail(409, 'An active volunteer profile already exists for this email.');
      }
      await qRun('UPDATE volunteer_profiles SET status=?,notes=?,updated_at=? WHERE id=?', status, notes, new Date().toISOString(), id);
      await audit(user, 'update', 'volunteer_profiles', id);
    });
    return json(res, 200, await detail(id));
  }
  if (segments.length === 2) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const input = await body(req);
    only(input, ['activity_date', 'activity', 'status', 'notes'], ['activity_date', 'activity', 'status']);
    const date = validDate(input.activity_date);
    const activity = str(input.activity, 'Activity', 200, true).replace(/\s+/g, ' ');
    const status = choice(input.status, 'Attendance status', ['present', 'absent', 'excused']);
    const notes = str(input.notes, 'Notes', 4000);
    const attendanceId = randomUUID();
    await trans(async () => {
      const current = await profile(id);
      if (current.status !== 'active' || !current.source_available) {
        fail(409, 'New attendance requires an active volunteer with an accepted application.');
      }
      if (
        await qGet(
          'SELECT 1 AS ok FROM volunteer_attendance WHERE volunteer_id=? AND activity_date=? AND lower(activity)=lower(?)',
          id,
          date,
          activity
        )
      ) {
        fail(409, 'Attendance already exists for this activity and date. Edit the existing record instead.');
      }
      await qRun(
        'INSERT INTO volunteer_attendance(id,volunteer_id,activity_date,activity,status,notes) VALUES(?,?,?,?,?,?)',
        attendanceId,
        id,
        date,
        activity,
        status,
        notes
      );
      await audit(user, 'create', 'volunteer_attendance', attendanceId);
    });
    return json(res, 201, { attendance: await attendanceRow(id, attendanceId) });
  }
  if (method !== 'PATCH') fail(405, 'Method not allowed.');
  const attendanceId = recordId(segments[2]);
  const input = await body(req);
  only(input, ['status', 'notes']);
  await trans(async () => {
    const row = await attendanceRow(id, attendanceId);
    const status = Object.hasOwn(input, 'status') ? choice(input.status, 'Attendance status', ['present', 'absent', 'excused']) : row.status;
    const notes = Object.hasOwn(input, 'notes') ? str(input.notes, 'Notes', 4000) : row.notes;
    await qRun(
      'UPDATE volunteer_attendance SET status=?,notes=?,updated_at=? WHERE id=? AND volunteer_id=?',
      status,
      notes,
      new Date().toISOString(),
      attendanceId,
      id
    );
    await audit(user, 'update', 'volunteer_attendance', attendanceId);
  });
  return json(res, 200, { attendance: await attendanceRow(id, attendanceId) });
}
