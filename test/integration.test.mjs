import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, rmSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';

const root = fileURLToPath(new URL('..', import.meta.url));
const tempRoot = realpathSync(tmpdir());
const scratch = mkdtempSync(join(tempRoot, 'jpf-integration-'));
const smtpFreeEmail = 'integration-admin@example.invalid';
const password = 'IntegrationOnly-Strong-2026!';
let child;
let origin;
let cookie;
let logs = '';

async function unusedPort() {
  const listener = net.createServer();
  await new Promise((accept, reject) => listener.listen(0, '127.0.0.1', accept).once('error', reject));
  const port = listener.address().port;
  await new Promise((accept, reject) => listener.close(err => err ? reject(err) : accept()));
  return port;
}

async function start() {
  const port = await unusedPort();
  origin = `http://127.0.0.1:${port}`;
  mkdirSync(join(scratch, 'uploads'), { recursive: true });
  child = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, JPF_PORT: String(port), JPF_DB_PATH: join(scratch, 'test.sqlite'), JPF_UPLOAD_DIR: join(scratch, 'uploads'), JPF_ADMIN_EMAIL: smtpFreeEmail, JPF_ADMIN_PASSWORD: password }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  child.stdout.on('data', d => logs += d);
  child.stderr.on('data', d => logs += d);
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) throw new Error(`Server exited: ${logs}`);
    try { const r = await fetch(origin + '/api/public'); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`Server not reachable: ${logs}`);
}

