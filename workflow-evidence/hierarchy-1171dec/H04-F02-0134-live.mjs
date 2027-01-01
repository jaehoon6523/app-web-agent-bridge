import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
import {promptApprovals} from '../../src/orchestration/query-prompt-review.js';
const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const runId='query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId='ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const turnId='plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const reviewId='46440fe04a917a6f9804e8ed45b5822832bb6dae2ed78156967497c7fe41fc66';
const buildId='build-d207c80fd9dc9f841bf811497ebe8273c407d5a62e2a632af030c8ace50e84f6';
const journal=path.join(dir,'H04-F02-0134-live.jsonl');
const hash=x=>createHash('sha256').update(x).digest('hex');
function log(stage,fields={},first=false){
 const entry={at:new Date().toISOString(),stage,runId,requestId,turnId,buildId,...fields};
 fs.writeFileSync(journal,JSON.stringify(entry)+'\n',{flag:first?'wx':'a'});
 console.log(JSON.stringify(entry));
}
async function api(route,body){
 const r=await fetch(new URL(route,c.baseUrl),{method:body===undefined?'GET':'POST',
  headers:{authorization:'Bearer '+c.dashboard.token,...(body===undefined?{}:{
   'content-type':'application/json',origin:new URL(c.baseUrl).origin})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
 return {status:r.status,data:await r.json().catch(()=>({}))};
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
if(mode==='postflight'){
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
 const output='H04-F02-Cross-CRITIC-'+runId+'-'+turnId+'-response.txt';
 const target=path.join(dir,output);
 if(fs.existsSync(target)) assert.equal(hash(fs.readFileSync(target)),hash(critic.response));
 else fs.writeFileSync(target,critic.response,{flag:'wx'});
 const report={at:new Date().toISOString(),runId,requestId,turnId,buildId,summary,
  health:{version:health.data.release?.serverVersion,extensionVersion:health.data.release?.extensionVersion,
   buildId:health.data.release?.extensionBuildId,runtimeReady:health.data.release?.runtimeReady,
   preservePendingDeliveries:health.data.preservePendingDeliveries,webConnected:health.data.webConnected},
  protectedOwnersMatched:matches,ownerReviewServerStatus:review.data.server?.status,
  selectedOwnerExtensionExact:review.data.extension?.exact,
  preferredWindowId:run.preferredWindowId??null,criticWindowId:critic.binding?.windowId??null,
  observedWindows:[...new Set((selector.data.tabs??[]).map(t=>t.windowId))],
  criticResponse:{file:output,...critic.browserReceipt.response,sessionId:critic.sessionId,
   userMessageId:critic.browserReceipt.userMessageId??critic.binding?.lastObservedUserMessageId,
   assistantMessageId:critic.browserReceipt.assistantMessageId??critic.binding?.lastObservedAssistantMessageId},
  appliedApproval:{reviewId:critic.appliedPromptApproval?.reviewId,scope:critic.appliedPromptApproval?.scope,
   source:critic.appliedPromptApproval?.source,body:critic.appliedPromptApproval?.anchor?.body},
  recentEvents:events.filter(e=>e.at>='2026-12-28T12:50:40.000Z').map(e=>({event:e.event,role:e.role,
   turnId:e.turnId,at:e.at,code:e.code,reason:e.reason}))};
 const out=path.join(dir,'H04-F02-0134-postflight.json');
 fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
} else if(mode==='poll'){
 const {summary}=await snapshot(); console.log(JSON.stringify(summary));
} else if(mode==='resume'){
 assert.ok(!fs.existsSync(journal),'Existing execution record. Poll only.');
 const {run,critic,events,summary}=await snapshot();
 assert.equal(summary.status,'RECOVERY_REQUIRED');assert.equal(summary.criticState,'SUBMITTING');
 assert.equal(summary.judgeState,'NOT_STARTED');assert.equal(summary.criticSends,1);assert.equal(summary.judgeSends,0);
 assert.equal(summary.approvalApplied+summary.criticPersisted+summary.criticAck,0);
 assert.ok(!events.some(e=>e.at>'2026-12-28T12:32:10.603Z' && e.event==='QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED'),
  'Recovery after 0.2.134 verification already exists.');
 const health=await api('/api/health');
 assert.equal(health.data.release?.serverVersion,'0.2.134');assert.equal(health.data.release?.extensionVersion,'0.2.134');
 assert.equal(health.data.release?.extensionBuildId,buildId);assert.equal(health.data.release?.runtimeReady,true);
 assert.equal(health.data.preservePendingDeliveries,true);assert.equal(health.data.webConnected,true);
 const approvals=await promptApprovals(root,run,critic);
 const approval=approvals.find(a=>a.reviewId===reviewId && a.scope==='TURN');
 assert.equal(approval?.anchor?.body.sha256,'45d8d2ab06cb49fd804c8b15c968938fa84cd3346cf95fd752737ce551e0cc68');
 const inspect=await api('/api/plain-sequential-query/'+runId+'/inspect-prompt',{requestId,role:'CRITIC',turnId});
 const v=inspect.data.verifiedReview;
 assert.equal(inspect.status,200);assert.equal(v?.source,'APPROVED_TURN_DOM');assert.equal(v.reviewId,reviewId);
 assert.equal(v.sha256,approval.anchor.body.sha256);assert.equal(v.utf8Bytes,130852);
 const again=await snapshot();
 assert.deepEqual(again.summary,summary,'Ledger changed during preflight. Poll only.');
 log('RESUME_INTENT',{summary,verifiedReview:{source:v.source,reviewId:v.reviewId,turnId:v.turnId,
  sha256:v.sha256,utf8Bytes:v.utf8Bytes},endpoint:'/api/plain-sequential-query/:runId/resume',provider:'CHATGPT_WEB'},true);
 try{
  const r=await api('/api/plain-sequential-query/'+runId+'/resume',{provider:'CHATGPT_WEB'});
  log('RESUME_HTTP',{status:r.status,returnedRunId:r.data.run?.runId??null,returnedRequestId:r.data.run?.requestId??null,code:r.data.code??null});
 }catch(e){log('RESUME_TRANSPORT_UNCERTAIN',{code:e.code??e.name});}
} else throw Error('Use resume, poll or postflight');
