import { randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, mkdtempSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  fields,
  contentEntities,
  ngoEntities,
  operationsEntities,
  hash,
  checkPassword,
  passwordHash,
  publicUser,
  ownerId,
  ownerAccessAllowed,
  assignmentEligibleSql,
  getOne,
  audit,
  queueNotification,
  list,
  queryList,
  followUpMetrics,
  convertRow,
  insert,
  patch,
  softDelete,
  trans,
  backupDatabase,
  isPg,
  qGet,
  qAll,
  qRun,
  saveUploadBytes,
  deleteUploadBytes,
  setCachedOwnerId
} from '../../../db.mjs';
import {
  SESSION_TTL,
  DUMMY_PASSWORD_HASH,
  cookieToken,
  requireUser,
  setCookie,
  can,
  checkAdminUser
} from '../middleware/auth.mjs';
import { rate } from '../middleware/security.mjs';
import { exportCsv } from '../services/export.mjs';
import { sendDonationAcknowledgment } from '../services/donation-acknowledgment.mjs';
import { activateNotificationsAsync, processNotificationBatch } from '../services/notifications.mjs';
import { handleOperationsReportRoutes } from '../services/operations-report.mjs';
import { handleStaffAccess } from '../services/staff-access.mjs';
import { handleAssistantTasks } from '../services/assistant-tasks.mjs';
import { getAssistants, runAssistant } from '../services/assistants.mjs';
import { configuredModel, generateLocalDraft } from '../services/local-model.mjs';
import { handleHomepageRoutes, homepageReferencesUpload } from '../services/homepage.mjs';
import { handleProjectWorkspace } from '../services/project-workspace.mjs';
import { handleVolunteerWorkspace } from '../services/volunteer-workspace.mjs';
import {
  MAX_UPLOAD,
  body,
  fail,
  json,
  readRawBody
} from '../utils/http.mjs';
import { detectUpload, parseMultipartUpload } from '../utils/upload.mjs';
import {
  choice,
  email,
  featuredEventIneligibility,
  flag,
  passwordInput,
  registrationData,
  settingsPatch,
  state,
  str,
  validateContent
} from '../validators/content.mjs';
import { register } from './public.mjs';

async function overview(user) {
  const entities = ['programs', 'projects', 'events', 'applications', 'enquiries', 'registrations', 'media', 'donations'];
  const counts = {};
  for (const t of entities) {
    if (can(user, t)) {
      counts[t] = (await qGet(`SELECT COUNT(*) AS n FROM ${t} WHERE deleted_at IS NULL`))?.n || 0;
    } else if (user.role === 'analyst' && ['programs', 'projects', 'events', 'media'].includes(t)) {
      const programScope = fields[t].includes('program_id')
        ? ' AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL))'
        : '';
      counts[t] = (await qGet(`SELECT COUNT(*) AS n FROM ${t} WHERE published=1 AND deleted_at IS NULL${programScope}`))?.n || 0;
    }
  }
  const notificationsByStatus =
    user.role === 'admin'
      ? Object.fromEntries((await qAll('SELECT status, COUNT(*) AS n FROM notification_outbox GROUP BY status')).map((row) => [row.status, row.n]))
      : null;
  return {
    counts,
    recentApplications: can(user, 'applications') ? await list('applications', 5) : [],
    recentEnquiries: can(user, 'enquiries') ? await list('enquiries', 5) : [],
    notificationsByStatus,
    notificationsPending: notificationsByStatus
      ? ['pending_configuration', 'queued', 'processing'].reduce((n, s) => n + (notificationsByStatus[s] || 0), 0)
      : null,
    notificationsDelivery: 'Not configured',
    donationsEnabled: false
  };
}

