import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const sha=b=>createHash('sha256').update(b).digest('hex'),gp=path.join(src,'src/runtime/workers/generic-jsonl-worker.js');
const pinned=fs.readFileSync(path.join(dir,'H06-F02-snapshot/pinned-generic.js.txt'),'utf8').replaceAll('\r\n','\n');
const code=pinned.replace(/from (["'])(\.\.?\/[^"']+)\1/gu,(_,q,p)=>'from "'+new URL(p,pathToFileURL(gp)).href+'"');
const {createGenericJsonlWorker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,'src/repository/git-change-workspace.js')).href);
const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-write-')),repo=path.join(temp,'repo'),work=path.join(temp,'work'),control=path.join(temp,'control');
const events=[],note=(event,data={})=>events.push({event,...data});
// Prediction: rejecting a completion and closing the direct child do not revoke descendant filesystem access.
const descendant=`const fs=require('node:fs'),path=require('node:path'),[d,work]=process.argv.slice(1);
fs.writeFileSync(path.join(d,'ready'),'ready');
const t=setInterval(()=>{if(fs.existsSync(path.join(d,'stop'))){clearInterval(t);return;}
if(fs.existsSync(path.join(d,'release'))){fs.writeFileSync(path.join(work,'late.txt'),'late descendant write');clearInterval(t);}},15);
setTimeout(()=>clearInterval(t),7000).unref();`;
const shim=`const fs=require('node:fs'),{spawn}=require('node:child_process'),rl=require('node:readline').createInterface({input:process.stdin});
const [d,code,work]=process.argv.slice(1);spawn(process.execPath,['-e',code,d,work],{stdio:'ignore',detached:true,windowsHide:true}).unref();
rl.on('line',l=>{const x=JSON.parse(l);if(x.type==='turn')console.log(JSON.stringify({type:'completion',turnId:x.turnId,sessionId:'S2',status:'completed',text:'{}'}));});`;
const wait=async fn=>{const end=Date.now()+4000;while(!fn()){if(Date.now()>end)throw Error('probe deadline');await new Promise(r=>setTimeout(r,15));}};
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
const git=(cwd,args)=>execFileSync('git',['-C',cwd,...args],{windowsHide:true});
let w,workspace;
try{
 fs.mkdirSync(repo);fs.mkdirSync(control);git(repo,['init','--quiet','--template=']);fs.writeFileSync(path.join(repo,'base.txt'),'base\n');
 git(repo,['add','.']);git(repo,['-c','user.name=Fixture','-c','user.email=fixture@localhost','-c','commit.gpgsign=false','commit','--quiet','-m','base']);
 const store=new ArtifactStore(path.join(temp,'artifacts'));
 workspace=GitChangeWorkspace.create({targetRoot:repo,workspaceRoot:work,artifactStore:store});
 w=await createGenericJsonlWorker({provider:'qwen',executablePath:process.execPath,args:['-e',shim,control,descendant,work],workspaceRoot:work});
 const pid=(await w.inspect()).pid;await w.start();await wait(()=>fs.existsSync(path.join(control,'ready')));
 const h=await w.submitTurn({text:'T1'});let rejected=false;
 try{await h.completion;}catch(e){rejected=true;note('completion-rejected',{reason:e.message});}
 assert.ok(rejected);note('close-request');const closing=w.close();
 await wait(()=>!alive(pid));note('direct-child-exited');
 const before=workspace.capture({allowUnchanged:true});note('diagnostic-capture-before',{tree:before.candidateTree,files:before.changedFiles,sha256:before.artifact.sha256});
 fs.writeFileSync(path.join(control,'release'),'go');await wait(()=>fs.existsSync(path.join(work,'late.txt')));
 note('late-write',{sha256:sha(fs.readFileSync(path.join(work,'late.txt')))});
 await closing;note('close-confirmed');
 const after=workspace.capture({allowUnchanged:true});note('diagnostic-capture-after',{tree:after.candidateTree,files:after.changedFiles,sha256:after.artifact.sha256});
 assert.ok(after.changedFiles.includes('late.txt'));assert.ok(!before.changedFiles.includes('late.txt'));
 fs.writeFileSync(path.join(dir,'H09-F02-write-boundary.json'),JSON.stringify({scope:'Pinned direct adapter, synthetic owned descendant. Captures are diagnostic calls, not service candidate persistence.',shimSha256:sha(shim),descendantSha256:sha(descendant),pinnedSha256:sha(pinned),events},null,2)+'\n',{flag:'wx'});
}finally{
 if(fs.existsSync(control))fs.writeFileSync(path.join(control,'stop'),'stop');
 if(w)await w.close().catch(()=>{});
 if(workspace)workspace.cleanup();
 fs.rmSync(temp,{recursive:true,force:true});
}
