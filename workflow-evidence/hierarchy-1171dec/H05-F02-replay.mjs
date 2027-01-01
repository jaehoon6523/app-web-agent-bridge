import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setupAudit } from './H04-F02-source/tests/helpers/audit-fixtures.js';

const dir=path.dirname(fileURLToPath(import.meta.url));
const fixed=path.join(dir,'H04-F02-source');
const out=path.join(dir,'H05-F02-snapshot');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const sha=x=>createHash('sha256').update(x).digest('hex');
const files=['docs/WORKER_PROVIDERS.md','src/runtime/workers/generic-jsonl-worker.js',
  'src/runtime/workers/registry.js','src/runtime/workers/contract.js',
  'src/orchestration/code-change-service.js','src/runtime/code-change-worker.js'];
fs.mkdirSync(out,{recursive:true});
const manifest={base,files:{},variants:{}};
for(const f of files){
  const bytes=fs.readFileSync(path.join(fixed,f));
  const git=execFileSync('git',['show',`${base}:${f}`]);
  const lf=b=>b.toString().replaceAll('\r\n','\n');
  assert.equal(sha(lf(bytes)),sha(lf(git)),f);
  manifest.files[f]={snapshot:sha(bytes),git:sha(git),normalized:sha(lf(bytes))};
}
function once(s,a,b){assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b);}
const genericPath=path.join(fixed,files[1]), registryPath=path.join(fixed,files[2]);
const originalGeneric=fs.readFileSync(genericPath,'utf8').replaceAll('\r\n','\n');
const originalRegistry=fs.readFileSync(registryPath,'utf8').replaceAll('\r\n','\n');
const early=once(originalGeneric,'      sessionId = message.sessionId || sessionId;',
  '      if (message.sessionId && message.sessionId !== sessionId) {\n        waiter.reject(new Error("Completion session differs from submitted session."));\n        return;\n      }\n      sessionId = message.sessionId || sessionId;');
const late=once(originalRegistry,'        const capture = workspace.capture({ allowUnchanged: true });',
  '        if (result.sessionId !== started.sessionId || result.turnId !== handle.turnId) throw new Error("Completion session differs from submitted session.");\n        const capture = workspace.capture({ allowUnchanged: true });');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
