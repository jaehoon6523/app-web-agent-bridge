import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const src=path.join(root,'.agent-controller/H08-F02-source');
const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const git=(cwd,args)=>execFileSync('git',['-C',cwd,...args],{windowsHide:true,maxBuffer:64*1024*1024});
const files=['src/runtime/workers/generic-jsonl-worker.js','src/runtime/workers/registry.js','src/runtime/workers/contract.js','src/orchestration/code-change-service.js','src/repository/git-change-workspace.js','src/runtime/code-change-worker.js'];
const manifest={base,node:process.version,platform:process.platform,files:{},variants:{}};
for(const f of files){
 const actual=fs.readFileSync(path.join(src,f)),fixed=git(root,['show',base+':'+f]);
 assert.equal(read(path.join(src,f)),fixed.toString('utf8').replaceAll('\r\n','\n'));
 manifest.files[f]={extracted:sha(actual),git:sha(fixed),normalized:sha(read(path.join(src,f)))};
}
const gp=path.join(src,files[0]),rp=path.join(src,files[1]);
const pinnedPath=path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt');
const pinned=read(pinnedPath);
assert.equal(sha(pinned),JSON.parse(read(path.join(dir,'H06-F02-snapshot/manifest.json'))).variants.pinned.genericSha256);
const esm=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rebase=(s,f)=>s.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(f)).href+'"');
const variants={};
for(const [name,code] of Object.entries({original:read(gp),pinned})){
 const anchor=name==='original'?'malformedProtocolLines };':'malformedProtocolLines, pendingCount: pending.size };';
 assert.equal(code.split(anchor).length,2);
 const observed=code.replace(anchor,anchor.replace(' };',', pendingKeys:[...pending.keys()] };'));
 // The only instrumentation is the inspect return value.
 manifest.variants[name]={source:sha(code),observed:sha(observed),instrumentation:{before:anchor,after:anchor.replace(' };',', pendingKeys:[...pending.keys()] };')}};
 const url=esm(rebase(code,gp));
 const reg=rebase(read(rp),rp).replace(new URL('./generic-jsonl-worker.js',pathToFileURL(rp)).href,url);
 variants[name]={direct:(await import(esm(rebase(observed,gp)))).createGenericJsonlWorker,
  registered:(await import(esm(reg))).createRegisteredCodeWorker};
}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h08-probe-'));
const shim=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});
const [mode,log]=process.argv.slice(1), turns=new Map();
rl.on('line',line=>{const x=JSON.parse(line);fs.appendFileSync(log,JSON.stringify({kind:'input',value:x})+'\\n');
if(x.type==='turn'){turns.set(x.turnId,x);return;}
if(x.type!=='interrupt')return;
const t=turns.get(x.turnId);if(!t)return;
let m={type:'completion',turnId:t.turnId,status:'completed',text:'{}'};
if(mode==='submitted')m.sessionId=t.sessionId;
if(mode==='started')m.sessionId=x.sessionId;
if(mode==='conflict')m.sessionId='S2';
if(mode==='empty') {m.sessionId='';m.threadId='';}
if(mode==='alias') {m.sessionId=t.sessionId;m.threadId='S2';}
if(mode==='number')m.sessionId=42;
if(mode==='invalid') {m.sessionId='S2';m.text=42;}
if(mode==='missing')delete m.status;
fs.appendFileSync(log,JSON.stringify({kind:'completion',value:m})+'\\n');console.log(JSON.stringify(m));});`;
const timeout=p=>Promise.race([p,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('probe timeout')),8000);t.unref();})]);
const direct=[];
try{
 for(const [variant,v] of Object.entries(variants))for(const mode of ['omitted','submitted','started','conflict','empty','alias','number','invalid','missing']){
  for(const startFirst of [false,true]){
   const log=path.join(temp,variant+'-'+mode+'-'+startFirst+'.jsonl');
   const w=await v.direct({provider:'qwen',executablePath:process.execPath,args:['-e',shim,mode,log],workspaceRoot:src});
   const row={variant,mode,startFirst,events:[]};
   const snap=async label=>{const s=await w.inspect();row.events.push({label,session:s.sessionId,pending:s.pendingKeys});};
   const observe=h=>h.completion.then(r=>({status:'resolved',session:r.sessionId,thread:r.threadId}),e=>({status:'rejected',error:e.message}));
   try{
    if(startFirst)row.started=await w.start();
    const a=await w.submitTurn({text:'T1'}),pa=observe(a);await snap('T1-submitted');
    if(!startFirst)row.started=await w.start();
    await w.interrupt({turnId:a.turnId});row.result=await timeout(pa);await snap('T1-settled');
    const b=await w.submitTurn({text:'T2'}),pb=observe(b);
    await w.interrupt({turnId:b.turnId});row.next=await timeout(pb);await snap('T2-settled');
   }finally{await w.close();}
   row.wire=read(log).trim().split('\n').map(JSON.parse);
   direct.push(row);
  }
 }
 const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,files[4])).href);
 const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
 const repo=path.join(temp,'repo');fs.mkdirSync(repo);
 git(repo,['init','--quiet','--template=']);git(repo,['config','core.autocrlf','false']);
 fs.writeFileSync(path.join(repo,'same.txt'),'base\n');git(repo,['add','.']);
 git(repo,['-c','user.name=Fixture','-c','user.email=fixture@localhost','-c','commit.gpgsign=false','commit','--quiet','-m','base']);
 const store=new ArtifactStore(path.join(temp,'artifacts'));
 const shared=GitChangeWorkspace.create({targetRoot:repo,workspaceRoot:path.join(temp,'shared'),artifactStore:store});
 const isolated=GitChangeWorkspace.create({targetRoot:repo,workspaceRoot:path.join(temp,'isolated'),artifactStore:store});
 const snapshot=w=>{const c=w.capture({allowUnchanged:true});return {status:git(w.root,['status','--porcelain=v1']).toString(),capture:c,patch:store.read(c.artifact.sha256).toString()};};
 const changes=[];
 try{
  changes.push({label:'initial',...snapshot(shared)});
  fs.writeFileSync(path.join(shared.root,'rejected.txt'),'T1 only\n');
  fs.writeFileSync(path.join(shared.root,'same.txt'),'T1 change\n');
  changes.push({label:'T1 rejected by synthetic identity check',...snapshot(shared)});
  fs.writeFileSync(path.join(shared.root,'accepted.txt'),'T2 only\n');
  fs.appendFileSync(path.join(shared.root,'same.txt'),'T2 change\n');
  changes.push({label:'T2 shared capture',...snapshot(shared)});
  fs.writeFileSync(path.join(isolated.root,'accepted.txt'),'T2 only\n');
  fs.appendFileSync(path.join(isolated.root,'same.txt'),'T2 change\n');
  changes.push({label:'T2 separate capture',...snapshot(isolated)});
 }finally{isolated.cleanup();shared.cleanup();}
 const result={manifest,shimSha256:sha(shim),scope:'Synthetic Node JSONL direct adapter; Git capture with explicitly shared or separate worktrees. No vendor CLI.',direct,changes,cleanup:'temporary worktrees removed'};
 fs.writeFileSync(path.join(dir,'H08-F02-experiments.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({direct:direct.length,changes:changes.length,manifest}));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
