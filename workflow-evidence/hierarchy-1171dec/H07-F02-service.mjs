import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {setupAudit} from './H07-F02-lab/source/tests/helpers/audit-fixtures.js';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),lab=path.join(dir,'H07-F02-lab'),src=path.join(lab,'source');
const sha=s=>createHash('sha256').update(s).digest('hex'),esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=(s,f)=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>`from "${new URL(p,pathToFileURL(f)).href}"`);
const variants={};
for(const name of ['original','pinned']){
 const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js'),rp=path.join(src,'src/runtime/workers/registry.js');
 const generic=name==='original'?fs.readFileSync(gp,'utf8'):fs.readFileSync(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'),'utf8');
 const gu=esm(rebase(generic,gp));let reg=rebase(fs.readFileSync(rp,'utf8'),rp);
 const url=new URL('./generic-jsonl-worker.js',pathToFileURL(rp)).href;assert.ok(reg.includes(url));reg=reg.replace(url,gu);
 variants[name]=(await import(esm(reg))).createRegisteredCodeWorker;
}
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});const [mode,log]=process.argv.slice(1);
rl.on('line',line=>{const x=JSON.parse(line);fs.appendFileSync(log,JSON.stringify({kind:'input',value:x})+'\\n');if(x.type!=='turn')return;
const text=JSON.stringify({summary:'implemented',requirementClaims:[{requirementId:'R1',claim:'changed'}],findingResponses:[],unverified:[]});
const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text};
if(mode==='collision')m.threadId='S2';if(mode==='session')m.sessionId='S2';if(mode==='thread'){delete m.sessionId;m.threadId='S2';}
if(mode==='missing'){delete m.sessionId;delete m.status;}if(mode==='bad-json')m.text='not-json';
fs.appendFileSync(log,JSON.stringify({kind:'completion',value:m})+'\\n');console.log(JSON.stringify(m));});`;
const rows=[];
for(const [variant,create] of Object.entries(variants))for(const mode of ['normal','collision','session','thread','missing','bad-json']){
 const log=path.join(lab,'service-'+variant+'-'+mode+'.jsonl');fs.writeFileSync(log,'',{flag:'wx'});
 const cleanups=[],fixture=setupAudit({after:fn=>cleanups.push(fn)},{reviewVerdicts:['SATISFIED']});
 fixture.service.workerConfig={provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log]};
 const row={variant,mode,events:[],captureCalls:0,persistCaptureCalls:0,persistThreadCalls:0,threadWrites:0};
 const db=fixture.service.store.database,total=()=>Number(db.prepare('SELECT total_changes() AS n').get().n);
 fixture.service.createWorker=async args=>{
  const cap=args.workspace.capture.bind(args.workspace);args.workspace.capture=(...v)=>{row.captureCalls++;row.events.push('capture');return cap(...v);};
  const worker=await create({...args,persistThreadId:async value=>{row.persistThreadCalls++;row.submittedSession=value;const n=total();await args.persistThreadId(value);row.threadWrites+=total()-n;row.events.push('persistThreadId');},
   persistCapture:async value=>{row.persistCaptureCalls++;row.captureThread=value.threadId;row.events.push('persistCapture');await args.persistCapture(value);}});
  return {...worker,close:async()=>{row.beforeClose=await worker.inspect();await worker.close();}};
 };
 try{const run=await fixture.run();const stored=JSON.parse(db.prepare('SELECT record_json FROM code_change_runs WHERE run_id=?').get(run.runId).record_json);
  Object.assign(row,{stage:stored.stage,workerThread:stored.workerThread,workerSession:stored.worker?.sessionId??null,
   workerTurns:stored.workerTurns?.map(t=>({turnId:t.turnId,sessionId:t.sessionId,status:t.status})),capturePresent:!!stored.capture,candidatePresent:!!stored.candidate,error:stored.error??null,terminationReason:stored.terminationReason??null});
  row.wire=fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);rows.push(row);
 }finally{for(const fn of cleanups.reverse())await fn();}
}
fs.writeFileSync(path.join(lab,'service-observations.json'),JSON.stringify({node:process.version,shimSha256:sha(shim),scope:'Sequential service fixture, one implementation submission per run',rows},null,2)+'\n',{flag:'wx'});
console.log('service cases',rows.length);
