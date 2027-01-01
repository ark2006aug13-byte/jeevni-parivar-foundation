import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('saved operations report history and analytics respect staff access and source records', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'jpf-saved-operations-'));
  process.env.JPF_DB_PATH = join(scratch, 'test.sqlite');
  process.env.JPF_UPLOAD_DIR = join(scratch, 'uploads');
  process.env.JPF_QUIET = '1';
  const { db, hash, insert } = await import('../db.mjs');
  const { createApp } = await import('../src/server/app.mjs');
  const server = createServer(createApp());
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));

  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const history = '/api/admin/reports/operations/history';
    const analytics = '/api/admin/reports/analytics';
    function session(role) {
      const id = randomUUID();
      db.prepare('INSERT INTO users(id,name,email,password_hash,role,active) VALUES (?,?,?,?,?,1)')
        .run(id, 'Private staff name', `${id}@example.invalid`, 'unused-for-session', role);
      const token = randomBytes(32).toString('hex');
      db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)')
        .run(hash(token), id, Date.now() + 60_000, Date.now());
      return `jpf_session=${token}`;
    }
    async function api(path, cookie, method = 'GET', payload) {
      const headers = { Origin: origin };
      if (cookie) headers.Cookie = cookie;
      if (payload) headers['Content-Type'] = 'application/json';
      const response = await fetch(origin + path, { method, headers, body: payload ? JSON.stringify(payload) : undefined });
      const body = await response.json();
      return { status: response.status, cache: response.headers.get('cache-control'), body };
    }
    const admin = session('admin');
    const coordinator = session('coordinator');
    const editor = session('editor');
    const dateRange = { from: '2026-05-01', to: '2026-07-01' };
    const data = { role: 'volunteer', name: 'Personal test name', email: 'applicant@example.invalid', status: 'accepted', consent: 1 };
    const application = await insert('applications', data);
    db.prepare('UPDATE applications SET created_at=? WHERE id=?').run('2026-04-30T18:30:00.000Z', application);

    const id = randomUUID();
    const saved = await api(history, coordinator, 'POST', { id, ...dateRange, snapshot: { fabricated: 999 } });
    assert.equal(saved.status, 201);
    assert.equal(saved.cache, 'no-store');
    assert.equal(saved.body.snapshot.sections[0].total, 1);
    assert.deepEqual(saved.body.snapshot.sections[0].byStatus, [{ status: 'accepted', count: 1 }]);
    assert.doesNotMatch(JSON.stringify(saved.body), /fabricated|Personal test name|applicant@example/);
    assert.equal((await api(`${history}/${id}`)).status, 401);
    assert.equal((await api(`${history}/${id}`, editor)).status, 403);
    assert.equal((await api(`${history}/${id}`, session('coordinator'), 'DELETE')).status, 403);
    assert.deepEqual((await api(history, admin)).body.items.map(item => item.id), [id]);
    const range = new URLSearchParams(dateRange);
    assert.deepEqual((await api(`${analytics}?${range}`, admin)).body.series[0].sections[0], {
      entity: 'applications', submitted: 1, outcome: 1
    });

    db.prepare('UPDATE applications SET status=? WHERE id=?').run('rejected', application);
    const repeated = await api(history, coordinator, 'POST', { id, ...dateRange });
    assert.equal(repeated.status, 200);
    assert.deepEqual(repeated.body, saved.body);
    assert.deepEqual((await api(`${history}/${id}`, admin)).body.snapshot, saved.body.snapshot);
    const live = await api(`${analytics}?${range}`, admin);
    assert.equal(live.status, 200);
    assert.equal(live.body.traffic, 'unconfigured');
    assert.equal(live.body.performance, 'unconfigured');
    assert.deepEqual(live.body.series.map(row => row.month), ['2026-05', '2026-06', '2026-07']);
    assert.deepEqual(live.body.series[0].sections[0], { entity: 'applications', submitted: 1, outcome: 0 });
    assert.deepEqual(live.body.series[1].sections[0], { entity: 'applications', submitted: 0, outcome: 0 });
    assert.equal((await api(`${analytics}?${range}`, editor)).status, 403);
    assert.equal((await api(`${analytics}?from=2025-01-01&to=2026-01-02`, admin)).status, 400);

    assert.equal((await api(`${history}/${id}`, admin, 'DELETE')).status, 200);
    assert.equal((await api(`${history}/${id}`, admin)).status, 404);
    assert.deepEqual((await api(history, admin)).body.items, []);

    const fill = db.prepare('INSERT INTO operations_report_snapshots(id,snapshot_json,created_at) VALUES (?,?,?)');
    for (let i = 0; i < 50; i++) fill.run(randomUUID(), JSON.stringify(saved.body.snapshot), saved.body.generatedAt);
    assert.equal((await api(history, coordinator, 'POST', { id: randomUUID(), ...dateRange })).status, 409);
    assert.equal((await api(history, admin)).body.items.length, 50);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});
