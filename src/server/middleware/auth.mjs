import { randomBytes } from 'node:crypto';
import {
  contentEntities,
  operationsEntities,
  hash,
  passwordHash,
  publicUser,
  ownerId,
  ownerAccessAllowed,
  qGet
} from '../../../db.mjs';
import { fail } from '../utils/http.mjs';

export const SESSION_TTL = 12 * 60 * 60 * 1000;
export const COOKIE = 'jpf_session';
export const DUMMY_PASSWORD_HASH = passwordHash(randomBytes(32).toString('hex'));

export { publicUser };

export function cookieToken(req) {
  const entry = (req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${COOKIE}=`));
  const token = entry?.slice(COOKIE.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? token : null;
}

export async function userFrom(req) {
  const token = cookieToken(req);
  if (!token) return null;
  const user =
    (await qGet(
      'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1 AND u.deleted_at IS NULL',
      hash(token),
      Date.now()
    )) || null;
  return (await ownerAccessAllowed(user)) ? user : null;
}

export async function requireUser(req) {
  const user = await userFrom(req);
  if (!user) fail(401, 'Please sign in.');
  return user;
}

export function setCookie(res, token, maxAge) {
  const secure = process.env.JPF_SECURE_COOKIE === '1' || process.env.VERCEL === '1';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  );
}

export function can(user, entity, write = false) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (entity === 'settings' || entity === 'users' || entity === 'audit') return false;

  if (contentEntities.includes(entity)) {
    if (['editor', 'reviewer'].includes(user.role)) return true;
    if (user.role === 'analyst') return !write;
    return !write && user.role === 'coordinator' && ['programs', 'events'].includes(entity);
  }

  if (entity === 'campaigns') {
    if (['editor', 'reviewer'].includes(user.role)) return true;
    return !write && ['coordinator', 'finance', 'analyst'].includes(user.role);
  }

  if (entity === 'rescue_cases') {
    return user.role === 'coordinator';
  }

  if (operationsEntities.includes(entity)) {
    return user.role === 'coordinator';
  }

  if (entity === 'donations') {
    return user.role === 'finance';
  }

  return false;
}

export async function checkAdminUser(user, entity, old, data, del = false) {
  if (entity !== 'users' || !old) return;
  const changing = del || data.active === 0 || (data.role && data.role !== 'admin');
  if (old.id === (await ownerId()) && (changing || (data.email && data.email !== old.email))) {
    fail(409, 'The enrolled owner cannot be removed, deactivated, demoted or change email here.');
  }
  if (old.id === user.id && changing) {
    fail(409, 'You cannot remove or deactivate your own administrator access.');
  }
  if (
    old.role === 'admin' &&
    old.active &&
    changing &&
    (await qGet("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND active=1 AND deleted_at IS NULL"))?.n <= 1
  ) {
    fail(409, 'Keep at least one active administrator.');
  }
}
