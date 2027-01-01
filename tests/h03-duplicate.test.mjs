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
      if(fault.workerFailed){run.status='FAILED';persist(run,[{role:'WORKER',turnId:'local'},...(fault.prior??[])]);}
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
const unsent={role:'JUDGE',receipt:'TURN_FAILED',diagnostics:{
  dispatchStatus:'NOT_DISPATCHED',sendAttempted:false,browserDispatchStarted:false}};
async function failedReview(t,prior){
  const f=await local(t);f.open('a');Object.assign(f.fault,{workerFailed:true,prior});
  await f.run('a','FAILED');f.fault.workerFailed=false;f.decide('a','abandon');
  const n=node(f),runId=n.worker.runId;
  return {f,runId,file:path.join(f.runs.get(runId).folder,'transcript.jsonl'),
    retry:()=>f.decide('a','reattempt',{confirmRequestId:n.requestId})};
}
test('late dispatch on first of two failed workers blocks authorization and every subsequent POST',async t=>{
  const {f,runId,file,retry}=await failedReview(t,[]);
  retry();f.fault.workerFailed=true;await f.run('a','FAILED');f.decide('a','abandon');
  const n=node(f),count=posts(f);
  const dispatch=()=>fs.appendFileSync(file,JSON.stringify({runId,role:'CRITIC',receipt:'DISPATCH_PENDING'})+'\n');
  const original=fs.readFileSync(file);
  dispatch();
  assert.throws(()=>f.decide('a','reattempt',{confirmRequestId:n.requestId}),/PRIOR_CRITIC_DISPATCH_POSSIBLE/);
  assert.equal(node(f).state,'ABANDONED');
  // Restore the mock to simulate a late receipt arriving only after authorization.
  fs.writeFileSync(file,original);
  f.decide('a','reattempt',{confirmRequestId:n.requestId});
  f.runs.get(runId).r.status='RUNNING';
  await f.fail('a','PREVIOUS_RUN_NOT_FAILED');
  f.runs.get(runId).r.status='FAILED';dispatch();
  await f.fail('a','PRIOR_CRITIC_DISPATCH_POSSIBLE');
  assert.equal(posts(f),count);assert.equal(node(f).pending,null);
});
test('two rejected queries retry in sequence without abandoning either worker',async t=>{
  const f=await local(t);
  f.fault.reject={route:'/api/plain-sequential-query',status:409,code:'PLAIN_QUERY_BUSY'};
  for(const id of ['a','b']){
    f.open(id,undefined,id,false,id==='a'?'H03-F04':'H03-F05');await f.fail(id,'HTTP_409');
  }
  delete f.fault.reject;
  f.decide('a','retry');
  assert.throws(()=>f.decide('b','retry'),/OTHER_BRANCH_ACTIVE/);
  assert.equal(node(f,'b').state,'REJECTED');
  await f.run('a');f.decide('b','retry');await f.run('b');
  assert.equal(f.calls.filter(x=>x.route==='/api/plain-worker-loop').length,2);
});
test('Critic saved and ACKed before Judge failure prevents a fresh worker',async t=>{
  const {f,retry}=await failedReview(t,[...['DISPATCH_PENDING','RESPONSE_SAVED','ACK_CONFIRMED']
    .map(receipt=>({role:'CRITIC',receipt,turnId:'c'})),unsent]);
  const count=posts(f);
  assert.throws(retry,/PRIOR_CRITIC_DISPATCH_POSSIBLE/);
  assert.equal(node(f).state,'ABANDONED');assert.equal(posts(f),count);
});
test('Judge dispatch after reattempt authorization blocks even tab preparation',async t=>{
  const {f,file,runId,retry}=await failedReview(t,[unsent]);
  retry();const count=posts(f);
  fs.appendFileSync(file,JSON.stringify({runId,role:'JUDGE',receipt:'REBOUND_DISPATCH_PENDING'})+'\n');
  await f.fail('a','PRIOR_JUDGE_DISPATCH_POSSIBLE');
  assert.equal(posts(f),count);assert.equal(node(f).pending,null);
});
test('ambiguous failure, missing, truncated or altered transcript cannot authorize a retry',async t=>{
  const {file,runId,retry}=await failedReview(t,[{role:'JUDGE',receipt:'TURN_FAILED'}]);
  assert.throws(retry,/PRIOR_JUDGE_DISPATCH_POSSIBLE/);
  for(const data of ['', '{"runId":', JSON.stringify({runId,role:'WORKER'})+'\n']){
    write(file,data);assert.throws(retry,/REVIEW_HISTORY_UNCONFIRMED/);
  }
  fs.unlinkSync(file);assert.throws(retry,/REVIEW_HISTORY_UNCONFIRMED/);
});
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

for(const status of ['RUNNING','COMPLETED','RECOVERY_REQUIRED','INTERRUPTED']){
  test('release cannot authorize reattempt '+status,async t=>{
    const f=status==='INTERRUPTED'?await interrupted(t):await local(t);
    if(status!=='INTERRUPTED'){
      f.open('a');
      if(status==='RECOVERY_REQUIRED'){f.fault.hold=true;await f.run('a','QUERY_HELD');}
      else {f.fault.wait=status==='RUNNING';f.fault.dropQueryGet=true;await f.fail('a','RUNNER_STOPPED');}
    }
    const n=node(f),runId=(n.query||n.worker).runId;
    assert.equal(f.runs.get(runId).r.status,status);
    const force=status==='RUNNING';
    f.fault.dropQueryGet=force;
    await released(f,'a',{confirmRunId:runId,force,deliveryChecked:force});
    const count=posts(f);
    assert.throws(()=>f.decide('a','reattempt',{confirmRequestId:n.requestId}),/NOT_REATTEMPTABLE/);
    assert.equal(node(f).state,'ABANDONED');assert.equal(posts(f),count);
  });
}
for(const status of ['RUNNING','COMPLETED','RECOVERY_REQUIRED']){
  test('fresh GET blocks every POST after FAILED changes to '+status,async t=>{
    const f=await local(t);f.open('a');f.fault.workerFailed=true;await f.run('a','FAILED');
    f.fault.workerFailed=false;f.decide('a','abandon');
    const n=node(f);f.decide('a','reattempt',{confirmRequestId:n.requestId});
    const count=posts(f);f.runs.get(n.worker.runId).r.status=status;
    await f.fail('a','PREVIOUS_RUN_NOT_FAILED');
    assert.equal(posts(f),count);assert.equal(node(f).pending,null);
  });
}
