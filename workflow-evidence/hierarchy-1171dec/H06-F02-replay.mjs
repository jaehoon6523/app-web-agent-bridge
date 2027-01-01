import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setupAudit} from './H06-F02-source/tests/helpers/audit-fixtures.js';

const dir=path.dirname(fileURLToPath(import.meta.url));
const source=path.join(dir,'H06-F02-source');
const out=path.join(dir,'H06-F02-snapshot');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const sha=b=>createHash('sha256').update(b).digest('hex');
const files=['docs/WORKER_PROVIDERS.md','src/runtime/workers/generic-jsonl-worker.js',
 'src/runtime/workers/registry.js','src/runtime/workers/contract.js',
 'src/orchestration/code-change-service.js','src/runtime/code-change-worker.js'];
const head=execFileSync('git',['rev-parse',base],{encoding:'utf8'}).trim();
assert.equal(head,base);
fs.mkdirSync(out,{recursive:true});
function lf(b){return b.toString('utf8').replaceAll('\r\n','\n');}
function once(s,a,b){assert.equal(s.split(a).length,2,'expected one transformation anchor: '+a);return s.replace(a,()=>b);}
const manifest={base,archive:{path:'H06-F02-source.zip',sha256:sha(fs.readFileSync(path.join(dir,'H06-F02-source.zip')))},
 files:{},variants:{},cases:[],parallel:[]};
if(process.argv.includes('--parallel-only'))manifest.cases=JSON.parse(fs.readFileSync(path.join(out,'observations.json'),'utf8')).cases;
for(const f of files){
 const actual=fs.readFileSync(path.join(source,f)), fixed=execFileSync('git',['show',base+':'+f]);
 assert.equal(sha(lf(actual)),sha(lf(fixed)),f);
 manifest.files[f]={archiveSha256:sha(actual),gitSha256:sha(fixed),normalizedEqual:true};
}
const genericPath=path.join(source,files[1]),registryPath=path.join(source,files[2]);
const originalGeneric=lf(fs.readFileSync(genericPath)),originalRegistry=lf(fs.readFileSync(registryPath));
const early=once(originalGeneric,'      sessionId = message.sessionId || sessionId;',
 '      if (message.sessionId && message.sessionId !== sessionId) {\n        waiter.reject(new Error("Completion session differs from submitted session."));\n        return;\n      }\n      sessionId = message.sessionId || sessionId;');
const late=once(originalRegistry,'        const capture = workspace.capture({ allowUnchanged: true });',
 '        if (result.sessionId !== started.sessionId || result.turnId !== handle.turnId) throw new Error("Completion session differs from submitted session.");\n        const capture = workspace.capture({ allowUnchanged: true });');
let pinned=originalGeneric;
pinned=once(pinned,'      const turnId = `turn_${randomUUID()}`;',
 '      const turnId = `turn_${randomUUID()}`;\n      const submittedSessionId = sessionId;');
pinned=once(pinned,'        pending.set(turnId, { resolve, reject });',
 '        pending.set(turnId, { resolve, reject, submittedSessionId });');
pinned=once(pinned,'      pending.delete(turnId);\n      sessionId = message.sessionId || sessionId;\n      try {\n        waiter.resolve(normalizeWorkerCompletion({\n          ...message,\n          provider,\n          model: message.model || model,\n          status: message.status || "completed",\n        }, { provider, model, sessionId }));\n      } catch (error) {\n        waiter.reject(error);\n      }',
 '      try {\n        const submitted = waiter.submittedSessionId;\n        const explicit = [message.sessionId, message.threadId].filter((v) => typeof v === "string" && v.length);\n        if (explicit.some((value) => value !== submitted)) throw new Error("Completion identity differs from submitted session.");\n        const normalized = normalizeWorkerCompletion({\n          ...message, provider, model: message.model || model, status: message.status || "completed",\n        }, { provider, model, sessionId: submitted });\n        if (normalized.sessionId !== submitted || normalized.threadId !== submitted) throw new Error("Normalized completion identity differs from submitted session.");\n        pending.delete(turnId);\n        sessionId = normalized.sessionId;\n        waiter.resolve(normalized);\n      } catch (error) {\n        pending.delete(turnId);\n        waiter.reject(error);\n      }');