async function analyticsData(user) {
  const monthlyDonations = (
    await qAll(
      `SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total_paise
       FROM donations
       WHERE deleted_at IS NULL AND status IN ('verified', 'completed')
       GROUP BY substr(created_at, 1, 7)
       ORDER BY month DESC
       LIMIT 24`
    )
  ).map((row) => ({
    month: row.month,
    count: row.count,
    totalInr: Number(row.total_paise) / 100
  }));

  const applicationsByStatus = await qAll('SELECT status, COUNT(*) AS count FROM applications WHERE deleted_at IS NULL GROUP BY status');
  const enquiriesByStatus = await qAll('SELECT status, COUNT(*) AS count FROM enquiries WHERE deleted_at IS NULL GROUP BY status');
  const rescueCasesByStatus = await qAll('SELECT status, COUNT(*) AS count FROM rescue_cases WHERE deleted_at IS NULL GROUP BY status');
  const rescueCasesByUrgency = await qAll('SELECT urgency, COUNT(*) AS count FROM rescue_cases WHERE deleted_at IS NULL GROUP BY urgency');

  const eventCapacity = (
    await qAll(
      `SELECT e.id, e.title, e.date, e.capacity,
              (SELECT COUNT(*) FROM registrations r
               WHERE r.event_id = e.id AND r.deleted_at IS NULL AND r.status NOT IN ('cancelled', 'waitlisted')) AS registered
       FROM events e
       WHERE e.deleted_at IS NULL
       ORDER BY e.date ASC, e.created_at DESC
       LIMIT 50`
    )
  ).map((row) => ({
    ...row,
    utilizationPct: row.capacity > 0 ? Math.round((row.registered / row.capacity) * 100) : 0
  }));

  const operations = can(user, 'applications') ? await followUpMetrics() : null;
  if (operations) {
    for (const entity of ['applications', 'enquiries']) {
      operations[entity].mine = (await queryList(entity, { queue: 'mine', userId: user.id, limit: 1 })).total;
    }
  }
  return {
    monthlyDonations: can(user, 'donations') ? monthlyDonations : [],
    applicationsByStatus: can(user, 'applications') ? applicationsByStatus : [],
    enquiriesByStatus: can(user, 'enquiries') ? enquiriesByStatus : [],
    rescueCasesByStatus: can(user, 'rescue_cases') ? rescueCasesByStatus : [],
    rescueCasesByUrgency: can(user, 'rescue_cases') ? rescueCasesByUrgency : [],
    eventCapacity: can(user, 'events') && can(user, 'registrations') ? eventCapacity : [],
    operations
  };
}

async function queueStatusChange(entity, id, old, changes) {
  if ((operationsEntities.includes(entity) || entity === 'rescue_cases') && changes.status && changes.status !== old.status) {
    await queueNotification('status_update', entity, id, { status: changes.status });
  }
}

async function handleUpload(req, res, user) {
  if (!['admin', 'editor', 'reviewer'].includes(user.role)) {
    fail(403, 'Media upload permission is required.');
  }

  const contentType = req.headers['content-type'] || '';
  let filename;
  let declaredType = '';
  let buf;

  if (/^multipart\/form-data/i.test(contentType)) {
    const rawBuffer = await readRawBody(req, MAX_UPLOAD);
    const parsed = parseMultipartUpload(rawBuffer, contentType);
    filename = str(parsed.filename, 'Filename', 200, true);
    declaredType = parsed.declaredMime;
    buf = parsed.buffer;
  } else {
    const input = await body(req, MAX_UPLOAD);
    filename = str(input.filename, 'Filename', 200, true);
    declaredType = input.mime || input.type || '';
    let raw = str(input.data, 'File data', MAX_UPLOAD, true);
    raw = raw.replace(/^data:[a-zA-Z0-9/+.\-]+;base64,/, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 !== 0) {
      fail(400, 'Invalid base64 file data.');
    }
    buf = Buffer.from(raw, 'base64');
  }

  if (buf.length > 16 * 1024 * 1024) {
    fail(413, 'Upload exceeds 16 MB.');
  }

  const detected = detectUpload(buf);
  if (!detected) {
    fail(400, 'Only valid JPEG, PNG, WebP, GIF, MP4, WebM or PDF files are accepted.');
  }
  const [extension, mime] = detected;
  if (declaredType && declaredType !== 'application/octet-stream' && declaredType !== mime) {
    fail(400, 'File type does not match its contents.');
  }

  const id = `${randomUUID()}.${extension}`;
  await qRun('INSERT INTO uploads(id,filename,mime,size,uploader_id) VALUES(?,?,?,?,?)', id, filename, mime, buf.length, user.id);

  try {
    await saveUploadBytes(id, buf);
    await audit(user, 'upload', 'uploads', id);
  } catch (err) {
    try {
      await qRun('DELETE FROM uploads WHERE id=?', id);
      await deleteUploadBytes(id);
    } catch {}
    throw err;
  }

  return json(res, 201, { ok: true, url: `/uploads/${id}`, type: mime, filename });
}

