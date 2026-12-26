import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import {
  db,
  UPLOAD_DIR,
  fields,
  contentEntities,
  ngoEntities,
  operationsEntities,
  hash,
  checkPassword,
  publicUser,
  getOne,
  audit,
  queueNotification,
  list,
  queryList,
  convertRow,
  insert,
  patch,
  softDelete,
  trans,
  backupDatabase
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
import {
  MAX_UPLOAD,
  body,
  escapeHtml,
  fail,
  html,
  json,
  readRawBody
} from '../utils/http.mjs';
import {
  email,
  flag,
  passwordInput,
  registrationData,
  settingsPatch,
  state,
  str,
  validateContent
} from '../validators/content.mjs';
import { register } from './public.mjs';

function overview(user) {
  const entities = ['programs', 'projects', 'events', 'applications', 'enquiries', 'registrations', 'media', 'donations'];
  const counts = {};
  for (const t of entities) {
    if (can(user, t)) {
      counts[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE deleted_at IS NULL`).get().n;
    } else if (user.role === 'analyst' && ['programs', 'projects', 'events', 'media'].includes(t)) {
      const programScope = fields[t].includes('program_id')
        ? ' AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL))'
        : '';
      counts[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE published=1 AND deleted_at IS NULL${programScope}`).get().n;
    }
  }
  return {
    counts,
    recentApplications: can(user, 'applications') ? list('applications', 5) : [],
    recentEnquiries: can(user, 'enquiries') ? list('enquiries', 5) : [],
    notificationsPending: user.role === 'admin' ? db.prepare('SELECT COUNT(*) AS n FROM notification_outbox').get().n : null,
    notificationsDelivery: 'Not configured',
    donationsEnabled: false
  };
}

function analyticsData() {
  const monthlyDonations = db
    .prepare(
      `SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total_paise
       FROM donations
       WHERE deleted_at IS NULL AND status IN ('verified', 'completed')
       GROUP BY substr(created_at, 1, 7)
       ORDER BY month DESC
       LIMIT 24`
    )
    .all()
    .map((row) => ({
      month: row.month,
      count: row.count,
      totalInr: row.total_paise / 100
    }));

  const applicationsByStatus = db
    .prepare('SELECT status, COUNT(*) AS count FROM applications WHERE deleted_at IS NULL GROUP BY status')
    .all();

  const enquiriesByStatus = db
    .prepare('SELECT status, COUNT(*) AS count FROM enquiries WHERE deleted_at IS NULL GROUP BY status')
    .all();

  const rescueCasesByStatus = db
    .prepare('SELECT status, COUNT(*) AS count FROM rescue_cases WHERE deleted_at IS NULL GROUP BY status')
    .all();

  const rescueCasesByUrgency = db
    .prepare('SELECT urgency, COUNT(*) AS count FROM rescue_cases WHERE deleted_at IS NULL GROUP BY urgency')
    .all();

  const eventCapacity = db
    .prepare(
      `SELECT e.id, e.title, e.date, e.capacity,
              (SELECT COUNT(*) FROM registrations r
               WHERE r.event_id = e.id AND r.deleted_at IS NULL AND r.status NOT IN ('cancelled', 'waitlisted')) AS registered
       FROM events e
       WHERE e.deleted_at IS NULL
       ORDER BY e.date ASC, e.created_at DESC
       LIMIT 50`
    )
    .all()
    .map((row) => ({
      ...row,
      utilizationPct: row.capacity > 0 ? Math.round((row.registered / row.capacity) * 100) : 0
    }));

  return {
    monthlyDonations,
    applicationsByStatus,
    enquiriesByStatus,
    rescueCasesByStatus,
    rescueCasesByUrgency,
    eventCapacity
  };
}

function renderReceiptHtml(donation, settings) {
  const amountInr = (donation.amount / 100).toFixed(2);
  const receiptNo = donation.receipt_number || `JPF-80G-${donation.id.slice(0, 8).toUpperCase()}`;
  const dateStr = (donation.created_at || '').slice(0, 10);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>80G Donation Receipt - ${escapeHtml(receiptNo)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #1f2933; margin: 2rem auto; max-width: 720px; line-height: 1.5; }
  .card { border: 1px solid #cbd2d9; border-radius: 8px; padding: 2rem; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1f6f5b; padding-bottom: 1rem; margin-bottom: 1.5rem; }
  h1 { margin: 0; font-size: 1.35rem; color: #1f6f5b; }
  .meta { text-align: right; font-size: 0.9rem; }
  table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
  th, td { text-align: left; padding: 0.5rem 0.25rem; border-bottom: 1px solid #e4e7eb; }
  th { width: 35%; color: #52606d; font-weight: 600; }
  .footer { margin-top: 2rem; font-size: 0.85rem; color: #52606d; }
  @media print { body { margin: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <h1>${escapeHtml(settings?.name || 'Jeevni Parivar Foundation')}</h1>
        <div>${escapeHtml(settings?.address || '')}</div>
        <div>${escapeHtml(settings?.email || '')} ${settings?.phone ? ' | ' + escapeHtml(settings.phone) : ''}</div>
      </div>
      <div class="meta">
        <strong>80G Donation Receipt</strong><br>
        Receipt No: ${escapeHtml(receiptNo)}<br>
        Date: ${escapeHtml(dateStr)}<br>
        ${donation.fy_year ? `FY: ${escapeHtml(donation.fy_year)}<br>` : ''}
      </div>
    </div>
    <table>
      <tr><th>Donor Name</th><td>${escapeHtml(donation.name || 'Anonymous Donor')}</td></tr>
      <tr><th>Donor Email</th><td>${escapeHtml(donation.email || 'N/A')}</td></tr>
      ${donation.donor_pan ? `<tr><th>Donor PAN</th><td>${escapeHtml(donation.donor_pan)}</td></tr>` : ''}
      ${donation.donor_address ? `<tr><th>Donor Address</th><td>${escapeHtml(donation.donor_address)}</td></tr>` : ''}
      <tr><th>Amount</th><td><strong>INR ${escapeHtml(amountInr)}</strong></td></tr>
      <tr><th>Payment Mode</th><td>${escapeHtml(donation.payment_mode || 'Manual / Bank Transfer')}</td></tr>
      <tr><th>Reference</th><td>${escapeHtml(donation.reference)}</td></tr>
      <tr><th>Status</th><td>${escapeHtml(donation.status)}</td></tr>
    </table>
    <div class="footer">
      <p>This receipt acknowledges a verified contribution recorded by ${escapeHtml(settings?.name || 'Jeevni Parivar Foundation')}. Eligible for deduction under Section 80G of the Income Tax Act, 1961, subject to foundation registration terms.</p>
    </div>
  </div>
</body>
</html>`;
}

function detectUpload(buffer) {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ['png', 'image/png'];
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ['jpg', 'image/jpeg'];
  if (['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return ['gif', 'image/gif'];
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'image/webp'];
  if (buffer.toString('ascii', 4, 8) === 'ftyp') return ['mp4', 'video/mp4'];
  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ['webm', 'video/webm'];
  if (buffer.toString('ascii', 0, 5) === '%PDF-') return ['pdf', 'application/pdf'];
  return null;
}

function parseMultipartUpload(rawBuffer, contentType) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!boundaryMatch) fail(400, 'Missing multipart boundary.');
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const boundaryBuf = Buffer.from(`--${boundary}`);

  let start = rawBuffer.indexOf(boundaryBuf);
  if (start === -1) fail(400, 'Malformed multipart body.');

  while (start !== -1) {
    start += boundaryBuf.length;
    if (rawBuffer.subarray(start, start + 2).equals(Buffer.from('--'))) break;
    if (rawBuffer.subarray(start, start + 2).equals(Buffer.from('\r\n'))) start += 2;

    const headerEnd = rawBuffer.indexOf(Buffer.from('\r\n\r\n'), start);
    if (headerEnd === -1) break;

    const headersText = rawBuffer.subarray(start, headerEnd).toString('utf8');
    const bodyStart = headerEnd + 4;
    const nextBoundary = rawBuffer.indexOf(boundaryBuf, bodyStart);
    if (nextBoundary === -1) break;

    let bodyEnd = nextBoundary;
    if (rawBuffer.subarray(bodyEnd - 2, bodyEnd).equals(Buffer.from('\r\n'))) {
      bodyEnd -= 2;
    }

    const filenameMatch = /filename="([^"]*)"/i.exec(headersText);
    if (filenameMatch && filenameMatch[1]) {
      const mimeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(headersText);
      return {
        filename: basename(filenameMatch[1]),
        declaredMime: mimeMatch ? mimeMatch[1].trim().toLowerCase() : '',
        buffer: rawBuffer.subarray(bodyStart, bodyEnd)
      };
    }
    start = nextBoundary;
  }

  fail(400, 'No file field found in multipart upload.');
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
  const filepath = resolve(UPLOAD_DIR, id);
  writeFileSync(filepath, buf, { flag: 'wx' });

  try {
    db.prepare('INSERT INTO uploads(id,filename,mime,size,uploader_id) VALUES(?,?,?,?,?)').run(
      id,
      filename,
      mime,
      buf.length,
      user.id
    );
    audit(user, 'upload', 'uploads', id);
  } catch (err) {
    try {
      unlinkSync(filepath);
    } catch {}
    throw err;
  }

  return json(res, 201, { ok: true, url: `/uploads/${id}`, type: mime, filename });
}

function isUploadReferencedElsewhere(uploadPath, excludeMediaId) {
  if (db.prepare('SELECT id FROM settings WHERE logo_url=? OR hero_image=?').get(uploadPath, uploadPath)) {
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
    const row = table === 'media' ? db.prepare(sql).get(uploadPath, excludeMediaId) : db.prepare(sql).get(uploadPath);
    if (row) return true;
  }
  return false;
}

function cleanupOrphanedUpload(uploadPath, excludeMediaId) {
  if (!uploadPath || !/^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp|mp4|webm|pdf)$/.test(uploadPath)) {
    return;
  }
  if (isUploadReferencedElsewhere(uploadPath, excludeMediaId)) {
    return;
  }
  const fileId = basename(uploadPath);
  db.prepare('DELETE FROM uploads WHERE id=?').run(fileId);
  try {
    unlinkSync(resolve(UPLOAD_DIR, fileId));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

function buildListFilters(entity, searchParams) {
  const filters = {};
  const allowed = fields[entity] || [];

  for (const key of ['status', 'program_id', 'urgency', 'role']) {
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

async function handleBulk(req, res, user, entity) {
  if (!Object.hasOwn(fields, entity)) fail(404, 'Unknown admin module.');
  if (entity === 'audit') fail(405, 'Audit history is read only.');
  if (!can(user, entity, true)) fail(403, 'You do not have permission for this module.');

  const input = await body(req);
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
    nextPublished = flag(input.published, 'published');
    if (user.role === 'editor') {
      fail(403, 'Editors cannot modify published records or publish. Ask a reviewer to unpublish or approve.');
    }
  }

  let updated = 0;
  trans(() => {
    for (const id of ids) {
      const old = getOne(entity, id);
      if (!old || old.deleted_at) continue;

      if (user.role === 'editor' && (contentEntities.includes(entity) || ngoEntities.includes(entity)) && old.published) {
        fail(403, 'Editors cannot modify published records or publish.');
      }

      if (action === 'soft_delete') {
        checkAdminUser(user, entity, old, {}, true);
        if (entity === 'donations' && ['verified', 'completed', 'refunded'].includes(old.status)) {
          fail(409, 'Verified financial records must be retained.');
        }
        updated += softDelete(entity, id).changes;
      } else if (action === 'status') {
        patch(entity, id, { status: nextStatus });
        updated++;
      } else if (action === 'published') {
        patch(entity, id, { published: nextPublished });
        updated++;
      }
    }
    audit(user, `bulk_${action}`, entity, null, JSON.stringify({ count: updated, ids }));
  });

  return json(res, 200, { ok: true, action, updated });
}

export async function handleAdminRoutes(req, res, path, method, url) {
  if (path === '/api/admin/login' && method === 'POST') {
    rate(req, 'login', 8, 15 * 60 * 1000);
    const input = await body(req);
    const login = email(input.email);
    const p = passwordInput(input.password);
    const user = db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE AND deleted_at IS NULL').get(login);
    const valid = checkPassword(p, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!valid || !user || !user.active) {
      fail(401, 'Invalid email or password.');
    }
    const oldToken = cookieToken(req);
    if (oldToken) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(oldToken));
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)').run(
      hash(token),
      user.id,
      Date.now() + SESSION_TTL,
      Date.now()
    );
    setCookie(res, token, SESSION_TTL / 1000);
    audit(user, 'login', 'users', user.id);
    return json(res, 200, { ok: true, user: publicUser(user) });
  }

  if (path === '/api/admin/session' && method === 'GET') {
    return json(res, 200, { user: publicUser(requireUser(req)) });
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    const user = requireUser(req);
    const token = cookieToken(req);
    db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));
    setCookie(res, '', 0);
    audit(user, 'logout', 'users', user.id);
    return json(res, 200, { ok: true });
  }

  if (path === '/api/admin/overview' && method === 'GET') {
    return json(res, 200, overview(requireUser(req)));
  }

  if (path === '/api/admin/analytics' && method === 'GET') {
    requireUser(req);
    return json(res, 200, analyticsData());
  }

  if (path === '/api/admin/backup' && method === 'POST') {
    const user = requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    const tempFile = join(tmpdir(), `jpf-backup-${randomUUID()}.sqlite`);
    try {
      backupDatabase(tempFile);
      const data = readFileSync(tempFile);
      audit(user, 'backup', 'settings', 'main');
      res.writeHead(200, {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="jpf-backup-${new Date().toISOString().slice(0, 10)}.sqlite"`,
        'Content-Length': data.length,
        'Cache-Control': 'no-store'
      });
      return res.end(data);
    } finally {
      try {
        unlinkSync(tempFile);
      } catch {}
    }
  }

  if (path === '/api/admin/upload' && method === 'POST') {
    return handleUpload(req, res, requireUser(req));
  }

  const receiptRoute = /^\/api\/admin\/donations\/([a-f0-9-]+)\/receipt$/.exec(path);
  if (receiptRoute && method === 'GET') {
    const user = requireUser(req);
    if (!can(user, 'donations', false)) fail(403, 'You do not have permission for this module.');
    const donation = getOne('donations', receiptRoute[1]);
    if (!donation || donation.deleted_at) fail(404, 'Record not found.');
    if (!['verified', 'completed'].includes(donation.status)) {
      fail(409, 'Receipt is only available for verified or completed donations.');
    }
    const settings = getOne('settings', 'main');
    return html(res, 200, renderReceiptHtml(donation, settings));
  }

  const exportRoute = /^\/api\/admin\/export\/([a-z_]+)$/.exec(path);
  if (exportRoute) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    return exportCsv(req, res, requireUser(req), exportRoute[1]);
  }

  const bulkRoute = /^\/api\/admin\/bulk\/([a-z_]+)$/.exec(path);
  if (bulkRoute) {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    return handleBulk(req, res, requireUser(req), bulkRoute[1]);
  }

  if (path === '/api/admin/settings') {
    const user = requireUser(req);
    if (user.role !== 'admin') fail(403, 'Admin permission required.');
    if (method === 'GET') {
      const settings = convertRow(getOne('settings', 'main'));
      return json(res, 200, { items: [settings], settings });
    }
    if (method === 'PATCH' || method === 'POST') {
      const data = settingsPatch(await body(req));
      patch('settings', 'main', data);
      audit(user, 'update', 'settings', 'main');
      return json(res, 200, { ok: true, id: 'main', settings: convertRow(getOne('settings', 'main')) });
    }
    fail(405, 'Method not allowed.');
  }

  const adminRoute = /^\/api\/admin\/([a-z_]+)(?:\/([a-f0-9-]+))?$/.exec(path);
  if (!adminRoute) return false;

  const user = requireUser(req);
  const entity = adminRoute[1];
  const id = adminRoute[2];
  if (!Object.hasOwn(fields, entity)) fail(404, 'Unknown admin module.');
  if (!can(user, entity, method !== 'GET')) fail(403, 'You do not have permission for this module.');

  if (method === 'GET' && !id) {
    const limit = Math.min(500, Math.max(1, Math.trunc(Number(url.searchParams.get('limit')) || 200)));
    const offset = Math.max(0, Math.trunc(Number(url.searchParams.get('offset')) || 0));
    const q = url.searchParams.get('q') || '';
    const sort = url.searchParams.get('sort') || '';
    const filters = buildListFilters(entity, url.searchParams);
    const { items, total } = queryList(entity, { q, filters, sort, limit, offset });
    return json(res, 200, { items, total, limit, offset });
  }

  if (method === 'GET' && id) {
    const item = getOne(entity, id);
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
    const data = validateContent(entity, input, null, user);
    let created;
    if (entity === 'registrations') {
      created = register(registrationData(data, data.event_id), user, data.status || 'registered');
    } else {
      created = trans(() => {
        const newId = insert(entity, data);
        audit(user, 'create', entity, newId);
        return newId;
      });
    }
    return json(res, 201, { ok: true, id: created });
  }

  if (method === 'PATCH' && id) {
    const old = getOne(entity, id);
    if (!old || old.deleted_at) fail(404, 'Record not found.');
    const data = validateContent(entity, await body(req), old, user);
    checkAdminUser(user, entity, old, data);
    if (entity === 'registrations' && data.event_id && data.event_id !== old.event_id) {
      fail(409, 'Use a new registration to change the registered event.');
    }
    trans(() => {
      if (
        entity === 'registrations' &&
        ['cancelled', 'waitlisted'].includes(old.status) &&
        data.status &&
        !['cancelled', 'waitlisted'].includes(data.status)
      ) {
        const event = getOne('events', old.event_id);
        const used = db
          .prepare(
            "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')"
          )
          .get(old.event_id).n;
        if (data.status !== 'waitlisted' && used >= event.capacity) {
          fail(409, 'This event is full.');
        }
      }
      if (entity === 'events' && data.capacity !== undefined) {
        const n = db
          .prepare(
            "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')"
          )
          .get(id).n;
        if (data.capacity < n) {
          fail(409, 'Capacity cannot be reduced below active registrations.');
        }
      }
      patch(entity, id, data);
      if (entity === 'users' && (data.password_hash || data.active === 0 || data.role)) {
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      }
      if (operationsEntities.includes(entity) && data.status && data.status !== old.status) {
        queueNotification('status_update', entity, id);
      }
      audit(user, 'update', entity, id);
    });
    return json(res, 200, { ok: true, id });
  }

  if (method === 'DELETE' && id) {
    const old = getOne(entity, id);
    if (!old || old.deleted_at) fail(404, 'Record not found.');
    if (user.role === 'editor' && old.published) {
      fail(403, 'An editor cannot delete published content.');
    }
    checkAdminUser(user, entity, old, {}, true);
    if (entity === 'donations' && ['verified', 'completed', 'refunded'].includes(old.status)) {
      fail(409, 'Verified financial records must be retained.');
    }
    trans(() => {
      db.prepare(`DELETE FROM ${entity} WHERE id=?`).run(id);
      if (entity === 'media' && old.url) {
        cleanupOrphanedUpload(old.url, id);
      }
      audit(user, 'delete', entity, id);
    });
    return json(res, 200, { ok: true, id });
  }

  fail(405, 'Method not allowed.');
}
