import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,'src/repository/git-change-workspace.js')).href);
const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-separate-')),target=path.join(tmp,'target'),workers=[];
try{
 fs.mkdirSync(target);const git=(...args)=>execFileSync('git',['-C',target,...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 git('init','--quiet');git('config','core.autocrlf','false');fs.writeFileSync(path.join(target,'file.txt'),'base\n');
 git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','core.hooksPath=','commit','--quiet','-m','base');
 const store=new ArtifactStore(path.join(tmp,'artifacts'));
 for(const n of [1,2])workers.push(GitChangeWorkspace.create({targetRoot:target,workspaceRoot:path.join(tmp,'worker'+n),artifactStore:store}));
 fs.writeFileSync(path.join(workers[0].root,'file.txt'),'first\n');fs.writeFileSync(path.join(workers[0].root,'first.txt'),'first\n');
 fs.writeFileSync(path.join(workers[1].root,'file.txt'),'second\n');fs.writeFileSync(path.join(workers[1].root,'second.txt'),'second\n');
 const captures=workers.map(w=>w.capture());
 assert.deepEqual(captures[0].changedFiles,['file.txt','first.txt']);assert.deepEqual(captures[1].changedFiles,['file.txt','second.txt']);
 assert.equal(captures[0].baseCommit,captures[1].baseCommit);
 const out={scope:'Separate worktrees at the same base; direct GitChangeWorkspace control, no audit service or approval.',captures:captures.map(c=>({baseCommit:c.baseCommit,tree:c.candidateTree,files:c.changedFiles,sha256:c.artifact.sha256}))};
 fs.writeFileSync(path.join(dir,'H09-F02-separated-observations.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 console.log('separate control passed');
}finally{for(const w of workers.reverse())execFileSync('git',['-C',target,'worktree','remove','--force','--',w.root],{windowsHide:true});fs.rmSync(tmp,{recursive:true,force:true});}
