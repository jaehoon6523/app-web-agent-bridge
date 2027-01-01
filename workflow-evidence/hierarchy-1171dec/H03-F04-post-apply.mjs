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
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-post-')),target=path.join(tmp,'target'),work=path.join(tmp,'work');
const git=(...a)=>cp.execFileSync('git',['-C',target,...a],{windowsHide:true,stdio:['ignore','pipe','pipe']});
const real=cp.spawnSync;let created=false,injected=false;
try{
 fs.mkdirSync(target);git('init','--quiet');git('config','core.autocrlf','false');fs.writeFileSync(path.join(target,'file.txt'),'base\n');
 git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','core.hooksPath=','commit','--quiet','-m','base');
 const store=new ArtifactStore(path.join(tmp,'artifacts')),workspace=GitChangeWorkspace.create({targetRoot:target,workspaceRoot:work,artifactStore:store});created=true;
 fs.writeFileSync(path.join(work,'file.txt'),'reviewed\n');const capture=workspace.capture();
 cp.spawnSync=(cmd,args,opts)=>{if(!injected&&cmd==='git'&&args.includes('write-tree')){injected=true;fs.writeFileSync(path.join(target,'file.txt'),'external\n');}return real(cmd,args,opts);};syncBuiltinESMExports();
 const result=workspace.apply({capture,targetRoot:target});cp.spawnSync=real;syncBuiltinESMExports();assert.ok(injected&&result);
 const state=GitChangeWorkspace.targetApplicationState({capture,targetRoot:target,artifactStore:store});
 assert.equal(git('write-tree').toString().trim(),capture.candidateTree);assert.equal(fs.readFileSync(path.join(target,'file.txt'),'utf8'),'external\n');assert.equal(state,'AMBIGUOUS');
 const row={scope:'Injected worktree write after git apply and before write-tree in a disposable Git target.',applied:true,indexMatchesCandidate:true,worktreeChanged:true,targetState:state};
 fs.writeFileSync(path.join(dir,'H03-F04-post-apply.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(row));
}finally{cp.spawnSync=real;syncBuiltinESMExports();if(created)git('worktree','remove','--force','--',work);fs.rmSync(tmp,{recursive:true,force:true});}
