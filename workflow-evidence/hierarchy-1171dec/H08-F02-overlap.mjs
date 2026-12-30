import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H08-F02-source');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=s=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});const log=process.argv[1],ts=new Map();let first;
function emit(t,s){console.log(JSON.stringify({type:'completion',turnId:t.turnId,sessionId:s,status:'completed',text:'ok'}));}
rl.on('line',l=>{const x=JSON.parse(l);fs.appendFileSync(log,JSON.stringify(x)+'\\n');if(x.type==='turn'){ts.set(x.turnId,x);if(!first)first=x;return;}
if(x.type==='interrupt'){const t=ts.get(x.turnId);if(!t)return;if(t===first)emit(t,'S2');else {emit(first,'S2');emit(t,t.sessionId);}}});`;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h08-overlap-')),rows=[];
try{
 for(const [variant,code] of Object.entries({original:read(gp),pinned:read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'))})){
  const {createGenericJsonlWorker}=await import(esm(rebase(code)));
  for(const order of ['T3-before-T2','T3-after-T2']){
   const log=path.join(tmp,variant+order+'.jsonl');
   const w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,log],workspaceRoot:src});
   const observe=h=>h.completion.then(v=>({status:'resolved',session:v.sessionId}),e=>({status:'rejected',error:e.message}));
   const row={variant,order};
   try{
    row.started=await w.start();const a=await w.submitTurn({text:'T1'}),pa=observe(a),b=await w.submitTurn({text:'T2'}),pb=observe(b);
    await w.interrupt({turnId:a.turnId});row.T1=await pa;row.afterT1=(await w.inspect()).sessionId;
    if(order==='T3-after-T2'){await w.interrupt({turnId:b.turnId});row.T2=await pb;}
    const c=await w.submitTurn({text:'T3'}),pc=observe(c);
    if(order==='T3-before-T2'){await w.interrupt({turnId:b.turnId});row.T2=await pb;}
    await w.interrupt({turnId:c.turnId});row.T3=await pc;row.after=(await w.inspect()).sessionId;
    row.wire=read(log).trim().split('\n').map(JSON.parse).map(({type,turnId,sessionId})=>({type,turnId,sessionId}));
    rows.push(row);
   }finally{await w.close();}
  }
 }
 fs.writeFileSync(path.join(dir,'H08-F02-overlap-observations.json'),JSON.stringify({shimSha256:sha(shim),scope:'Uninstrumented direct adapter; interrupt signals release synthetic completions and duplicate.',rows},null,2)+'\n',{flag:'wx'});
 console.log('overlap cases',rows.length);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
