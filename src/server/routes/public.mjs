import {
  db,
  fields,
  contentEntities,
  hash,
  convertRow,
  getOne,
  audit,
  queueNotification,
  insert,
  patch,
  trans
} from '../../../db.mjs';
import { rate } from '../middleware/security.mjs';
import { body, fail, json } from '../utils/http.mjs';
import {
  applicationData,
  enquiryData,
  registrationData,
  rescueReportData,
  generateRescueCaseCode
} from '../validators/content.mjs';

const publicColumns = {
  programs: 'id,slug,title,summary,body,image_url',
  projects: 'id,slug,title,summary,body,program_id,image_url,location,date,status',
  events: 'id,title,summary,body,program_id,image_url,location,date,capacity,status',
  media: 'id,title,url,type,program_id,alt',
  stories: 'id,title,summary,body,image_url',
  metrics: 'id,label,value,unit,period,source',
  documents: 'id,title,url,description',
  team: 'id,name,role,bio,image_url',
  policies: 'id,slug,title,body'
};

function fingerprint(scope, data, req) {
  const optional = req.headers['idempotency-key'];
  if (optional && typeof optional === 'string' && optional.length > 128) {
    fail(400, 'Idempotency key is too long.');
  }
  return hash(JSON.stringify([scope, optional || '', data]));
}

function recordSubmission(table, data, req) {
  const fp = fingerprint(table, data, req);
  return trans(() => {
    db.prepare('DELETE FROM submission_keys WHERE expires_at<=?').run(Date.now());
    const existing = db.prepare('SELECT record_id FROM submission_keys WHERE scope=? AND key_hash=?').get(table, fp);
    if (existing && getOne(table, existing.record_id)) return existing.record_id;
    const id = insert(table, data);
    db.prepare('INSERT OR REPLACE INTO submission_keys(scope,key_hash,record_id,expires_at) VALUES(?,?,?,?)').run(
      table,
      fp,
      id,
      Date.now() + 10 * 60 * 1000
    );
    queueNotification('acknowledgement', table, id);
    audit(null, 'submit', table, id);
    return id;
  });
}

function recordRescueSubmission(data, req) {
  const fp = fingerprint('rescue_cases', data, req);
  return trans(() => {
    db.prepare('DELETE FROM submission_keys WHERE expires_at<=?').run(Date.now());
    const existing = db
      .prepare('SELECT record_id FROM submission_keys WHERE scope=? AND key_hash=?')
      .get('rescue_cases', fp);
    if (existing) {
      const existingRecord = getOne('rescue_cases', existing.record_id);
      if (existingRecord && !existingRecord.deleted_at) {
        return { id: existingRecord.id, case_code: existingRecord.case_code };
      }
    }
    const caseCode = generateRescueCaseCode();
    const id = insert('rescue_cases', { ...data, case_code: caseCode });
    db.prepare('INSERT OR REPLACE INTO submission_keys(scope,key_hash,record_id,expires_at) VALUES(?,?,?,?)').run(
      'rescue_cases',
      fp,
      id,
      Date.now() + 10 * 60 * 1000
    );
    queueNotification('rescue_report', 'rescue_cases', id, { case_code: caseCode });
    audit(null, 'submit', 'rescue_cases', id);
    return { id, case_code: caseCode };
  });
}

