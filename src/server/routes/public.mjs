import { randomBytes, randomUUID } from 'node:crypto';
import {
  fields,
  contentEntities,
  hash,
  convertRow,
  getOne,
  audit,
  queueNotification,
  insert,
  patch,
  trans,
  isPg,
  qGet,
  qAll,
  qRun,
  saveUploadBytes,
  deleteUploadBytes
} from '../../../db.mjs';
import { rate } from '../middleware/security.mjs';
import { publishedHomepage } from '../services/homepage.mjs';
import { body, fail, json, readRawBody } from '../utils/http.mjs';
import { detectUpload, parseMultipartForm } from '../utils/upload.mjs';
import {
  applicationData,
  enquiryData,
  registrationData,
  rescueReportData,
  generateRescueCaseCode,
  eventHasCapacity,
  featuredEventIneligibility,
  registrationUnavailableReason,
  str
} from '../validators/content.mjs';

const publicColumns = {
  programs: 'id,slug,title,summary,body,image_url',
  projects: 'id,slug,title,summary,body,program_id,image_url,location,date,status',
  events: 'id,title,summary,body,program_id,image_url,image_alt,location,date,start_at,end_at,registration_until,capacity,status',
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

async function recordSubmission(table, data, req) {
  const fp = fingerprint(table, data, req);
  return trans(async () => {
    await qRun('DELETE FROM submission_keys WHERE expires_at<=?', Date.now());
    const existing = await qGet('SELECT record_id FROM submission_keys WHERE scope=? AND key_hash=?', table, fp);
    if (existing && (await getOne(table, existing.record_id))) return existing.record_id;
    const id = await insert(table, data);
    await qRun(
      'INSERT INTO submission_keys(scope,key_hash,record_id,expires_at) VALUES(?,?,?,?) ON CONFLICT(scope,key_hash) DO UPDATE SET record_id=excluded.record_id, expires_at=excluded.expires_at',
      table,
      fp,
      id,
      Date.now() + 10 * 60 * 1000
    );
    await queueNotification('acknowledgement', table, id);
    await audit(null, 'submit', table, id);
    return id;
  });
}

const MAX_RESCUE_PHOTO_BYTES = 5 * 1024 * 1024;
const RESCUE_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'webp']);

function validateRescuePhoto(buf, filename, declaredMime = '') {
  if (!buf || !buf.length) fail(400, 'Photo file is empty.');
  if (buf.length > MAX_RESCUE_PHOTO_BYTES) fail(413, 'Photo exceeds 5 MB.');
  const detected = detectUpload(buf);
  if (!detected || !RESCUE_IMAGE_EXTENSIONS.has(detected[0])) {
    fail(400, 'Only valid PNG, JPEG or WebP photos are accepted.');
  }
  const [extension, mime] = detected;
  if (declaredMime && declaredMime !== 'application/octet-stream' && declaredMime !== mime) {
    fail(400, 'Photo type does not match its contents.');
  }
  return {
    buf,
    extension,
    mime,
    filename: str(filename || `rescue.${extension}`, 'Filename', 200, true)
  };
}

function parseJsonBase64Photo(photoInput) {
  let rawData;
  let filename = 'rescue-photo.jpg';
  let declaredMime = '';
  if (typeof photoInput === 'string') {
    rawData = photoInput;
  } else if (photoInput && typeof photoInput === 'object' && !Array.isArray(photoInput)) {
    rawData = photoInput.data;
    if (photoInput.filename !== undefined) filename = photoInput.filename;
    if (photoInput.mime || photoInput.type) declaredMime = String(photoInput.mime || photoInput.type).trim().toLowerCase();
  } else {
    fail(400, 'Invalid photo payload.');
  }
  let raw = str(rawData, 'Photo data', 8 * 1024 * 1024, true);
  const dataUrlMatch = /^data:([a-zA-Z0-9/+.\-]+);base64,/.exec(raw);
  if (dataUrlMatch) {
    if (!declaredMime) declaredMime = dataUrlMatch[1].toLowerCase();
    raw = raw.slice(dataUrlMatch[0].length);
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 !== 0) {
    fail(400, 'Invalid base64 photo data.');
  }
  return validateRescuePhoto(Buffer.from(raw, 'base64'), filename, declaredMime);
}

