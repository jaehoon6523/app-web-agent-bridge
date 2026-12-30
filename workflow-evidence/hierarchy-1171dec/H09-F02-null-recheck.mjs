import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n'),sha=s=>createHash('sha256').update(s).digest('hex');
const pinned=read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'));
const anchor='malformedProtocolLines, pendingCount: pending.size };';assert.equal(pinned.split(anchor).length,2);
const observed=pinned.replace(anchor,'malformedProtocolLines, pendingCount: pending.size, pendingKeys:[...pending.keys()] };');
const code=observed.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const {createGenericJsonlWorker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin}),[mode,log]=process.argv.slice(1),turns=new Map();
const record=(direction,message)=>fs.appendFileSync(log,JSON.stringify({direction,message})+'\\n');
rl.on('line',l=>{const x=JSON.parse(l);record('in',{type:x.type,turnId:x.turnId,sessionId:x.sessionId});if(x.type==='turn'){turns.set(x.turnId,x);return;}
if(x.type!=='interrupt')return;const t=turns.get(x.turnId);if(!t)return;const m={type:'completion',turnId:t.turnId,status:'completed',text:'ok'};
if(mode==='current')m.sessionId=x.sessionId;if(mode==='conflict')m.sessionId='S2';record('out',m);console.log(JSON.stringify(m));});`;
const rows=[];
for(const order of ['submit-start-complete','submit-complete-start'])for(const mode of ['omitted','current','conflict']){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-null-')),log=path.join(tmp,'wire.jsonl'),events=[];
 const w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:src});
 const snap=async label=>{const s=await w.inspect();events.push({label,session:s.sessionId,pending:s.pendingKeys});};
 const settle=h=>h.completion.then(v=>({status:'resolved',session:v.sessionId,thread:v.threadId}),e=>({status:'rejected',error:e.message}));
 try{
  await snap('before-submit');const h=await w.submitTurn({text:'T1'}),done=settle(h);await snap('submitted');
  if(order==='submit-start-complete'){await w.start();await snap('started');}
  await w.interrupt({turnId:h.turnId});const result=await done;await snap('completed');
  if(order==='submit-complete-start'){await w.start();await snap('started');}
  const h2=await w.submitTurn({text:'T2'}),done2=settle(h2);await snap('T2-submitted');await w.interrupt({turnId:h2.turnId});
  const next=await done2;await snap('T2-completed');
  if(mode==='omitted'&&order==='submit-start-complete'){assert.equal(result.session,null);assert.equal(events.find(e=>e.label==='completed').session,null);}
  if(mode==='current'&&order==='submit-start-complete'){assert.equal(result.status,'rejected');assert.ok(events.find(e=>e.label==='completed').session);}
  rows.push({order,mode,events,result,next,wire:fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse)});
 }finally{await w.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
fs.writeFileSync(path.join(dir,'H09-F02-null-recheck.json'),JSON.stringify({scope:'Pinned direct adapter; synthetic wire, exact completion and internal snapshots.',pinnedSha256:sha(pinned),loadedSha256:sha(code),shimSha256:sha(shim),rows},null,2)+'\n',{flag:'wx'});
console.log('null recheck cases',rows.length);
