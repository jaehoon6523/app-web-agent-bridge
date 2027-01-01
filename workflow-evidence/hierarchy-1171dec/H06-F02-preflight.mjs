import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';

const c=loadConfig(),dbPath=c.persistence.databasePath;
const root=conversationRoot(path.dirname(dbPath));
const out={baseUrl:c.baseUrl,workspace:c.workspace,databasePath:dbPath,databaseExists:fs.existsSync(dbPath),
 databaseSize:fs.existsSync(dbPath)?fs.statSync(dbPath).size:null,conversationRoot:root,
 pointer:null,migration:null,tables:[],selectedRuns:[],activeRunCount:null};
const pointerPath=path.join(path.dirname(dbPath),'conversation-store.json');
if(fs.existsSync(pointerPath)){const p=JSON.parse(fs.readFileSync(pointerPath,'utf8'));out.pointer={root:p.root,storeId:p.storeId};}
const migrationPath=path.join(root,'migration.json');
if(fs.existsSync(migrationPath)){const m=JSON.parse(fs.readFileSync(migrationPath,'utf8'));out.migration={storeId:m.storeId,roots:m.roots?.length??0,records:m.records?.length??0};}
const wanted=new Set(['query_548d2668-f290-4afc-874c-ddd865de4b89','plain_72c9b116-bbe3-4776-8d04-c103389a1d41','plain_5182e756-b074-4ddc-9ca6-84c840fc119c']);
const rows=[];
for(const name of fs.readdirSync(root)){
 if(!name.startsWith('plain-query-')&&!name.startsWith('plain-worker-'))continue;
 const file=path.join(root,name,'run.json');if(!fs.existsSync(file))continue;
 try{const r=JSON.parse(fs.readFileSync(file,'utf8'));const row={runId:r.runId,status:r.status,roles:Object.fromEntries(Object.entries(r.roles??{}).map(([k,v])=>[k,v.state])),turns:r.turns?.length??0};
  if(wanted.has(r.runId))out.selectedRuns.push(row);
  if(!['COMPLETED','FAILED','CANCELLED','ABANDONED'].includes(r.status))rows.push(row);
 }catch{}
}
out.activeRunCount=rows.length;out.activeRuns=rows.slice(0,20);
if(out.databaseExists){
 const db=new DatabaseSync(dbPath,{readOnly:true});
 out.tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('delivery_attempts','code_change_runs','runs') ORDER BY name").all().map(x=>x.name);
 db.close();
}
console.log(JSON.stringify(out,null,2));