async function recordRescueSubmission(data, req, photo = null) {
  const fpInput = photo ? [data, hash(photo.buf)] : data;
  const fp = fingerprint('rescue_cases', fpInput, req);
  return trans(async () => {
    await qRun('DELETE FROM submission_keys WHERE expires_at<=?', Date.now());
    const existing = await qGet('SELECT record_id FROM submission_keys WHERE scope=? AND key_hash=?', 'rescue_cases', fp);
    if (existing) {
      const existingRecord = await getOne('rescue_cases', existing.record_id);
      if (existingRecord && !existingRecord.deleted_at) {
        return { id: existingRecord.id, case_code: existingRecord.case_code };
      }
    }

    let uploadId = null;
    if (photo) {
      uploadId = `${randomUUID()}.${photo.extension}`;
      await qRun('INSERT INTO uploads(id,filename,mime,size,uploader_id) VALUES(?,?,?,?,?)', uploadId, photo.filename, photo.mime, photo.buf.length, null);
      await saveUploadBytes(uploadId, photo.buf);
      data.image_url = `/uploads/${uploadId}`;
    }

    try {
      const caseCode = await generateRescueCaseCode();
      const id = await insert('rescue_cases', { ...data, case_code: caseCode });
      const token = randomBytes(24).toString('base64url');
      await qRun('INSERT INTO rescue_tracking(case_id,token_hash) VALUES(?,?)', id, hash(token));
      await qRun(
        'INSERT INTO submission_keys(scope,key_hash,record_id,expires_at) VALUES(?,?,?,?) ON CONFLICT(scope,key_hash) DO UPDATE SET record_id=excluded.record_id, expires_at=excluded.expires_at',
        'rescue_cases',
        fp,
        id,
        Date.now() + 10 * 60 * 1000
      );
      await queueNotification('rescue_report', 'rescue_cases', id, { case_code: caseCode });
      await audit(null, 'submit', 'rescue_cases', id);
      return { id, case_code: caseCode, tracking_token: token };
    } catch (err) {
      if (uploadId) {
        try {
          await deleteUploadBytes(uploadId);
        } catch {}
      }
      throw err;
    }
  });
}

export async function register(data, user = null, requestedStatus = 'registered') {
  return trans(async () => {
    const event = await getOne('events', data.event_id);
    const unavailable = await registrationUnavailableReason(event);
    if (unavailable) fail(409, unavailable);
    const existing = await qGet(
      'SELECT * FROM registrations WHERE event_id=? AND lower(email)=lower(?) AND deleted_at IS NULL',
      data.event_id,
      data.email
    );
    if (existing && existing.status !== 'cancelled') return existing.id;

    if (!['waitlisted', 'cancelled'].includes(requestedStatus) && !(await eventHasCapacity(event))) {
      fail(409, 'This event is full or its capacity has not been configured.');
    }

    let id;
    if (existing) {
      id = existing.id;
      await patch('registrations', id, { name: data.name, phone: data.phone, status: requestedStatus });
    } else {
      id = await insert('registrations', { ...data, status: requestedStatus });
    }
    await audit(user, 'register', 'registrations', id);
    await queueNotification('registration_confirmation', 'registrations', id);
    return id;
  });
}