async function isUploadReferencedElsewhere(uploadPath, excludeMediaId) {
  if (await homepageReferencesUpload(uploadPath)) return true;
  if (await qGet('SELECT id FROM settings WHERE logo_url=? OR hero_image=?', uploadPath, uploadPath)) {
    return true;
  }
  const checks = [
    ['programs', 'image_url'],
    ['projects', 'image_url'],
    ['events', 'image_url'],
    ['media', 'url'],
    ['stories', 'image_url'],
    ['documents', 'url'],
    ['team', 'image_url'],
    ['rescue_cases', 'image_url'],
    ['campaigns', 'image_url']
  ];
  for (const [table, col] of checks) {
    const sql =
      table === 'media'
        ? `SELECT id FROM media WHERE ${col}=? AND id!=? AND deleted_at IS NULL LIMIT 1`
        : `SELECT id FROM ${table} WHERE ${col}=? AND deleted_at IS NULL LIMIT 1`;
    const row = table === 'media' ? await qGet(sql, uploadPath, excludeMediaId) : await qGet(sql, uploadPath);
    if (row) return true;
  }
  return false;
}

async function cleanupOrphanedUpload(uploadPath, excludeMediaId) {
  if (!uploadPath || !/^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp|mp4|webm|pdf)$/.test(uploadPath)) {
    return;
  }
  if (await isUploadReferencedElsewhere(uploadPath, excludeMediaId)) {
    return;
  }
  const fileId = basename(uploadPath);
  await deleteUploadBytes(fileId);
  await qRun('DELETE FROM uploads WHERE id=?', fileId);
}

function buildListFilters(entity, searchParams) {
  const filters = {};
  const allowed = fields[entity] || [];

  for (const key of ['status', 'program_id', 'event_id', 'urgency', 'role', 'priority']) {
    const val = searchParams.get(key);
    if (val !== null && val !== '' && allowed.includes(key)) {
      filters[key] = val;
    }
  }

  for (const boolKey of ['published', 'active']) {
    const val = searchParams.get(boolKey);
    if (val !== null && val !== '' && allowed.includes(boolKey)) {
      filters[boolKey] = flag(val, boolKey);
    }
  }

  return filters;
}

async function checkRegistrationTransition(old, data) {
  if (!data.status || data.status === old.status) return;
  const event = await getOne('events', old.event_id);
  if (!event || event.deleted_at) fail(409, 'The linked event is unavailable.');
  if (data.status === 'attended' && (!['registered', 'confirmed'].includes(old.status) || event.status === 'cancelled')) {
    fail(409, 'Confirm an eligible registration before recording attendance.');
  }
  if (['cancelled', 'waitlisted'].includes(old.status) && !['cancelled', 'waitlisted'].includes(data.status)) {
    const used =
      (
        await qGet(
          "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')",
          old.event_id
        )
      )?.n || 0;
    if (used >= event.capacity) fail(409, 'This event is full.');
  }
}

async function recordEnquiryHistory(user, id, old, data) {
  const changes = {};
  for (const key of ['status', 'priority', 'tag', 'assigned_to', 'follow_up_at']) {
    if (Object.hasOwn(data, key) && (data[key] ?? null) !== (old[key] ?? null)) {
      changes[key] = { from: old[key] ?? null, to: data[key] ?? null };
    }
  }
  if (Object.hasOwn(data, 'notes') && data.notes !== old.notes) changes.notes = { changed: true };
  if (Object.keys(changes).length) {
    await qRun('INSERT INTO enquiry_history(id,enquiry_id,actor_id,changes_json) VALUES(?,?,?,?)', randomUUID(), id, user.id, JSON.stringify(changes));
  }
}

