import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import assert from 'node:assert/strict';

// Optional browser review using a new temporary Chrome profile and database.
// Never uses your personal browser profile or the foundation's real records.
const root=fileURLToPath(new URL('..',import.meta.url));
const tmp=realpathSync(tmpdir());
const work=mkdtempSync(join(tmp,'jpf-browser-review-'));
const browser=process.env.JPF_CHROME_PATH || join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe');
if(!existsSync(browser)) throw Error('Chrome not found; set JPF_CHROME_PATH.');
const creds={email:'browser-review@example.invalid',password:'LocalReviewOnly-Strong-2026!'};
const processes=[];
let ws;
let seq=0;
const pending=new Map();
const exceptions=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const server=net.createServer();await new Promise((r,j)=>server.listen(0,'127.0.0.1',r).once('error',j));const n=server.address().port;await new Promise(r=>server.close(r));return n}
function proc(path,args,env){const p=spawn(path,args,{cwd:root,env:{...process.env,...env},windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';p.stdout.on('data',d=>output+=d);p.stderr.on('data',d=>output+=d);processes.push(p);return {p,logs:()=>output}}
async function waitUrl(url,p){const until=Date.now()+20000;while(Date.now()<until){if(p?.p.exitCode!==null)throw Error(`Process exited: ${p?.logs()}`);try{const r=await fetch(url,{signal:AbortSignal.timeout(1000)});if(r.ok)return r}catch{}await pause(200)}throw Error(`Timed out: ${url}; ${p?.logs()}`)}
function cdp(method,params={}){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error(`Browser request timed out: ${method}`));},20000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}});ws.send(JSON.stringify({id,method,params}))})}
async function evalJS(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text||'Browser evaluation failed');return r.result.value}
async function waitFor(expression){const until=Date.now()+15000;while(Date.now()<until){try{if(await evalJS(expression))return}catch{}await pause(150)}throw Error(`Page condition failed: ${expression}`)}
async function nav(url){console.log('Reviewing',url);await cdp('Page.navigate',{url});await waitFor('document.readyState === "complete"')}
async function key(key, windowsVirtualKeyCode) {
  await cdp('Input.dispatchKeyEvent', {type:'keyDown', key, code:key, windowsVirtualKeyCode, text:key==='Enter'?'\r':''});
  await cdp('Input.dispatchKeyEvent', {type:'keyUp', key, code:key, windowsVirtualKeyCode});
}
async function screenshot(name){const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const dir=process.env.JPF_REVIEW_OUTPUT||work;mkdirSync(dir,{recursive:true});const path=join(dir,name);writeFileSync(path,Buffer.from(r.data,'base64'));console.log('Screenshot:',path)}
try{
  const serverPort=await port(), chromePort=await port();const origin=`http://127.0.0.1:${serverPort}`;
  const server=proc(process.execPath,['server.mjs'],{JPF_PORT:String(serverPort),JPF_DB_PATH:join(work,'review.sqlite'),JPF_UPLOAD_DIR:join(work,'uploads'),JPF_ADMIN_EMAIL:creds.email,JPF_ADMIN_PASSWORD:creds.password,JPF_LOCAL_MODEL:''});
  await waitUrl(origin+'/api/public',server);
  const chrome=proc(browser,['--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${chromePort}`,`--user-data-dir=${join(work,'profile')}`,'--window-size=1440,1000',origin+'/'],{});
  const endpoint=`http://127.0.0.1:${chromePort}`;
  await waitUrl(endpoint+'/json/version',chrome);
  const targets=await (await fetch(endpoint+'/json/list')).json();const page=targets.find(t=>t.type==='page' && t.url===origin+'/') || targets.find(t=>t.type==='page');assert.ok(page?.webSocketDebuggerUrl);
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const x=pending.get(m.id);pending.delete(m.id);m.error?x.reject(Error(m.error.message)):x.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text)});
  await cdp('Runtime.enable');await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await nav(origin+'/');await waitFor('document.querySelector("#main")?.getAttribute("aria-busy")==="false"');
  assert.match(await evalJS('document.querySelector("#main").innerText'),/better tomorrow/i);
  assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));
  await waitFor('document.querySelector("#heroImage")?.naturalWidth>0 && !document.querySelector("#heroImage").hidden && document.querySelector("#heroArt")?.classList.contains("with-media")');await screenshot('JPF-home-desktop.png');
  await key('Tab',9);
  assert.ok(await evalJS('document.activeElement.matches(".skip-link")'));
  await key('Enter',13);
  assert.equal(await evalJS('document.activeElement.id'),'main');
  await evalJS('document.querySelector(".search-toggle").focus()');
  await key('Enter',13);
  assert.ok(await evalJS('document.querySelector("#searchDialog").open && document.activeElement.id==="siteSearch"'));
  await key('Escape',27);
  await waitFor('!document.querySelector("#searchDialog").open && document.activeElement.matches(".search-toggle")');
  await nav(origin+'/#/gallery');await waitFor('Array.from(document.querySelectorAll("#main a")).some(a=>a.href.includes("instagram.com/reel/DeZTzViyuI8"))');
  assert.ok(await evalJS('!document.querySelector("#main iframe[src*=instagram]" )'));
  await nav(origin+'/#/apply/volunteer');await waitFor('!!document.querySelector("form[data-form=application]")');
  await evalJS(`(()=>{const f=document.querySelector('form[data-form=application]');f.elements.name.value='Browser Test';f.elements.email.value='browser-applicant@example.invalid';if(f.elements.message)f.elements.message.value='Browser review only';f.elements.consent.checked=true;f.requestSubmit()})()`);
  await waitFor('document.body.innerText.includes("Application received")');
  await nav(origin+'/#/rescue');
  await waitFor('!!document.querySelector("form[data-form=rescue-track]")');
  await evalJS(`(()=>{
    const form=document.querySelector('form[data-form=rescue]');
    const fields=form.elements;
    fields.reporter_name.value='Browser Reviewer';
    fields.reporter_email.value='rescue@example.invalid';
    fields.species.value='Dog';
    fields.location.value='Synthetic test landmark';
    fields.condition_summary.value='Synthetic browser test';
    fields.consent.checked=true;
    form.querySelector('.consent a').click();
  })()`);
  await waitFor('!!document.querySelector("dialog[open] #privacyTitle")');
  await evalJS('document.querySelector("dialog[open] button").click();document.querySelector("#langToggle").click()');
  assert.ok(await evalJS(`(()=>{const f=document.querySelector('form[data-form=rescue]').elements;return f.reporter_name.value==='Browser Reviewer' && f.consent.checked && f.location.value==='Synthetic test landmark'})()`));
  await evalJS('document.querySelector("#langToggle").click(); document.querySelector("form[data-form=rescue]").requestSubmit()');
  await waitFor('!!document.querySelector("form[data-form=rescue] .form-status code")');
  await evalJS(`(()=>{
    const receipt=document.querySelector('form[data-form=rescue] .form-status');
    const form=document.querySelector('form[data-form=rescue-track]');
    form.elements.case_code.value=receipt.textContent.match(/JPF-RES-[A-Z0-9]+/)[0];
    form.elements.tracking_token.value=receipt.querySelector('code').textContent;
    form.requestSubmit();
  })()`);
  await waitFor('/reported/i.test(document.querySelector("form[data-form=rescue-track] .form-status").textContent)');
  console.log('Rescue privacy dialog, language change, receipt and private lookup passed.');
  await nav(origin+'/');await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await waitFor('document.querySelector("#main")?.getAttribute("aria-busy")==="false"');assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));await waitFor('document.querySelector("#heroImage")?.naturalWidth>0 && !document.querySelector("#heroImage").hidden');await screenshot('JPF-home-mobile.png');
  await evalJS('document.querySelector(".menu-toggle").focus()');
  await key('Enter',13);
  assert.ok(await evalJS('document.querySelector(".menu-toggle").getAttribute("aria-expanded")==="true" && getComputedStyle(document.querySelector("#primaryNav")).display!=="none"'));
  await key('Escape',27);
  assert.ok(await evalJS('document.activeElement.matches(".menu-toggle[aria-expanded=false]")'));
  console.log('Public keyboard checks passed: skip link, search dialog focus and mobile menu.');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await nav(origin+'/admin/');await waitFor('!document.querySelector("#login").hidden');
  await evalJS(`(()=>{const f=document.querySelector('#loginForm');f.elements.email.value=${JSON.stringify(creds.email)};f.elements.password.value=${JSON.stringify(creds.password)};f.requestSubmit()})()`);await waitFor('!document.querySelector("#app").hidden');await waitFor('!!document.querySelector(\'#content section[aria-label="Workspace overview"]\')');await screenshot('JPF-admin-desktop.png');
  await waitFor('document.querySelector("#content").innerText.includes("Follow-up workload")');
  assert.ok(await evalJS('document.querySelector("#content").innerText.includes("Email delivery is not configured")'));
  await nav(origin+'/admin/#documents');
  await waitFor('!!document.querySelector(\'#content a[href="#operations-report"]\')');
  await evalJS('document.querySelector(\'#content a[href="#operations-report"]\').click()');
  await waitFor('document.querySelector("#operationsReportStatus")?.textContent === "Report ready."');
  await evalJS('document.querySelector(".skip").focus()');
  await key('Enter',13);
  assert.ok(await evalJS('document.activeElement.id==="main" && location.hash==="#operations-report"'));
  assert.equal(await evalJS('document.querySelectorAll("#operationsReportPreview section").length'),4);
  assert.ok(await evalJS('document.querySelector("#operationsReportPreview table").textContent.includes("1")'));
  assert.ok(await evalJS(`(async()=>{
    const original = HTMLAnchorElement.prototype.click;
    const createUrl = URL.createObjectURL;
    let filename, blob;
    HTMLAnchorElement.prototype.click = function(){filename = this.download};
    URL.createObjectURL = function(value){blob = value; return createUrl.call(URL,value)};
    try {
      document.querySelector('#operationsReportCsv').click();
      const csv = await blob.text();
      return filename.endsWith('.csv') && csv.includes('"Applications","Total","","1"')
        && !csv.includes('browser-applicant@example.invalid');
    } finally { HTMLAnchorElement.prototype.click = original; URL.createObjectURL = createUrl; }
  })()`));
  assert.ok(await evalJS(`(()=>{
    const original = window.print;
    let opened = false;
    window.print = () => { opened = true; };
    try { document.querySelector('#operationsReportPrint').click(); }
    finally { window.print = original; }
    return opened;
  })()`));
  await cdp('Emulation.setEmulatedMedia',{media:'print'});
  assert.ok(await evalJS('getComputedStyle(document.querySelector(".sidebar")).display === "none" && getComputedStyle(document.querySelector("#operationsReportPreview")).display !== "none"'));
  const reportPdf = await cdp('Page.printToPDF');
  assert.equal(Buffer.from(reportPdf.data,'base64').subarray(0,4).toString(),'%PDF');
  await cdp('Emulation.setEmulatedMedia',{media:'screen'});
  await screenshot('JPF-operations-report-desktop.png');
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));
  await screenshot('JPF-operations-report-mobile.png');
  await evalJS('document.querySelector(".skip").focus()');
  await key('Tab',9);
  assert.equal(await evalJS('document.activeElement.id'),'menuToggle','Collapsed links must not receive focus');
  await key('Enter',13);
  await waitFor('document.querySelector("#menuToggle").getAttribute("aria-expanded")==="true" && document.querySelector("#sidebar").contains(document.activeElement)');
  await key('Escape',27);
  await waitFor('document.activeElement.matches("#menuToggle[aria-expanded=false]")');
  console.log('Staff keyboard checks passed: skip link preserves route, mobile menu opens and restores focus.');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evalJS(`(()=>{
    document.querySelector('#operationsReportFrom').value = '2020-03-01';
    const through = document.querySelector('#operationsReportTo');
    through.value = '2020-02-29';
    through.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#operationsReportForm').requestSubmit();
  })()`);
  assert.ok(await evalJS('!document.querySelector("#operationsReportError").hidden && document.querySelector("#operationsReportCsv").disabled'));
  await evalJS(`(()=>{
    document.querySelector('#operationsReportFrom').value = '2020-02-29';
    document.querySelector('#operationsReportForm').requestSubmit();
  })()`);
  await waitFor('document.querySelector("#operationsReportStatus")?.textContent === "Report ready."');
  assert.equal(await evalJS('document.querySelectorAll("#operationsReportPreview table").length'),0);
  await evalJS('document.querySelector("#operationsReportSave").click()');
  await waitFor('document.querySelector("#operationsReportStatus")?.textContent.includes("Saved a fresh snapshot")');
  await waitFor('!!document.querySelector(\'#operationsReportHistory a[href^="#operations-report/"]\')');
  await evalJS('document.querySelector("#operationsReportShare").click()');
  const reportLink = await evalJS('document.querySelector("#operationsReportLink").value');
  assert.ok(reportLink.startsWith(origin+'/admin/#operations-report/'));
  await nav(origin+'/admin/#operations-analytics');
  await waitFor('document.querySelector("#operationsAnalyticsStatus")?.textContent === "Analytics ready."');
  assert.ok(await evalJS('document.querySelector("#content").innerText.includes("Traffic and performance measurement are not configured.")'));
  await nav(reportLink);
  await waitFor('!document.querySelector("#operationsReportShare")?.hidden && !document.querySelector("#operationsReportPreview")?.hidden');
  assert.equal(await evalJS('document.querySelector("#operationsReportFrom").value'),'2020-02-29');
  console.log('Operations summary date filters, CSV, print and mobile layout passed.');
  await nav(origin+'/admin/#cms');
  await waitFor('!!document.querySelector("#cmsHomepageForm") && !!document.querySelector("#cmsPreview")');
  await evalJS(`(()=>{const f=document.querySelector('#cmsHomepageForm');f.elements.title_prefix.value='Browser draft';f.elements.title_prefix.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor('document.querySelector("#cmsPreview").textContent.includes("Browser draft")');
  await evalJS('document.querySelector("#cmsMobile").click()');
  assert.ok(await evalJS('document.querySelector("#cmsPreview").classList.contains("cms-preview-mobile")'));
  await evalJS('document.querySelector("#cmsHomepageForm").requestSubmit()');
  await waitFor('!document.querySelector("#cmsPublish").disabled');
  await screenshot('JPF-cms-desktop.png');
  await nav(origin+'/admin/#media');
  await waitFor('!!document.querySelector("#mlFiles") && !!document.querySelector("#mlGrid")');
  await screenshot('JPF-media-desktop.png');
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));
  await screenshot('JPF-media-mobile.png');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await nav(origin+'/admin/#projects-workspace');
  await waitFor('!!document.querySelector("#pwProjects")');
  await screenshot('JPF-project-workspace.png');
  await nav(origin+'/admin/#volunteer-workspace');
  await waitFor('!!document.querySelector("#vwProfiles") && !!document.querySelector("#vwStats")');
  await screenshot('JPF-volunteer-workspace.png');
  await nav(origin+'/admin/#event-workspace');
  await waitFor('!!document.querySelector("#ewCalendar") && !!document.querySelector("#ewAgenda")');
  await screenshot('JPF-event-workspace.png');
  await nav(origin+'/admin/#applications');
  await waitFor('!!document.querySelector("#followUpQueue") && document.querySelector("#records").innerText.includes("Browser Test")');
  await evalJS(`(()=>{const q=document.querySelector('#followUpQueue');q.value='unassigned';q.dispatchEvent(new Event('change'));})()`);
  await waitFor('document.querySelector("#records").innerText.includes("Browser Test")');
  assert.ok(await evalJS('document.querySelector("#records").innerText.includes("Unassigned")'));
  await nav(origin+'/admin/#assistants');
  await waitFor('!!document.querySelector(\'[data-agent-run="head"]\') && document.querySelector("#content").innerText.includes("Local rule-based pilot")');
  assert.equal(await evalJS('document.querySelectorAll("[data-agent-run]").length'),6);
  await evalJS('document.querySelector(\'[data-agent-run="head"]\').click()');
  await waitFor('!!document.querySelector("#agentOutputHeading") && document.querySelector("#agentOutputHeading").textContent.includes("Head Agent")');
  assert.ok(await evalJS('document.querySelector("#agentOutput").innerText.includes("Overdue follow-ups")'));
  assert.ok(await evalJS('document.querySelector("#agentCopy").disabled'));
  await evalJS('document.querySelector("#agentReviewed").click()');
  assert.ok(await evalJS('!document.querySelector("#agentCopy").disabled'));
  await screenshot('JPF-assistants-desktop.png');
  await evalJS('document.querySelector("#agentDismiss").click()');
  await waitFor('document.querySelector("#agentOutput").innerText.includes("Report dismissed")');
  assert.ok(await evalJS('!document.querySelector(\'#agentTaskIntent option[value="save_operations_summary"]\')'));
  await evalJS(`(()=>{
    document.querySelector('#agentTaskIntent').value = 'rescue_queue';
    document.querySelector('#agentTaskRun').focus();
  })()`);
  await key('Enter',13);
  await waitFor('document.querySelector("#agentOutputHeading")?.textContent.includes("Rescue Assistant")');
  await waitFor('document.querySelector("#agentTaskHistory")?.textContent.includes("Review the rescue queue")');
  assert.ok(await evalJS('!document.querySelector("#agentApprove")'));
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));
  await screenshot('JPF-assistants-mobile.png');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await nav(origin+'/admin/#settings');
  await waitFor('!!document.querySelector("#settingsSections")');
  await evalJS('document.querySelector(\'[data-section="backup"]\').click()');
  assert.ok(await evalJS('!document.querySelector("#settings-backup").hidden && document.querySelector("#settings-identity").hidden'));
  await evalJS(`(()=>{
    document.querySelector('[data-section="security"]').click();
    const form = document.querySelector('#ownerClaimForm');
    form.elements.password.value = ${JSON.stringify(creds.password)};
    form.elements.confirm.checked = true;
    form.requestSubmit();
  })()`);
  await waitFor('document.querySelector("#userRole")?.textContent === "Foundation owner"');
  await nav(origin+'/admin/#assistants');
  await waitFor('!!document.querySelector(\'#agentTaskIntent option[value="save_operations_summary"]\')');
  await evalJS(`(()=>{
    document.querySelector('#agentTaskIntent').value = 'save_operations_summary';
    document.querySelector('#agentTaskForm').requestSubmit();
  })()`);
  await waitFor('!!document.querySelector("#agentApprove")');
  assert.ok(await evalJS('document.querySelector("#agentApprove").disabled'));
  await evalJS('document.querySelector("#agentReviewed").click();document.querySelector("#agentApprove").click()');
  await waitFor('document.querySelector("#agentTaskHistory")?.textContent.includes("Approved")');
  await nav(origin+'/admin/#users');
  await waitFor('!!document.querySelector("#staffInvitation")');
  const staffEmail = 'staff-browser@example.invalid';
  await evalJS(`(()=>{
    const form = document.querySelector('#staffInvitation');
    form.elements.name.value = 'Browser Staff';
    form.elements.email.value = ${JSON.stringify(staffEmail)};
    form.elements.role.value = 'coordinator';
    form.requestSubmit();
  })()`);
  await waitFor('!!document.querySelector("#inviteCode")');
  const code = await evalJS('document.querySelector("#inviteCode").value');
  await evalJS('document.querySelector("#logout").click()');
  await waitFor('!document.querySelector("#login").hidden');
  await evalJS(`(()=>{
    const form = document.querySelector('#acceptInvitation');
    form.parentElement.open = true;
    form.elements.email.value = ${JSON.stringify(staffEmail)};
    form.elements.code.value = ${JSON.stringify(code)};
    form.elements.password.value = ${JSON.stringify(creds.password)};
    form.requestSubmit();
  })()`);
  await waitFor('document.querySelector("#invitationAccepted")?.textContent.includes("Invitation accepted")');
  await evalJS(`(()=>{
    document.querySelector('#loginPassword').value = ${JSON.stringify(creds.password)};
    document.querySelector('#loginForm').requestSubmit();
  })()`);
  await waitFor('!document.querySelector("#app").hidden && document.querySelector("#userName")?.textContent === "Browser Staff"');
  assert.ok(await evalJS('!document.querySelector(\'#navigation a[href="#users"]\')'));
  console.log('Settings, enrolled owner approval and invitation acceptance passed.');
  assert.deepEqual(exceptions,[],`Browser JavaScript exceptions: ${exceptions.join(', ')}`);
  console.log('Browser review passed: public and staff keyboard, desktop/mobile, operations report, follow-up and local assistants.');
}finally{
  ws?.close();for(const p of processes.reverse())if(p.exitCode===null)p.kill();await pause(1000);
  // Keep temporary screenshots for manual inspection only. Delete temporary DB/profile if possible.
  const confirmed=realpathSync(work);const rel=relative(tmp,confirmed);
  if(rel.startsWith('jpf-browser-review-')&&!rel.startsWith('..')&&!isAbsolute(rel)&&process.env.JPF_REVIEW_OUTPUT){try{rmSync(confirmed,{recursive:true,force:true})}catch{}}
}
