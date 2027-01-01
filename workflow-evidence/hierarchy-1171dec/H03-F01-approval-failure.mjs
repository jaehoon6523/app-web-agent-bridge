import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=process.env.H03_SOURCE_ROOT??'.agent-controller/H09-F02-source';
const {PreparationService}=await import(pathToFileURL(path.resolve(root,'src/orchestration/preparation-service.js')));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'h03-f01-')),filename=path.join(dir,'preparation.sqlite');
let service,started=0;
const options={filename,available:()=>true,assertStart:async()=>{},approve:async()=>{started++;return {runId:'run'};},findRun:async()=>null};
try {
 service=new PreparationService(options);
 const context={preparationId:'prep',version:1,lifecycle:'ACTIVE',state:'READY',agreement:{status:'READY'},
  webSession:{activeDeliveryId:null},deliveries:[],targetRoot:dir,conversationUrl:'https://chatgpt.com/'};
 service.data.currentId='prep';service.data.contexts.prep=context;service.saveSync();
 service.save=async()=>{throw Error('injected touch persistence failure');};
 await assert.rejects(service.execute('preparation.approve',{requestId:'req',preparationId:'prep',expectedVersion:1}),/injected/u);
 const memory={state:context.state,agreement:context.agreement.status,reserved:!!context.reservedRunId};
 assert.equal(started,0);assert.equal(memory.state,'APPROVING');
 service.close();service=new PreparationService(options);
 const disk={state:service.current.state,agreement:service.current.agreement.status,receipt:service.receipt('req').status};
 assert.equal(disk.state,'RECOVERY_REQUIRED');assert.equal(disk.receipt,'FAILED');
 await assert.rejects(service.execute('preparation.approve',{requestId:'req',preparationId:'prep',expectedVersion:1}),/injected/u);
 const result={scope:'isolated SQLite; injected save failure at approval touch',memory,disk,approveCalls:started,sameRequest:'FAILED receipt replay'};
 fs.writeFileSync(new URL('./H03-F01-approval-failure.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{if(service&&!service.closed)service.close();fs.rmSync(dir,{recursive:true,force:true});}
