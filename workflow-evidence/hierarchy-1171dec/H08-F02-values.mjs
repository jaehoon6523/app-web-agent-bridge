import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H08-F02-source');
const gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=s=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const shim=`const rl=require('node:readline').createInterface({input:process.stdin}),mode=process.argv[1];
rl.on('line',l=>{const x=JSON.parse(l);if(x.type!=='turn')return;
const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:'ok'};
if(mode==='zero')m.sessionId=0;if(mode==='false')m.sessionId=false;if(mode==='empty')m.sessionId='';
if(mode==='number')m.sessionId=42;if(mode==='masked-number')m.threadId=42;
if(mode==='masked-false')m.threadId=false;if(mode==='alias-conflict')m.threadId='S2';
if(mode==='empty-status')m.status='';if(mode==='bad-status')m.status='failed';
console.log(JSON.stringify(m));});`;
const rows=[];
for(const [variant,code] of Object.entries({original:read(gp),pinned:read(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'))})){
 const {createGenericJsonlWorker}=await import(esm(rebase(code)));
 for(const mode of ['zero','false','empty','number','masked-number','masked-false','alias-conflict','empty-status','bad-status']){
  const w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode],workspaceRoot:src});
  try{
   const started=await w.start(),h=await w.submitTurn({text:'probe'});
   const result=await h.completion.then(v=>({status:'resolved',session:v.sessionId,thread:v.threadId}),e=>({status:'rejected',error:e.message}));
   rows.push({variant,mode,started:started.sessionId,result,after:(await w.inspect()).sessionId});
  }finally{await w.close();}
 }
}
fs.writeFileSync(path.join(dir,'H08-F02-values-observations.json'),JSON.stringify({shimSha256:createHash('sha256').update(shim).digest('hex'),rows},null,2)+'\n',{flag:'wx'});
console.log('value cases',rows.length);