async function handleBulk(req, res, user, entity) {
  if (!Object.hasOwn(fields, entity)) fail(404, 'Unknown admin module.');
  if (entity === 'audit') fail(405, 'Audit history is read only.');
  if (!can(user, entity, true)) fail(403, 'You do not have permission for this module.');

  const input = await body(req);
  if (entity === 'users') await checkLegacyStaffWrite(req);
  const action = str(input.action, 'Action', 40, true);
  if (!['status', 'published', 'soft_delete'].includes(action)) {
    fail(400, 'Invalid bulk action.');
  }

  if (
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > 500 ||
    input.ids.some((id) => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))
  ) {
    fail(400, 'Select between 1 and 500 valid record IDs.');
  }
  const ids = [...new Set(input.ids)];

  let nextStatus = null;
  let nextPublished = null;
  if (action === 'status') {
    if (!fields[entity].includes('status')) fail(400, `${entity} does not support status updates.`);
    nextStatus = state(input.status, entity);
  } else if (action === 'published') {
    if (!fields[entity].includes('published')) fail(400, `${entity} does not support publishing.`);
    if (entity === 'rescue_cases' && user.role !== 'admin') fail(403, 'Only administrators can publish rescue cases.');
    nextPublished = flag(input.published, 'published');
    if (user.role === 'editor') {
      fail(403, 'Editors cannot modify published records or publish. Ask a reviewer to unpublish or approve.');
    }
  }

  let updated = 0;
  await trans(async () => {
    for (const id of ids) {
      const old = await getOne(entity, id);
      if (!old || old.deleted_at) continue;

      if (user.role === 'editor' && (contentEntities.includes(entity) || ngoEntities.includes(entity)) && old.published) {
        fail(403, 'Editors cannot modify published records or publish.');
      }

      if (action === 'soft_delete') {
        await checkAdminUser(user, entity, old, {}, true);
        if (entity === 'donations' && ['verified', 'completed', 'refunded'].includes(old.status)) {
          fail(409, 'Verified financial records must be retained.');
        }
        updated += (await softDelete(entity, id)).changes;
      } else {
        const changes = action === 'status' ? { status: nextStatus } : { published: nextPublished };
        const validated =
          ['events', 'rescue_cases', 'applications', 'enquiries'].includes(entity) || action === 'published'
            ? await validateContent(entity, changes, old, user)
            : changes;
        if (entity === 'registrations') await checkRegistrationTransition(old, validated);
        if (entity === 'enquiries') await recordEnquiryHistory(user, id, old, validated);
        await patch(entity, id, validated);
        await queueStatusChange(entity, id, old, validated);
        updated++;
      }
    }
    await audit(user, `bulk_${action}`, entity, null, JSON.stringify({ count: updated, ids }));
  });

  return json(res, 200, { ok: true, action, updated });
}

async function featuredEventConfig() {
  const row = await qGet('SELECT event_id,enabled,cta_enabled,cta_mode FROM featured_event WHERE id=?', 'main');
  const config = { ...row, enabled: Boolean(row.enabled), cta_enabled: Boolean(row.cta_enabled) };
  const event = config.event_id ? await getOne('events', config.event_id) : null;
  return { config, event: event && !event.deleted_at ? convertRow(event) : null };
}

async function handleFeaturedEvent(req, res, method) {
  const user = await requireUser(req);
  if (user.role !== 'admin') fail(403, 'Admin permission required.');
  if (method === 'GET') return json(res, 200, await featuredEventConfig());
  if (method !== 'PATCH') fail(405, 'Method not allowed.');
  const input = await body(req);
  const allowed = ['event_id', 'enabled', 'cta_enabled', 'cta_mode'];
  if (!Object.keys(input).length || Object.keys(input).some((key) => !allowed.includes(key))) {
    fail(400, 'Provide featured event selection or visibility settings.');
  }
  const payload = await trans(async () => {
    const { config } = await featuredEventConfig();
    if ('event_id' in input) {
      config.event_id = input.event_id === null || input.event_id === '' ? null : str(input.event_id, 'Event', 80, true);
      const chosen = config.event_id && (await getOne('events', config.event_id));
      if (config.event_id && (!chosen || chosen.deleted_at)) fail(400, 'Choose an existing event.');
    }
    if ('enabled' in input) config.enabled = !!flag(input.enabled, 'Featured event visibility');
    if ('cta_enabled' in input) config.cta_enabled = !!flag(input.cta_enabled, 'Action button visibility');
    if ('cta_mode' in input) config.cta_mode = choice(input.cta_mode, 'Action button', ['details', 'register']);
    if (config.enabled) {
      const error = await featuredEventIneligibility(config.event_id ? await getOne('events', config.event_id) : null);
      if (error) fail(400, error);
    }
    await qRun(
      'UPDATE featured_event SET event_id=?,enabled=?,cta_enabled=?,cta_mode=? WHERE id=?',
      config.event_id,
      Number(config.enabled),
      Number(config.cta_enabled),
      config.cta_mode,
      'main'
    );
    await audit(user, 'update', 'featured_event', 'main');
    return featuredEventConfig();
  });
  return json(res, 200, payload);
}

async function checkLegacyStaffWrite(req) {
  if ((await requireUser(req)).role !== 'admin') fail(403, 'Administrator access required.');
  if (await ownerId()) fail(409, 'Use Staff access to manage staff or Security settings to change the owner password.');
}

