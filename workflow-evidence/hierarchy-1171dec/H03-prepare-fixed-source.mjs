import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
// Run from the repository root. Existing evidence workspaces are never overwritten.
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const target=path.resolve('.agent-controller/H09-F02-source');
if(!fs.existsSync(target)){
 fs.mkdirSync(target,{recursive:true});
 const archive=execFileSync('git',['archive','--format=tar',base],{maxBuffer:256*1024*1024});
 const result=spawnSync('tar',['-xf','-','-C',target],{input:archive,windowsHide:true});
 if(result.status!==0)throw Error('Fixed source extraction failed; inspect the new directory.');
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const normalized=b=>Buffer.from(b.toString('utf8').replace(/\r\n/gu,'\n'));
const names=new Set(['tests/helpers/audit-fixtures.js',...['preparation-contention.test.js','preparation-recovery-write.test.js','preparation-service.test.js','preparation-api.test.js'].map(n=>'tests/'+n)]);
for(const id of ['F04','F01','F13','F05','F06','F07','F08','F09','F16','F14','F15','F17','F10','F11','F12']){
 const manifest=JSON.parse(fs.readFileSync(path.join('workflow-evidence/hierarchy-1171dec','H03-'+id+'-source-manifest.json')));
 for(const f of manifest.files)names.add(f.name);
 const tests=path.join('workflow-evidence/hierarchy-1171dec','H03-'+id+'-tests.json');
 if(fs.existsSync(tests))for(const name of JSON.parse(fs.readFileSync(tests)).files??[])names.add('tests/'+name);
}
let checkoutNormalized=0;
for(const name of names){
 const original=execFileSync('git',['show',base+':'+name],{maxBuffer:16*1024*1024});
 const disk=fs.readFileSync(path.join(target,name));
 if(sha(disk)!==sha(original)){assert.equal(sha(normalized(disk)),sha(normalized(original)),'Fixed source mismatch: '+name);checkoutNormalized++;}
}
console.log(JSON.stringify({base,verifiedFiles:names.size,checkoutNormalized}));
