import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h08-checkout-'));
const clone=path.join(temp,'clone'),work=path.join(temp,'plain-worker-plain_5c1ba0f0-084c-4f6d-b39a-1cf81c39af23','worktree');
const rows=[];
function git(args){const r=spawnSync('git',args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});return {status:r.status,stderr:(r.stderr??r.error?.message??'').replaceAll(temp,'[temp]').replaceAll(root,'[repository]')};}
try{
 const c=git(['clone','--local','--no-checkout','--quiet','--',root,clone]);if(c.status!==0)throw Error(JSON.stringify(c));
 fs.mkdirSync(path.dirname(work),{recursive:true});
 for(const enabled of [false,true]){
  const r=git(['-C',clone,'-c','core.longpaths='+enabled,'worktree','add','--detach','--',work,'HEAD']);
  rows.push({longpaths:enabled,...r,worktreeExists:fs.existsSync(path.join(work,'.git'))});
  if(r.status===0)git(['-C',clone,'worktree','remove','--force',work]);
  else git(['-C',clone,'worktree','prune']);
 }
 fs.writeFileSync(path.join(dir,'H08-F02-checkout-probe.json'),JSON.stringify({scope:'Isolated local clone, current HEAD, comparable worktree path. Does not establish original server stderr.',worktreePathLength:work.length,rows},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(rows.map(({status,longpaths,stderr})=>({status,longpaths,stderr:stderr.slice(0,500)}))));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
