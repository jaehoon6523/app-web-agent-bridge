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
      if(fault.workerFailed){run.status='FAILED';persist(run,[]);}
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


const rel=async(f,id,action)=>{const x=await f.release(id,action);assert.equal(x.code,0,x.err);};
test('HTTP CLI: automatic root then single new issue C/J, no rerun and repeat stops',async t=>{
  const f=await local(t);
  f.open('parent');await f.run('parent');
  assert.equal(f.status()[0].turns.length,4);
  assert.equal(f.calls.length,4);
  const child=f.open('child','parent');
  await f.run('child');
  assert.equal(f.calls.length,5);
  const {route,b}=f.calls.at(-1);
  assert.equal(route,'/api/plain-sequential-query');
  assert.equal(b.requestId,child.requestId);
  assert.equal(hash(b.evidence),child.input);
  assert.deepEqual(f.status()[1].turns.map(x=>x.role),roles);
  await f.run('child');
  f.open('repeat','child','parent');await f.run('repeat','ASK_USER');
  assert.equal(f.calls.length,5);
});
test('HTTP CLI: before ACK, changed and partial transcript bytes survive writer restart',async t=>{
  const f=await local(t);f.open('root');f.fault.wait=true;
  const p=f.start('root');
  await until(()=>f.status()[0].query);
  const {folder,r}=f.runs.get(f.status()[0].query.runId);
  const file=path.join(folder,'transcript.jsonl');
  fs.appendFileSync(file,'{"partial":"한글');
  const raw=fs.readFileSync(file);
  await until(()=>f.snapshots().some(x=>x.equals(raw)));
  p.child.kill();await p.done;
  fs.appendFileSync(file,'"}\n');
  const next=fs.readFileSync(file);
  const restarted=f.start('root','--observe');
  await until(()=>f.snapshots().some(x=>x.equals(next)));
  f.finish(r);
  const result=await restarted.done;
  assert.equal(result.code,0,result.err);
  assert.equal(result.out,'REVIEWED');
  assert.ok(f.snapshots().some(x=>x.equals(raw)));
  assert.equal(f.calls.length,4);
});
test('HTTP CLI: passive backup continues while held, manual completion observed without POST',async t=>{
  const f=await local(t);f.open('n');f.fault.hold=true;
  await f.run('n','QUERY_HELD');
  const {folder,r}=f.runs.get(f.status()[0].query.runId);
  const watcher=f.start('n','--backup');
  const file=path.join(folder,'transcript.jsonl');
  fs.appendFileSync(file,'{"phase":"held"}\n');
  const update=fs.readFileSync(file);
  await until(()=>f.snapshots().some(x=>x.equals(update)));
  f.finish(r);await f.run('n','REVIEWED','--observe');
  const done=await watcher.done;
  assert.equal(done.code,0,done.err);
  assert.equal(f.calls.length,4);
});
test('HTTP CLI: protected ownership mismatch blocks all POSTs',async t=>{
  const f=await local(t);f.open('n');f.fault.owner=true;
  await f.fail('n','OWNERSHIP_MISMATCH');assert.equal(f.calls.length,0);
});
test('HTTP CLI: invalid independent attachment blocks query',async t=>{
  const f=await local(t);f.open('n');f.fault.badWorker=true;
  await f.fail('n','ATTACHMENT');assert.equal(f.calls.length,3);
});
test('HTTP CLI: lost POST reply leaves durable intent and no repeated POST',async t=>{
  const f=await local(t);f.open('n');f.fault.disconnect=true;
  await f.fail('n','RUNNER_STOPPED');await f.fail('n','UNCERTAIN_INTENT');assert.equal(f.calls.length,4);
});
test('HTTP CLI: live queue only consumes opted-in nodes, holds with backup, deduplicates on restart',async t=>{
  const f=await local(t);
  f.fault.hold=true;
  const daemon=f.start('H03-F04','--serve');
  f.open('parent',undefined,'parent',true);
  await until(()=>daemon.output().includes('HELD_BACKUP_ONLY'));
  const {r,folder}=f.runs.get(f.status()[0].query.runId);
  const file=path.join(folder,'transcript.jsonl');
  fs.appendFileSync(file,'{"phase":"paused"}\n');
  const raw=fs.readFileSync(file);
  await until(()=>f.snapshots().some(x=>x.equals(raw)));
  assert.equal(f.calls.length,4);
  f.fault.hold=false;
  f.finish(r);
  await until(()=>f.status()[0].state==='REVIEWED');
  f.open('manual','parent');
  f.open('child','parent','child',true);
  await until(()=>f.status()[2].state==='REVIEWED');
  f.open('loop','child','parent',true);
  await until(()=>daemon.output().includes('ASK_USER'));
  assert.equal(f.calls.length,5);
  daemon.child.kill();await daemon.done;
  const restarted=f.start('H03-F04','--serve');
  await until(()=>restarted.output().includes('ASK_USER'));
  assert.equal(f.status()[1].state,'CRITIC_NEXT');
  assert.equal(f.calls.length,5);
});

