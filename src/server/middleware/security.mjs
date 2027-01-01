import { isIP } from 'node:net';
import { fail } from '../utils/http.mjs';

const DEFAULT_HOST_RE = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const VALID_HOST_HEADER_RE = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;
const CSP_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; media-src 'self' https:; connect-src 'self'; frame-src https://www.instagram.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const limiter = new Map();

// Periodically evict expired rate-limit entries so memory stays bounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of limiter) {
    if (entry.reset <= now) {
      limiter.delete(key);
    }
  }
}, 60_000).unref();

export function headers(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  if (process.env.JPF_SECURE_COOKIE === '1' || process.env.VERCEL === '1') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export function hostAllowed(host) {
  if (!host || typeof host !== 'string') return false;
  if (!VALID_HOST_HEADER_RE.test(host)) return false;

  const hostLower = host.toLowerCase();
  const hostnameOnly = hostLower.startsWith('[')
    ? hostLower.replace(/\]:\d+$/, ']')
    : hostLower.replace(/:\d+$/, '');

  const rawAllowed = (process.env.JPF_ALLOWED_HOSTS || '').trim();
  const allowed = rawAllowed
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    allowed.push(process.env.RAILWAY_PUBLIC_DOMAIN.toLowerCase());
  }
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) {
    allowed.push('healthcheck.railway.app');
  }
  if (process.env.VERCEL === '1' || process.env.VERCEL_URL) {
    for (const v of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
      if (v) allowed.push(v.toLowerCase());
    }
    allowed.push(
      'jeevniparivarfoundation.org',
      'www.jeevniparivarfoundation.org',
      'jeevni-parivar-foundation.vercel.app',
      'jeevni-parivar-foundation-ark2006aug13-bytes-projects.vercel.app'
    );
  }

  if (!allowed.length) {
    return DEFAULT_HOST_RE.test(host);
  }

  return DEFAULT_HOST_RE.test(host) || allowed.includes(hostLower) || allowed.includes(hostnameOnly);
}

export function verifyOrigin(req) {
  if (!hostAllowed(req.headers.host)) {
    fail(400, 'Invalid local host.');
  }
  const httpsEnabled =
    process.env.JPF_SECURE_COOKIE === '1' ||
    process.env.VERCEL === '1' ||
    req.headers['x-forwarded-proto'] === 'https';
  const origin = req.headers.origin;
  if (
    origin &&
    origin !== `http://${req.headers.host}` &&
    !(httpsEnabled && origin === `https://${req.headers.host}`)
  ) {
    fail(403, 'Cross-origin request blocked.');
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    fail(403, 'Cross-origin request blocked.');
  }
}

function clientIp(req) {
  if (process.env.JPF_TRUST_PROXY === '1' || process.env.VERCEL === '1') {
    const xff = req.headers['x-forwarded-for'];
    const raw = Array.isArray(xff) ? xff.join(',') : xff;
    if (typeof raw === 'string' && raw.trim()) {
      for (const part of raw.split(',')) {
        const candidate = part.trim();
        if (isIP(candidate) !== 0) {
          return candidate;
        }
      }
    }
  }
  return req.socket?.remoteAddress || 'local';
}

export function rate(req, bucket, limit, windowMs) {
  const now = Date.now();
  const ip = clientIp(req);
  const key = `${bucket}:${ip}`;
  let entry = limiter.get(key);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + windowMs };
    limiter.set(key, entry);
  }
  if (++entry.count > limit) {
    fail(429, 'Too many requests. Please try again later.');
  }
  if (limiter.size > 10000) {
    for (const [k, v] of limiter) {
      if (v.reset < now) limiter.delete(k);
    }
  }
}
