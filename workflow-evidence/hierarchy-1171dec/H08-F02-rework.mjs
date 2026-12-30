import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H08-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const {createRegisteredCodeWorker}=await import(pathToFileURL(path.join(src,'src/runtime/workers/registry.js')).href);
const cleanups=[],f=setupAudit({after:fn=>cleanups.push(fn)},{reviewVerdicts:['UNSATISFIED','SATISFIED']});
const sha=b=>createHash('sha256').update(b).digest('hex');
const shim=`const fs=require('node:fs'),path=require('node:path'),rl=require('node:readline').createInterface({input:process.stdin});const n=Number(process.argv[1]);
rl.on('line',l=>{const x=JSON.parse(l);if(x.type!=='turn')return;
if(n===1){fs.writeFileSync(path.join(x.workspaceRoot,'file.txt'),'revision 2\\n');fs.writeFileSync(path.join(x.workspaceRoot,'first.txt'),'first iteration\\n');}
else{fs.writeFileSync(path.join(x.workspaceRoot,'second.txt'),'second iteration\\n');fs.appendFileSync(path.join(x.workspaceRoot,'file.txt'),'second iteration\\n');}
const brief=JSON.parse(x.text.slice(x.text.indexOf(String.fromCharCode(10))+1));
console.log(JSON.stringify({type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:JSON.stringify({summary:'Implementation claim',requirementClaims:[{requirementId:'R1',claim:'Implemented'}],findingResponses:brief.unresolvedFindings.map(f=>({findingId:f.findingId,explanation:'Updated the requested files'})),unverified:[]})}));});`;
let n=0;const captures=[];
f.service.workerConfig={provider:'qwen'};
f.service.createWorker=async args=>{
 const iteration=++n;
 return createRegisteredCodeWorker({...args,workerConfig:{provider:'qwen',executablePath:process.execPath,args:['-e',shim,String(iteration)]},
  persistCapture:async v=>{
   captures.push({iteration,turnId:v.turnId,threadId:v.threadId,tree:v.capture.candidateTree,files:v.capture.changedFiles,
    sha256:v.capture.artifact.sha256,patch:f.service.artifactStore.read(v.capture.artifact.sha256).toString()});
   await args.persistCapture(v);
  }});
};
try{
 const run=await f.run();
 const out={scope:'Sequential service rework after audit rejection; separate worker sessions share the same registered workspace. Synthetic provider and review.',stage:run.stage,error:run.error??null,iterations:n,captures,candidate:run.candidate??null,shimSha256:sha(shim)};
 fs.writeFileSync(path.join(dir,'H08-F02-rework-v2-observations.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({stage:out.stage,iterations:n,files:captures.map(c=>c.files)}));
}finally{for(const fn of cleanups.reverse())await fn();}
