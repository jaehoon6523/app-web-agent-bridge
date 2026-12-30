import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const {createRegisteredCodeWorker}=await import(pathToFileURL(path.join(src,'src/runtime/workers/registry.js')).href);
const cleanups=[],f=setupAudit({after:fn=>cleanups.push(fn)},{reviewVerdicts:['UNSATISFIED','SATISFIED']});
const sha=b=>createHash('sha256').update(b).digest('hex');
const control=fs.mkdtempSync(path.join(os.tmpdir(),'h09-descendant-'));
const descendant="const fs=require('node:fs'),path=require('node:path'),[d,w]=process.argv.slice(1);fs.writeFileSync(path.join(d,'ready'),'1');const t=setInterval(()=>{if(fs.existsSync(path.join(d,'stop'))){clearInterval(t);return;}if(fs.existsSync(path.join(d,'release'))){fs.writeFileSync(path.join(w,'late.txt'),'descendant change\\n');fs.writeFileSync(path.join(d,'done'),'1');clearInterval(t);}},15);setTimeout(()=>clearInterval(t),15000).unref();";
const wait=async file=>{const end=Date.now()+7000;while(!fs.existsSync(path.join(control,file))){if(Date.now()>end)throw Error('fixture deadline '+file);await new Promise(r=>setTimeout(r,15));}};
const shim=`const fs=require('node:fs'),path=require('node:path'),rl=require('node:readline').createInterface({input:process.stdin});const n=Number(process.argv[1]),control=process.argv[2];
rl.on('line',l=>{const x=JSON.parse(l);if(x.type!=='turn')return;
if(n===1)require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(descendant)},control,x.workspaceRoot],{stdio:'ignore',detached:true,windowsHide:true}).unref();
if(n===1){fs.writeFileSync(path.join(x.workspaceRoot,'file.txt'),'revision 2\\n');fs.writeFileSync(path.join(x.workspaceRoot,'first.txt'),'first iteration\\n');fs.writeFileSync(path.join(x.workspaceRoot,'keep.txt'),'retained\\n');}
else{fs.writeFileSync(path.join(x.workspaceRoot,'second.txt'),'second iteration\\n');fs.unlinkSync(path.join(x.workspaceRoot,'first.txt'));fs.appendFileSync(path.join(x.workspaceRoot,'file.txt'),'second iteration\\n');}
const brief=JSON.parse(x.text.slice(x.text.indexOf(String.fromCharCode(10))+1));
console.log(JSON.stringify({type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:JSON.stringify({summary:'Implementation claim',requirementClaims:[{requirementId:'R1',claim:'Implemented'}],findingResponses:brief.unresolvedFindings.map(f=>({findingId:f.findingId,explanation:'Updated the requested files'})),unverified:[]})}));});`;
let n=0;const captures=[];
f.service.workerConfig={provider:'qwen'};
f.service.createWorker=async args=>{
 const iteration=++n;
 if(iteration===2){await wait('ready');fs.writeFileSync(path.join(control,'release'),'1');await wait('done');}
 return createRegisteredCodeWorker({...args,workerConfig:{provider:'qwen',executablePath:process.execPath,args:['-e',shim,String(iteration),control]},
  persistCapture:async v=>{
   captures.push({iteration,turnId:v.turnId,threadId:v.threadId,tree:v.capture.candidateTree,files:v.capture.changedFiles,
    sha256:v.capture.artifact.sha256,patch:f.service.artifactStore.read(v.capture.artifact.sha256).toString()});
   await args.persistCapture(v);
  }});
};
try{
 const run=await f.run();
 assert.equal(run.stage,'AWAITING_APPLY');assert.equal(run.candidates.length,2);
 assert.ok(!captures[0].files.includes('late.txt'));assert.ok(captures[1].files.includes('late.txt'));
 const first=run.candidates[0],review=run.reviews.find(r=>r.candidateId===first.candidateId);
 assert.ok(review);
 let oldApproval;
 try{await f.service.command('code.apply',{...f.applyPayload(run),candidateId:first.candidateId,reviewId:review.reviewId,artifactHash:first.patchHash});oldApproval='accepted';}
 catch(e){oldApproval=e.message;}
 assert.equal(oldApproval,'Approval does not identify the reviewed candidate.');
 assert.equal(fs.readFileSync(path.join(f.target,'file.txt'),'utf8'),'base\n');
 const out={scope:'Sequential service rework with a detached synthetic descendant released after first worker close and before second worker creation. Synthetic review. Old candidate approval tested only for rejection.',
  stage:run.stage,error:run.error??null,iterations:n,captures,candidates:run.candidates,
  reviews:run.reviews.map(r=>({reviewId:r.reviewId,candidateId:r.candidateId})),
  workOrders:(run.agreedWorkOrders??[]).map(w=>({workOrderId:w.workOrderId,baseCandidateId:w.baseCandidateId,planHash:w.planHash})),
  oldApproval,candidate:run.candidate??null,shimSha256:sha(shim)};
 fs.writeFileSync(path.join(dir,'H09-F02-rework-descendant.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({stage:out.stage,iterations:n,files:captures.map(c=>c.files)}));
}finally{fs.writeFileSync(path.join(control,'stop'),'1');for(const fn of cleanups.reverse())await fn();fs.rmSync(control,{recursive:true,force:true});}
