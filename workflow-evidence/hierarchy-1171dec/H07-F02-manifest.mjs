import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),lab=path.join(dir,'H07-F02-lab');
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const files=['src/runtime/workers/generic-jsonl-worker.js','src/runtime/workers/contract.js','src/runtime/workers/registry.js','src/orchestration/code-change-service.js','docs/WORKER_PROVIDERS.md'];
const manifest={base,node:process.version,platform:process.platform,files:{},instrumentation:{}};
for(const f of files){const actual=fs.readFileSync(path.join(lab,'source',f)),fixed=execFileSync('git',['show',base+':'+f],{maxBuffer:16*1024*1024});
 const norm=b=>b.toString('utf8').replaceAll('\r\n','\n');assert.equal(norm(actual),norm(fixed));manifest.files[f]={archiveSha256:sha(actual),gitSha256:sha(fixed),normalizedEqual:true};}
for(const name of ['original','pinned']){
 const source=name==='original'?fs.readFileSync(path.join(lab,'source/src/runtime/workers/generic-jsonl-worker.js'),'utf8'):fs.readFileSync(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'),'utf8');
 const code=source.replaceAll('\r\n','\n'),anchor=name==='original'?'malformedProtocolLines };':'malformedProtocolLines, pendingCount: pending.size };';
 assert.equal(code.split(anchor).length,2);const instrumented=code.replace(anchor,anchor.replace(' };',', pendingKeys:[...pending.keys()] };'));
 const a=path.join(lab,name+'-before.js.txt'),b=path.join(lab,name+'-observed.js.txt');fs.writeFileSync(a,code);fs.writeFileSync(b,instrumented);
 const diff=spawnSync('git',['diff','--no-index','--no-prefix','--',a,b],{encoding:'utf8'});assert.ok([0,1].includes(diff.status));
 fs.writeFileSync(path.join(lab,name+'-inspect.diff'),diff.stdout);manifest.instrumentation[name]={sourceSha256:sha(code),instrumentedSha256:sha(instrumented),diffSha256:sha(diff.stdout)};
}
for(const f of ['fixed.zip','direct-observations.json','late-observations.json','ordered-observations.json','service-observations.json','fixed-tests.tap']){
 const p=path.join(lab,f);if(fs.existsSync(p))manifest[f]={sha256:sha(fs.readFileSync(p)),bytes:fs.statSync(p).size};}
fs.writeFileSync(path.join(lab,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log('manifest written');
