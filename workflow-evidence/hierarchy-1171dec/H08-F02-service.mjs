import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H08-F02-source');
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=(s,f)=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(f)).href+'"');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js'),rp=path.join(src,'src/runtime/workers/registry.js');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const variants={};
for(const [name,code] of Object.entries({original:read(gp),pinned:read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'))})){
 let reg=rebase(read(rp),rp);
 reg=reg.replace(new URL('./generic-jsonl-worker.js',pathToFileURL(rp)).href,esm(rebase(code,gp)));
 variants[name]=(await import(esm(reg))).createRegisteredCodeWorker;
}
const shim=`const fs=require('node:fs'),path=require('node:path'),rl=require('node:readline').createInterface({input:process.stdin});
const [mode,log]=process.argv.slice(1);
rl.on('line',line=>{const x=JSON.parse(line);fs.appendFileSync(log,JSON.stringify({kind:'input',value:x})+'\\n');if(x.type!=='turn')return;
fs.writeFileSync(path.join(x.workspaceRoot,'file.txt'),'revision 2\\n');
fs.writeFileSync(path.join(x.workspaceRoot,'turn-marker.txt'),'T1 modification\\n');
const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:JSON.stringify({summary:'Implemented',requirementClaims:[{requirementId:'R1',claim:'Implemented'}],findingResponses:[],unverified:[]})};
if(mode==='conflict')m.sessionId='S2';if(mode==='bad-json')m.text='not-json';
fs.appendFileSync(log,JSON.stringify({kind:'completion',value:m})+'\\n');console.log(JSON.stringify(m));});`;
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h08-service-')),rows=[];
try{
 for(const [variant,create] of Object.entries(variants))for(const mode of ['normal','conflict','bad-json']){
  const log=path.join(temp,variant+'-'+mode+'.jsonl'),cleanups=[];
  const fixture=setupAudit({after:fn=>cleanups.push(fn)},{reviewVerdicts:['SATISFIED']});
  fixture.service.workerConfig={provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log]};
  const row={variant,mode,events:[],captures:[],persisted:[]};
  const update=fixture.service.update.bind(fixture.service);
  fixture.service.update=(id,patch)=>{if(patch.stage)row.events.push({event:'stage',stage:patch.stage});return update(id,patch);};
  fixture.service.createWorker=async args=>{
   const capture=args.workspace.capture.bind(args.workspace);
   args.workspace.capture=(...a)=>{row.events.push({event:'capture'});const c=capture(...a);row.captures.push(c);return c;};
   const w=await create({...args,persistThreadId:async s=>{row.events.push({event:'persistThread',session:s});await args.persistThreadId(s);},
    persistCapture:async c=>{row.events.push({event:'persistCapture',turnId:c.turnId,threadId:c.threadId});row.persisted.push(c.capture.artifact.sha256);await args.persistCapture(c);}});
   return {...w,close:async()=>{row.events.push({event:'close'});await w.close();}};
  };
  try{
   const run=await fixture.run();
   const db=fixture.service.store.database;
   const stored=JSON.parse(db.prepare('SELECT record_json FROM code_change_runs WHERE run_id=?').get(run.runId).record_json);
   Object.assign(row,{stage:stored.stage,workerThread:stored.workerThread,turns:stored.workerTurns?.map(t=>({turnId:t.turnId,status:t.status,sessionId:t.sessionId})),capture:stored.capture?.artifact?.sha256??null,candidate:stored.candidate??null,error:stored.error??null});
   row.wire=fs.existsSync(log)?read(log).trim().split('\n').map(JSON.parse):[];
   rows.push(row);
  }finally{for(const fn of cleanups.reverse())await fn();}
 }
 fs.writeFileSync(path.join(dir,'H08-F02-service-observations.json'),JSON.stringify({node:process.version,shimSha256:sha(shim),scope:'Fixed service, registry and workspace; synthetic Node JSONL process, mocked review provider. One implementation turn per service run.',rows},null,2)+'\n',{flag:'wx'});
 console.log('service cases',rows.length);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
