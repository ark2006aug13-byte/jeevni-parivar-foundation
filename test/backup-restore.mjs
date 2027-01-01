// Exercises the admin download and an offline restore using disposable data only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'jpf-restore-drill-'));
const credentials = { email: 'recovery-admin@example.invalid', password: 'Recovery-Drill-Only-2026!' };
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64');
const sourceDb = join(work, 'source.sqlite');
const sourceUploads = join(work, 'source-uploads');
const restoredDb = join(work, 'restored.sqlite');
const restoredUploads = join(work, 'restored-uploads');
const backupTemps = join(work, 'backup-temp');
mkdirSync(backupTemps);
let active;

async function start(dbPath, uploads, bootstrap = {}) {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(err => err ? reject(err) : resolve()));
  const processHandle = spawn(process.execPath, ['server.mjs'], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: '', JPF_PORT: String(port), JPF_HOST: '127.0.0.1',
      JPF_DB_PATH: dbPath, JPF_UPLOAD_DIR: uploads, JPF_ALLOWED_HOSTS: '', JPF_SECURE_COOKIE: '',
      JPF_ADMIN_EMAIL: bootstrap.email || '', JPF_ADMIN_PASSWORD: bootstrap.password || '', JPF_LOCAL_MODEL: '',
      TEMP: backupTemps, TMP: backupTemps, TMPDIR: backupTemps
    }
  });
  active = processHandle;
  let logs = '';
  processHandle.stdout.on('data', value => { logs += value; });
  processHandle.stderr.on('data', value => { logs += value; });
  const origin = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (processHandle.exitCode !== null) break;
    const response = await fetch(origin + '/ready', { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok) return origin;
    await delay(100);
  }
  throw new Error(`Recovery drill server failed to start.\n${logs}`);
}

async function stop() {
  if (!active) return;
  if (active.exitCode === null && active.signalCode === null) {
    const exited = once(active, 'exit');
    active.kill();
    await exited;
  }
  active = undefined;
}

function request(origin, path, { method = 'GET', cookie, body } = {}) {
  const headers = { Origin: origin };
  if (cookie) headers.Cookie = cookie;
  if (body) headers['Content-Type'] = 'application/json';
  return fetch(origin + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000)
  });
}

async function login(origin, account) {
  const response = await request(origin, '/api/admin/login', { method: 'POST', body: account });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  return cookie;
}

try {
  const source = await start(sourceDb, sourceUploads, credentials);
  const sourceCookie = await login(source, credentials);
  const upload = await request(source, '/api/admin/upload', {
    method: 'POST', cookie: sourceCookie,
    body: { filename: 'recovery-test.png', type: 'image/png', data: image.toString('base64') }
  });
  assert.equal(upload.status, 201);
  const { url } = await upload.json();
  const name = 'Disposable recovery record';
  const enquiry = await request(source, '/api/enquiries', {
    method: 'POST',
    body: { name, email: 'recovery-enquiry@example.invalid', type: 'general', message: 'Recovery drill only.', consent: true }
  });
  assert.equal(enquiry.status, 201);
  const { id } = await enquiry.json();

  const backupPath = '/api/admin/backup';
  assert.equal((await request(source, backupPath, { method: 'POST' })).status, 401);
  const coordinator = { email: 'recovery-coordinator@example.invalid', password: credentials.password };
  const staff = await request(source, '/api/admin/users', {
    method: 'POST', cookie: sourceCookie,
    body: { ...coordinator, name: 'Recovery reviewer', role: 'coordinator', active: true }
  });
  assert.equal(staff.status, 201);
  const coordinatorCookie = await login(source, coordinator);
  assert.equal((await request(source, backupPath, { method: 'POST', cookie: coordinatorCookie })).status, 403);
  const backup = await request(source, backupPath, { method: 'POST', cookie: sourceCookie });
  assert.equal(backup.status, 200);
  assert.equal(backup.headers.get('cache-control'), 'no-store');
  assert.match(backup.headers.get('content-disposition'), /attachment; filename="jpf-backup-.*\.sqlite"/);
  const download = Buffer.from(await backup.arrayBuffer());
  assert.equal(download.length, Number(backup.headers.get('content-length')));
  writeFileSync(restoredDb, download);
  for (let attempt = 0; attempt < 50 && readdirSync(backupTemps).length; attempt++) await delay(20);
  assert.deepEqual(readdirSync(backupTemps), [], 'server must remove the download snapshot');
  await stop();
  cpSync(sourceUploads, restoredUploads, { recursive: true, errorOnExist: true, force: false });

  const copy = new DatabaseSync(restoredDb);
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), []);
    assert.ok(copy.prepare('PRAGMA user_version').get().user_version > 0);
    assert.ok(copy.prepare('SELECT COUNT(*) AS total FROM sessions').get().total > 0);
    copy.exec('DELETE FROM sessions');
  } finally {
    copy.close();
  }

  const restored = await start(restoredDb, restoredUploads);
  assert.equal((await request(restored, '/api/admin/enquiries', { cookie: sourceCookie })).status, 401);
  const restoredCookie = await login(restored, credentials);
  const records = await request(restored, '/api/admin/enquiries', { cookie: restoredCookie });
  assert.equal(records.status, 200);
  assert.ok((await records.json()).items.some(row => row.id === id && row.name === name));
  assert.equal((await request(restored, url)).status, 404);
  const recoveredImage = await request(restored, url, { cookie: restoredCookie });
  assert.equal(recoveredImage.status, 200);
  assert.deepEqual(Buffer.from(await recoveredImage.arrayBuffer()), image);
  console.log('Backup/restore drill passed: admin-only download and temporary file cleanup, SQLite integrity, restored login and enquiry, session invalidation, private upload recovery.');
} finally {
  await stop();
  rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
