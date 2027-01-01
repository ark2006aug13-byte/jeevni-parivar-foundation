import { randomBytes } from 'node:crypto';
import { audit, checkPassword, hash, insert, ownerId, passwordHash, patch, qAll, qGet, qRun, trans } from '../../../db.mjs';
import { requireUser, setCookie } from '../middleware/auth.mjs';
import { rate } from '../middleware/security.mjs';
import { body, fail, json } from '../utils/http.mjs';
import { email, str } from '../validators/content.mjs';

const staffRoles = ['coordinator', 'editor', 'reviewer', 'finance', 'analyst'];
const invitationLifetime = 24 * 60 * 60 * 1000;
const findUser = (address) => qGet('SELECT id,deleted_at FROM users WHERE lower(email)=lower(?)', address);

async function requireOwner(req) {
  const user = await requireUser(req);
  if (user.id !== (await ownerId())) fail(403, 'Foundation owner access required.');
  return user;
}

function newPassword(value) {
  if (typeof value !== 'string' || value.length < 15 || value.length > 128 || !value.trim()) {
    fail(400, 'Use a private password between 15 and 128 characters.');
  }
  return value;
}

async function staffState(owner) {
  const now = Date.now();
  const accounts = await qAll(
    `SELECT u.id,u.name,u.email,u.role,
      CASE WHEN a.user_id IS NOT NULL AND u.active=1 AND u.role<>'admin' THEN 1 ELSE 0 END AS approved,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?) AS sessions
    FROM users u LEFT JOIN staff_access a ON a.user_id=u.id
    WHERE u.deleted_at IS NULL AND u.id<>?
    ORDER BY approved DESC, lower(u.name), u.id`,
    now,
    owner.id
  );
  const invitations = await qAll('SELECT email,name,role,expires_at FROM staff_invitations WHERE expires_at>? ORDER BY expires_at DESC', now);
  return { accounts, invitations, roles: staffRoles };
}

export async function handleStaffAccess(req, res, path, method) {
  if (path === '/api/admin/accept-invitation') {
    if (method !== 'POST') fail(405, 'Method not allowed.');
    rate(req, 'staff-invitation-accept', 12, 15 * 60_000);
    const input = await body(req, 2048);
    const address = email(input.email);
    const password = newPassword(input.password);
    const code = String(input.code ?? '').trim().toLowerCase();
    const currentOwnerId = await ownerId();
    if (!/^[a-f0-9]{48}$/.test(code) || !currentOwnerId) fail(400, 'Invitation is invalid or expired.');
    await trans(async () => {
      const invited = await qGet(
        'SELECT * FROM staff_invitations WHERE lower(email)=lower(?) AND token_hash=? AND expires_at>?',
        address,
        hash(code),
        Date.now()
      );
      if (!invited) fail(400, 'Invitation is invalid or expired.');
      const account = await findUser(address);
      if (account?.deleted_at || account?.id === currentOwnerId) fail(400, 'Invitation is invalid or expired.');
      const details = { name: invited.name, role: invited.role, active: 1, password_hash: passwordHash(password) };
      const id = account ? account.id : await insert('users', { ...details, email: address });
      if (account) await patch('users', id, details);
      await qRun(
        'INSERT INTO staff_access(user_id,approved_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET approved_at=excluded.approved_at',
        id,
        Date.now()
      );
      await qRun('DELETE FROM sessions WHERE user_id=?', id);
      await qRun('DELETE FROM staff_invitations WHERE lower(email)=lower(?)', address);
      await audit({ id }, 'accept_invitation', 'users', id);
    });
    return json(res, 200, { ok: true });
  }

  const owner = await requireOwner(req);
  if (path === '/api/admin/staff-access' && method === 'GET') return json(res, 200, await staffState(owner));
  if (method !== 'POST') fail(405, 'Method not allowed.');
  rate(req, 'staff-access:' + owner.id, 30, 60_000);
  const input = await body(req, 4096);
  const current = await requireOwner(req);
  if (current.id !== owner.id) fail(403, 'Foundation owner access required.');

  if (path === '/api/admin/staff-access/invite') {
    const address = email(input.email);
    const name = str(input.name, 'Display name', 150, true);
    if (!staffRoles.includes(input.role) || address === owner.email.toLowerCase()) fail(400, 'Select a limited staff role and a staff email.');
    const code = randomBytes(24).toString('hex');
    const expiresAt = Date.now() + invitationLifetime;
    await trans(async () => {
      const account = await findUser(address);
      if (account?.deleted_at) fail(409, 'This email belongs to a removed account. Use a different staff email.');
      await qRun('DELETE FROM staff_invitations WHERE expires_at<=?', Date.now());
      await qRun('DELETE FROM staff_invitations WHERE lower(email)=lower(?)', address);
      await qRun(
        'INSERT INTO staff_invitations(email,name,role,token_hash,expires_at) VALUES(?,?,?,?,?)',
        address,
        name,
        input.role,
        hash(code),
        expiresAt
      );
      await audit(current, 'create_invitation', 'users', account?.id ?? null, JSON.stringify({ role: input.role }));
    });
    return json(res, 201, { email: address, code, expiresAt });
  }
  if (path === '/api/admin/staff-access/cancel') {
    const address = email(input.email);
    await trans(async () => {
      await qRun('DELETE FROM staff_invitations WHERE lower(email)=lower(?)', address);
      await audit(current, 'cancel_invitation', 'users', (await findUser(address))?.id ?? null);
    });
    return json(res, 200, { ok: true });
  }
  if (path === '/api/admin/staff-access/sessions' || path === '/api/admin/staff-access/suspend') {
    const account = await qGet('SELECT id,email FROM users WHERE id=? AND deleted_at IS NULL', String(input.id ?? ''));
    if (!account || account.id === owner.id) fail(404, 'Staff account not found.');
    const suspend = path.endsWith('/suspend');
    await trans(async () => {
      if (suspend) {
        await qRun('DELETE FROM staff_access WHERE user_id=?', account.id);
        await qRun('DELETE FROM staff_invitations WHERE lower(email)=lower(?)', account.email);
      }
      await qRun('DELETE FROM sessions WHERE user_id=?', account.id);
      await audit(current, suspend ? 'suspend_staff' : 'revoke_staff_sessions', 'users', account.id);
    });
    return json(res, 200, { ok: true });
  }
  if (path === '/api/admin/staff-access/owner-password') {
    rate(req, 'owner-password:' + owner.id, 5, 15 * 60_000);
    const password = newPassword(input.password);
    if (typeof input.current !== 'string' || input.current.length > 128 || !checkPassword(input.current, current.password_hash)) {
      fail(403, 'Current password is incorrect.');
    }
    await trans(async () => {
      await patch('users', owner.id, { password_hash: passwordHash(password) });
      await qRun('DELETE FROM sessions WHERE user_id=?', owner.id);
      await audit(current, 'rotate_owner_password', 'users', owner.id);
    });
    setCookie(res, '', 0);
    return json(res, 200, { ok: true });
  }
  fail(404, 'Staff access task not found.');
}
