import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {once} from 'node:events';
import {conversationRoot,readConversation,registerConversationRoutes} from '../src/conversation-store.js';
import {migrate,importTranscripts} from '../scripts/migrate-conversations.mjs';
import {savePlainRun,listPlainRuns} from '../src/plain-run-history.js';
import {conversationView,assignProject,conversationLibrary} from '../src/conversation-library.js';

function fixture(t) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'conversation-store-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const roots=['active','backup'].map(name=>path.join(base,name));
  for(const root of roots) fs.mkdirSync(root);
  const id='plain_'+randomUUID(), query='query_'+randomUUID();
  const file=(root)=>path.join(root,'plain-worker-'+id,'run.json');
  for(const root of roots) {
    fs.mkdirSync(path.dirname(file(root)));
    fs.writeFileSync(file(root),JSON.stringify({runId:id,turns:[]}));
  }
  const old=path.join(roots[1],'plain-query-'+query);
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old,'run.json'),JSON.stringify({runId:query,question:'old'}));
  fs.writeFileSync(path.join(old,'transcript.jsonl'),JSON.stringify({runId:query,event:'RUN_CREATED'})+'\n');
  return {roots,target:path.join(base,'data'),id,query,file};
}

test('migration keeps one copy per ID and isolates historical delivery state',async t=>{
  const {roots,target,id,query}=fixture(t);
  assert.equal(conversationRoot(roots[0]),roots[0]);
  assert.equal(migrate(roots,target).unique,2);
  assert.equal(fs.existsSync(target),false);
  const first=migrate(roots,target,{execute:true,activate:true});
  assert.equal(first.inserted,2);
  assert.equal(first.duplicateCopies,1);
  assert.equal(migrate(roots,target,{execute:true,activate:true}).inserted,0);
  assert.equal(conversationRoot(roots[0]),target);
  assert.equal((await readConversation(target,id)).transcript,null);
  assert.equal((await readConversation(target,query)).archived,true);
  assert.equal(fs.existsSync(path.join(target,'plain-query-'+query)),false);
  const runId='plain_'+randomUUID();
  await savePlainRun(conversationRoot(roots[0]),{runId,turns:[]});
  assert.equal((await readConversation(target)).runs.length,3);
  assert.ok((await listPlainRuns(target)).some(r=>r.runId===runId));
  assert.equal((await readConversation(roots[0])).runs.length,1);
});

test('conflicting IDs fail before publishing and missing destination never falls back',t=>{
  const {roots,target,file}=fixture(t);
  fs.appendFileSync(file(roots[1]),' ');
  assert.throws(()=>migrate(roots,target,{execute:true,activate:true}),/CONFLICT/u);
  assert.equal(fs.existsSync(target),false);
  fs.writeFileSync(path.join(roots[0],'conversation-store.json'),JSON.stringify({root:target,storeId:'missing'}));
  assert.throws(()=>conversationRoot(roots[0]));
});

test('history API requires authorization and resolves only known IDs',async t=>{
  const {roots,target,query}=fixture(t);
  migrate(roots,target,{execute:true});
  const app=express();
  registerConversationRoutes(app,(req,res,next)=>req.get('authorization')==='test'?next():res.sendStatus(401),target);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/api/conversations';
  assert.equal((await fetch(url)).status,401);
  const options={headers:{authorization:'test'}};
  assert.equal((await fetch(url+'?runId=../x',options)).status,404);
  const response=await fetch(url+'?runId='+query,options);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await response.json()).transcript[0].event,'RUN_CREATED');
});

test('transcript-only imports retain missing metadata and reject divergent events',async t=>{
  const {roots,target}=fixture(t);
  migrate(roots,target,{execute:true});
  const file=path.join(roots[1],'transcript.jsonl');
  const runId='plain_'+randomUUID();
  const line=JSON.stringify({runId,event:'TEST'})+'\n';
  fs.writeFileSync(file,line+line);
  assert.equal(importTranscripts([file,file],target,{execute:true}).inserted,1);
  fs.writeFileSync(file,line);
  assert.equal(importTranscripts([file],target,{execute:true}).prefixes,1);
  fs.writeFileSync(file,line.replace('TEST','DIFFERENT'));
  assert.throws(()=>importTranscripts([file],target,{execute:true}),/CONFLICT/u);
  const result=await readConversation(target,runId);
  assert.equal(result.run,null);
  assert.equal(result.transcript.length,2);
});

test('reader deduplicates the same turn record but preserves identical answers from distinct turns',()=>{
  const run={runId:'query_'+randomUUID(),question:'q',roles:{CRITIC:{turnId:'turn-a',response:'same'},JUDGE:{turnId:'turn-b',answer:'same'}}};
  const transcript=[
    {role:'CRITIC',turnId:'turn-a',event:'PERSISTED',received:'same'},
    {role:'CRITIC',turnId:'turn-a',event:'ACK_CONFIRMED',received:'same'},
  ];
  const view=conversationView({runId:run.runId,archived:true,run,transcript,legacy:null});
  assert.equal(view.messages.filter(m=>m.role==='CRITIC'&&m.kind==='received'&&m.body==='same').length,1);
  assert.equal(view.messages.filter(m=>m.kind==='answer'&&m.body==='same').length,1);
  assert.deepEqual(view.messages.map(m=>m.turnId).filter(Boolean),['turn-a','turn-b']);
});