async function api(path, method = 'GET', payload, auth = false, token = cookie) {
  const headers = { Accept: 'application/json', Origin: origin };
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Cookie = token;
  const response = await fetch(origin + path, { method, headers, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  return { response, status: response.status, body };
}

function succeeded(result) { assert.ok(result.response.ok, `${result.status} ${JSON.stringify(result.body)}`); return result.body; }
function rejected(result) { assert.ok(result.status >= 400 && result.status < 500, `${result.status} ${JSON.stringify(result.body)}`); }

async function stop() {
  if (child && child.exitCode === null) {
    child.kill();
    await new Promise(resolve => { if (child.exitCode !== null) resolve(); else child.once('exit', resolve); });
  }
}

test('JPF local public and administrative workflows', {timeout: 60000}, async t => {
  try {
    await start();
    let createdApplication;
    let createdProject;
    let createdEvent;
    let program;
    await t.test('public frontend and admin HTML are served', async () => {
      for (const path of ['/', '/admin/']) { const r = await fetch(origin + path); assert.ok(r.ok, `${path}: ${r.status}`); assert.match(await r.text(), /Jeevni|JPF/i); }
    });
    await t.test('published public content contains the approved program categories, without fabricated metrics or private submissions', async () => {
      const data = succeeded(await api('/api/public'));
      assert.equal(data.programs.length, 5);
      const expected = ['Animal Welfare','Women Empowerment','Skill Development','Sports Development','Environment & Cleanliness'];
      for (const title of expected) assert.ok(data.programs.some(p => p.title === title), title);
      assert.equal(data.metrics.length, 0);
      assert.ok(!Object.hasOwn(data, 'applications'));
      assert.ok(!Object.hasOwn(data, 'enquiries'));
      assert.ok(!data.settings.donationsEnabled);
      assert.equal(data.settings.instagramUrl,'https://www.instagram.com/jeevniparivarfoundation/reels/');
      assert.equal(data.settings.instagramReelUrl,'https://www.instagram.com/reel/DeZTzViyuI8/');
      program = data.programs[0].id;
    });
    await t.test('public users cannot read or change staff records', async () => {
      rejected(await api('/api/admin/applications'));
      assert.equal((await api('/api/admin/export/applications','POST',{ids:['00000000-0000-0000-0000-000000000001']})).status,401);
      rejected(await api('/api/admin/projects', 'POST', {title:'Unauthorised'}));
    });
    await t.test('public forms save valid records; missing consent is rejected', async () => {
      rejected(await api('/api/applications','POST',{role:'volunteer',name:'Test Applicant',email:'test-applicant@example.invalid',program_id:program,message:'Test only',consent:false}));
      const a = succeeded(await api('/api/applications','POST',{role:'volunteer',name:'Test Applicant',email:'test-applicant@example.invalid',phone:'',program_id:program,message:'Only integration testing.',consent:true}));
      assert.ok(a.id); createdApplication = a.id;
      const enquiry = succeeded(await api('/api/enquiries','POST',{name:'Test Enquirer',email:'test-enquiry@example.invalid',phone:'',type:'general',message:'Only integration testing.',consent:true}));
      assert.ok(enquiry.id);
    });
    await t.test('staff login and authenticated session work', async () => {
      rejected(await api('/api/admin/login','POST',{email:smtpFreeEmail,password:'wrong-password'}));
      const login = await api('/api/admin/login','POST',{email:smtpFreeEmail,password}); succeeded(login);
      cookie = login.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
      const session = succeeded(await api('/api/admin/session','GET',undefined,true)); assert.ok(session.user);
      const overview = succeeded(await api('/api/admin/overview','GET',undefined,true)); assert.ok(overview);
    });
    await t.test('admin can review applicant; public cannot read applicant list', async () => {
      const list = succeeded(await api('/api/admin/applications','GET',undefined,true));
      assert.ok(list.items.some(a => String(a.id) === String(createdApplication)));
      const pub = succeeded(await api('/api/public'));
      assert.ok(!JSON.stringify(pub).includes('test-applicant@example.invalid'));
    });
    await t.test('redacted CSV exports are server-side, no-store, and audited without personal data', async () => {
      const report=await api('/api/admin/export/applications','POST',{ids:[createdApplication]},true); assert.equal(report.status,200);
      assert.match(report.response.headers.get('content-type'),/text\/csv/); assert.equal(report.response.headers.get('cache-control'),'no-store');
      assert.equal(report.response.headers.get('x-export-rows'),'1'); assert.match(report.body,/"role","program_id","status","consent"/); assert.ok(report.body.includes(createdApplication));
      assert.doesNotMatch(report.body,/Test Applicant|test-applicant@example.invalid|Only integration testing|"name"|"email"|"phone"|"message"|"notes"/);
      const audit=succeeded(await api('/api/admin/audit','GET',undefined,true)); const event=audit.items.find(x=>x.action==='export'&&x.entity==='applications'); assert.ok(event); assert.deepEqual(JSON.parse(event.details),{rows:1,redacted:true});
      assert.equal((await api('/api/admin/export/users','POST',{ids:[createdApplication]},true)).status,403);
      assert.equal((await api('/api/admin/export/applications','POST',{ids:['bad-id']},true)).status,400);
      const draft=succeeded(await api('/api/admin/projects','POST',{title:'=1+1',slug:'csv-injection-check',program_id:program},true));
      const csv=await api('/api/admin/export/projects','POST',{ids:[draft.id]},true); assert.equal(csv.status,200); assert.ok(csv.body.includes(`"'=1+1"`));
    });
    await t.test('Instagram settings preserve clean official links and reject untrusted destinations', async () => {
      const bad=await api('/api/admin/settings','PATCH',{instagramReelUrl:'https://instagram.com.evil.test/reel/fake/'},true); assert.equal(bad.status,400);
      assert.equal((await api('/api/admin/settings','PATCH',{instagramReelUrl:'https://www.instagram.com/jeevniparivarfoundation/'},true)).status,400);
      succeeded(await api('/api/admin/settings','PATCH',{instagramReelUrl:'https://www.instagram.com/reel/DeZTzViyuI8/?utm_source=sharing#details'},true));
      assert.equal(succeeded(await api('/api/public')).settings.instagramReelUrl,'https://www.instagram.com/reel/DeZTzViyuI8/');
    });
    await t.test('editor cannot access personal application records or publish content', async () => {
      const email='integration-editor@example.invalid';
      succeeded(await api('/api/admin/users','POST',{name:'Test editor',email,password,role:'editor',active:true},true));
      const login=await api('/api/admin/login','POST',{email,password}); succeeded(login);
      const editorCookie=login.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(editorCookie);
      const privateList=await api('/api/admin/applications','GET',undefined,true,editorCookie); assert.equal(privateList.status,403);
      assert.equal((await api('/api/admin/export/applications','POST',{ids:[createdApplication]},true,editorCookie)).status,403);
      const overview=succeeded(await api('/api/admin/overview','GET',undefined,true,editorCookie)); assert.ok(!Object.hasOwn(overview.counts,'applications')); assert.ok(!Object.hasOwn(overview.counts,'donations')); assert.equal(overview.notificationsPending,null);
      rejected(await api('/api/admin/projects','POST',{slug:'unauthorised-publication',title:'Test editor publication',program_id:program,location:'Test',date:'2099-02-03',status:'ongoing',published:true},true,editorCookie));
    });
    await t.test('operational exports and overview are restricted by staff role', async () => {
      for(const role of ['coordinator','finance','analyst']){
        const email=`integration-${role}@example.invalid`;
        succeeded(await api('/api/admin/users','POST',{name:'Test '+role,email,password,role,active:true},true));
        const login=await api('/api/admin/login','POST',{email,password}); succeeded(login); const roleCookie=login.response.headers.get('set-cookie')?.split(';')[0];
        const overview=succeeded(await api('/api/admin/overview','GET',undefined,true,roleCookie)); assert.equal(overview.notificationsPending,null);
        if(role==='coordinator'){assert.ok(Object.hasOwn(overview.counts,'applications')); assert.ok(!Object.hasOwn(overview.counts,'donations')); assert.equal((await api('/api/admin/export/applications','POST',{ids:[createdApplication]},true,roleCookie)).status,200);}
        else {assert.ok(!Object.hasOwn(overview.counts,'applications')); assert.equal((await api('/api/admin/export/applications','POST',{ids:[createdApplication]},true,roleCookie)).status,403);}
        if(role==='finance')assert.deepEqual(Object.keys(overview.counts),['donations']);
        if(role==='analyst')assert.equal(overview.counts.programs,5);
      }
    });
    await t.test('uploaded media is private until a reviewed record is published', async () => {
      const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
      const uploaded=succeeded(await api('/api/admin/upload','POST',{filename:'integration-test.png',type:'image/png',data:png},true));
      assert.ok(uploaded.url);
      const before=await fetch(origin+uploaded.url); assert.ok(!before.ok);
      rejected(await api('/api/admin/media','POST',{title:'Test image',url:uploaded.url,type:'image',program_id:program,alt:'Test image',consent_confirmed:false,published:true},true));
      succeeded(await api('/api/admin/media','POST',{title:'Test image',url:uploaded.url,type:'image',program_id:program,alt:'Test image',consent_confirmed:true,published:true},true));
      const after=await fetch(origin+uploaded.url); assert.ok(after.ok); assert.match(after.headers.get('content-type')||'',/image\/png/);
    });
    await t.test('draft projects are not public; publishing makes a project visible', async () => {
      const project = {slug:'integration-test-project',title:'Integration test project',summary:'Temporary test record',body:'Test only.',program_id:program,location:'Test location',date:'2099-02-03',status:'ongoing',published:false};
      const save = succeeded(await api('/api/admin/projects','POST',project,true)); assert.ok(save.id); createdProject=save.id;
      let pub = succeeded(await api('/api/public')); assert.ok(!pub.projects.some(p => String(p.id) === String(createdProject)));
      succeeded(await api('/api/admin/projects/'+createdProject,'PATCH',{published:true},true));
      pub = succeeded(await api('/api/public')); assert.ok(pub.projects.some(p => String(p.id) === String(createdProject)));
    });
    await t.test('published event registration and capacity limit', async () => {
      const event = {title:'Integration test event',summary:'Temporary test event',body:'Test only.',program_id:program,location:'Test location',date:'2099-02-03',capacity:1,published:true};
      const save=succeeded(await api('/api/admin/events','POST',event,true)); assert.ok(save.id); createdEvent=save.id;
      const publicData=succeeded(await api('/api/public')); assert.ok(publicData.events.some(e => String(e.id)===String(createdEvent)));
      const first=succeeded(await api('/api/events/'+createdEvent+'/register','POST',{name:'Test Attendee',email:'test-attendee@example.invalid',phone:'',consent:true})); assert.ok(first.id);
      rejected(await api('/api/events/'+createdEvent+'/register','POST',{name:'Another Test Attendee',email:'test-other@example.invalid',phone:'',consent:true}));
    });
    await t.test('health, readiness, sitemap, rescue reports, analytics, bulk actions, and 80G receipts work', async () => {
      const health = succeeded(await api('/health'));
      assert.equal(health.ok, true);
      const ready = succeeded(await api('/ready'));
      assert.equal(ready.status, 'ready');
      const sitemapRes = await fetch(origin + '/sitemap.xml');
      assert.equal(sitemapRes.status, 200);
      assert.match(await sitemapRes.text(), /<urlset/);

      // Public rescue report intake + PII stripped from /api/public
      const rescue = succeeded(await api('/api/rescue-reports', 'POST', {
        reporter_name: 'Riya Sharma',
        reporter_phone: '+91 9876543210',
        reporter_email: 'riya@example.invalid',
        location: 'Sector 14 Park',
        species: 'Dog',
        condition_summary: 'Injured front paw, needs vet care',
        urgency: 'high',
        consent: true
      }));
      assert.ok(rescue.id);
      assert.match(rescue.case_code, /^JPF-RES-/);

      // Already logged in as admin; test analytics, bulk actions, receipt, and backup
      const analytics = succeeded(await api('/api/admin/analytics', 'GET', undefined, true));
      assert.ok(Array.isArray(analytics.rescueCasesByStatus));

      // Publish rescue case and verify public endpoint strips reporter PII
      succeeded(await api('/api/admin/rescue_cases/' + rescue.id, 'PATCH', { published: true, consent_confirmed: true, status: 'in_care' }, true));
      const pubAfterRescue = succeeded(await api('/api/public'));
      const pubCase = pubAfterRescue.rescue_cases.find(c => c.id === rescue.id);
      assert.ok(pubCase);
      assert.equal(pubCase.reporter_name, undefined);
      assert.equal(pubCase.reporter_phone, undefined);
      assert.equal(pubCase.reporter_email, undefined);

      // Bulk update enquiries
      const enq = succeeded(await api('/api/enquiries', 'POST', {
        name: 'Bulk Test',
        email: 'bulk@example.invalid',
        type: 'general',
        message: 'Bulk status check',
        consent: true
      }));
      const bulk = succeeded(await api('/api/admin/bulk/enquiries', 'POST', { ids: [enq.id], action: 'status', status: 'reviewed' }, true));
      assert.equal(bulk.updated, 1);

      // Donation receipt HTML
      const don = succeeded(await api('/api/admin/donations', 'POST', {
        name: 'Donor Test',
        email: 'donor@example.invalid',
        amount: 150000,
        currency: 'INR',
        status: 'verified',
        reference: 'TXN-80G-TEST-001',
        notes: 'Verified offline NEFT'
      }, true));
      const receiptRes = await fetch(origin + `/api/admin/donations/${don.id}/receipt`, { headers: { Cookie: cookie } });
      assert.equal(receiptRes.status, 200);
      assert.match(await receiptRes.text(), /TXN-80G-TEST-001/);

      // Admin backup download
      const backupRes = await fetch(origin + '/api/admin/backup', {
        method: 'POST',
        headers: { Cookie: cookie, Origin: origin }
      });
      assert.equal(backupRes.status, 200);
      const backupBuf = await backupRes.arrayBuffer();
      assert.ok(backupBuf.byteLength > 0);
    });
    await t.test('logout invalidates authenticated session', async () => {
      succeeded(await api('/api/admin/logout','POST',{},true));
      rejected(await api('/api/admin/session','GET',undefined,true));
    });
    await t.test('database persists across server restart', async () => {
      await stop(); await start();
      const publicData=succeeded(await api('/api/public')); assert.ok(publicData.projects.some(p=>String(p.id)===String(createdProject)));
    });
  } finally {
    await stop();
    const actual = existsSync(scratch) ? realpathSync(scratch) : resolve(scratch);
    const rel = relative(tempRoot, actual);
    if (rel && !rel.startsWith('..') && !isAbsolute(rel) && rel.startsWith('jpf-integration-')) rmSync(actual, {recursive:true,force:true});
  }
});