test('503 on tab preparation: quarantine without retry, other flow proceeds',async t=>{
  const f=await local(t);f.open('a');
  f.fault.reject={route:'/api/plain-worker-loop/prepare-review-tab',status:503,code:'UNKNOWN'};
  await f.fail('a','HTTP_503');
  await f.run('a','TAB_HELD','--observe');
  assert.throws(()=>f.decide('a','retry'),/NOT_RETRYABLE/);
  assert.equal(f.calls.length,1);
  f.fault.reject=null;f.open('b',undefined,'b',false,'H03-F05');await f.run('b');
  assert.equal(f.decide('a','abandon').nodes[0].state,'ABANDONED');
});
for(const [route,status,code,count] of [
  ['/api/plain-worker-loop',409,'PLAIN_WORKER_BUSY',3],
  ['/api/plain-sequential-query',409,'PLAIN_QUERY_BUSY',4],
  ['/api/plain-sequential-query',503,'PLAIN_QUERY_PREFLIGHT_FAILED',4]
]) test('explicit rejection '+code+' requires user retry, reuses accepted steps',async t=>{
  const f=await local(t);f.open('a');f.fault.reject={route,status,code};
  await f.fail('a','HTTP_'+status);
  await f.run('a','REJECTED');
  assert.equal(f.calls.length,count);
  assert.equal(f.status()[0].failure.code,code);
  f.fault.reject=null;f.decide('a','retry');await f.run('a');
  assert.equal(f.calls.length,5);
});
test('unknown query 503 remains uncertain until step-specific abandonment',async t=>{
  const f=await local(t);f.open('a');
  f.fault.reject={route:'/api/plain-sequential-query',status:503,code:'OTHER'};
  await f.fail('a','HTTP_503');await f.fail('a','UNCERTAIN_INTENT');
  assert.throws(()=>f.decide('a','retry'),/NOT_RETRYABLE/);
  assert.throws(()=>f.decide('a','abandon',{confirmStep:'worker'}),/NOT_ABANDONABLE/);
  await rel(f,'a',{confirmStep:'query',deliveryChecked:true});
  await f.run('a','ABANDONED');assert.equal(f.calls.length,4);
});
test('FAILED worker persisted; no resubmit, independent flow still runs',async t=>{
  const f=await local(t);f.open('a');f.fault.workerFailed=true;
  await f.run('a','FAILED');await f.run('a','FAILED');
  assert.equal(f.calls.length,3);
  assert.equal(f.status()[0].failure.step,'worker');
  f.fault.workerFailed=false;f.open('b',undefined,'b',false,'H03-F05');await f.run('b');
  assert.equal(f.decide('a','abandon').nodes[0].state,'ABANDONED');
});
test('STOP sibling never scheduled on two serve launches; no forged root',async t=>{
  const f=await local(t);f.open('a');await f.run('a');
  f.open('sibling','a','sibling',true);f.open('dup','a','a',true);
  f.decide('dup','decision',{action:'STOP'});
  assert.equal(f.open('crossFlow',undefined,'a',false,'H03-F05').reason,'REPEAT');
  for(let i=0;i<2;i++){
    const d=f.start('H03-F04','--serve');
    await sleep(2000);
    assert.equal(d.child.exitCode,null);
    assert.equal(f.calls.length,4);
    d.child.kill();await d.done;
  }
});
test('postflight mismatch preserves verified evidence and holds for recheck',async t=>{
  const f=await local(t);f.open('a');f.fault.after=true;
  await f.run('a','POSTCHECK_REQUIRED');
  assert.equal(f.status()[0].turns.length,4);
  f.fault.owner=false;
  await f.run('a','REVIEWED','--observe');
  assert.equal(f.calls.length,4);
});
for(const [key,code] of [['interrupt','INTERRUPTED'],['hold','RECOVERY_REQUIRED'],['badWorker','WORKER_EVIDENCE_INVALID'],['long','INPUT_TOO_LONG']]){
  test('confirmed abandonment after '+code+' releases only this branch',async t=>{
    const f=await local(t);f.open('a');f.fault[key]=true;
    if(key==='interrupt'||key==='hold')await f.run('a',key==='hold'?'QUERY_HELD':'WORKER_HELD');
    else await f.fail('a',key==='long'?code:'ATTACHMENT');
    const n=f.status()[0];
    assert.equal(n.hold.code,code);
    assert.throws(()=>f.decide('a','abandon'),/NOT_ABANDONABLE/);
    assert.throws(()=>f.decide('a','abandon',{confirmRunId:'wrong'}),/NOT_ABANDONABLE/);
    if(n.query) assert.throws(()=>f.decide('a','abandon',{confirmRunId:n.worker.runId}),/NOT_ABANDONABLE/);
    await rel(f,'a',{confirmRunId:(n.query??n.worker).runId});
    assert.throws(()=>f.decide('a','reopen',{confirmRequestId:n.requestId,tabsChecked:true}),/NOT_REOPENABLE/);
    assert.equal(f.status()[0].state,'ABANDONED');
    f.fault[key]=false;f.open('b',undefined,'b',false,'H03-F05');await f.run('b');
  });
}
test('same tab: no undefined equality; explicit reopen preserves depth, request and input',async t=>{
  const f=await local(t),before=f.open('a');f.fault.sameTab=true;
  await f.fail('a','SAME_TAB');
  assert.throws(()=>f.decide('a','abandon'),/NOT_ABANDONABLE/);
  assert.throws(()=>f.decide('a','abandon',{confirmStep:'wrong'}),/NOT_ABANDONABLE/);
  await rel(f,'a',{});
  assert.throws(()=>f.decide('a','reopen',{confirmRequestId:before.requestId}),/NOT_REOPENABLE/);
  const after=f.decide('a','reopen',{confirmRequestId:before.requestId,tabsChecked:true}).nodes[0];
  for(const k of ['depth','id','parent','input','requestId','issue'])assert.equal(after[k],before[k]);
  assert.equal(after.auto,false);assert.equal(after.tabCRITIC,undefined);
  f.fault.sameTab=false;await f.run('a');
});
test('500 during tab prepare can reopen without a new root after evidence',async t=>{
  const f=await local(t),n=f.open('a');
  f.fault.reject={route:'/api/plain-worker-loop/prepare-review-tab',status:500,code:'UNEXPECTED'};
  await f.fail('a','HTTP_500');f.decide('a','abandon');
  assert.throws(()=>f.decide('a','reopen',{confirmRequestId:'wrong',tabsChecked:true}),/NOT_REOPENABLE/);
  f.decide('a','reopen',{confirmRequestId:n.requestId,tabsChecked:true});
  f.fault.reject=null;await f.run('a');assert.equal(f.status().length,1);
});
test('serve reports stable blockedBy once and wakes on confirmed abandonment',async t=>{
  const f=await local(t);f.open('a');f.fault.interrupt=true;await f.run('a','WORKER_HELD');
  const id=f.status()[0].worker.runId;
  f.open('b',undefined,'b',true,'H03-F05');f.fault.interrupt=false;
  const d=f.start('H03-F05','--serve');await until(()=>d.output().includes('blockedBy'));
  await sleep(2100);assert.equal(d.output().match(/blockedBy/g).length,1);
  assert.equal(JSON.parse(d.output()).reason,'INTERRUPTED');
  await rel(f,'a',{confirmRunId:id});
  await until(()=>f.status()[1].state==='REVIEWED');
});
test('RUNNING query cannot be abandoned just by knowing the Run ID',async t=>{
  const f=await local(t);f.open('a');f.fault.wait=true;
  const d=f.start('a');await until(()=>f.status()[0].query);
  const runId=f.status()[0].query.runId;
  assert.throws(()=>f.decide('a','abandon',{confirmRunId:runId}),/NOT_ABANDONABLE/);
  f.finish(f.runs.get(runId).r);assert.equal((await d.done).code,0);
});
