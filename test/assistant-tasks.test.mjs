import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

test('assistant task routing keeps history private and revalidates owner decisions', async t => {
  const temp = realpathSync(tmpdir());
  const folder = realpathSync(mkdtempSync(join(temp, 'jpf-assistant-tasks-')));
  const email = 'assistant-owner@example.invalid';
  const password = 'Assistant-Test-Owner-2026!';
  process.env.JPF_DB_PATH = join(folder, 'test.sqlite');
  process.env.JPF_UPLOAD_DIR = join(folder, 'uploads');
  process.env.JPF_ADMIN_EMAIL = email;
  process.env.JPF_ADMIN_PASSWORD = password;
  process.env.JPF_QUIET = '1';
  const { db, bootstrapAdmin } = await import('../db.mjs');
  const { createApp } = await import('../src/server/app.mjs');
  const server = createServer(createApp());
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    db.close();
    if (dirname(folder) === temp) rmSync(folder, { recursive: true, force: true });
  });
  bootstrapAdmin();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const root = '/api/admin/assistant-tasks';
  const proposalIntent = 'save_operations_summary';

  async function request(path, { method = 'GET', data, cookie, status = 200 } = {}) {
    const headers = { Origin: origin };
    if (cookie) headers.Cookie = cookie;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(origin + path, {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data)
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return { result, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  async function login(loginEmail) {
    return (await request('/api/admin/login', { method: 'POST', data: { email: loginEmail, password } })).cookie;
  }
  async function start(intent, cookie, status = 201) {
    return (await request(root, { method: 'POST', cookie, status, data: { intent } })).result;
  }
  async function decide(id, decision, cookie, status = 200, confirm = true) {
    return (await request(`${root}/${id}/decision`, {
      method: 'POST', cookie, status, data: { decision, confirm }
    })).result;
  }
  async function history(cookie) {
    return (await request(root, { cookie })).result.history;
  }

  await request(root, { status: 401 });
  const admin = await login(email);
  const staff = {};
  for (const role of ['coordinator', 'editor', 'finance']) {
    const staffEmail = `assistant-${role}@example.invalid`;
    await request('/api/admin/users', {
      method: 'POST', cookie: admin, status: 201,
      data: { name: role, email: staffEmail, password, role, active: true }
    });
    staff[role] = await login(staffEmail);
  }
  await request(root, { cookie: staff.finance, status: 403 });
  const editor = (await request(root, { cookie: staff.editor })).result;
  assert.deepEqual(editor.intents.map(intent => intent.id), ['content_readiness']);
  await start('rescue_queue', staff.editor, 403);
  await start(proposalIntent, staff.coordinator, 403);
  await start(proposalIntent, admin, 403);
  await request(root, {
    method: 'POST', cookie: admin, status: 400,
    data: { intent: 'operations_briefing', note: 'Unexpected field' }
  });
  const briefing = await start('operations_briefing', staff.coordinator);
  assert.equal(briefing.report.agent.id, 'head');
  assert.deepEqual(briefing.task.selectedAgents, ['rescue', 'volunteer', 'communication', 'analytics']);
  assert.ok(!Object.hasOwn(briefing, 'proposal'));
  assert.deepEqual((await history(staff.coordinator)).map(task => task.id), [briefing.task.id]);
  assert.deepEqual(await history(admin), []);

  await request('/api/admin/owner', { method: 'POST', cookie: admin, data: { password, confirm: true } });
  const stale = await start(proposalIntent, admin);
  assert.equal(stale.task.status, 'pending');
  assert.equal(stale.proposal.action, proposalIntent);
  assert.doesNotMatch(JSON.stringify(stale.proposal), /"sources"|"draft"|"summary":"|@/);
  await decide(stale.task.id, 'approve', admin, 400, false);
  await decide(stale.task.id, 'approve', staff.coordinator, 401);
  await request('/api/enquiries', {
    method: 'POST', status: 201,
    data: { type: 'general', name: 'Synthetic private name', email: 'synthetic@example.invalid', message: 'Synthetic private note', consent: true }
  });
  await decide(stale.task.id, 'approve', admin, 409);
  const discarded = (await decide(stale.task.id, 'dismiss', admin)).task;
  assert.equal(discarded.status, 'dismissed');
  assert.deepEqual((await decide(stale.task.id, 'dismiss', admin)).task, discarded);
  assert.equal(db.prepare('SELECT summary_json FROM assistant_tasks WHERE id=?').get(stale.task.id).summary_json, null);

  const expired = await start(proposalIntent, admin);
  db.prepare('UPDATE assistant_tasks SET expires_at=? WHERE id=?').run(Date.now() - 1, expired.task.id);
  await decide(expired.task.id, 'approve', admin, 409);
  assert.equal((await history(admin)).find(task => task.id === expired.task.id).status, 'expired');

  const proposal = await start(proposalIntent, admin);
  const [first, second] = await Promise.all([
    decide(proposal.task.id, 'approve', admin),
    decide(proposal.task.id, 'approve', admin)
  ]);
  assert.deepEqual(first, second);
  assert.equal(first.task.status, 'approved');
  assert.deepEqual(first.task.summary, proposal.proposal.summary);
  assert.doesNotMatch(JSON.stringify(first.task.summary), /Synthetic private|synthetic@example|sources|draft/);
  assert.equal((await history(admin)).filter(task => task.id === proposal.task.id).length, 1);
  await decide(proposal.task.id, 'dismiss', admin, 409);
  assert.equal(db.prepare('SELECT status FROM enquiries').get().status, 'new');
});