async function publicFeaturedEvent() {
  const config = await qGet('SELECT event_id,enabled,cta_enabled,cta_mode FROM featured_event WHERE id=?', 'main');
  if (!config?.enabled || !config.event_id) return null;
  const event = await getOne('events', config.event_id);
  const now = Date.now();
  if (await featuredEventIneligibility(event, now)) return null;
  const registrationOpen = !(await registrationUnavailableReason(event, now)) && (await eventHasCapacity(event));
  const { id, title, summary, location, image_url, image_alt, start_at, end_at } = event;
  return {
    id,
    title,
    summary,
    location,
    image_url,
    image_alt,
    start_at,
    end_at,
    status_label: Date.parse(start_at) > now ? 'Upcoming' : 'Ongoing',
    cta_mode:
      config.cta_enabled && (config.cta_mode === 'details' || (config.cta_mode === 'register' && registrationOpen))
        ? config.cta_mode
        : null
  };
}

export async function publicData() {
  const settings = convertRow(await qGet('SELECT * FROM settings WHERE id=?', 'main'));
  delete settings.id;
  delete settings.updated_at;
  settings.donationsEnabled = false;

  const result = { settings };
  for (const entity of contentEntities) {
    const hasProgram = fields[entity].includes('program_id');
    const where = hasProgram
      ? 'published=1 AND deleted_at IS NULL AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL))'
      : 'published=1 AND deleted_at IS NULL';
    const order =
      entity === 'programs' ? (isPg() ? 'created_at ASC, id ASC' : 'rowid ASC') : entity === 'events' ? 'date ASC,created_at DESC' : 'created_at DESC';
    result[entity] = await qAll(`SELECT ${publicColumns[entity]} FROM ${entity} WHERE ${where} ORDER BY ${order}`);
    if (entity === 'events') {
      const enriched = [];
      for (const event of result.events) {
        const regOpen = !(await registrationUnavailableReason({ ...event, published: true })) && (await eventHasCapacity(event));
        enriched.push({ ...event, registration_open: regOpen });
      }
      result.events = enriched;
    }
  }
  result.featuredEvent = await publicFeaturedEvent();
  result.homepage = await publishedHomepage();

  result.campaigns = await qAll(
    'SELECT id,slug,title,summary,body,program_id,image_url,goal_amount,raised_amount,start_date,end_date,status FROM campaigns WHERE published=1 AND deleted_at IS NULL AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL)) ORDER BY created_at DESC'
  );

  result.rescue_cases = await qAll(
    `SELECT id,case_code,public_area AS location,species,public_summary AS condition_summary,urgency,status,created_at
      FROM rescue_cases WHERE published=1 AND consent_confirmed=1 AND deleted_at IS NULL
      AND trim(public_area)<>'' AND trim(public_summary)<>'' ORDER BY created_at DESC`
  );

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

async function buildSitemapXml(req) {
  const proto =
    process.env.JPF_SECURE_COOKIE === '1' || process.env.VERCEL === '1' || req.headers['x-forwarded-proto'] === 'https'
      ? 'https'
      : 'http';
  const baseUrl = `${proto}://${req.headers.host}`;
  const urls = [{ loc: `${baseUrl}/`, lastmod: '' }];

  const programs = await qAll(
    `SELECT slug, updated_at FROM programs WHERE published=1 AND deleted_at IS NULL ORDER BY ${isPg() ? 'created_at ASC, slug ASC' : 'rowid ASC'}`
  );
  for (const row of programs) {
    urls.push({ loc: `${baseUrl}/#/programs/${encodeURIComponent(row.slug)}`, lastmod: row.updated_at });
  }

  const projects = await qAll('SELECT slug, updated_at FROM projects WHERE published=1 AND deleted_at IS NULL ORDER BY created_at DESC');
  for (const row of projects) {
    urls.push({ loc: `${baseUrl}/#/projects/${encodeURIComponent(row.slug)}`, lastmod: row.updated_at });
  }

  const events = await qAll('SELECT id, updated_at FROM events WHERE published=1 AND deleted_at IS NULL ORDER BY date ASC');
  for (const row of events) {
    urls.push({ loc: `${baseUrl}/#/events/${encodeURIComponent(row.id)}`, lastmod: row.updated_at });
  }

  const policies = await qAll('SELECT slug, updated_at FROM policies WHERE published=1 AND deleted_at IS NULL ORDER BY created_at DESC');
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
      await qGet('SELECT 1 AS ok');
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
    const xml = await buildSitemapXml(req);
    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(method === 'HEAD' ? '' : xml);
    return true;
  }

  if (path === '/api/public' && method === 'GET') {
    const payload = JSON.stringify(await publicData());
    const etag = `"${hash(payload).slice(0, 32)}"`;
    const ifNoneMatch = req.headers['if-none-match'];
    const cacheHeaders = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      ETag: etag
    };
    if (
      ifNoneMatch &&
      ifNoneMatch
        .split(',')
        .map((tag) => tag.trim())
        .some((tag) => tag === etag || tag === `W/${etag}` || tag === '*')
    ) {
      res.writeHead(304, cacheHeaders);
      res.end();
      return true;
    }
    res.writeHead(200, cacheHeaders);
    res.end(payload);
    return true;
  }

  if (path === '/api/applications' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = await applicationData(await body(req));
    const id = await recordSubmission('applications', data, req);
    json(res, 201, { ok: true, id, message: 'Application received. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/enquiries' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = enquiryData(await body(req));
    const id = await recordSubmission('enquiries', data, req);
    json(res, 201, { ok: true, id, message: 'Enquiry received. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/rescue-reports/track' && method === 'POST') {
    rate(req, 'rescue-lookup', 30, 60_000);
    const input = await body(req);
    const code = typeof input?.case_code === 'string' ? input.case_code.trim().toUpperCase() : '';
    const token = typeof input?.tracking_token === 'string' ? input.tracking_token.trim() : '';
    const record = await qGet(
      `SELECT c.case_code,c.status,c.updated_at
       FROM rescue_tracking t JOIN rescue_cases c ON c.id=t.case_id
       WHERE t.token_hash=? AND c.case_code=? AND c.deleted_at IS NULL`,
      hash(token),
      code
    );
    if (!record) fail(404, 'Check the case code and private tracking key.');
    json(res, 200, { ok: true, ...record });
    return true;
  }

  if (path === '/api/rescue-reports' && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const contentType = req.headers['content-type'] || '';
    let input;
    let photo = null;
    if (/^multipart\/form-data/i.test(contentType)) {
      const rawBuffer = await readRawBody(req, 6 * 1024 * 1024);
      const parsed = parseMultipartForm(rawBuffer, contentType);
      input = parsed.fields;
      const file = parsed.files.find((f) => f.fieldName === 'photo') || parsed.files[0];
      if (file) {
        photo = validateRescuePhoto(file.buffer, file.filename, file.declaredMime);
      }
    } else {
      input = await body(req, 8 * 1024 * 1024);
      if (input.photo !== undefined && input.photo !== null && input.photo !== '') {
        photo = parseJsonBase64Photo(input.photo);
      }
    }
    const data = rescueReportData(input);
    const { id, case_code, tracking_token } = await recordRescueSubmission(data, req, photo);
    json(res, 201, {
      ok: true,
      id,
      case_code,
      tracking_token,
      message: tracking_token
        ? 'Report recorded. Save the case code and private tracking key.'
        : 'This report was already recorded. Use the private tracking key from your original receipt.'
    });
    return true;
  }

  const eventRoute = /^\/api\/events\/([a-f0-9-]+)\/register$/.exec(path);
  if (eventRoute && method === 'POST') {
    rate(req, 'forms', 20, 10 * 60 * 1000);
    const data = await registrationData(await body(req), eventRoute[1]);
    const id = await register(data);
    json(res, 201, { ok: true, id, message: 'Registration recorded. Email delivery is not configured.' });
    return true;
  }

  if (path === '/api/donations/order' || path === '/api/payments/webhook') {
    fail(503, 'Online payments are not configured or approved.');
  }

  return false;
}
