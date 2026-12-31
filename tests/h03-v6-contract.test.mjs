import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {ledger} from '../scripts/h03-review.mjs';
import {runBranch} from '../scripts/h03-nightly.mjs';
import {hash,expectedText,roles} from '../scripts/h03-evidence.mjs';

const cli=fileURLToPath(new URL('../scripts/h03-nightly.mjs',import.meta.url));
const write=(f,v)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof v==='string'?v:JSON.stringify(v));return f;};
async function until(predicate){
  for(let n=0;n<200;n++){if(predicate()) return;await sleep(75);}
  assert.fail('timeout');
}
async function local(t){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-night-'));
  const [root,dir,pins]=['runs','journal','trusted'].map(n=>{const f=path.join(tmp,n);fs.mkdirSync(f);return f;});
  const tx=a=>ledger(a,dir,pins,root);
  tx({op:'init'});
  const status=()=>tx({op:'status'}).nodes;
  function open(id,parent,issue=id,auto=false,flow='H03-F04'){
    const input=write(path.join(tmp,id+'.txt'),[flow,issue,'src/example.js','issue '+issue,'evidence '+issue,''].join('\n'));
    return tx({op:'open',id,parent,issue,input,auto,scope:'src/example.js',problem:'issue '+issue,
      reason:'new finding',question:flow+' audit '+issue,flow}).nodes.at(-1);
  }
  const token=randomBytes(40).toString('base64url');
  const release={version:'0.2.144',buildId:'synthetic-release'};
  write(path.join(tmp,'scripts/managed-release.json'),release);
  const launch=write(path.join(tmp,'launch.log'),'[bridge.update] '+JSON.stringify({
    status:'VERIFIED',buildId:release.buildId,pid:41,extensionBootId:'boot'}));
  const owners=[1,2,3,4].map(x=>({runId:'query_protected'+x,sessionId:'session'+x,deliveryId:'delivery'+x,
    tabId:x,frame:0,documentDigest:hash('doc'+x)}));
  write(path.join(tmp,'workflow-evidence/hierarchy-1171dec/H03-F02-X4-0128-preflight.json'),{protected:owners});
  write(path.join(root,'plain-query-query_protected1/run.json'),{roles:{CRITIC:{binding:{conversationUrl:'https://chatgpt.com/'}}}});
  const active=owners.map(o=>({...o,frameId:0,documentId:'doc'+o.tabId}));
  const calls=[],runs=new Map(),fault={},children=new Set();
  function persist(r,rows){
    const folder=path.join(root,'plain-'+(r.roles?'query':'worker')+'-'+r.runId);
    write(path.join(folder,'run.json'),r);
    write(path.join(folder,'transcript.jsonl'),rows.map(x=>JSON.stringify({runId:r.runId,...x})+'\n').join(''));
    runs.set(r.runId,{r,rows,folder});
  }
  function worker(b){
    const runId='plain_'+randomUUID();
    const r={runId,provider:b.provider,status:'COMPLETED',evidenceStatus:'VERIFIED',startedAt:new Date().toISOString()};
    const rows=[];
    for(const role of roles){
      const turnId=randomUUID();
      const attachment={sha256:b.expectedDiffSha256,fileName:'review.diff',utf8Bytes:b.expectedDiffBytes};
      const x={role,turnId,sessionId:'s'+turnId,sent:'review',attachment};
      rows.push({...x,receipt:'DISPATCH_PENDING'},{...x,receipt:'RESPONSE_SAVED',received:fault.long?'a'.repeat(260000):'independent '+role,
        userMessageId:'u',conversationId:'c',diffMatch:true,receivedAttachment:{...attachment,
          sha256:fault.badWorker?'wrong':attachment.sha256,source:'CHATGPT_MESSAGE_DOWNLOAD',
          status:'BYTES_MATCHED',conversationId:'c',userMessageId:'u',turnId}},
        {...x,receipt:'ACK_CONFIRMED'});
    }
    persist(r,rows);
    return r;
  }
  function finish(r){
    const rows=[];
    for(const role of roles){
      const turnId=randomUUID(),sessionId='web_'+r.runId+'_'+role;
      const browserReceipt={status:'PERSISTED',deliveryId:turnId,manifestSha256:hash(turnId)};
      const text=expectedText(r,role),response='mock answer '+turnId;
      r.roles[role]={runId:r.runId,turnId,sessionId,browserReceipt,text,response,state:'ACK_CONFIRMED'};
      const add=(event,x={})=>rows.push({event,turnId,role,...x});
      add('TURN_CALL_STARTED',{sessionId,sent:text,documentId:'doc'});
      add('UI_SEND_ATTEMPT_CONFIRMED');
      add('PERSISTED',{browserReceipt,received:response});
      add('ACK_CONFIRMED');
    }
    rows.push({event:'RUN_COMPLETED'});
    r.status='COMPLETED';persist(r,rows);
  }
  const server=http.createServer(async(req,res)=>{
    const reply=x=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(x));};
    if(req.headers.authorization!=='Bearer '+token){res.statusCode=401;return reply({});}
    const url=new URL(req.url,'http://127.0.0.1'),route=url.pathname;
    if(route==='/api/health')return reply({webConnected:true,preservePendingDeliveries:true,release:{
      serverVersion:release.version,extensionVersion:release.version,extensionBuildId:release.buildId,runtimeReady:true,
      serverProcessId:41,extensionBootId:'boot'}});
    if(route==='/api/delivery-review')return reply({extension:{otherActiveDeliveries:fault.owner?active.slice(1):active}});
    if(req.method==='GET' && (fault.getDrop || (fault.dropQueryGet && url.searchParams.get('runId')?.startsWith('query_')))){req.socket.destroy();return;}
    if(req.method==='GET' && fault.get404){res.statusCode=404;return reply({code:'NOT_FOUND'});}
    if(req.method==='GET') return reply({run:runs.get(url.searchParams.get('runId'))?.r});
    let data='';for await(const chunk of req)data+=chunk;
    const b=JSON.parse(data);
    calls.push({route,b});
    if(fault.reject?.route===route){
      res.statusCode=fault.reject.status;return reply({code:fault.reject.code});
    }
    if(route==='/api/plain-worker-loop/prepare-review-tab')return reply({verified:true,tab:{
      tabId:fault.sameTab||b.role==='CRITIC'?10:11,documentId:b.role}});
    if(route==='/api/plain-worker-loop'){
      const run=worker(b);
      if(fault.workerFailed){run.status='FAILED';persist(run,[{role:'WORKER',turnId:'local'}]);}
      if(fault.interrupt){run.status='INTERRUPTED';persist(run,[]);}
      return reply({run});
    }
    if(route!=='/api/plain-sequential-query'){res.statusCode=404;return reply({});}
    if(fault.disconnect){req.socket.destroy();return;}
    const r={...b,runId:'query_'+randomUUID(),startedAt:new Date().toISOString(),roles:{},
      inputSha256:hash(JSON.stringify([b.question,b.evidence])),status:fault.hold?'RECOVERY_REQUIRED':'RUNNING'};
    if(fault.hold || fault.wait)persist(r,[{event:'CREATED'}]);else finish(r);
    if(fault.after) fault.owner=true;
    return reply({run:r});
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const start=(id,mode='--execute',extra=[])=>{
    const child=spawn(process.execPath,['--experimental-sqlite',cli,mode,id,dir,pins,launch,...extra],{
      windowsHide:true,cwd:tmp,env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,
        PORT:String(server.address().port),HOST:'127.0.0.1',WORKSPACE:tmp,CONTROLLER_DATA_DIR:root,DASHBOARD_TOKEN:token}});
    children.add(child);
    let out='',err='';
    child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
    const done=once(child,'close').then(([code])=>{children.delete(child);return {code,out:out.trim(),err};});
    return {child,done,output:()=>out};
  };
  const run=async(id,expected='REVIEWED',mode)=>{
    const x=await start(id,mode).done;
    assert.equal(x.code,0,x.err);assert.equal(x.out,expected);
  };
  const fail=async(id,code)=>{
    const x=await start(id).done;assert.equal(x.code,1);assert.ok(x.err.includes(code),x.err);
  };
  const snapshots=()=>{
    const db=new DatabaseSync(path.join(dir,'review.sqlite'),{readOnly:true});
    try{
      db.exec('PRAGMA busy_timeout=3000; BEGIN');
      return db.prepare('SELECT data FROM events ORDER BY seq').all().map(x=>JSON.parse(x.data).event)
        .filter(e=>e.op==='snapshot').map(e=>Buffer.from(db.prepare('SELECT data FROM objects WHERE hash=?').get(e.transcript).data));
    } finally{db.close();}
  };
  t.after(async()=>{
    for(const c of children)c.kill();
    server.closeAllConnections();server.close();
    await until(()=>!children.size);
    fs.rmSync(tmp,{recursive:true,force:true});
  });
  const decide=(id,op,extra={})=>tx({id,op,userEvidence:write(path.join(tmp,'decision'),'explicit test directive'),...extra});
  return {open,status,start,run,fail,calls,runs,fault,snapshots,finish,decide,tmp,dirs:{root,dir,pins},release:async(id,action)=>{
    const file=write(path.join(tmp,'release.json'),{userEvidence:write(path.join(tmp,'why'),'user'),...action});
    return start(id,'--release',[file]).done;
  }};
}


