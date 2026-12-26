import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MAX_JSON = 256 * 1024;
export const MAX_UPLOAD = 24 * 1024 * 1024;

export const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.mjs': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.json': 'application/json;charset=utf-8',
  '.txt': 'text/plain;charset=utf-8',
  '.xml': 'application/xml;charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf'
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function fail(status, msg) {
  throw new HttpError(status, msg);
}

export function json(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

export function html(res, status, markup) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(markup);
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function readRawBody(req, limit = MAX_JSON) {
  const declaredLength = Number(req.headers['content-length'] || 0);
  if (declaredLength > limit) {
    fail(413, 'Request too large.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      fail(413, 'Request too large.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function body(req, limit = MAX_JSON) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    fail(415, 'Expected application/json.');
  }
  const raw = await readRawBody(req, limit);
  try {
    const data = JSON.parse(raw.toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      fail(400, 'Expected a JSON object.');
    }
    return data;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(400, 'Invalid JSON.');
  }
}

export function serveFile(req, res, filepath, { privateFile = false, contentType } = {}) {
  if (!existsSync(filepath) || !statSync(filepath).isFile()) {
    fail(404, 'Not found.');
  }
  const size = statSync(filepath).size;
  let status = 200;
  let start = 0;
  let end = size - 1;
  const extra = {
    'Content-Type': contentType || MIME[extname(filepath).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': privateFile ? 'no-store' : 'no-cache'
  };

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    if (match[1]) {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    } else {
      start = Math.max(0, size - Number(match[2]));
      end = size - 1;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    status = 206;
    extra['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }

  extra['Content-Length'] = size ? end - start + 1 : 0;
  res.writeHead(status, extra);
  if (req.method === 'HEAD' || !size) {
    return res.end();
  }
  createReadStream(filepath, { start, end })
    .on('error', () => res.destroy())
    .pipe(res);
}
