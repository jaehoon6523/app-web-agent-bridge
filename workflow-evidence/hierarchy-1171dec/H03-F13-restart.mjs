import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.resolve(process.env.H03_SOURCE_ROOT??'.agent-controller/H09-F02-source');
const {CodeChangeService}=await import(pathToFileURL(path.join(root,'src/orchestration/code-change-service.js')));
const {CodeChangeStore}=await import(pathToFileURL(path.join(root,'src/persistence/code-change-store.js')));
if(process.argv[2]==='child'){
 const store=new CodeChangeStore(process.argv[3]);
 store.save({runId:'isolated',schemaVersion:3,stage:'HOLD',events:[]});
 const service=new CodeChangeService({store});
 service.update('isolated',{stage:'REVIEW_RUNNING',terminationReason:null});
 // Model the interruption after the durable state update and before job registration.
 process.exit(73);
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'h03-f13-')),db=path.join(dir,'runs.sqlite');
let store;
try{
 const child=spawnSync(process.execPath,['--experimental-sqlite',new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/u,''),'child',db],{encoding:'utf8',windowsHide:true});
 assert.equal(child.status,73,child.stderr);
 store=new CodeChangeStore(db);
 assert.equal(store.get('isolated').stage,'REVIEW_RUNNING');
 const service=new CodeChangeService({store}),run=service.get('isolated');
 assert.equal(run.stage,'RECOVERY_REQUIRED');assert.equal(service.jobs.size,0);assert.equal(service.workers.size,0);
 const result={scope:'isolated SQLite; synthetic boundary state, real child exit and service startup',
  childExit:child.status,beforeRestart:'REVIEW_RUNNING',afterRestart:run.stage,jobs:service.jobs.size,workers:service.workers.size};
 fs.writeFileSync(new URL('./H03-F13-restart.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{if(store)await store.close();fs.rmSync(dir,{recursive:true,force:true});}
