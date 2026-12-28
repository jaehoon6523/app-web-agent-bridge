import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
const dir=path.dirname(fileURLToPath(import.meta.url)),c=loadConfig();
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const runId='query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId='ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const criticTurn='plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const judgeTurn='plain_turn_14f2dcb1-aad1-4ecb-b4e3-88d1a28a7e47';
const buildId='build-cc1765eaa821acc580aa4616c74973dc21e5f6940a1f8a7832001144be6fa45b';
const journal=path.join(dir,'H04-F02-0135-response-recovery.jsonl');
const folder=path.join(root,'plain-query-'+runId);
const events=()=>fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const state=()=>{
 const run=JSON.parse(fs.readFileSync(path.join(folder,'run.json'),'utf8'));
 const es=events(), j=run.roles.JUDGE, c=run.roles.CRITIC;
 const count=(event,role)=>es.filter(e=>e.event===event&&(!role||e.role===role)).length;
 assert.equal(run.runId,runId);assert.equal(run.requestId,requestId);
 assert.equal(c.turnId,criticTurn);assert.equal(j.turnId,judgeTurn);
 return {run,j,c,es,counts:{judgeSend:count('UI_SEND_ATTEMPT_CONFIRMED','JUDGE'),judgePersisted:count('PERSISTED','JUDGE'),
  judgeAck:count('ACK_CONFIRMED','JUDGE')+count('ACK_CONFIRMED_RECOVERED','JUDGE'),criticSend:count('UI_SEND_ATTEMPT_CONFIRMED','CRITIC'),
  criticAck:count('ACK_CONFIRMED','CRITIC')+count('ACK_CONFIRMED_RECOVERED','CRITIC'),completed:count('RUN_COMPLETED')}};
};
const api=async route=>{const r=await fetch(new URL(route,c.baseUrl),{headers:{authorization:'Bearer '+c.dashboard.token},signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json()}};
const before=state();
assert.equal(before.run.status,'RECOVERY_REQUIRED');assert.equal(before.j.state,'SUBMITTING');
assert.equal(before.counts.judgeSend,1);assert.equal(before.counts.judgePersisted,0);assert.equal(before.counts.judgeAck,0);
assert.equal(before.counts.criticSend,1);assert.equal(before.counts.criticAck,1);assert.equal(before.counts.completed,0);
assert.equal(before.j.turnId,judgeTurn);assert.equal(before.j.binding?.runId,runId);
const send=before.es.filter(e=>e.event==='UI_SEND_ATTEMPT_CONFIRMED'&&e.role==='JUDGE'&&e.turnId===judgeTurn);
assert.equal(send.length,1);assert.equal(send[0].observedUserMessageId,'1a14221f-a81d-4b75-bff5-3b9ae71ea15e');
const [health,query,diag]=await Promise.all([
 api('/api/health'),api('/api/plain-sequential-query?runId='+runId),api('/api/selector-diagnostics')]);
assert.equal(health.status,200);assert.equal(health.data.release?.serverVersion,'0.2.135');
assert.equal(health.data.release?.extensionBuildId,buildId);assert.equal(health.data.release?.runtimeReady,true);
assert.equal(health.data.webConnected,true);assert.equal(health.data.preservePendingDeliveries,true);
assert.equal(query.status,200);assert.equal(query.data.run?.requestId,requestId);
assert.equal(query.data.run?.roles?.JUDGE?.turnId,judgeTurn);assert.equal(query.data.run?.roles?.JUDGE?.state,'SUBMITTING');
assert.equal(diag.status,200);const d=diag.data.delivery;
assert.equal(d.currentDeliveryId,judgeTurn);assert.equal(d.runId,runId);assert.equal(d.sessionId,before.j.sessionId);
assert.equal(d.tabId,before.j.binding.tabId);assert.equal(d.documentId,before.j.binding.documentId);
const tab=diag.data.tabs.find(t=>t.tabId===before.j.binding.tabId);
assert.equal(tab?.ready,true);assert.equal(tab?.busy,false);assert.equal(tab?.generating,false);
assert.equal(tab?.composerEmpty,true);assert.equal(tab?.attachmentsPresent,false);
const current=state();
assert.deepEqual(current.counts,before.counts);assert.equal(current.j.state,'SUBMITTING');
const intent={at:new Date().toISOString(),stage:'SAME_TURN_RESPONSE_RECOVERY_INTENT',runId,requestId,judgeTurn,
 criticTurn,buildId,observedUserMessageId:send[0].observedUserMessageId,judgeSendCount:1,
 transmission:{sha256:before.j.transmission?.sha256,utf8Bytes:before.j.transmission?.utf8Bytes},
 preflight:{runStatus:before.run.status,judgeState:before.j.state,currentDeliveryId:d.currentDeliveryId,
 tabId:tab.tabId,documentId:tab.documentId,pageStatus:tab.pageStatus,ready:tab.ready,busy:tab.busy,
 generating:tab.generating,composerEmpty:tab.composerEmpty,attachmentsPresent:tab.attachmentsPresent},
 endpoint:'/api/plain-sequential-query/:runId/resume',provider:'CHATGPT_WEB',expectedEffect:'same-turn response inspection only; no new UI send'};
fs.writeFileSync(journal,JSON.stringify(intent)+'\n',{flag:'wx'});
console.log(JSON.stringify(intent));
const r=await fetch(new URL('/api/plain-sequential-query/'+runId+'/resume',c.baseUrl),{
 method:'POST',headers:{authorization:'Bearer '+c.dashboard.token,origin:new URL(c.baseUrl).origin,'content-type':'application/json'},
 body:JSON.stringify({provider:'CHATGPT_WEB'}),signal:AbortSignal.timeout(60000)});
const result=await r.json().catch(()=>({}));
const outcome={at:new Date().toISOString(),stage:'SAME_TURN_RECOVERY_HTTP',status:r.status,
 returnedRunId:result.run?.runId??null,returnedRequestId:result.run?.requestId??null};
fs.appendFileSync(journal,JSON.stringify(outcome)+'\n');console.log(JSON.stringify(outcome));