const instrument=s=>once(s,'malformedProtocolLines };','malformedProtocolLines, pendingCount: pending.size };');
const variants={original:{generic:instrument(originalGeneric),registry:originalRegistry},
 early:{generic:instrument(early),registry:originalRegistry},
 late:{generic:instrument(originalGeneric),registry:late},
 pinned:{generic:instrument(pinned),registry:originalRegistry}};
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
function rebase(s,filename){return s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>`from "${new URL(p,pathToFileURL(filename)).href}"`);}
const workers={};
for(const [name,v] of Object.entries(variants)){
 const gp=path.join(out,name+'-generic.js.txt'),rp=path.join(out,name+'-registry.js.txt');
 fs.writeFileSync(gp,v.generic);fs.writeFileSync(rp,v.registry);
 for(const [label,file,baseFile] of [['generic',gp,path.join(out,'original-generic.js.txt')],['registry',rp,path.join(out,'original-registry.js.txt')]]){
   const diff=spawnSync('git',['-C',out,'diff','--no-index','--no-prefix','--',path.basename(baseFile),path.basename(file)],{encoding:'utf8'});
   fs.writeFileSync(path.join(out,name+'-'+label+'.diff'),diff.stdout||'');
 }
 const gu=esm(rebase(v.generic,genericPath));
 let rs=rebase(v.registry,registryPath);
 rs=once(rs,new URL('./generic-jsonl-worker.js',pathToFileURL(registryPath)).href,gu);
 workers[name]={generic:(await import(gu)).createGenericJsonlWorker,registry:(await import(esm(rs))).createRegisteredCodeWorker};
 manifest.variants[name]={genericSha256:sha(v.generic),registrySha256:sha(v.registry),loadedRegistrySha256:sha(rs),
   genericDiffSha256:sha(fs.readFileSync(path.join(out,name+'-generic.diff'))),registryDiffSha256:sha(fs.readFileSync(path.join(out,name+'-registry.diff')))};
}
const shim=`const readline=require('node:readline');const rl=readline.createInterface({input:process.stdin});const mode=process.argv[1];
const report=JSON.stringify({summary:'implemented',requirementClaims:[{requirementId:'R1',claim:'changed'}],findingResponses:[],unverified:[]});
rl.on('line',line=>{const x=JSON.parse(line);if(x.type!=='turn')return;const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:report};
if(mode==='session-s2'||mode==='failed-session-s2'||mode==='bad-json-session-s2')m.sessionId='S2';
if(mode==='thread-only-s2'){delete m.sessionId;m.threadId='S2';}
if(mode==='collision-session-s1-thread-s2')m.threadId='S2';
if(mode==='collision-session-s2-thread-s1'){m.sessionId='S2';m.threadId=x.sessionId;}
if(mode==='missing-identities'){delete m.sessionId;}
if(mode==='missing-status')delete m.status;
if(mode==='failed-session-s2')m.status='failed';
if(mode==='bad-json-session-s1'||mode==='bad-json-session-s2')m.text='not-json';
if(mode==='wrong-turn')m.turnId+='-wrong';
console.log(JSON.stringify(m));if(mode==='duplicate')console.log(JSON.stringify(m));});`;
function esmModule(s){return 'data:text/javascript;base64,'+Buffer.from(s).toString('base64');}
const cases=['normal','session-s2','thread-only-s2','collision-session-s1-thread-s2','collision-session-s2-thread-s1',
 'missing-identities','missing-status','failed-session-s2','bad-json-session-s1','bad-json-session-s2','wrong-turn','duplicate'];
