import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
import {detachedQueryLedger} from '../../src/orchestration/plain-sequential-query.js';

const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const runId='query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId='ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const turnId='plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const reviewId='46440fe04a917a6f9804e8ed45b5822832bb6dae2ed78156967497c7fe41fc66';
const hash=x=>createHash('sha256').update(x).digest('hex');
async function api(route){
 const r=await fetch(new URL(route,c.baseUrl),{headers:{authorization:'Bearer '+c.dashboard.token},signal:AbortSignal.timeout(30000)});
 assert.equal(r.status,200);
 return {status:r.status,data:await r.json()};
}
async function snapshot(){
 const folder=path.join(root,'plain-query-'+runId);
 const run=JSON.parse(fs.readFileSync(path.join(folder,'run.json'),'utf8'));
 const events=fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 const count=(event,role)=>events.filter(e=>e.event===event && (!role||e.role===role)).length;
 const critic=run.roles.CRITIC, judge=run.roles.JUDGE;
 assert.equal(run.runId,runId);assert.equal(run.requestId,requestId);assert.equal(run.provider,'CHATGPT_WEB');
 assert.equal(critic.turnId,turnId);assert.equal(critic.promptReview.id,reviewId);
 assert.equal(critic.promptReview.scope,'TURN');
 return {run,critic,events,summary:{status:run.status,criticState:critic.state,judgeState:judge.state,
  judgeTurnId:judge.turnId??null,criticSends:count('UI_SEND_ATTEMPT_CONFIRMED','CRITIC'),
  judgeSends:count('UI_SEND_ATTEMPT_CONFIRMED','JUDGE'),approvalApplied:count('QUERY_PROMPT_APPROVAL_APPLIED','CRITIC'),
  recovered:count('RESPONSE_RECOVERED','CRITIC'),criticPersisted:count('PERSISTED','CRITIC'),
  criticAck:count('ACK_CONFIRMED','CRITIC')+count('ACK_CONFIRMED_RECOVERED','CRITIC'),
  judgePersisted:count('PERSISTED','JUDGE'),judgeAck:count('ACK_CONFIRMED','JUDGE')+count('ACK_CONFIRMED_RECOVERED','JUDGE'),
  completed:count('RUN_COMPLETED'),lastEvent:events.at(-1)?.event,lastAt:events.at(-1)?.at,
  recovery:critic.recovery,diagnostics:critic.recoveryDiagnostics??null}};
}
const mode=process.argv[2];
assert.ok(['before','deferred','preflight','maintenance','reconnected','after','check'].includes(mode));
const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
const release=read('../../scripts/managed-release.json');
const expected=read('H04-F02-0134-postflight.json');
const file='H04-F02-0136-'+mode+'.json';
const ledger=()=>['run.json','transcript.jsonl'].map(f=>hash(fs.readFileSync(path.join(root,'plain-query-'+runId,f))));
const hashes=ledger();
{
 const {run,critic,events,summary}=await snapshot();
 const health=await api('/api/health'), selector=await api('/api/selector-diagnostics');
 const owners=JSON.parse(fs.readFileSync(path.join(dir,'H03-F02-X4-0128-preflight.json'),'utf8')).protected;
 const first=owners[0], protectedRun=JSON.parse(fs.readFileSync(path.join(root,'plain-query-'+first.runId,'run.json'),'utf8'));
 const review=await api('/api/delivery-review?'+new URLSearchParams({runId:first.runId,sessionId:first.sessionId,
  currentDeliveryId:first.deliveryId,conversationUrl:protectedRun.roles.CRITIC.binding.conversationUrl}));
 const scopes=review.data.extension?.otherActiveDeliveries??[];
 const matches=owners.filter(o=>scopes.some(s=>s.runId===o.runId&&s.sessionId===o.sessionId&&s.deliveryId===o.deliveryId
  &&s.tabId===o.tabId&&hash(s.documentId??'')===o.documentDigest&&s.frameId===o.frame)).length;
 assert.equal(review.status,200);assert.equal(matches,4);
 assert.equal(critic.state,'ACK_CONFIRMED');assert.equal(summary.criticSends,1);
 assert.equal(summary.approvalApplied,1);assert.equal(summary.recovered,1);assert.equal(summary.criticPersisted,1);assert.equal(summary.criticAck,1);
 assert.equal(hash(critic.response),critic.browserReceipt.response.sha256);
 assert.equal(Buffer.byteLength(critic.response),critic.browserReceipt.response.utf8Bytes);

 assert.equal(hash(critic.response),expected.criticResponse.sha256);
 assert.equal(summary.judgeTurnId,expected.summary.judgeTurnId);
 assert.equal(summary.judgeState,'SUBMITTING');
 assert.equal(summary.status,'RECOVERY_REQUIRED');
 assert.equal(summary.judgeSends,1);
 assert.equal(summary.judgePersisted+summary.judgeAck+summary.completed,0);
 assert.equal(events.filter(e=>e.turnId===summary.judgeTurnId && e.event==='TURN_CALL_STARTED').length,1);
 assert.equal(summary.judgeTurnId,'plain_turn_14f2dcb1-aad1-4ecb-b4e3-88d1a28a7e47');
 const h=health.data,d=selector.data.delivery,ack=d.lastAcknowledgedDelivery;
 console.log(h.release.serverVersion,h.release.extensionVersion,h.release.runtimeReady,matches,summary.criticAck,summary.judgeState);
 assert.equal(release.version,mode==='before'?'0.2.135':'0.2.136');
 const active=['deferred','preflight','maintenance'].includes(mode)?read('H04-F02-0136-before.json').release:null;
 assert.equal(h.release.serverVersion,['maintenance','reconnected'].includes(mode)?null:active?.serverVersion??release.version);
 assert.equal(h.release.extensionVersion,active?.extensionVersion??release.version);
 assert.equal(h.release.extensionBuildId,active?.extensionBuildId??release.buildId);
 assert.ok(h.release.runtimeReady&&h.webConnected&&h.preservePendingDeliveries);
 assert.equal(d.currentDeliveryId,summary.judgeTurnId);
 assert.equal(d.runId,runId);
 assert.equal(d.sessionId,run.roles.JUDGE.sessionId);
 assert.equal(d.bindingStatus,'NEEDS_REBIND');
 assert.equal(d.tabId,null);
 assert.equal(d.documentId,null);
 assert.equal(d.frameId,null);
 assert.equal(d.conversationUrl,run.roles.JUDGE.binding.conversationUrl);
 assert.ok(await detachedQueryLedger(root,{...d,turnId:d.currentDeliveryId}));
 assert.equal(ack.deliveryId,turnId);assert.equal(ack.runId,runId);
 assert.equal(ack.sessionId,critic.sessionId);assert.equal(ack.conversationUrl,critic.binding.conversationUrl);
 assert.equal(scopes.length,4);
 assert.ok(!d.scopedDeliveriesTruncated);
 assert.ok(!selector.data.tabs.some(t=>t.busy||t.generating));
 const live=(await api('/api/plain-sequential-query?runId='+runId)).data.run;
 assert.equal(live.requestId,requestId);
 assert.equal(live.roles.JUDGE.turnId,summary.judgeTurnId);
 assert.equal(live.roles.CRITIC.state,'ACK_CONFIRMED');
 assert.deepEqual(ledger(),hashes);
 const report={at:new Date().toISOString(),runId,requestId,turnId,summary,release:h.release,hashes,
  criticResponseSha256:hash(critic.response),protectedOwnersMatched:matches,
  ackMatches:true,judgeBinding:d.bindingStatus,judgeSessionSha256:hash(d.sessionId)};
 if(mode!=='before'){
  const before=read('H04-F02-0136-before.json');
  assert.deepEqual(before.hashes,hashes);
  assert.equal(before.judgeSessionSha256,report.judgeSessionSha256);
  if(active){
   if(mode==='maintenance'){
    assert.equal(h.release.extensionBootId,active.extensionBootId);
    assert.notEqual(h.release.serverProcessId,active.serverProcessId);
   }else assert.deepEqual(h.release,active);
   report.published=release;
   report.deployment='DEFERRED';
  }else{
   assert.notEqual(h.release.extensionBootId,before.release.extensionBootId);
   assert.notEqual(h.release.serverProcessId,before.release.serverProcessId);
  }
 }
 if(['before','deferred','after'].includes(mode))fs.writeFileSync(path.join(dir,file),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log('Ledger verified',mode,h.release.serverProcessId,h.release.extensionBuildId);
}
