import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source'),gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n'),sha=s=>createHash('sha256').update(s).digest('hex');
const original=read(gp),pinned=read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'));
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin}),[mode,log]=process.argv.slice(1),turns=new Map();
const record=(direction,message)=>fs.appendFileSync(log,JSON.stringify({direction,message})+'\\n');
rl.on('line',l=>{const x=JSON.parse(l);record('in',{type:x.type,turnId:x.turnId,sessionId:x.sessionId,text:x.text});if(x.type==='turn'){turns.set(x.turnId,x);return;}
if(x.type!=='interrupt')return;const t=turns.get(x.turnId),m={type:'completion',turnId:x.turnId,status:'completed',text:'ok'};
if(t.text==='T1')m.sessionId='S2';else if(mode==='explicit')m.sessionId=t.sessionId;
record('out',m);console.log(JSON.stringify(m));});`;
const rows=[];
for(const [variant,raw] of Object.entries({original,pinned}))for(const mode of ['omitted','explicit']){
 const anchor=variant==='original'?'malformedProtocolLines };':'malformedProtocolLines, pendingCount: pending.size };';
 assert.equal(raw.split(anchor).length,2);const observed=raw.replace(anchor,anchor.replace(' };',', pendingKeys:[...pending.keys()] };'));
 const code=observed.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
 const {createGenericJsonlWorker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-overlap-')),log=path.join(tmp,'wire.jsonl');
 const w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:src});
 const events=[],snap=async label=>{const s=await w.inspect();events.push({label,session:s.sessionId,pending:s.pendingKeys});};
 const settle=h=>h.completion.then(v=>({status:'resolved',session:v.sessionId}),e=>({status:'rejected',error:e.message}));
 try{
  await w.start();const a=await w.submitTurn({text:'T1'}),b=await w.submitTurn({text:'T2'}),ad=settle(a),bd=settle(b);await snap('both-submitted');
  await w.interrupt({turnId:a.turnId});const first=await ad;await snap('T1-completed');
  const c=await w.submitTurn({text:'T3'}),cd=settle(c);await snap('T3-submitted');
  await w.interrupt({turnId:b.turnId});const second=await bd;await snap('T2-completed');
  await w.interrupt({turnId:c.turnId});const third=await cd;await snap('T3-completed');
  if(variant==='pinned'){assert.equal(first.status,'rejected');assert.equal(second.status,'resolved');assert.equal(second.session,events[0].session);}
  else {assert.equal(first.session,'S2');assert.equal(second.session,mode==='omitted'?'S2':events[0].session);}
  rows.push({variant,mode,events,first,second,third,wire:fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse),loadedSha256:sha(code)});
 }finally{await w.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
fs.writeFileSync(path.join(dir,'H09-F02-overlap.json'),JSON.stringify({scope:'Direct adapters with two pending turns; T1 conflict precedes T3 submission and T2 completion.',shimSha256:sha(shim),rows},null,2)+'\n',{flag:'wx'});
console.log('overlap cases',rows.length);
