import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {setupAudit}=await import(pathToFileURL(path.join(src,'tests/helpers/audit-fixtures.js')).href);
const cleanup=[],f=setupAudit({after:x=>cleanup.push(x)},{reviewVerdicts:['SATISFIED']});
try{
 const run=await f.run(),payload=f.applyPayload(run);
 const result=await Promise.allSettled(['first','second'].map(id=>f.dashboard.executeDurable({type:'code.apply',requestId:'fixture-'+id,payload})));
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(result.filter(x=>x.status==='rejected').length,1);
 assert.equal(f.service.get(run.runId).stage,'APPLIED');
 assert.equal(fs.readFileSync(path.join(f.target,'file.txt'),'utf8'),'revision 1\n');
 const row={scope:'Concurrent distinct request IDs in one isolated controller and Git target.',outcomes:result.map(x=>x.status==='fulfilled'?{status:x.status,stage:x.value.stage}:{status:x.status,code:x.reason.code??null,message:x.reason.message}),stage:'APPLIED',targetBytesReviewed:true};
 fs.writeFileSync(path.join(dir,'H03-F04-concurrent.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(row));
}finally{for(const x of cleanup.reverse())await x();}
