import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const cleanup=[],f=setupAudit({after:x=>cleanup.push(x)},{reviewVerdicts:['SATISFIED']});
try{
 const r=await f.run();assert.equal(r.stage,'AWAITING_APPLY');
 await f.service.command('code.apply',f.applyPayload(r));
 const command=async type=>{const run=f.service.get(r.runId);return f.service.command(type,{runId:r.runId,expectedVersion:run.version});};
 await command('run.archive');assert.ok(f.service.get(r.runId).archivedAt);
 let repeated;try{await command('run.archive');}catch(e){repeated=e.code;}assert.equal(repeated,'RUN_ARCHIVE_STATE_INVALID');
 await command('run.unarchive');assert.equal(f.service.get(r.runId).archivedAt,null);
 const store=f.service.store,del=store.deleteFinished;let failure;
 store.deleteFinished=()=>{throw Error('injected database deletion failure');};
 try{await command('run.delete');}catch(e){failure=e.message;}finally{store.deleteFinished=del;}
 assert.equal(failure,'injected database deletion failure');
 assert.ok(f.service.get(r.runId));assert.equal(fs.existsSync(r.workspaceRoot),false);
 await command('run.delete');assert.equal(f.service.get(r.runId),null);
 const result={scope:'Disposable Git fixture, applied then archived/restored; injected store failure after worktree cleanup.',repeatedArchive:repeated,unarchiveRestored:true,afterFailure:{runPresent:true,workspacePresent:false},explicitRetryDeleted:true};
 fs.writeFileSync(path.join(dir,'H03-F11-delete-boundary.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{for(const x of cleanup.reverse())await x();}
