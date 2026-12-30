import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,'src/repository/git-change-workspace.js')).href);
const rows=[];
async function fixture(fn){
 const cleanup=[],f=setupAudit({after:x=>cleanup.push(x)},{reviewVerdicts:['SATISFIED']});
 try{const run=await f.run();assert.equal(run.stage,'AWAITING_APPLY',run.error);return await fn(f,run);}
 finally{for(const x of cleanup.reverse())await x();}
}
const error=async fn=>{try{await fn();return null;}catch(e){return {message:e.message,code:e.code??null};}};
await fixture(async(f,r)=>{
 const p=f.applyPayload(r),bad={};
 for(const field of ['candidateId','reviewId','artifactHash','baseCommit','expectedVersion']){
  bad[field]=await error(()=>f.service.command('code.apply',{...p,[field]:field==='expectedVersion'?-1:'invalid'}));assert.ok(bad[field]);
 }
 fs.writeFileSync(path.join(r.workspaceRoot,'file.txt'),'unreviewed change\n');
 const applied=await f.dashboard.executeDurable({type:'code.apply',requestId:'fixture-apply-once',payload:p});
 const replay=await f.dashboard.executeDurable({type:'code.apply',requestId:'fixture-apply-once',payload:p});
 assert.equal(applied.stage,'APPLIED');assert.deepEqual(replay,applied);
 assert.equal(fs.readFileSync(path.join(f.target,'file.txt'),'utf8'),'revision 1\n');
 const again=await error(()=>f.service.command('code.apply',p));assert.ok(again);
 rows.push({case:'authority-and-stored-patch',bad,stage:applied.stage,replaySame:true,duplicateWithoutReceipt:again,target:'reviewed bytes'});
});
for(const kind of ['target-dirty','artifact-corrupt','restart-before','restart-after','restart-ambiguous']){
 await fixture(async(f,r)=>{
  const p=f.applyPayload(r);let outcome;
  if(kind==='target-dirty'){
   fs.writeFileSync(path.join(f.target,'untracked.txt'),'external\n');
   outcome=await error(()=>f.service.command('code.apply',p));assert.ok(outcome);
   assert.equal(f.service.get(r.runId).stage,'RECOVERY_REQUIRED');
  }else if(kind==='artifact-corrupt'){
   const hash=r.capture.artifact.sha256.slice(7),store=f.options.artifactStore;
   fs.writeFileSync(path.join(store.rootDirectory,hash),'corrupt');
   outcome=await error(()=>f.service.command('code.apply',p));assert.ok(outcome);
   assert.equal(fs.readFileSync(path.join(f.target,'file.txt'),'utf8'),'base\n');
  }else{
   if(kind==='restart-after')await f.service.command('code.apply',p);
   if(kind==='restart-ambiguous')fs.writeFileSync(path.join(f.target,'untracked.txt'),'external\n');
   const application={applicationId:'fixture-application',candidateId:r.candidate.candidateId,reviewId:r.reviews.at(-1).reviewId,baseCommit:r.baseCommit,status:'APPLYING'};
   f.service.update(r.runId,{stage:'APPLYING',application});await f.reopen();
   outcome={stage:f.service.get(r.runId).stage,applicationStatus:f.service.get(r.runId).application.status,
    targetState:GitChangeWorkspace.targetApplicationState({capture:r.capture,targetRoot:f.target,artifactStore:f.options.artifactStore})};
   assert.equal(outcome.stage,{'restart-before':'AWAITING_APPLY','restart-after':'APPLIED','restart-ambiguous':'RECOVERY_REQUIRED'}[kind]);
  }
  rows.push({case:kind,outcome,stage:f.service.get(r.runId).stage,starts:f.starts()});
 });
}
const sha=b=>createHash('sha256').update(b).digest('hex');
fs.writeFileSync(path.join(dir,'H03-F04-observations.json'),JSON.stringify({scope:'Fixed-source service and durable dashboard with synthetic audit fixture and disposable Git targets. Restart states injected only in the isolated fixture.',rows},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({cases:rows.length,sha256:sha(JSON.stringify(rows))}));