function rebase(s,filename){return s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>`from "${new URL(p,pathToFileURL(filename)).href}"`);}
const workers={};
for(const [name,g,r] of [['original',originalGeneric,originalRegistry],['early',early,originalRegistry],['late',originalGeneric,late]]){
  fs.writeFileSync(path.join(out,`${name}-generic.js.txt`),g);
  fs.writeFileSync(path.join(out,`${name}-registry.js.txt`),r);
  const gu=esm(rebase(g,genericPath));
  let rs=rebase(r,registryPath);
  rs=once(rs,new URL('./generic-jsonl-worker.js',pathToFileURL(registryPath)).href,gu);
  workers[name]={generic:(await import(gu)).createGenericJsonlWorker,
    registry:(await import(esm(rs))).createRegisteredCodeWorker};
  manifest.variants[name]={generic:sha(g),registry:sha(r),loadedRegistry:sha(rs)};
}
const shim=`const fs=require('node:fs');const lines=require('node:readline').createInterface({input:process.stdin});
const mode=process.argv[1];let count=0;
lines.on('line',line=>{const x=JSON.parse(line);if(x.type!=='turn')return;count++;
fs.writeFileSync(require('node:path').join(x.workspaceRoot,'file.txt'),'revision 1\\n');
const report={summary:'implemented',requirementClaims:[{requirementId:'R1',claim:'changed'}],findingResponses:[],unverified:[]};
const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:JSON.stringify(report)};
if(mode==='mismatch'&&count===1)m.sessionId='S2';
if(mode==='missing-session')delete m.sessionId;if(mode==='missing-status')delete m.status;
if(mode==='wrong-turn')m.turnId+='-wrong';if(mode==='failed')m.status='failed';
console.log(JSON.stringify(m));if(mode==='duplicate')console.log(JSON.stringify(m));});`;
const results=[];
for(const variant of ['original','early','late']) for(const mode of ['normal','mismatch','missing-session','missing-status','wrong-turn','failed','duplicate']){
  const cleanups=[];const t={after:fn=>cleanups.push(fn)};
  const f=setupAudit(t,{reviewVerdicts:['SATISFIED']});
  f.service.workerConfig={provider:'qwen',model:null,executablePath:process.execPath,args:['-e',shim,mode]};
  const probe={variant,mode,captureCalls:0,persistCaptureCalls:0,persistThreadCalls:0,threadWrites:0};
  const db=f.service.store.database;
  const total=()=>Number(db.prepare('SELECT total_changes() AS n').get().n);
  f.service.createWorker=async args=>{
    const cap=args.workspace.capture.bind(args.workspace);
    args.workspace.capture=(...v)=>{probe.captureCalls++;return cap(...v);};
    const worker=await workers[variant].registry({...args,
      persistThreadId:async v=>{probe.persistThreadCalls++;probe.submittedSession=v;
        const n=total();await args.persistThreadId(v);probe.threadWrites+=total()-n;},
      persistCapture:async v=>{probe.persistCaptureCalls++;probe.captureThread=v.threadId;await args.persistCapture(v);}});
    return {...worker,close:async()=>{probe.internalBeforeClose=await worker.inspect();await worker.close();}};
  };
  try {
    const run=await f.run();
    const row=db.prepare('SELECT record_json FROM code_change_runs WHERE run_id=?').get(run.runId);
    const stored=JSON.parse(row.record_json);
    Object.assign(probe,{stage:stored.stage,workerThread:stored.workerThread,worker:stored.worker??null,
      workerTurns:(stored.workerTurns??[]).map(x=>({turnId:x.turnId,sessionId:x.sessionId,status:x.status,metadata:x.metadata})),
      capture:Boolean(stored.capture),candidate:Boolean(stored.candidate?.candidateId),error:stored.error??null,
      terminationReason:stored.terminationReason??null});
    assert.equal(stored.workerThread,run.workerThread);
    if(mode==='normal'||mode==='duplicate'||mode==='missing-session'||mode==='missing-status'){
      assert.ok(probe.capture&&probe.candidate,`${variant}/${mode}`);
    }
    if(mode==='mismatch'){
      assert.equal(probe.workerThread,probe.submittedSession);
      assert.equal(probe.captureCalls,variant==='original'?1:0);
      assert.equal(probe.candidate,variant==='original');
      assert.equal(probe.internalBeforeClose.sessionId,variant==='early'?probe.submittedSession:'S2');
    }
    if(mode==='wrong-turn'||mode==='failed')assert.equal(probe.captureCalls,0);
    results.push(probe);
  } finally {for(const cleanup of cleanups.reverse())await cleanup();}
}
// Reuse a single adapter for two turns to observe session propagation directly.
for(const variant of ['original','early','late']){
  const worker=await workers[variant].generic({provider:'qwen',workspaceRoot:out,executablePath:process.execPath,args:['-e',shim,'mismatch']});
  try {
    const first=await worker.start();const h=await worker.submitTurn({text:'first'});
    let error=null;try{await h.completion;}catch(e){error=e.message;}
    const after=await worker.inspect();
    const next=await worker.submitTurn({text:'second'});const completed=await next.completion;
    assert.equal(after.sessionId,variant==='early'?first.sessionId:'S2');
    results.push({variant,mode:'same-instance-next-turn',firstSession:first.sessionId,firstError:error,
      afterSession:after.sessionId,nextSession:completed.sessionId});
  } finally {await worker.close();}
}
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
fs.writeFileSync(path.join(out,'observations.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify(results.map(({variant,mode,stage,captureCalls,candidate,firstError})=>({variant,mode,stage,captureCalls,candidate,firstError})),null,2));
