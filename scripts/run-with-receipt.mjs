// Run from repository root. The normal SQLite gate lease and all file budgets remain in runFiles.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {discoverTests,runFiles} from './run-tests.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const id=randomUUID();
const directory=path.join(root,'.agent-controller','receipts',id);
fs.mkdirSync(directory,{recursive:true});
const start={verificationRunId:id,pid:process.pid,parentPid:process.ppid,startedAt:new Date().toISOString(),scope:process.argv.length>2?'selected':'all'};
const save=(name,data)=>fs.writeFileSync(path.join(directory,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
save('START.json',start);
process.stdout.on('error',()=>{}); // durable output is authoritative
console.log(directory);
let terminal;
try {
 const files=process.argv.length>2?process.argv.slice(2).map(f=>path.resolve(f)):discoverTests(path.join(root,'tests'));
 const r=await runFiles(files,{verificationRunId:id,output:chunk=>fs.appendFileSync(path.join(directory,'runner.log'),chunk)});
 if(r.verificationRunId!==id||!r.terminal||!['PASS','FAIL'].includes(r.status))throw Error('INVALID_TERMINAL_RECEIPT');
 save('result.json',r);
 terminal={...start,status:r.status,exitCode:r.exitCode,scheduled:r.scheduled.length,observed:r.results.length,passed:r.results.filter(x=>x.pass).length,blockedAfter:r.blockedAfter??null,finishedAt:r.finishedAt};
} catch(e) {
 terminal={...start,status:'BLOCKED',exitCode:1,code:e.code||e.name,message:e.message,finishedAt:new Date().toISOString()};
}
save('done.tmp',terminal);
fs.renameSync(path.join(directory,'done.tmp'),path.join(directory,'TEST_DONE.txt'));
process.exitCode=terminal.exitCode;
