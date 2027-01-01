import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H08-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js'),rp=path.join(src,'src/runtime/workers/registry.js');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const rebase=(s,f)=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(f)).href+'"');
const pinned=read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'));
const reg=rebase(read(rp),rp).replace(new URL('./generic-jsonl-worker.js',pathToFileURL(rp)).href,esm(rebase(pinned,gp)));
const {createRegisteredCodeWorker}=await import(esm(reg));
const shim=`const fs=require('node:fs'),path=require('node:path'),rl=require('node:readline').createInterface({input:process.stdin});
rl.on('line',l=>{const x=JSON.parse(l);if(x.type!=='turn')return;fs.writeFileSync(path.join(x.workspaceRoot,'rejected.txt'),'T1 change');
console.log(JSON.stringify({type:'completion',turnId:x.turnId,sessionId:'S2',status:'completed',text:'{}'}));});`;
const cleanups=[],f=setupAudit({after:fn=>cleanups.push(fn)},{reviewVerdicts:['SATISFIED']});
let workers=0,captures=0;
f.service.createWorker=async args=>{workers++;return createRegisteredCodeWorker({...args,
 workerConfig:{provider:'qwen',executablePath:process.execPath,args:['-e',shim]},
 persistCapture:async v=>{captures++;await args.persistCapture(v);}});};
try{
 const run=await f.run();let retry;
 try{await f.service.command('run.retry',{runId:run.runId,expectedVersion:run.version});retry='accepted';}
 catch(e){retry=e.message;}
 const out={stage:run.stage,error:run.error,terminationReason:run.terminationReason,runId:run.runId,
  worktreeExists:fs.existsSync(run.workspaceRoot),rejectedFilePresent:fs.existsSync(path.join(run.workspaceRoot,'rejected.txt')),
  capturePresent:!!run.capture,candidatePresent:!!run.candidate,workers,captures,retry,
  scope:'Pinned registered service, explicit session conflict, normal run.retry command. Temporary fixture only.',
  shimSha256:createHash('sha256').update(shim).digest('hex')};
 fs.writeFileSync(path.join(dir,'H08-F02-retry-boundary.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(out));
}finally{for(const fn of cleanups.reverse())await fn();}
