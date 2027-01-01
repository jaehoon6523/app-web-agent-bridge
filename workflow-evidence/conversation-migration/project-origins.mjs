import fs from 'node:fs';
import path from 'node:path';
import {conversationRoot} from '../../src/conversation-store.js';

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const root=conversationRoot(path.resolve('.agent-controller'));
const {records,roots}=read(path.join(root,'migration.json'));
const origins={},pending=new Map(),ambiguous=[];
for(const row of records){
  const projects=new Set();
  for(const index of row.origins){
    const git=path.join(roots[index],row.name,'worktree','.git');
    if (!fs.existsSync(git) || !fs.lstatSync(git).isFile()) continue;
    const ref=fs.readFileSync(git,'utf8').trim().replaceAll('\\','/');
    const project=/^gitdir: (.+)\/\.git\/worktrees\/[^/]+$/u.exec(ref)?.[1];
    if(project && path.isAbsolute(project)) projects.add(project);
  }
  if(projects.size>1){ ambiguous.push(row.id); continue; }
  if(projects.size===1) origins[row.id]={project:[...projects][0],basis:'GIT_WORKTREE'};
  else {
    const run=read(path.join(root,row.live?'':'history',row.name,'run.json'));
    const source=run.crossReviewSourceRunId ?? run.sourceRunId;
    if (source) pending.set(row.id,source);
  }
}
for(let i=0;i<records.length;i++){
  let changed=false;
  for(const [id,source] of pending) if(origins[source]){
    origins[id]={project:origins[source].project,basis:'SOURCE_RUN',source};
    pending.delete(id);
    changed=true;
  }
  if(!changed) break;
}
if(process.argv.includes('--write')) fs.writeFileSync(path.join(root,'conversation-origins.json'),
  JSON.stringify(origins,null,2),{flag:'wx',mode:0o600,flush:true});
console.log(JSON.stringify({classified:Object.keys(origins).length,git:Object.values(origins).filter(o=>o.basis==='GIT_WORKTREE').length,
  projects:new Set(Object.values(origins).map(o=>o.project)).size,ambiguous:ambiguous.length}));
