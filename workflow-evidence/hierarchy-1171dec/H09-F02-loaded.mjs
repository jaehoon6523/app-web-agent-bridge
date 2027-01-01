import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n'),sha=s=>createHash('sha256').update(s).digest('hex');
const original=read(gp),pinned=read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'));
const anchor='if (closed) throw new Error("Worker process is closed.");\n      const turnId';
assert.equal(pinned.split(anchor).length,2);
const guarded=pinned.replace(anchor,'if (!sessionId) throw new Error("Worker must start before submission.");\n      '+anchor);
const rebase=s=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const rows=[];
for(const [name,code] of Object.entries({original,pinned,guarded})){
 const end=name==='original'?'malformedProtocolLines };':'malformedProtocolLines, pendingCount: pending.size };';
 assert.equal(code.split(end).length,2);
 const observed=code.replace(end,end.replace(' };',', pendingKeys:[...pending.keys()] };'));
 rows.push({name,sourceSha256:sha(code),rebasedSha256:sha(rebase(code)),observedSha256:sha(observed),loadedSha256:sha(rebase(observed))});
}
fs.writeFileSync(path.join(dir,'H09-F02-loaded-fingerprints.json'),JSON.stringify({scope:'Data URL modules use file URL imports. Loaded hashes depend on local absolute path; path is omitted.',rows},null,2)+'\n',{flag:'wx'});
console.log('loaded fingerprints',rows.length);
