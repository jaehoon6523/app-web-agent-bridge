import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..'),src=path.join(root,'.agent-controller/H08-F02-source');
const {GitChangeWorkspace}=await import(pathToFileURL(path.join(src,'src/repository/git-change-workspace.js')).href);
const {ArtifactStore}=await import(pathToFileURL(path.join(src,'src/evidence/artifact-store.js')).href);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h08-capture-')),clone=path.join(temp,'clone'),work=path.join(temp,'plain-worker-plain_0990f06f-5095-4488-9cbd-c2587126c90e','worktree');
function git(args){const r=spawnSync('git',args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});if(r.status!==0)throw Error((r.stderr??r.error?.message??'git failed').replaceAll(temp,'[temp]'));return r.stdout;}
try{
 git(['clone','--local','--no-checkout','--quiet','--',root,clone]);
 git(['-C',clone,'config','core.longpaths','true']);fs.mkdirSync(path.dirname(work),{recursive:true});
 git(['-C',clone,'worktree','add','--detach','--',work,'HEAD']);
 const w=new GitChangeWorkspace({workspaceRoot:work,baseCommit:git(['-C',clone,'rev-parse','HEAD']).trim(),targetRoot:clone,artifactStore:new ArtifactStore(path.join(temp,'artifacts'))});
 fs.writeFileSync(path.join(work,'h08-probe.txt'),'synthetic change\n');
 const rows=[];
 for(const enabled of [false,true]){
  git(['-C',clone,'config','core.longpaths',String(enabled)]);
  try{const c=w.capture({allowUnchanged:true});rows.push({longpaths:enabled,status:'captured',files:c.changedFiles,sha256:c.artifact.sha256});}
  catch(e){rows.push({longpaths:enabled,status:'rejected',error:e.message.replaceAll(temp,'[temp]')});}
 }
 w.cleanup();
 fs.writeFileSync(path.join(dir,'H08-F02-capture-probe.json'),JSON.stringify({scope:'Isolated clone; checkout with longpaths enabled, then capture with setting disabled and enabled. Comparable path, current HEAD.',rows},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(rows.map(r=>({longpaths:r.longpaths,status:r.status,tooLong:r.error?.includes('Filename too long')}))));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
