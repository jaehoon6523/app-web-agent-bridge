import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),lab=path.join(dir,'H07-F02-lab');
const sha=b=>createHash('sha256').update(b).digest('hex'),esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});const [mode,log]=process.argv.slice(1),turns=[];
const rec=(kind,value)=>fs.appendFileSync(log,JSON.stringify({kind,value})+'\\n');
function emit(x,fields={}){const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:'{}',...fields};rec('completion',m);console.log(JSON.stringify(m));}
rl.on('line',line=>{const x=JSON.parse(line);rec('input',x);if(x.type==='turn'){turns.push(x);if(turns.length===2)emit(turns[0],mode==='session'?{sessionId:'S2'}:mode==='thread'?{threadId:'S2'}:{sessionId:turns[0].sessionId,threadId:'S2'});if(turns.length===3)emit(x);}
else if(x.type==='interrupt'&&x.turnId===turns[1]?.turnId)emit(turns[1]);});`;
const rows=[];
for(const variant of ['original','pinned'])for(const mode of ['session','thread','collision']){
 const code=fs.readFileSync(path.join(lab,variant+'-observed.js.txt'),'utf8');
 const base=pathToFileURL(path.join(lab,'source/src/runtime/workers/generic-jsonl-worker.js'));
 const rebased=code.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>`from "${new URL(p,base).href}"`);
 const create=(await import(esm(rebased))).createGenericJsonlWorker;
 const log=path.join(lab,'ordered-'+variant+'-'+mode+'.jsonl');fs.writeFileSync(log,'',{flag:'wx'});
 const w=await create({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:lab});
 const events=[],wait=p=>Promise.race([p,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('timeout')),5000);t.unref();})]);
 const observe=(h,label)=>h.completion.then(v=>{events.push({label,outcome:'resolved',sessionId:v.sessionId,threadId:v.threadId});return v;},e=>{events.push({label,outcome:'rejected',error:e.message});return null;});
 try{
  const start=await w.start(),a=await w.submitTurn({text:'T1'}),b=await w.submitTurn({text:'T2'}),pa=observe(a,'T1'),pb=observe(b,'T2');
  const both=await w.inspect();await wait(pa);const afterT1=await w.inspect();assert.deepEqual(afterT1.pendingKeys,[b.turnId]);
  await w.interrupt({turnId:b.turnId});await wait(pb);const afterT2=await w.inspect();assert.equal(afterT2.pendingKeys.length,0);
  const c=await w.submitTurn({text:'T3'});await wait(observe(c,'T3'));const afterT3=await w.inspect();
  const wire=fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse),submits=wire.filter(e=>e.kind==='input'&&e.value.type==='turn');
  assert.equal(submits.length,3);if(variant==='pinned')assert.equal(submits[2].value.sessionId,start.sessionId);
  rows.push({variant,mode,start,both,afterT1,afterT2,afterT3,events,wire});
 }finally{await w.close();}
}
fs.writeFileSync(path.join(lab,'ordered-observations.json'),JSON.stringify({shimSha256:sha(shim),control:'Synthetic interrupt releases T2; it has no cancellation semantics in this shim.',rows},null,2)+'\n',{flag:'wx'});
console.log('ordered cases',rows.length);
