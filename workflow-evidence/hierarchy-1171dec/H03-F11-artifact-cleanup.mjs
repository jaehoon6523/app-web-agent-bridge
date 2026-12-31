import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/orchestration/dashboard-controller.js'],{encoding:'utf8'});
const start=source.indexOf('    if (live.codeChanges?.get(payload.runId))',source.indexOf('  async execute('));
const end=source.indexOf('    if (type === "run.start")',start);
assert.ok(start>=0&&end>start);
const execute=new Function('preserveArtifactReferences','publicCodeChange',
  'return async function(live,type,payload){'+source.slice(start,end)+'}')(
  (record,set)=>{for(const h of record.hashes)set.add(h);},x=>x);
let deleted=false;const record={runId:'r',hashes:['artifact']};
const live={codeChanges:{get:()=>record,command:async()=>{deleted=true;return {deleted:true};},
  store:{history:()=>[record],list:()=>[]}},store:{listArtifactHashes:()=>new Set()},
  artifactStore:{removeIfUnreferenced:()=>{throw Error('injected artifact cleanup failure');}}};
await assert.rejects(execute(live,'run.delete',{runId:'r'}),/injected artifact cleanup failure/u);
assert.equal(deleted,true);
console.log(JSON.stringify({scope:'fixed delete branch with synthetic artifact failure',runDeleted:true,
  commandRejected:true},null,2));