test('project labels serialize concurrent updates, permit unclassification, and never alter source Run bytes',async t=>{
  const {roots,target,id,query,file}=fixture(t);
  migrate(roots,target,{execute:true});
  const sourceHash=fs.readFileSync(file(roots[0]));
  const ids=Array.from({length:12},()=>`query_${randomUUID()}`);
  await Promise.all([...ids.map((value,index)=>assignProject(target,value,`C:\\work\\p${index}`)),
    assignProject(target,id,'C:\\archive\\same'),assignProject(target,query,'D:\\other\\same')]);
  let labels=JSON.parse(fs.readFileSync(path.join(target,'conversation-labels.json'),'utf8'));
  assert.equal(Object.keys(labels).length,14);
  assert.notEqual(labels[id],labels[query]);
  await assignProject(target,id,'');
  labels=JSON.parse(fs.readFileSync(path.join(target,'conversation-labels.json'),'utf8'));
  assert.equal(labels[id],'');
  assert.deepEqual(fs.readFileSync(file(roots[0])),sourceHash);
});

test('search folds Unicode case, searches body-only content, keeps unreadable rows, and applies project fallback',async t=>{
  const {roots,target,id,query}=fixture(t);
  migrate(roots,target,{execute:true});
  const runDir=path.join(target,`plain-worker-${id}`);
  fs.writeFileSync(path.join(runDir,'run.json'),JSON.stringify({runId:id,question:'baseline'}));
  fs.writeFileSync(path.join(runDir,'transcript.jsonl'),JSON.stringify({role:'CRITIC',turnId:'opaque',received:'OnlyBodyNeedle ÄBC 한글'})+'\n');
  fs.writeFileSync(path.join(target,'conversation-origins.json'),JSON.stringify({[id]:{project:'C:\\Projects\\alpha',basis:'GIT_WORKTREE'}}));
  const rows=await conversationLibrary(target,new Map([[id,{dir:runDir,archived:false}],[query,{dir:path.join(target,'history',`plain-query-${query}`),archived:true}]]),async (runId,entry)=>{
    const {readConversation}=await import('../src/conversation-store.js'); return readConversation(target,runId);
  },'onlybodyneedle');
  const current=rows.runs.find(row=>row.runId===id);
  assert.equal(current.matched,true);
  assert.equal(current.project,'C:\\Projects\\alpha');
  const none=await conversationLibrary(target,new Map([[id,{dir:runDir,archived:false}]]),async (runId,entry)=>{
    const {readConversation}=await import('../src/conversation-store.js'); return readConversation(target,runId);
  },'not-present-'+randomUUID());
  assert.equal(none.runs[0].matched,false);
});

test('reader escapes HTML as text, isolates one malformed row, and rejects unknown/path IDs',async t=>{
  const {roots,target,id,query}=fixture(t);
  migrate(roots,target,{execute:true});
  const runDir=path.join(target,`plain-worker-${id}`);
  fs.writeFileSync(path.join(runDir,'run.json'),JSON.stringify({runId:id,question:'<img src=x onerror=alert(1)>'}));
  fs.writeFileSync(path.join(runDir,'transcript.jsonl'),JSON.stringify({event:'SAFE_TEXT',received:'<img src=x onerror=alert(1)>'})+'\n');
  const broken=`plain_${randomUUID()}`,brokenDir=path.join(target,`plain-worker-${broken}`);
  fs.mkdirSync(brokenDir); fs.writeFileSync(path.join(brokenDir,'run.json'),JSON.stringify({runId:broken,question:'broken'}));
  fs.writeFileSync(path.join(brokenDir,'transcript.jsonl'),'not-json\n');
  const app=express();
  registerConversationRoutes(app,(req,res,next)=>req.get('authorization')==='test'?next():res.sendStatus(401),target,
    (req,res,next)=>req.get('authorization')==='test'?next():res.sendStatus(401));
  const server=app.listen(0,'127.0.0.1'); t.after(()=>server.close()); await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(base+'/api/conversations')).status,401);
  assert.equal((await fetch(base+'/api/conversations/project',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({runId:id,project:'X'})})).status,401);
  const auth={authorization:'test','content-type':'application/json'};
  assert.equal((await fetch(base+'/api/conversations?runId='+encodeURIComponent('../'+id),{headers:auth})).status,404);
  assert.equal((await fetch(base+'/api/conversations?runId='+encodeURIComponent('query_'+randomUUID()),{headers:auth})).status,404);
  const detail=await fetch(base+'/api/conversations?view=reader&runId='+id,{headers:auth});
  assert.equal(detail.status,200);
  assert.equal((await detail.json()).messages.some(m=>m.body==='<img src=x onerror=alert(1)>'),true);
  assert.equal((await fetch(base+'/api/conversations?view=reader&runId='+broken,{headers:auth})).status,503);
  const search=await fetch(base+'/api/conversations/search',{method:'POST',headers:auth,body:JSON.stringify({query:'<img'})}).then(r=>r.json());
  assert.equal(search.runs.find(row=>row.runId===id).matched,true);
  assert.equal(search.runs.find(row=>row.runId===broken).unreadable,true);
  assert.ok(search.runs.some(row=>row.runId===query));
});
