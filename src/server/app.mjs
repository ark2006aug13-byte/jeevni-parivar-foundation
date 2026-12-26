import { extname, resolve, sep } from 'node:path';
import { db, UPLOAD_DIR, fields } from '../../db.mjs';
import { userFrom } from './middleware/auth.mjs';
import { logRequest } from './middleware/logger.mjs';
import { headers, hostAllowed, verifyOrigin } from './middleware/security.mjs';
import { handleAdminRoutes } from './routes/admin.mjs';
import { handlePublicRoutes } from './routes/public.mjs';
import { HttpError, MIME, ROOT, fail, json, serveFile } from './utils/http.mjs';

function publishReference(uploadPath) {
  if (db.prepare('SELECT id FROM settings WHERE logo_url=? OR hero_image=?').get(uploadPath, uploadPath)) {
    return true;
  }
  const refs = [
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
  for (const [entity, key] of refs) {
    const hasProgram = fields[entity].includes('program_id');
    const programFilter = hasProgram
      ? 'AND (program_id IS NULL OR program_id IN (SELECT id FROM programs WHERE published=1 AND deleted_at IS NULL))'
      : '';
    if (
      db
        .prepare(`SELECT id FROM ${entity} WHERE published=1 AND deleted_at IS NULL AND ${key}=? ${programFilter} LIMIT 1`)
        .get(uploadPath)
    ) {
      return true;
    }
  }
  return false;
}

async function handle(req, res) {
  headers(res);
  if (!hostAllowed(req.headers.host)) {
    fail(400, 'Invalid local host.');
  }

  const method = req.method || 'GET';
  const url = new URL(req.url, `http://${req.headers.host}`);
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    fail(400, 'Invalid URL.');
  }
  if (path.includes('\\') || path.includes('\0')) {
    fail(400, 'Invalid URL.');
  }
  if (!['GET', 'HEAD'].includes(method)) {
    verifyOrigin(req);
  }

  if (await handlePublicRoutes(req, res, path, method)) return;
  if (await handleAdminRoutes(req, res, path, method, url)) return;

  if (path.startsWith('/api/')) {
    fail(404, 'API route not found.');
  }
  if (!['GET', 'HEAD'].includes(method)) {
    fail(405, 'Method not allowed.');
  }

  if (path.startsWith('/uploads/')) {
    const file = path.slice('/uploads/'.length);
    if (!/^[a-f0-9-]+\.(?:png|jpg|gif|webp|mp4|webm|pdf)$/.test(file)) {
      fail(404, 'Not found.');
    }
    const record = db.prepare('SELECT * FROM uploads WHERE id=?').get(file);
    const published = publishReference(path);
    const user = userFrom(req);
    if (!record || (!published && !['admin', 'editor', 'reviewer'].includes(user?.role))) {
      fail(404, 'Not found.');
    }
    return serveFile(req, res, resolve(UPLOAD_DIR, file), {
      privateFile: !published,
      contentType: record.mime
    });
  }

  if (path === '/admin') {
    res.writeHead(302, { Location: '/admin/' });
    return res.end();
  }

  const isAdmin = path.startsWith('/admin/');
  const root = resolve(ROOT, isAdmin ? 'admin' : 'public');
  let relative = isAdmin
    ? path.slice('/admin/'.length)
    : path.startsWith('/public/')
      ? path.slice('/public/'.length)
      : path.slice(1);
  if (!relative) relative = 'index.html';

  const candidate = resolve(root, relative);
  if (!candidate.startsWith(root + sep) || !MIME[extname(candidate).toLowerCase()]) {
    fail(404, 'Not found.');
  }

  return serveFile(req, res, candidate, { privateFile: isAdmin });
}

export function createApp() {
  return (req, res) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logRequest({
        method: req.method || 'GET',
        path: (req.url || '/').split('?')[0],
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
        ip: req.socket?.remoteAddress || ''
      });
    });

    handle(req, res).catch((error) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof HttpError) {
        return json(res, error.status, { error: error.message });
      }
      if (error.code?.startsWith('ERR_SQLITE') || error.code === 'SQLITE_CONSTRAINT') {
        if (/UNIQUE constraint/.test(error.message)) {
          return json(res, 409, { error: 'A record with this unique value already exists.' });
        }
        if (/FOREIGN KEY constraint/.test(error.message)) {
          return json(res, 409, { error: 'This record is referenced by related data and cannot be removed.' });
        }
        if (/CHECK constraint|NOT NULL constraint/.test(error.message)) {
          return json(res, 400, { error: 'The record does not meet database constraints.' });
        }
      }
      console.error('Request failed:', error.code || error.name);
      return json(res, 500, { error: 'An unexpected server error occurred.' });
    });
  };
}
