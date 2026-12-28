import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
const c=loadConfig(), root=conversationRoot(path.dirname(c.persistence.databasePath));
const run=JSON.parse(fs.readFileSync(path.join(root,'plain-query-query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff','run.json')));
const routeHash='ad2f6b78890560449666dd4ad9a92ac6929f339ac53f018b9ceb3448f7eca9f4';
const hash=s=>createHash('sha256').update(s).digest('hex');
const base=path.join(process.env.LOCALAPPDATA,'Google','Chrome','User Data');
const state=JSON.parse(fs.readFileSync(path.join(base,'Local State')));
const result=[];
for(const profile of Object.keys(state.profile.info_cache)){
  const folder=path.join(base,profile);
  const prefs=JSON.parse(fs.readFileSync(path.join(folder,'Secure Preferences')));
  const ext=Object.entries(prefs.extensions?.settings??{}).filter(([,v])=>v.location===4).map(([id,v])=>({id,pathMatches:path.resolve(v.path??'')===path.resolve('extension')}));
  let historyMatches=null;
  try{const db=new DatabaseSync(path.join(folder,'History'),{readOnly:true});historyMatches=db.prepare("SELECT url FROM urls WHERE url LIKE 'https://chatgpt.com/c/%'").all().filter(x=>hash(x.url)===routeHash).length;db.close()}catch{}
  const sessions=path.join(folder,'Sessions');
  let sessionMatches=0;
  if(fs.existsSync(sessions)) for(const name of fs.readdirSync(sessions)){
    try{const bytes=fs.readFileSync(path.join(sessions,name));const matches=bytes.toString('utf16le').match(/https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}/g)??[];sessionMatches+=matches.filter(x=>hash(x)===routeHash).length}catch{}
  }
  result.push({profile,ext,historyMatches,sessionMatches});
}
console.log(JSON.stringify(result));
