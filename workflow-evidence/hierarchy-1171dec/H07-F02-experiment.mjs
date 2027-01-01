import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const dir=path.dirname(fileURLToPath(import.meta.url)),lab=path.join(dir,'H07-F02-lab'),src=path.join(lab,'source');
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const original=fs.readFileSync(path.join(src,'src/runtime/workers/generic-jsonl-worker.js'),'utf8').replaceAll('\r\n','\n');
const pinned=fs.readFileSync(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'),'utf8').replaceAll('\r\n','\n');
assert.equal(original,execFileSync('git',['show',base+':src/runtime/workers/generic-jsonl-worker.js'],{encoding:'utf8'}).replaceAll('\r\n','\n'));
assert.equal(sha(pinned),JSON.parse(fs.readFileSync(path.join(dir,'H06-F02-snapshot/manifest.json'))).variants.pinned.genericSha256);
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b);};
const asModule=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const variants={};
for(const [name,code] of Object.entries({original,pinned})){
 const inspectEnd=name==='pinned'?'malformedProtocolLines, pendingCount: pending.size };':'malformedProtocolLines };';
 const instrumented=once(code,inspectEnd,inspectEnd.replace(' };',', pendingKeys:[...pending.keys()] };'));
 fs.writeFileSync(path.join(lab,name+'-instrumentation.diff.txt'),'Only inspect() return adds pendingKeys:[...pending.keys()].\n');
 const rebased=instrumented.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>`from "${new URL(p,pathToFileURL(path.join(src,'src/runtime/workers/generic-jsonl-worker.js'))).href}"`);
 variants[name]=(await import(asModule(rebased))).createGenericJsonlWorker;
}
// The synthetic provider writes received JSONL to a separate file and emits completions
// only when the required submissions have arrived. No sleeps determine ordering.
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});
const [mode,log]=process.argv.slice(1), turns=[];
const record=(kind,value)=>fs.appendFileSync(log,JSON.stringify({kind,value})+'\\n');
function emit(x,fields={}){const m={type:'completion',turnId:x.turnId,sessionId:x.sessionId,status:'completed',text:'{}',...fields};
 if(mode==='missing'){delete m.sessionId;delete m.status;}
 record('completion',m);console.log(JSON.stringify(m));}
rl.on('line',line=>{const x=JSON.parse(line);record('input',x);if(x.type!=='turn')return;turns.push(x);
 if(turns.length===2){const [a,b]=turns; const fields=mode==='session'?{sessionId:'S2'}:mode==='thread'?{threadId:'S2'}:mode==='collision'?{sessionId:a.sessionId,threadId:'S2'}:{};
 if(mode==='reverse'){emit(b);emit(a);}else if(mode==='reverse-conflict'){emit(b);emit(a,{sessionId:'S2'});}else{emit(a,fields);if(mode==='duplicate')emit(a);}
 }else if(turns.length===3){if(mode==='late-duplicate')emit(turns[0],{sessionId:'S2'});if(!['reverse','reverse-conflict'].includes(mode))emit(turns[1]);emit(x);}});`;
const timeout=p=>Promise.race([p,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('probe timeout')),5000);t.unref();})]);
const observations=[];
const lateOnly=process.argv.includes('--late-only');
for(const [variant,create] of Object.entries(variants))for(const mode of (lateOnly?['late-duplicate']:['normal','collision','session','thread','reverse','reverse-conflict','duplicate','missing'])){
 const log=path.join(lab,variant+'-'+mode+'.jsonl');fs.writeFileSync(log,'',{flag:'wx'});
 const worker=await create({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:src});
 const row={variant,mode,events:[]};const snapshot=async label=>row.events.push({label,...await worker.inspect()});
 const observe=(h,label)=>h.completion.then(v=>{row.events.push({label,settled:'resolved',result:v});return v;},e=>{row.events.push({label,settled:'rejected',error:e.message});return null;});
 try{
  row.start=await worker.start();const a=await worker.submitTurn({text:'T1'}),b=await worker.submitTurn({text:'T2'});
  const pa=observe(a,'T1'),pb=observe(b,'T2');await snapshot('both-submitted');
  assert.equal(row.events.at(-1).pendingKeys.length,2);
  if(mode.startsWith('reverse')){await timeout(pb);await snapshot('after-T2');await timeout(pa);await snapshot('after-T1');}
  else{await timeout(pa);await snapshot('after-T1');}
  const c=await worker.submitTurn({text:'T3'}),pc=observe(c,'T3');
  await timeout(Promise.all([pa,pb,pc]));await snapshot('all-settled');
  const wire=fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse);row.wire=wire;
  assert.equal(wire.filter(x=>x.kind==='input'&&x.value.type==='turn').length,3);
  assert.equal(row.events.at(-1).pendingKeys.length,0);
  if(!mode.startsWith('reverse'))assert.ok(row.events.find(e=>e.label==='after-T1').pendingKeys.includes(b.turnId));
 }finally{await worker.close();}
 observations.push(row);
}
fs.writeFileSync(path.join(lab,lateOnly?'late-observations.json':'direct-observations.json'),JSON.stringify({base,node:process.version,shimSha256:sha(shim),originalSha256:sha(original),pinnedSha256:sha(pinned),instrumentation:'inspect return only; no service callbacks in direct adapter',observations},null,2)+'\n',{flag:'wx'});
console.log('direct cases',observations.length);
