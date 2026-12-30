import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const self=fileURLToPath(import.meta.url),dir=path.dirname(self),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
if(process.argv[2]==='--child'){
 const owned=process.argv[3],{setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
 const f=setupAudit({after(){}},{reviewVerdicts:['SATISFIED']}),run=await f.run();assert.equal(run.stage,'AWAITING_APPLY');
 const update=f.service.update.bind(f.service);
 f.service.update=(id,changes)=>{
  if(changes.stage==='APPLIED'){
   fs.writeFileSync(path.join(owned,'metadata.json'),JSON.stringify({filename:f.options.filename,artifacts:f.options.artifactStore.rootDirectory,target:f.target,runId:run.runId}));
   process.exit(77); // Only this disposable test child exits, after Git apply and before the APPLIED write.
  }
  return update(id,changes);
 };
 await f.dashboard.executeDurable({type:'code.apply',requestId:'fixture-crash',payload:f.applyPayload(run)});
 throw Error('Crash boundary not reached');
}else{
 const owned=fs.mkdtempSync(path.join(os.tmpdir(),'h03-crash-'));let service;
 try{
  const child=spawnSync(process.execPath,['--experimental-sqlite',self,'--child',owned],{env:{...process.env,TEMP:owned,TMP:owned,TMPDIR:owned},windowsHide:true,timeout:120000,stdio:'pipe'});
  assert.equal(child.status,77,'Disposable child did not reach the crash boundary');
  const m=JSON.parse(fs.readFileSync(path.join(owned,'metadata.json')));
  for(const p of [m.filename,m.artifacts,m.target])assert.ok(path.resolve(p).startsWith(path.resolve(owned)+path.sep),'Fixture escaped its owned directory');
  const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
  const {CodeChangeService}=await import(pathToFileURL(path.join(src,'src/orchestration/code-change-service.js')).href);
  service=new CodeChangeService({filename:m.filename,artifactStore:new ArtifactStore(m.artifacts),webSession:{},codex:{}});
  const run=service.get(m.runId),receipt=service.store.receipt('fixture-crash');
  assert.equal(run.stage,'APPLIED');assert.equal(run.application.status,'APPLIED');assert.equal(receipt.status,'INTENT');
  assert.equal(fs.readFileSync(path.join(m.target,'file.txt'),'utf8'),'revision 1\n');
  const result={scope:'Owned child exits after Git apply before the APPLIED state write; a fresh service opens the same disposable database.',childExit:77,recoveredStage:run.stage,application:run.application.status,receipt:receipt.status,targetBytesReviewed:true};
  fs.writeFileSync(path.join(dir,'H03-F04-crash.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
 }finally{await service?.close();fs.rmSync(owned,{recursive:true,force:true});}
}
