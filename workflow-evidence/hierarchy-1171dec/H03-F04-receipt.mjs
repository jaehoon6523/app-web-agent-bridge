import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url));
const src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const cleanup=[],f=setupAudit({after:x=>cleanup.push(x)},{reviewVerdicts:['SATISFIED']});
try {
 const run=await f.run();assert.equal(run.stage,'AWAITING_APPLY');
 const command={type:'code.apply',requestId:'fixture-receipt-failure',payload:f.applyPayload(run)};
 const store=f.service.store,finish=store.finishCommand;let failure;
 store.finishCommand=()=>{throw Error('injected receipt failure');};
 try{await f.dashboard.executeDurable(command);}catch(e){failure=e.message;}
 finally{store.finishCommand=finish;}
 assert.equal(failure,'injected receipt failure');
 assert.equal(f.service.get(run.runId).stage,'APPLIED');
 assert.equal(store.receipt(command.requestId).status,'INTENT');
 assert.equal(fs.readFileSync(path.join(f.target,'file.txt'),'utf8'),'revision 1\n');
 await f.reopen();let retry;
 try{await f.dashboard.executeDurable(command);}catch(e){retry=e.code;}
 assert.equal(retry,'RECOVERY_REQUIRED');
 const result={scope:'Injected receipt-write failure after actual application in a disposable fixture, then reopened service.',application:f.service.get(run.runId).stage,receipt:f.service.store.receipt(command.requestId).status,retry,bytesUnchanged:true};
 fs.writeFileSync(path.join(dir,'H03-F04-receipt.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{for(const x of cleanup.reverse())await x();}
