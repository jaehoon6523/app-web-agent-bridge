import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {createRegisteredCodeWorker}=await import(pathToFileURL(path.join(src,'src/runtime/workers/registry.js')).href);
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin}),[mode,log]=process.argv.slice(1);
rl.on('line',l=>{const x=JSON.parse(l);fs.appendFileSync(log,JSON.stringify({event:'wire-'+x.type,sessionId:x.sessionId})+'\\n');if(x.type==='turn')console.log(JSON.stringify({type:'completion',turnId:x.turnId,sessionId:mode==='conflict'?'OTHER':x.sessionId,status:'completed',text:'ok'}));});`;
const rows=[];
for(const mode of ['success','persist-failure','conflict']){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-registry-')),log=path.join(tmp,'wire.jsonl'),events=[];
 const note=event=>{events.push({event});fs.appendFileSync(log,JSON.stringify({event})+'\n');};
 const w=await createRegisteredCodeWorker({workerConfig:{provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log]},
  workspace:{root:tmp,capture:()=>{note('capture');return {synthetic:true};}},
  persistThreadId:async()=>{note('persist-thread');if(mode==='persist-failure')throw Error('fixture persistence failure');},
  persistCapture:async()=>note('persist-capture')});
 let outcome;
 try{const h=await w.submitTurn({text:'fixture'});await h.completion;outcome='resolved';}
 catch(e){outcome=e.message;}
 finally{await w.close();}
 const wire=fs.existsSync(log)?fs.readFileSync(log,'utf8').trim().split('\n').map(l=>JSON.parse(l)):[];
 if(mode==='success')assert.deepEqual(wire.map(x=>x.event),['persist-thread','wire-turn','capture','persist-capture']);
 else if(mode==='persist-failure')assert.deepEqual(wire.map(x=>x.event),['persist-thread']);
 else assert.deepEqual(wire.map(x=>x.event),['persist-thread','wire-turn','capture','persist-capture']);
 rows.push({mode,outcome,wire});fs.rmSync(tmp,{recursive:true,force:true});
}
fs.writeFileSync(path.join(dir,'H09-F02-registry-observations.json'),JSON.stringify({scope:'Fixed registered generic adapter; synthetic JSONL and capture/persistence callbacks.',shimSha256:createHash('sha256').update(shim).digest('hex'),rows},null,2)+'\n',{flag:'wx'});
console.log('registry cases',rows.length);
