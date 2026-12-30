import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const sha=b=>createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=s=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const original=read(gp),pinned=read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'));
const anchor='if (closed) throw new Error("Worker process is closed.");\n      const turnId';
assert.equal(pinned.split(anchor).length,2);
const guarded=pinned.replace(anchor,'if (!sessionId) throw new Error("Worker must start before submission.");\n      '+anchor);
// The guard is a hypothetical in-memory variant. It is not a product change.
const shim=`const rl=require('node:readline').createInterface({input:process.stdin}),mode=process.argv[1],log=process.argv[2],turns=new Map();
rl.on('line',l=>{const x=JSON.parse(l);require('node:fs').appendFileSync(log,JSON.stringify({type:x.type,turnId:x.turnId,sessionId:x.sessionId})+'\\n');if(x.type==='turn'){turns.set(x.turnId,x);return;}
if(x.type!=='interrupt')return;const t=turns.get(x.turnId);if(!t)return;
const m={type:'completion',turnId:t.turnId,status:'completed',text:'ok'};
if(mode==='current')m.sessionId=x.sessionId;if(mode==='conflict')m.sessionId='S2';
console.log(JSON.stringify(m));});`;
const rows=[],manifest={original:sha(original),pinned:sha(pinned),guarded:sha(guarded),shim:sha(shim)};
for(const [variant,code] of Object.entries({original,pinned,guarded})){
 const anchor=variant==='original'?'malformedProtocolLines };':'malformedProtocolLines, pendingCount: pending.size };';
 assert.equal(code.split(anchor).length,2);
 const observed=code.replace(anchor,anchor.replace(' };',', pendingKeys:[...pending.keys()] };'));
 manifest[variant+'Observed']=sha(observed);
 const {createGenericJsonlWorker}=await import(esm(rebase(observed)));
 for(const order of ['start-first','submit-start-complete','submit-complete-start'])for(const mode of ['omitted','current','conflict']){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-wire-')),log=path.join(tmp,'wire.jsonl');
  const w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:src});
  const row={variant,order,mode,events:[]};
  const snap=async label=>{const s=await w.inspect();row.events.push({label,session:s.sessionId,pending:s.pendingKeys});};
  const settle=h=>h.completion.then(v=>({status:'resolved',session:v.sessionId}),e=>({status:'rejected',error:e.message}));
  try{
   if(order==='start-first')row.started=await w.start();
   let h;
   try{h=await w.submitTurn({text:'T1'});row.submitted=true;}catch(e){row.submitted=false;row.error=e.message;}
   if(h){
    const completion=settle(h);await snap('submitted');
    if(order==='submit-start-complete')row.started=await w.start();
    await w.interrupt({turnId:h.turnId});row.result=await completion;await snap('completed');
   }
   if(order==='submit-complete-start'||!row.started)row.started=await w.start();
   const next=await w.submitTurn({text:'T2'}),done=settle(next);await snap('T2-submitted');
   await w.interrupt({turnId:next.turnId});row.next=await done;await snap('T2-completed');
   rows.push(row);
  }finally{await w.close();row.wire=fs.existsSync(log)?fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];fs.rmSync(tmp,{recursive:true,force:true});}
 }
}
fs.writeFileSync(path.join(dir,'H09-F02-start-wire-observations.json'),JSON.stringify({manifest,scope:'Direct adapter; inspect-only pending instrumentation. Guarded is an in-memory proposed pre-submit guard.',rows},null,2)+'\n',{flag:'wx'});
console.log('start cases',rows.length);
