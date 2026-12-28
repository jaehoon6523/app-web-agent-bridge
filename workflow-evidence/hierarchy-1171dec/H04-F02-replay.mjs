import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const dir=fileURLToPath(new URL('.',import.meta.url));
const root=path.resolve(dir,'../..');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>fs.readFileSync(path.join(dir,p));
const manifest=JSON.parse(read('inputs/H04-F02.json'));
assert.equal(manifest.base,base);
assert.equal(sha(read('inputs/H04-F02.txt')),manifest.inputSha256);
const tmp=fs.mkdtempSync(path.join(root,'.h04-'));
const options={cwd:root,windowsHide:true};
console.log('Isolated replay:',tmp);
const tar=path.join(tmp,'snapshot.tar');
execFileSync('git',['-c','core.autocrlf=true','archive','--format=tar','--output='+tar,base,
  'package.json','src','tests','docs','scripts','public','extension'],options);
execFileSync('tar',['-xf',tar,'-C',tmp],options);
for(const f of manifest.files) assert.equal(sha(fs.readFileSync(path.join(tmp,f.path))),f.sha256,f.path);
for(const [name,key] of [['isolated.test','localTestSha256'],['probes','probeSha256']]){
  const p='tests/h04-f02-'+name+'.mjs';
  const b=read('H04-F02-source/'+p);
  assert.equal(sha(b),manifest[key],p);
  fs.writeFileSync(path.join(tmp,p),b,{flag:'wx'});
}
const run=spawnSync(process.execPath,['--experimental-sqlite','--test','--test-reporter=tap','--test-concurrency=1','tests/h04-f02-isolated.test.mjs'],
  {cwd:tmp,encoding:'utf8',windowsHide:true,timeout:300000});
fs.writeFileSync(path.join(tmp,'result.tap'),run.stdout+run.stderr);
if(run.error)throw run.error;
assert.equal(run.status,0,run.stdout.slice(-1500)+run.stderr);
assert.match(run.stdout,/^# pass 14\s*$/m);
assert.match(run.stdout,/^# fail 0\s*$/m);
const trace=path.join(tmp,'workflow-evidence','h04-f02-measured');
const data=JSON.parse(read('H04-F02-observations.json'));
assert.equal(Object.keys(data).length,14);
function comparable(o){
  const ids=new Map();
  return JSON.parse(JSON.stringify(o,(k,v)=>{
    if(['readProbes','sql'].includes(k))return undefined;
    if(typeof v==='string' && /^(qwen|turn|candidate)_[0-9a-f-]{36}$/.test(v)){
      if(!ids.has(v))ids.set(v,v.split('_')[0]+ids.size);
      return ids.get(v);
    }
    return v;
  }));
}
for(const [id,expected] of Object.entries(data)){
  const actual=JSON.parse(fs.readFileSync(path.join(trace,id+'.json')));
  assert.deepEqual(comparable(actual),comparable(expected),id);
}
console.log('14/14 passed and matched archived observations.');