function eventHasPassed(date) {
  if (!date) return false;
  const time = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T23:59:59+05:30` : date);
  return Number.isFinite(time) && time < Date.now();
}

export function register(data, user = null, requestedStatus = 'registered') {
  return trans(() => {
    const event = getOne('events', data.event_id);
    if (!event || event.deleted_at || !event.published || event.status !== 'open') {
      fail(409, 'Registration is not available for this event.');
    }
    if (eventHasPassed(event.date)) {
      fail(409, 'Registration is closed for this past event.');
    }
    const existing = db
      .prepare('SELECT * FROM registrations WHERE event_id=? AND email=? COLLATE NOCASE AND deleted_at IS NULL')
      .get(data.event_id, data.email);
    if (existing && existing.status !== 'cancelled') return existing.id;

    const used = db
      .prepare(
        "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')"
      )
      .get(event.id).n;

    if (!['waitlisted', 'cancelled'].includes(requestedStatus) && (event.capacity <= 0 || used >= event.capacity)) {
      fail(409, 'This event is full or its capacity has not been configured.');
    }

    let id;
    if (existing) {
      id = existing.id;
      patch('registrations', id, { name: data.name, phone: data.phone, status: requestedStatus });
    } else {
      id = insert('registrations', { ...data, status: requestedStatus });
    }
    audit(user, 'register', 'registrations', id);
    queueNotification('registration_confirmation', 'registrations', id);
    return id;
  });
}

export function publicData() {
  const settings = convertRow(db.prepare('SELECT * FROM settings WHERE id=?').get('main'));
  delete settings.id;
  delete settings.updated_at;
  settings.donationsEnabled = false;

  const result = { settings };
  for (const entity of contentEntities) {
    const hasProgram = fields[entity].includes('program_id');
    const where = hasProgram
      ? 'published=1 AND deleted_at IS NULL AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL))'
      : 'published=1 AND deleted_at IS NULL';
    const order = entity === 'programs' ? 'rowid ASC' : entity === 'events' ? 'date ASC,created_at DESC' : 'created_at DESC';
    result[entity] = db.prepare(`SELECT ${publicColumns[entity]} FROM ${entity} WHERE ${where} ORDER BY ${order}`).all();
  }

  result.campaigns = db
    .prepare(
      'SELECT id,slug,title,summary,body,program_id,image_url,goal_amount,raised_amount,start_date,end_date,status FROM campaigns WHERE published=1 AND deleted_at IS NULL AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL)) ORDER BY created_at DESC'
    )
    .all();

  result.rescue_cases = db
    .prepare(
      'SELECT id,case_code,location,species,summary AS condition_summary,urgency,status,image_url AS photo_url,created_at FROM rescue_cases WHERE published=1 AND deleted_at IS NULL ORDER BY created_at DESC'
    )
    .all();

  return result;
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSitemapXml(req) {
  const proto = process.env.JPF_SECURE_COOKIE === '1' ? 'https' : 'http';
  const baseUrl = `${proto}://${req.headers.host}`;
  const urls = [{ loc: `${baseUrl}/`, lastmod: '' }];

  const programs = db
    .prepare('SELECT slug, updated_at FROM programs WHERE published=1 AND deleted_at IS NULL ORDER BY rowid ASC')
    .all();
  for (const row of programs) {
    urls.push({ loc: `${baseUrl}/#/programs/${encodeURIComponent(row.slug)}`, lastmod: row.updated_at });
  }

  const projects = db
    .prepare('SELECT slug, updated_at FROM projects WHERE published=1 AND deleted_at IS NULL ORDER BY created_at DESC')
    .all();
  for (const row of projects) {
    urls.push({ loc: `${baseUrl}/#/projects/${encodeURIComponent(row.slug)}`, lastmod: row.updated_at });
  }

  const events = db
    .prepare('SELECT id, updated_at FROM events WHERE published=1 AND deleted_at IS NULL ORDER BY date ASC')
    .all();
  for (const row of events) {
    urls.push({ loc: `${baseUrl}/#/events/${encodeURIComponent(row.id)}`, lastmod: row.updated_at });
  }

  const policies = db
    .prepare('SELECT slug, updated_at FROM policies WHERE published=1 AND deleted_at IS NULL ORDER BY created_at DESC')
    .all();
  for (const row of policies) {
    urls.push({ loc: `${baseUrl}/#/policies/${encodeURIComponent(row.slug)}`, lastmod: row.updated_at });
  }

  const entries = urls
    .map(
      (u) =>
        `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${escapeXml(u.lastmod.slice(0, 10))}</lastmod>` : ''}</url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export async function handlePublicRoutes(req, res, path, method) {
  if (path === '/health' && (method === 'GET' || method === 'HEAD')) {
    if (method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    json(res, 200, { ok: true, status: 'ok' });
    return true;
  }

  if (path === '/ready' && (method === 'GET' || method === 'HEAD')) {
    try {
      db.prepare('SELECT 1').get();
    } catch {
      json(res, 503, { ok: false, status: 'not_ready' });
      return true;
    }
    if (method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    json(res, 200, { ok: true, status: 'ready', uptimeSec: Math.floor(process.uptime()) });
    return true;
  }

  if (path === '/sitemap.xml' && (method === 'GET' || method === 'HEAD')) {
    const xml = buildSitemapXml(req);
    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(method === 'HEAD' ? '' : xml);
    return true;
  }

  if (path === '/api/public' && method === 'GET') {
    json(res, 200, publicData());
    return true;
  }

  if (path === '/api/applications' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = applicationData(await body(req));
    const id = recordSubmission('applications', data, req);
    json(res, 201, { ok: true, id, message: 'Application received. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/enquiries' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = enquiryData(await body(req));
    const id = recordSubmission('enquiries', data, req);
    json(res, 201, { ok: true, id, message: 'Enquiry received. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/rescue-reports' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = rescueReportData(await body(req));
    const { id, case_code } = recordRescueSubmission(data, req);
    json(res, 201, {
      ok: true,
      id,
      case_code,
      message: 'Rescue report received. Email delivery is not configured.'
    });
    return true;
  }

  const eventRoute = /^\/api\/events\/([a-f0-9-]+)\/register$/.exec(path);
  if (eventRoute && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = registrationData(await body(req), eventRoute[1]);
    const id = register(data);
    json(res, 201, { ok: true, id, message: 'Registration recorded. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/donations/order' || path === '/api/payments/webhook') {
    fail(503, 'Online payments are not configured or approved.');
  }

  return false;
}
