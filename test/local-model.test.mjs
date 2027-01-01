import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateModelInput, configuredModel, generateLocalDraft } from '../src/server/services/local-model.mjs';

const model = 'llama3:8b';
const env = { JPF_LOCAL_MODEL: model };
const report = { agent: {id:'rescue',name:'Rescue Assistant'}, sections: [{title:'Rescue review queue',
  summary:'Private address and person@example.invalid', metrics:[{label:'Open rescue reports',value:2}, {label:'Mean time',value:'Not measured'}],
  sources:[{entity:'rescue_cases',id:'private-record-id',label:'private contact'}] }], draft:'private draft text' };
const tags = {models:[{name:model,size:100,details:{format:'gguf'}}]};
const reply = value => ({ok:true,json:async()=>value});

test('optional local model refuses missing, cloud and invalid configurations', async () => {
  for (const value of ['', 'foo:cloud', 'https://evil.example/model', 'foo']) assert.equal(configuredModel({JPF_LOCAL_MODEL:value}),null);
  assert.equal(configuredModel(env),model);
  let calls=0;
  await assert.rejects(generateLocalDraft(report,{env:{},fetcher:async()=>{calls++;}}),error=>error.status===503);
  assert.equal(calls,0);
});

test('local AI receives only aggregate facts using a fixed loopback endpoint and no redirects', async () => {
  const requests=[];
  const result=await generateLocalDraft(report,{env,fetcher:async(url,options)=>{
    requests.push({url,options});
    return reply(url.endsWith('/tags')?tags:{done:true,response:'Review the two reports with staff.'});
  }});
  assert.deepEqual(requests.map(row=>row.url),['http://127.0.0.1:11434/api/tags','http://127.0.0.1:11434/api/generate']);
  assert.ok(requests.every(row=>row.options.redirect==='error'));
  const payload=JSON.parse(requests[1].options.body);
  assert.deepEqual(JSON.parse(payload.prompt),aggregateModelInput(report));
  assert.equal(payload.stream,false);
  assert.equal(payload.model,model);
  assert.doesNotMatch(requests[1].options.body,/private-record-id|person@example.invalid|private draft text|private contact/);
  assert.equal(result.mode,'local_model');
  assert.equal(result.draft,'Review the two reports with staff.');
});

test('missing model, remote metadata and incomplete output fail without fallback or automatic downloads', async () => {
  for (const badTags of [{models:[]},{models:[{name:model,size:100,details:{format:'gguf'},remote_host:'https://example.invalid'}]}]) {
    let calls=0;
    await assert.rejects(generateLocalDraft(report,{env,fetcher:async()=>{calls++;return reply(badTags);}}),error=>error.status===503);
    assert.equal(calls,1);
  }
  await assert.rejects(generateLocalDraft(report,{env,fetcher:async(url)=>reply(url.endsWith('/tags')?tags:{done:false,response:'partial'})}),error=>error.status===503);
  await assert.rejects(generateLocalDraft(report,{env,fetcher:async()=>{throw Error('offline');}}),error=>error.status===503);
});
