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
function cdp(method,params={}){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error(`Browser request timed out: ${method}`));},5000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}});ws.send(JSON.stringify({id,method,params}))})}
async function evalJS(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text||'Browser evaluation failed');return r.result.value}
async function waitFor(expression){const until=Date.now()+15000;while(Date.now()<until){try{if(await evalJS(expression))return}catch{}await pause(150)}throw Error(`Page condition failed: ${expression}`)}
async function nav(url){await cdp('Page.navigate',{url});await waitFor('document.readyState === "complete"')}
async function screenshot(name){const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const dir=process.env.JPF_REVIEW_OUTPUT||work;mkdirSync(dir,{recursive:true});const path=join(dir,name);writeFileSync(path,Buffer.from(r.data,'base64'));console.log('Screenshot:',path)}
try{
  const serverPort=await port(), chromePort=await port();const origin=`http://127.0.0.1:${serverPort}`;
  const server=proc(process.execPath,['server.mjs'],{JPF_PORT:String(serverPort),JPF_DB_PATH:join(work,'review.sqlite'),JPF_UPLOAD_DIR:join(work,'uploads'),JPF_ADMIN_EMAIL:creds.email,JPF_ADMIN_PASSWORD:creds.password});
  await waitUrl(origin+'/api/public',server);
  const chrome=proc(browser,['--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${chromePort}`,`--user-data-dir=${join(work,'profile')}`,'--window-size=1440,1000','about:blank'],{});
  const endpoint=`http://127.0.0.1:${chromePort}`;
  await waitUrl(endpoint+'/json/version',chrome);
  const targets=await (await fetch(endpoint+'/json/list')).json();const page=targets.find(t=>t.type==='page');assert.ok(page?.webSocketDebuggerUrl);
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const x=pending.get(m.id);pending.delete(m.id);m.error?x.reject(Error(m.error.message)):x.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text)});
  await cdp('Runtime.enable');await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await nav(origin+'/');await waitFor('document.querySelector("#main")?.getAttribute("aria-busy")==="false"');
  assert.match(await evalJS('document.querySelector("#main").innerText'),/better tomorrow/i);
  assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));
  await waitFor('document.querySelector("#heroImage")?.naturalWidth>0 && !document.querySelector("#heroImage").hidden && document.querySelector("#heroArt")?.classList.contains("with-media")');await screenshot('JPF-home-desktop.png');
  await nav(origin+'/#/gallery');await waitFor('Array.from(document.querySelectorAll("#main a")).some(a=>a.href.includes("instagram.com/reel/DeZTzViyuI8"))');
  assert.ok(await evalJS('!document.querySelector("#main iframe[src*=instagram]" )'));
  await nav(origin+'/#/apply/volunteer');await waitFor('!!document.querySelector("form[data-form=application]")');
  await evalJS(`(()=>{const f=document.querySelector('form[data-form=application]');f.elements.name.value='Browser Test';f.elements.email.value='browser-applicant@example.invalid';if(f.elements.message)f.elements.message.value='Browser review only';f.elements.consent.checked=true;f.requestSubmit()})()`);
  await waitFor('document.body.innerText.includes("Application received")');
  await nav(origin+'/');await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await waitFor('document.querySelector("#main")?.getAttribute("aria-busy")==="false"');assert.ok(await evalJS('document.documentElement.scrollWidth<=window.innerWidth+2'));await waitFor('document.querySelector("#heroImage")?.naturalWidth>0 && !document.querySelector("#heroImage").hidden');await screenshot('JPF-home-mobile.png');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await nav(origin+'/admin/');await waitFor('!document.querySelector("#login").hidden');
  await evalJS(`(()=>{const f=document.querySelector('#loginForm');f.elements.email.value=${JSON.stringify(creds.email)};f.elements.password.value=${JSON.stringify(creds.password)};f.requestSubmit()})()`);await waitFor('!document.querySelector("#app").hidden');await waitFor('!!document.querySelector(\'#content section[aria-label="Workspace overview"]\')');await screenshot('JPF-admin-desktop.png');
  assert.deepEqual(exceptions,[],`Browser JavaScript exceptions: ${exceptions.join(', ')}`);
  console.log('Browser review passed: homepage renders, hero loads, no desktop/mobile overflow, application submits, staff login and overview render.');
}finally{
  ws?.close();for(const p of processes.reverse())if(p.exitCode===null)p.kill();await pause(1000);
  // Keep temporary screenshots for manual inspection only. Delete temporary DB/profile if possible.
  const confirmed=realpathSync(work);const rel=relative(tmp,confirmed);
  if(rel.startsWith('jpf-browser-review-')&&!rel.startsWith('..')&&!isAbsolute(rel)&&process.env.JPF_REVIEW_OUTPUT){try{rmSync(confirmed,{recursive:true,force:true})}catch{}}
}
