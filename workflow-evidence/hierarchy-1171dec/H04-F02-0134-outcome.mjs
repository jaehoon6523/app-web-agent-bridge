import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const id='query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const folder=path.join(root,'plain-query-'+id);
const run=JSON.parse(fs.readFileSync(path.join(folder,'run.json'),'utf8'));
const events=fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const post=JSON.parse(fs.readFileSync(path.join(dir,'H04-F02-0134-postflight.json'),'utf8'));
const hash=x=>createHash('sha256').update(x).digest('hex');
assert.equal(run.runId,id);assert.equal(run.requestId,post.requestId);
assert.equal(hash(fs.readFileSync(path.join(dir,post.criticResponse.file))),post.criticResponse.sha256);
assert.equal(hash(run.roles.CRITIC.response),post.criticResponse.sha256);
const judge=run.roles.JUDGE;
const report={at:new Date().toISOString(),runId:id,requestId:run.requestId,status:run.status,error:run.error,
 critic:{turnId:run.roles.CRITIC.turnId,state:run.roles.CRITIC.state,responseFile:post.criticResponse.file,
  responseSha256:post.criticResponse.sha256,receiptKeys:Object.keys(run.roles.CRITIC.browserReceipt??{})},
 judge:{turnId:judge.turnId,state:judge.state,sendEvents:events.filter(e=>e.role==='JUDGE'&&e.event==='UI_SEND_ATTEMPT_CONFIRMED').length,
  responseStored:typeof judge.response==='string'&&judge.response.length>0,pendingDraftPresent:Boolean(judge.pendingDraft)},
 window:{preferred:run.preferredWindowId,critic:run.roles.CRITIC.binding?.windowId,observed:post.observedWindows},
 sourceTrace:[
  'src/orchestration/plain-sequential-query.js:792,803 uses preferredWindowId for prepareRoleRoot',
  'src/orchestration/plain-sequential-query.js:455 calls createNewConversation through web.resume',
  'extension/bound-session.js:105 calls createConversationBootstrapTab',
  'extension/runtime/conversation-bootstrap.js:59,64,81 can return BROWSER_SCOPE_UNCONFIRMED'
 ],
 limit:'The persisted event contains the error code, not extension error details. The old preferred window differs from the observed provider window; the exact failed internal condition is unconfirmed.',
 protectedOwnersMatched:post.protectedOwnersMatched,completed:events.some(e=>e.event==='RUN_COMPLETED')};
const target=path.join(dir,'H04-F02-0134-outcome.json');
if(!fs.existsSync(target)) fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