if(!process.argv.includes('--parallel-only'))for(const variant of Object.keys(variants))for(const mode of cases){
 const cleanups=[],t={after:fn=>cleanups.push(fn)},fixture=setupAudit(t,{reviewVerdicts:['SATISFIED']});
 fixture.service.workerConfig={provider:'qwen',model:null,executablePath:process.execPath,args:['-e',shim,mode]};
 const probe={variant,mode,captureCalls:0,persistCaptureCalls:0,persistThreadCalls:0,threadWrites:0};
 const db=fixture.service.store.database,total=()=>Number(db.prepare('SELECT total_changes() AS n').get().n);
 fixture.service.createWorker=async args=>{
  const cap=args.workspace.capture.bind(args.workspace);args.workspace.capture=(...v)=>{probe.captureCalls++;return cap(...v);};
  const worker=await workers[variant].registry({...args,
   persistThreadId:async value=>{probe.persistThreadCalls++;probe.submittedSession=value;const n=total();await args.persistThreadId(value);probe.threadWrites+=total()-n;},
   persistCapture:async value=>{probe.persistCaptureCalls++;probe.captureThread=value.threadId;await args.persistCapture(value);}});
  return {...worker,close:async()=>{probe.beforeClose=await worker.inspect();await worker.close();probe.afterClose=await worker.inspect();}};
 };
 try{
  const run=await fixture.run(),row=db.prepare('SELECT record_json FROM code_change_runs WHERE run_id=?').get(run.runId),stored=JSON.parse(row.record_json);
  Object.assign(probe,{stage:stored.stage,workerThread:stored.workerThread,workerSession:stored.worker?.sessionId??null,
   workerTurns:(stored.workerTurns??[]).map(x=>({turnId:x.turnId,sessionId:x.sessionId,status:x.status,metadata:x.metadata})),
   capture:Boolean(stored.capture),candidate:Boolean(stored.candidate?.candidateId),error:stored.error??null,terminationReason:stored.terminationReason??null});
  assert.equal(probe.workerThread,probe.submittedSession);
  if(['normal','missing-identities','missing-status','duplicate'].includes(mode)){assert.ok(probe.capture&&probe.candidate,variant+'/'+mode);}
  if(mode==='wrong-turn')assert.equal(probe.captureCalls,0);
  if(['session-s2','thread-only-s2','collision-session-s1-thread-s2','collision-session-s2-thread-s1','failed-session-s2','bad-json-session-s2'].includes(mode)){
   const shouldReject=variant==='pinned'||(mode==='session-s2'||mode==='failed-session-s2'||mode==='bad-json-session-s2')&&variant==='early'||(mode==='session-s2'||mode==='thread-only-s2')&&variant==='late';
   if(shouldReject){assert.equal(probe.captureCalls,0,variant+'/'+mode);assert.equal(probe.candidate,false,variant+'/'+mode);}
  }
  if(mode==='bad-json-session-s1'){assert.equal(probe.captureCalls,1);assert.equal(probe.candidate,false);}
  manifest.cases.push(probe);
  fs.writeFileSync(path.join(out,'progress.json'),JSON.stringify({completed:manifest.cases.length,last:{variant,mode,stage:probe.stage,error:probe.error}}));
  console.log('case',manifest.cases.length,variant,mode,probe.stage,probe.error??'');
 }finally{for(const cleanup of cleanups.reverse())await cleanup();}
}
const parallelShim=`const readline=require('node:readline');const rl=readline.createInterface({input:process.stdin});const xs=[];
rl.on('line',line=>{const x=JSON.parse(line);if(x.type!=='turn')return;xs.push(x);if(xs.length===2){const [a,b]=xs;const emit=(x,session,thread)=>{const m={type:'completion',turnId:x.turnId,status:'completed',text:'{}'};if(session)m.sessionId=session;if(thread)m.threadId=thread;console.log(JSON.stringify(m));};
if(process.argv[1]==='parallel-thread-conflict'){emit(b,null,'S2');setTimeout(()=>emit(a,a.sessionId,null),50);}else{emit(b,b.sessionId,null);setTimeout(()=>emit(a,a.sessionId,null),50);}}});`;
for(const variant of Object.keys(variants))for(const mode of ['parallel-reverse','parallel-thread-conflict']){
 const worker=await workers[variant].generic({provider:'qwen',workspaceRoot:out,executablePath:process.execPath,args:['-e',parallelShim,mode]});
 try{
  const start=await worker.start(),h1=await worker.submitTurn({text:'first'}),h2=await worker.submitTurn({text:'second'});
  const afterSubmit=await worker.inspect();let first;
  try{const v=await h2.completion;first={status:'fulfilled',turnId:v.turnId,sessionId:v.sessionId,threadId:v.threadId};}
  catch(e){first={status:'rejected',error:e.message};}
  const afterFirst=await worker.inspect();let second;
  try{const v=await h1.completion;second={status:'fulfilled',turnId:v.turnId,sessionId:v.sessionId,threadId:v.threadId};}
  catch(e){second={status:'rejected',error:e.message};}
  const after=await worker.inspect();
  assert.equal(afterSubmit.pendingCount,2);assert.equal(afterFirst.pendingCount,1);assert.equal(after.pendingCount,0);
  manifest.parallel.push({variant,mode,initialSession:start.sessionId,afterSubmit,afterFirst,after,settled:[first,second]});
 }finally{await worker.close();}
}
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(out,'observations.json'),JSON.stringify({cases:manifest.cases,parallel:manifest.parallel},null,2)+'\n');
console.log(JSON.stringify({cases:manifest.cases.length,parallel:manifest.parallel.length,variants:Object.keys(variants)},null,2));