const node=(f,id='a')=>f.status().find(n=>n.id===id);
const posts=f=>f.calls.length;
const evidence=f=>write(path.join(f.tmp,'why'),'user');
async function released(f,id,action){
  const before=posts(f), x=await f.release(id,action);
  assert.equal(x.code,0,x.err);assert.equal(node(f,id).state,'ABANDONED');
  assert.equal(posts(f),before,'release must not POST to the Bridge');
}
async function refused(f,id,action,code){
  const before=posts(f), x=await f.release(id,action);
  assert.equal(x.code,1);assert.ok(x.err.includes(code),x.err);
  assert.equal(node(f,id).state,'CRITIC_NEXT');assert.equal(posts(f),before);
}
async function interrupted(t){
  const f=await local(t);f.open('a');f.fault.interrupt=true;await f.run('a','WORKER_HELD');
  f.fault.interrupt=false;return f;
}

test('V6 safety: one transient GET error does not unlock a running Run',async t=>{
  const f=await local(t);f.open('a');f.fault.wait=true;f.fault.dropQueryGet=true;
  await f.fail('a','RUNNER_STOPPED');f.fault.dropQueryGet=false;
  const runId=node(f).query.runId;
  await refused(f,'a',{confirmRunId:runId},'RUN_ALIVE');
  await refused(f,'a',{confirmRunId:runId,force:true,deliveryChecked:true},'RUN_ALIVE');
});
test('V6 safety: stale hold, Run resumed to RUNNING before release',async t=>{
  const f=await local(t);f.open('a');f.fault.hold=true;await f.run('a','QUERY_HELD');
  const runId=node(f).query.runId;f.runs.get(runId).r.status='RUNNING';
  await refused(f,'a',{confirmRunId:runId},'RUN_ALIVE');
});
test('V6 safety: ledger CLI alone cannot release an accepted Run',async t=>{
  const f=await interrupted(t);
  assert.throws(()=>f.decide('a','abandon',{confirmRunId:node(f).worker.runId}),/NOT_ABANDONABLE/);
});
test('V6 safety: run id must match',async t=>{
  const f=await interrupted(t);await refused(f,'a',{confirmRunId:'plain_wrong'},'CONFIRM_MISMATCH');
});
for(const fault of ['get404','getDrop']){
  test('V6 progress: unqueryable Run ('+fault+') needs explicit force',async t=>{
    const f=await interrupted(t),runId=node(f).worker.runId;f.fault[fault]=true;
    await refused(f,'a',{confirmRunId:runId},'FORCE_REQUIRED');
    await refused(f,'a',{confirmRunId:runId,force:true},'FORCE_REQUIRED');
    await released(f,'a',{confirmRunId:runId,force:true,deliveryChecked:true});
  });
}
test('V6 progress: preflight fails after tabs, release needs no Bridge query',async t=>{
  const f=await local(t);f.open('a');
  // Reach PREPARED through the public runner with a preflight that fails on the third call.
  let n=0,calls=0;
  const bridge={preflight:async()=>{if(++calls>2)throw Error('OWNERSHIP_MISMATCH');},
    api:async()=>({verified:true,tab:{tabId:++n,documentId:'d'+n}})};
  await assert.rejects(runBranch({...f.dirs,id:'a',bridge,workspace:f.tmp}),/OWNERSHIP_MISMATCH/);
  f.fault.getDrop=true;await released(f,'a',{});
});
test('V6 progress: uncertain send needs step and delivery check',async t=>{
  const f=await local(t);f.open('a');f.fault.disconnect=true;await f.fail('a','RUNNER_STOPPED');
  await refused(f,'a',{confirmStep:'query'},'FORCE_REQUIRED');
  await refused(f,'a',{confirmStep:'worker',deliveryChecked:true},'CONFIRM_MISMATCH');
  await released(f,'a',{confirmStep:'query',deliveryChecked:true});
  assert.equal(node(f).pending,'query','the uncertain intent stays on record');
});
test('V6 siblings: two abandoned children reopen independently',async t=>{
  const f=await local(t);f.open('p');await f.run('p');
  f.fault.reject={route:'/api/plain-sequential-query',status:409,code:'PLAIN_QUERY_BUSY'};
  for(const id of ['c1','c2']){f.open(id,'p');await f.fail(id,'HTTP_409');}
  for(const id of ['c1','c2'])f.decide(id,'abandon');
  for(const id of ['c1','c2'])f.decide(id,'reopen',{confirmRequestId:node(f,id).requestId,tabsChecked:true});
  assert.equal(node(f,'p').state,'REVIEWED');
});
test('V6 reattempt: failed Run, new requestId, same depth, history kept',async t=>{
  const f=await local(t);f.open('a');f.fault.workerFailed=true;await f.run('a','FAILED');
  f.fault.workerFailed=false;f.decide('a','abandon');
  const before=node(f);
  assert.throws(()=>f.decide('a','reattempt',{confirmRequestId:'wrong'}),/NOT_REATTEMPTABLE/);
  f.decide('a','reattempt',{confirmRequestId:before.requestId});
  const after=node(f);
  for(const k of ['id','depth','issue','input','key','problem'])assert.equal(after[k],before[k]);
  assert.notEqual(after.requestId,before.requestId);
  assert.equal(after.attempts.length,1);assert.equal(after.attempts[0].worker.runId,before.worker.runId);
  assert.ok(Date.parse(after.at)>Date.parse(before.at),'old Runs fall outside the new window');
  await f.run('a');assert.equal(node(f).state,'REVIEWED');assert.equal(f.status().length,1);
});
test('V6 reattempt: never for an uncertain send',async t=>{
  const f=await local(t);f.open('a');f.fault.disconnect=true;await f.fail('a','RUNNER_STOPPED');
  await released(f,'a',{confirmStep:'query',deliveryChecked:true});
  assert.throws(()=>f.decide('a','reattempt',{confirmRequestId:node(f).requestId}),/NOT_REATTEMPTABLE/);
});
test('V6 daemon: survives release of the node it was holding',async t=>{
  const f=await local(t);f.open('a',undefined,'a',true);f.fault.hold=true;
  const d=f.start('H03-F04','--serve');await until(()=>d.output().includes('HELD_BACKUP_ONLY'));
  await released(f,'a',{confirmRunId:node(f).query.runId});
  await sleep(2500);assert.equal(d.child.exitCode,null,d.output());
});
