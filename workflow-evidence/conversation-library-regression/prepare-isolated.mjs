import fs from 'node:fs/promises';
import {constants,existsSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {folderId,conversationRoot} from '../../src/conversation-store.js';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const controller=path.join(repo,'.agent-controller');
const source=conversationRoot(controller);
const migration=JSON.parse(await fs.readFile(path.join(source,'migration.json'),'utf8'));
const pointer=JSON.parse(await fs.readFile(path.join(controller,'conversation-store.json'),'utf8'));
if(migration.storeId!==pointer.storeId) throw new Error('SOURCE_STORE_ID_MISMATCH');
const temp=process.env.BRIDGE_CONVERSATION_TEMP_ROOT
  ? path.join(path.resolve(process.env.BRIDGE_CONVERSATION_TEMP_ROOT),'bridge-conversation-library-'+randomUUID())
  : path.join(os.tmpdir(),'bridge-conversation-library-'+randomUUID());
const workspace=path.join(temp,'workspace');
const store=path.join(temp,'store');
const controllerCopy=path.join(workspace,'.agent-controller');
await fs.mkdir(store,{recursive:true}); await fs.mkdir(controllerCopy,{recursive:true});
for(const name of ['migration.json','conversation-origins.json','conversation-labels.json']) {
  try {await fs.copyFile(path.join(source,name),path.join(store,name),constants.COPYFILE_EXCL);}
  catch(error){if(error.code!=='ENOENT') throw error;}
}
const ids=new Set(),runHashes=new Map(),sourceHashes=new Map();
let current=0,archived=0,missingTranscript=0,missingRun=0,legacy=0;
for(const isArchived of [false,true]) {
  const from=isArchived?path.join(source,'history'):source;
  const to=isArchived?path.join(store,'history'):store;
  let names=[]; try{names=await fs.readdir(from,{withFileTypes:true});}catch(error){if(error.code!=='ENOENT') throw error;}
  for(const entry of names) {
    const id=folderId(entry.name); if(!entry.isDirectory()||!id) continue;
    if(ids.has(id)) throw new Error('DUPLICATE_SOURCE_ID');
    ids.add(id); isArchived?archived++:current++;
    const oldDir=path.join(from,entry.name),newDir=path.join(to,entry.name);
    await fs.mkdir(newDir,{recursive:true});
    for(const name of ['run.json','transcript.jsonl','legacy-source.json']) {
      const src=path.join(oldDir,name),dest=path.join(newDir,name);
      try {const data=await fs.readFile(src); await fs.writeFile(dest,data,{flag:'wx',mode:0o600});
        if(name==='run.json'||name==='transcript.jsonl') {
          const key=`${isArchived?'history/':''}${entry.name}/${name}`;
          runHashes.set(key,createHash('sha256').update(data).digest('hex'));
          sourceHashes.set(key,createHash('sha256').update(data).digest('hex'));
        }
        if(name==='legacy-source.json') legacy++;
      } catch(error){if(error.code!=='ENOENT') throw error;}
    }
    try{await fs.access(path.join(oldDir,'transcript.jsonl'));}catch{missingTranscript++;}
    try{await fs.access(path.join(oldDir,'run.json'));}catch{missingRun++;}
  }
}
const manifestIds=new Set(migration.records.map(row=>row.id));
const manifestMissing=[...manifestIds].filter(id=>!ids.has(id)).length;
const supplemental=[...ids].filter(id=>!manifestIds.has(id)).length;
const originsPath=path.join(store,'conversation-origins.json');
const origins=JSON.parse(await fs.readFile(originsPath,'utf8'));
const git=Object.values(origins).filter(row=>row.basis==='GIT_WORKTREE').length;
const linked=Object.values(origins).filter(row=>row.basis==='SOURCE_RUN').length;
const projects=new Set(Object.values(origins).map(row=>row.project)).size;
await fs.writeFile(path.join(controllerCopy,'conversation-store.json'),JSON.stringify({root:store,storeId:migration.storeId}),{flag:'wx',mode:0o600});
await fs.writeFile(path.join(temp,'private.json'),JSON.stringify({workspace,controller:controllerCopy,store,storeId:migration.storeId,source,
  sourceHashes:Object.fromEntries(sourceHashes)}),{flag:'wx',mode:0o600});
const expectedHash=createHash('sha256').update([...ids].sort().join('\n')).digest('hex');
console.log(JSON.stringify({temp,records:ids.size,current,archived,expectedIdSetSha256:expectedHash,
  manifestRecords:manifestIds.size,manifestMissing,supplemental,missingTranscript,missingRun,legacy,
  classified:Object.keys(origins).length,git,linked,projects,manualLabels:existsSync(path.join(store,'conversation-labels.json'))?1:0}));
