import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,'src/repository/git-change-workspace.js')).href);
const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
const real=cp.spawnSync,rows=[];
for(const scenario of ['unrelated-untracked','same-file']){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-race-')),target=path.join(tmp,'target'),work=path.join(tmp,'work');
 const git=(...a)=>cp.execFileSync('git',['-C',target,...a],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 let injected=false,created=false;
 try{
  fs.mkdirSync(target);git('init','--quiet');git('config','core.autocrlf','false');fs.writeFileSync(path.join(target,'file.txt'),'base\n');
  git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','core.hooksPath=','commit','--quiet','-m','base');
  const store=new ArtifactStore(path.join(tmp,'artifacts')),workspace=GitChangeWorkspace.create({targetRoot:target,workspaceRoot:work,artifactStore:store});created=true;
  fs.writeFileSync(path.join(work,'file.txt'),'reviewed\n');const capture=workspace.capture();
  cp.spawnSync=(command,args,options)=>{
   if(!injected&&command==='git'&&args.includes(target)&&args.includes('apply')&&args.includes('--index')&&!args.includes('--check')){
    injected=true;fs.writeFileSync(path.join(target,scenario==='same-file'?'file.txt':'external.txt'),'external\n');
   }
   return real(command,args,options);
  };syncBuiltinESMExports();
  let result,error;try{result=workspace.apply({capture,targetRoot:target});}catch(e){error=e.message;}
  cp.spawnSync=real;syncBuiltinESMExports();assert.ok(injected);
  if(scenario==='unrelated-untracked'){assert.ok(result);assert.equal(fs.readFileSync(path.join(target,'external.txt'),'utf8'),'external\n');}
  else{assert.ok(error);assert.equal(fs.readFileSync(path.join(target,'file.txt'),'utf8'),'external\n');}
  rows.push({scenario,injected,applied:!!result,error:error??null,indexMatchesCandidate:git('write-tree').toString().trim()===capture.candidateTree,
   targetState:GitChangeWorkspace.targetApplicationState({capture,targetRoot:target,artifactStore:store})});
 }finally{
  cp.spawnSync=real;syncBuiltinESMExports();
  if(created)git('worktree','remove','--force','--',work);fs.rmSync(tmp,{recursive:true,force:true});
 }
}
fs.writeFileSync(path.join(dir,'H03-F04-race.json'),JSON.stringify({scope:'Deterministic injected write immediately before git apply in disposable targets; no production repository touched.',rows},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(rows));