export async function handleAdminRoutes(req, res, path, method, url) {
  if (path === '/api/admin/accept-invitation' || path === '/api/admin/staff-access' || path.startsWith('/api/admin/staff-access/')) {
    await handleStaffAccess(req, res, path, method);
    return true;
  }
  if (path === '/api/admin/assistant-tasks' || path.startsWith('/api/admin/assistant-tasks/')) {
    await handleAssistantTasks(req, res, path, method);
    return true;
  }
  if (path === '/api/admin/project-workspace' || path.startsWith('/api/admin/project-workspace/')) {
    await handleProjectWorkspace(req, res, path, method, url);
    return true;
  }
  if (path === '/api/admin/volunteer-workspace' || path.startsWith('/api/admin/volunteer-workspace/')) {
    await handleVolunteerWorkspace(req, res, path, method, url);
    return true;
  }
  const enquiryHistory = /^\/api\/admin\/enquiries\/([a-f0-9-]+)\/history$/.exec(path);
  if (enquiryHistory) {
    const user = await requireUser(req);
    if (!can(user, 'enquiries')) fail(403, 'Enquiry access required.');
    if (method !== 'GET') fail(405, 'Method not allowed.');
    const item = await getOne('enquiries', enquiryHistory[1]);
    if (!item || item.deleted_at) fail(404, 'Enquiry not found.');
    const order = isPg() ? 'h.created_at DESC, h.id DESC' : 'h.rowid DESC';
    const items = (
      await qAll(
        `SELECT h.id,h.created_at,h.changes_json,u.name AS actor_name FROM enquiry_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.enquiry_id=? ORDER BY ${order} LIMIT 100`,
        item.id
      )
    ).map(({ changes_json, ...row }) => ({ ...row, changes: JSON.parse(changes_json) }));
    return json(res, 200, { items });
  }
  if (['/api/admin/homepage', '/api/admin/homepage/publish', '/api/admin/homepage/rollback'].includes(path)) {
    await handleHomepageRoutes(req, res, path, method);
    return true;
  }
  if (path === '/api/admin/login' && method === 'POST') {
    rate(req, 'login', 8, 15 * 60 * 1000);
    const input = await body(req);
    const login = email(input.email);
    const p = passwordInput(input.password);
    const user = await qGet('SELECT * FROM users WHERE lower(email)=lower(?) AND deleted_at IS NULL', login);
    const valid = checkPassword(p, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!valid || !user || !user.active || !(await ownerAccessAllowed(user))) {
      fail(401, 'Invalid email or password.');
    }
    const oldToken = cookieToken(req);
    if (oldToken) await qRun('DELETE FROM sessions WHERE token_hash=?', hash(oldToken));
    await qRun('DELETE FROM sessions WHERE expires_at<=?', Date.now());
    const token = randomBytes(32).toString('hex');
    await qRun('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)', hash(token), user.id, Date.now() + SESSION_TTL, Date.now());
    setCookie(res, token, SESSION_TTL / 1000);
    await audit(user, 'login', 'users', user.id);
    return json(res, 200, { ok: true, user: publicUser(user) });
  }

  if (path === '/api/admin/session' && method === 'GET') {
    return json(res, 200, { user: publicUser(await requireUser(req)) });
  }

  if (path === '/api/admin/profile') {
    const user = await requireUser(req);
    if (method !== 'PATCH') fail(405, 'Method not allowed.');
    rate(req, 'profile:' + user.id, 10, 15 * 60_000);
    const input = await body(req, 2048);
    if (typeof input.currentPassword !== 'string' || input.currentPassword.length > 128 || !checkPassword(input.currentPassword, user.password_hash)) {
      fail(403, 'Current password is incorrect.');
    }
    if (typeof input.newPassword !== 'string' || input.newPassword.length < 15 || input.newPassword.length > 128 || !input.newPassword.trim()) {
      fail(400, 'Use a private password between 15 and 128 characters.');
    }
    const nextName = Object.hasOwn(input, 'name') && input.name !== undefined ? str(input.name, 'Name', 120, true) : undefined;
    const token = randomBytes(32).toString('hex');
    await trans(async () => {
      const changes = { password_hash: passwordHash(input.newPassword) };
      if (nextName !== undefined) changes.name = nextName;
      await patch('users', user.id, changes);
      await qRun('DELETE FROM sessions WHERE user_id=?', user.id);
      await qRun('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)', hash(token), user.id, Date.now() + SESSION_TTL, Date.now());
      await audit(user, 'update_profile', 'users', user.id);
    });
    setCookie(res, token, SESSION_TTL / 1000);
    return json(res, 200, { ok: true, user: publicUser(await getOne('users', user.id)) });
  }

  if (path === '/api/admin/owner') {
    let user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Administrator access required.');
    if (method === 'GET') {
      const currentOwner = await ownerId();
      return json(res, 200, { configured: Boolean(currentOwner), isOwner: currentOwner === user.id });
    }
    if (method !== 'POST') fail(405, 'Method not allowed.');
    rate(req, 'owner-enrollment:' + user.id, 5, 15 * 60_000);
    const input = await body(req, 2048);
    user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Administrator access required.');
    if (await ownerId()) fail(409, 'An owner is already enrolled.');
    if (input.confirm !== true || typeof input.password !== 'string' || input.password.length < 15 || input.password.length > 128) {
      fail(400, 'Confirm owner-only access and enter your current private password of at least 15 characters.');
    }
    if (!checkPassword(input.password, user.password_hash)) fail(403, 'Current password is incorrect.');
    await trans(async () => {
      if (await ownerId()) fail(409, 'An owner is already enrolled.');
      await qRun("INSERT INTO owner_account(id,user_id) VALUES('main',?)", user.id);
      setCachedOwnerId(user.id);
      await qRun('DELETE FROM sessions WHERE user_id<>?', user.id);
      await audit(user, 'owner_enrolled', 'users', user.id);
    });
    return json(res, 200, { configured: true, isOwner: true });
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    const user = await requireUser(req);
    const token = cookieToken(req);
    await qRun('DELETE FROM sessions WHERE token_hash=?', hash(token));
    setCookie(res, '', 0);
    await audit(user, 'logout', 'users', user.id);
    return json(res, 200, { ok: true });
  }

  if (path === '/api/admin/overview' && method === 'GET') {
    return json(res, 200, await overview(await requireUser(req)));
  }

  if (['/api/admin/assistants', '/api/admin/assistants/run', '/api/admin/assistants/draft'].includes(path)) {
    const user = await requireUser(req);
    const items = getAssistants(user);
    if (!items.length) fail(403, 'Assistant access is not available for this role.');
    if (path === '/api/admin/assistants') {
      if (method !== 'GET') fail(405, 'Method not allowed.');
      return json(res, 200, { mode: 'local_rules', items, modelConfigured: Boolean(configuredModel()) });
    }
    if (method !== 'POST') fail(405, 'Method not allowed.');
    rate(req, 'assistants:' + user.id, 30, 60_000);
    const input = await body(req, 1024);
    if (Object.keys(input).length !== 1 || typeof input.agent !== 'string' || !/^[a-z]{1,32}$/.test(input.agent)) {
      fail(400, 'Select a supported assistant. Free-text instructions are not accepted.');
    }
    const report = await runAssistant(user, input.agent);
    if (path.endsWith('/draft')) {
      rate(req, 'assistant-drafts:' + user.id, 5, 60_000);
      const result = await generateLocalDraft(report);
      const current = await requireUser(req);
      if (current.id !== user.id || !getAssistants(current).some((item) => item.id === input.agent)) {
        fail(403, 'Assistant permission has changed.');
      }
      return json(res, 200, result);
    }
    return json(res, 200, report);
  }

  if (path === '/api/admin/rescue-assignees') {
    const user = await requireUser(req);
    if (!['admin', 'coordinator'].includes(user.role)) fail(403, 'Rescue staff access required.');
    if (method !== 'GET') fail(405, 'Method not allowed.');
    const items = await qAll(`SELECT id, name FROM users WHERE ${assignmentEligibleSql()} ORDER BY lower(name), id`);
    return json(res, 200, { items });
  }

  if (path === '/api/admin/analytics' && method === 'GET') {
    return json(res, 200, await analyticsData(await requireUser(req)));
  }

  if (path === '/api/admin/notifications') {
    const user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    if (method !== 'GET') fail(405, 'Method not allowed.');
    const limit = Math.min(200, Math.max(1, Math.trunc(Number(url.searchParams.get('limit')) || 50)));
    const offset = Math.max(0, Math.trunc(Number(url.searchParams.get('offset')) || 0));
    const order = isPg() ? 'created_at DESC, id DESC' : 'created_at DESC, rowid DESC';
    const items = await qAll(
      `SELECT id, kind, entity, entity_id, status, attempts, last_error, next_attempt_at, sent_at, created_at, updated_at
       FROM notification_outbox
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
      limit,
      offset
    );
    const counts = Object.fromEntries(
      (await qAll('SELECT status, COUNT(*) AS n FROM notification_outbox GROUP BY status')).map((row) => [row.status, row.n])
    );
    return json(res, 200, { items, counts, limit, offset });
  }

  if (path === '/api/admin/notifications/retry') {
    const user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const hasJsonBody = /^application\/json(?:;|$)/i.test(req.headers['content-type'] || '');
    const input = hasJsonBody ? await body(req, 4096) : {};
    let reset = 0;
    const nowIso = new Date().toISOString();
    if (Array.isArray(input.ids) && input.ids.length) {
      if (input.ids.length > 100 || input.ids.some((id) => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))) {
        fail(400, 'Select up to 100 valid notification IDs.');
      }
      const uniqueIds = [...new Set(input.ids)];
      await trans(async () => {
        reset += await activateNotificationsAsync(uniqueIds);
        for (const id of uniqueIds) {
          const r = await qRun(
            "UPDATE notification_outbox SET status='queued', attempts=0, next_attempt_at=NULL, last_error='', updated_at=? WHERE id=? AND status='failed'",
            nowIso,
            id
          );
          reset += Number(r.changes);
        }
      });
    } else if (input.resetFailed === true) {
      const r = await qRun(
        "UPDATE notification_outbox SET status='queued', attempts=0, next_attempt_at=NULL, last_error='', updated_at=? WHERE status='failed'",
        nowIso
      );
      reset = Number(r.changes);
    }
    const batch = await processNotificationBatch(null);
    await audit(user, 'retry_notifications', 'notification_outbox', null, JSON.stringify({ reset, ...batch }));
    return json(res, 200, { ok: true, reset, ...batch });
  }

  if (path.startsWith('/api/admin/reports/') && (await handleOperationsReportRoutes(req, res, path, method, url))) return true;

  if (path === '/api/admin/backup' && method === 'POST') {
    const user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    if (isPg()) fail(409, 'SQLite snapshot download is available in local SQLite mode; cloud database uses managed backups.');
    const directory = mkdtempSync(join(tmpdir(), 'jpf-backup-'));
    const tempFile = join(directory, 'snapshot.sqlite');
    try {
      backupDatabase(tempFile);
      const { size } = statSync(tempFile);
      await audit(user, 'backup', 'settings', 'main');
      res.writeHead(200, {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="jpf-backup-${new Date().toISOString().slice(0, 10)}.sqlite"`,
        'Content-Length': size,
        'Cache-Control': 'no-store'
      });
      await pipeline(createReadStream(tempFile), res);
      return true;
    } finally {
      try {
        unlinkSync(tempFile);
      } catch (error) {
        if (error.code !== 'ENOENT') console.error('Backup snapshot cleanup failed:', error.code);
      }
      try {
        rmdirSync(directory);
      } catch (error) {
        if (error.code !== 'ENOENT') console.error('Backup directory cleanup failed:', error.code);
      }
    }
  }

  if (path === '/api/admin/upload' && method === 'POST') {
    return handleUpload(req, res, await requireUser(req));
  }

  const acknowledgmentRoute = /^\/api\/admin\/donations\/([a-f0-9-]+)\/receipt$/.exec(path);
  if (acknowledgmentRoute && method === 'GET') {
    return sendDonationAcknowledgment(res, await requireUser(req), acknowledgmentRoute[1]);
  }

  const exportRoute = /^\/api\/admin\/export\/([a-z_]+)$/.exec(path);
  if (exportRoute) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    return exportCsv(req, res, await requireUser(req), exportRoute[1]);
  }

  const bulkRoute = /^\/api\/admin\/bulk\/([a-z_]+)$/.exec(path);
  if (bulkRoute) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const user = await requireUser(req);
    if (bulkRoute[1] === 'users' && (await ownerId()) && user.role === 'admin') {
      fail(409, 'Use Staff access to manage invitations and sessions.');
    }
    return handleBulk(req, res, user, bulkRoute[1]);
  }

  if (path === '/api/admin/settings') {
    const user = await requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    if (method === 'GET') {
      const settings = convertRow(await getOne('settings', 'main'));
      return json(res, 200, { items: [settings], settings });
    }
    if (method === 'PATCH' || method === 'POST') {
      const data = await settingsPatch(await body(req));
      await patch('settings', 'main', data);
      await audit(user, 'update', 'settings', 'main');
      return json(res, 200, { ok: true, id: 'main', settings: convertRow(await getOne('settings', 'main')) });
    }
    fail(405, 'Method not allowed.');
  }
  if (path === '/api/admin/featured-event') return handleFeaturedEvent(req, res, method);

  const adminRoute = /^\/api\/admin\/([a-z_]+)(?:\/([a-f0-9-]+))?$/.exec(path);
  if (!adminRoute) return false;

  const user = await requireUser(req);
  const entity = adminRoute[1];
  const id = adminRoute[2];
  if (!Object.hasOwn(fields, entity)) fail(404, 'Unknown admin module.');
  if (!can(user, entity, method !== 'GET')) fail(403, 'You do not have permission for this module.');
  if (entity === 'users' && method !== 'GET' && (await ownerId())) {
    fail(409, 'Use Staff access to manage staff or Security settings to change the owner password.');
  }

  if (method === 'GET' && !id) {
    const limit = Math.min(500, Math.max(1, Math.trunc(Number(url.searchParams.get('limit')) || 200)));
    const offset = Math.max(0, Math.trunc(Number(url.searchParams.get('offset')) || 0));
    const q = url.searchParams.get('q') || '';
    const sort = url.searchParams.get('sort') || '';
    const filters = buildListFilters(entity, url.searchParams);
    const queue = url.searchParams.get('queue') || '';
    const allowedQueues =
      entity === 'rescue_cases'
        ? ['urgent', 'unassigned']
        : ['applications', 'enquiries'].includes(entity)
          ? ['mine', 'unassigned', 'overdue']
          : [];
    if (queue && !allowedQueues.includes(queue)) fail(400, 'Unknown queue.');
    const { items, total } = await queryList(entity, { q, filters, sort, limit, offset, queue, userId: user.id });
    return json(res, 200, { items, total, limit, offset });
  }

  if (method === 'GET' && id) {
    const item = await getOne(entity, id);
    if (!item || item.deleted_at) fail(404, 'Record not found.');
    return json(res, 200, {
      item:
        entity === 'users'
          ? publicUser(item)
          : entity === 'donations'
            ? { ...convertRow(item), amount: item.amount / 100 }
            : convertRow(item)
    });
  }

  if (entity === 'audit') fail(405, 'Audit history is read only.');

  if (method === 'POST' && !id) {
    const input = await body(req);
    if (entity === 'users') await checkLegacyStaffWrite(req);
    const data = await validateContent(entity, input, null, user);
    let created;
    if (entity === 'registrations') {
      if (data.status === 'attended') fail(400, 'Create the registration before recording attendance.');
      created = await register(await registrationData(data, data.event_id), user, data.status || 'registered');
    } else {
      created = await trans(async () => {
        const newId = await insert(entity, data);
        await audit(user, 'create', entity, newId);
        return newId;
      });
    }
    return json(res, 201, { ok: true, id: created });
  }

  if (method === 'PATCH' && id) {
    const input = await body(req);
    if (entity === 'users') await checkLegacyStaffWrite(req);
    const old = await getOne(entity, id);
    if (!old || old.deleted_at) fail(404, 'Record not found.');
    const data = await validateContent(entity, input, old, user);
    await checkAdminUser(user, entity, old, data);
    if (entity === 'registrations' && data.event_id && data.event_id !== old.event_id) {
      fail(409, 'Use a new registration to change the registered event.');
    }
    await trans(async () => {
      if (entity === 'registrations') await checkRegistrationTransition(old, data);
      if (entity === 'enquiries') await recordEnquiryHistory(user, id, old, data);
      if (entity === 'events' && data.capacity !== undefined) {
        const n =
          (
            await qGet(
              "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')",
              id
            )
          )?.n || 0;
        if (data.capacity < n) {
          fail(409, 'Capacity cannot be reduced below active registrations.');
        }
      }
      await patch(entity, id, data);
      if (entity === 'users' && (data.password_hash || data.active === 0 || data.role)) {
        await qRun('DELETE FROM sessions WHERE user_id=?', id);
      }
      await queueStatusChange(entity, id, old, data);
      await audit(user, 'update', entity, id);
    });
    return json(res, 200, { ok: true, id });
  }

  if (method === 'DELETE' && id) {
    const old = await getOne(entity, id);
    if (!old || old.deleted_at) fail(404, 'Record not found.');
    if (user.role === 'editor' && old.published) {
      fail(403, 'An editor cannot delete published content.');
    }
    await checkAdminUser(user, entity, old, {}, true);
    if (entity === 'donations' && ['verified', 'completed', 'refunded'].includes(old.status)) {
      fail(409, 'Verified financial records must be retained.');
    }
    await trans(async () => {
      await qRun(`DELETE FROM ${entity} WHERE id=?`, id);
      if (entity === 'media' && old.url) {
        await cleanupOrphanedUpload(old.url, id);
      }
      await audit(user, 'delete', entity, id);
    });
    return json(res, 200, { ok: true, id });
  }

  fail(405, 'Method not allowed.');
}
