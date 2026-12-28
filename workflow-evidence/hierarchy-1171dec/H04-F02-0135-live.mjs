import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const runId='query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId='ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const criticTurn='plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const judgeTurn='plain_turn_14f2dcb1-aad1-4ecb-b4e3-88d1a28a7e47';
const buildId='build-cc1765eaa821acc580aa4616c74973dc21e5f6940a1f8a7832001144be6fa45b';
const journal=path.join(dir,'H04-F02-0135-live.jsonl');
const hash=x=>createHash('sha256').update(x).digest('hex');
function log(stage,fields={},first=false){
 const entry={at:new Date().toISOString(),stage,runId,requestId,criticTurn,judgeTurn,buildId,...fields};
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
function snapshot(){
 const folder=path.join(root,'plain-query-'+runId);
 const run=JSON.parse(fs.readFileSync(path.join(folder,'run.json'),'utf8'));
 const events=fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 const count=(event,role)=>events.filter(e=>e.event===event&&(!role||e.role===role)).length;
 const critic=run.roles.CRITIC,judge=run.roles.JUDGE;
 assert.equal(run.runId,runId);assert.equal(run.requestId,requestId);
 assert.equal(critic.turnId,criticTurn);assert.equal(judge.turnId,judgeTurn);
 return {run,critic,judge,events,summary:{status:run.status,criticState:critic.state,judgeState:judge.state,
  judgeTurnId:judge.turnId,criticSends:count('UI_SEND_ATTEMPT_CONFIRMED','CRITIC'),
  judgeSends:count('UI_SEND_ATTEMPT_CONFIRMED','JUDGE'),approvalApplied:count('QUERY_PROMPT_APPROVAL_APPLIED','CRITIC'),
  criticRecovered:count('RESPONSE_RECOVERED','CRITIC'),criticPersisted:count('PERSISTED','CRITIC'),
  criticAck:count('ACK_CONFIRMED','CRITIC')+count('ACK_CONFIRMED_RECOVERED','CRITIC'),
  judgePersisted:count('PERSISTED','JUDGE'),judgeAck:count('ACK_CONFIRMED','JUDGE')+count('ACK_CONFIRMED_RECOVERED','JUDGE'),
  completed:count('RUN_COMPLETED'),lastEvent:events.at(-1)?.event,lastAt:events.at(-1)?.at,
  error:run.error??null}};
}
const mode=process.argv[2];
if(mode==='poll') console.log(JSON.stringify(snapshot().summary));
else if(mode==='resume'){
 assert.ok(!fs.existsSync(journal),'Resume intent already exists. Poll only.');
 const before=snapshot();
 assert.equal(before.summary.status,'RECOVERY_REQUIRED');
 assert.equal(before.summary.criticState,'ACK_CONFIRMED');
 assert.equal(before.summary.judgeState,'PREPARING');
 assert.equal(before.summary.judgeTurnId,judgeTurn);
 assert.equal(before.summary.criticSends,1);assert.equal(before.summary.criticAck,1);
 assert.equal(before.summary.judgeSends,0);assert.equal(before.summary.judgePersisted,0);
 assert.equal(before.summary.judgeAck,0);assert.equal(before.summary.completed,0);
 assert.ok(!before.judge.binding&&!before.judge.pendingDraft);
 const health=await api('/api/health');
 assert.equal(health.data.release?.serverVersion,'0.2.135');
 assert.equal(health.data.release?.extensionVersion,'0.2.135');
 assert.equal(health.data.release?.extensionBuildId,buildId);
 assert.equal(health.data.release?.runtimeReady,true);
 assert.equal(health.data.webConnected,true);
 assert.equal(health.data.preservePendingDeliveries,true);
 const beforeReceipt=JSON.parse(fs.readFileSync(path.join(dir,'H04-F02-0135-before.json'),'utf8'));
 const check=await api('/api/plain-sequential-query?runId='+runId);
 assert.equal(check.status,200);assert.equal(check.data.run?.roles?.JUDGE?.turnId,judgeTurn);
 const after=snapshot();
 assert.deepEqual(after.summary,before.summary,'Run changed since preflight. Poll only.');
 assert.deepEqual(['run.json','transcript.jsonl'].map(f=>hash(fs.readFileSync(path.join(root,'plain-query-'+runId,f)))),beforeReceipt.hashes);
 log('RESUME_INTENT',{summary:before.summary,release:{version:'0.2.135',buildId,
  serverPid:health.data.release.serverProcessId,extensionBootId:health.data.release.extensionBootId},
  preferredWindowId:before.run.preferredWindowId,criticWindowId:before.critic.binding.windowId,
  criticResponseSha256:hash(before.critic.response),criticResponseBytes:Buffer.byteLength(before.critic.response),
  endpoint:'/api/plain-sequential-query/:runId/resume',provider:'CHATGPT_WEB'},true);
 try{
  const r=await api('/api/plain-sequential-query/'+runId+'/resume',{provider:'CHATGPT_WEB'});
  log('RESUME_HTTP',{status:r.status,returnedRunId:r.data.run?.runId??null,
   returnedRequestId:r.data.run?.requestId??null,code:r.data.code??null});
 }catch(e){log('RESUME_TRANSPORT_UNCERTAIN',{code:e.code??e.name});}
}else if(mode==='postflight'){
 const {run,critic,judge,events,summary}=snapshot();
 const hashCritic=hash(critic.response);
 assert.equal(critic.state,'ACK_CONFIRMED');assert.equal(hashCritic,'ce22f059d6cae35673ce2dc677c0bd2aab4dd7b410615e2068fe3db5021d2ebf');
 assert.equal(Buffer.byteLength(critic.response),9527);assert.equal(summary.criticSends,1);
 const recent=events.filter(e=>e.at>='2026-12-28T13:49:24.000Z');
 const selected=recent.find(e=>e.event==='ROLE_WINDOW_SELECTED'&&e.role==='JUDGE');
 const bound=recent.find(e=>e.event==='ROLE_DOCUMENT_BOUND'&&e.role==='JUDGE');
 const preflight=recent.filter(e=>e.role==='JUDGE'&&/PREFLIGHT|TAB_PREFLIGHT/.test(e.event));
 const output='H04-F02-Cross-JUDGE-'+runId+'-'+judgeTurn+'-response.txt';
 if(typeof judge.response==='string'&&judge.response.length){
  const file=path.join(dir,output),digest=hash(judge.response);
  if(fs.existsSync(file))assert.equal(hash(fs.readFileSync(file)),digest);
  else fs.writeFileSync(file,judge.response,{flag:'wx'});
 }
 const health=await api('/api/health'), selector=await api('/api/selector-diagnostics');
 const owners=JSON.parse(fs.readFileSync(path.join(dir,'H03-F02-X4-0128-preflight.json'),'utf8')).protected;
 const first=owners[0],pr=JSON.parse(fs.readFileSync(path.join(root,'plain-query-'+first.runId,'run.json'),'utf8'));
 const review=await api('/api/delivery-review?'+new URLSearchParams({runId:first.runId,sessionId:first.sessionId,
  currentDeliveryId:first.deliveryId,conversationUrl:pr.roles.CRITIC.binding.conversationUrl}));
 const scopes=review.data.extension?.otherActiveDeliveries??[];
 const ownerMatches=owners.filter(o=>scopes.some(s=>s.runId===o.runId&&s.sessionId===o.sessionId
  &&s.deliveryId===o.deliveryId&&s.tabId===o.tabId&&hash(s.documentId??'')===o.documentDigest&&s.frameId===o.frame)).length;
 assert.equal(review.status,200);assert.equal(ownerMatches,4);
 const report={at:new Date().toISOString(),runId,requestId,buildId,summary,health:{
  version:health.data.release?.serverVersion,extensionVersion:health.data.release?.extensionVersion,
  extensionBuildId:health.data.release?.extensionBuildId,extensionBootId:health.data.release?.extensionBootId,
  runtimeReady:health.data.release?.runtimeReady,webConnected:health.data.webConnected,
  preservePendingDeliveries:health.data.preservePendingDeliveries},
  preferredWindowId:run.preferredWindowId,criticWindowId:critic.binding?.windowId,
  roleWindowSelected:selected?{windowId:selected.windowId,previousWindowId:selected.previousWindowId,source:selected.source}:null,
  judgeBinding:judge.binding?{tabId:judge.binding.tabId,windowId:judge.binding.windowId,
   documentSha256:hash(judge.binding.documentId??''),sessionId:judge.binding.sessionId,
   bindingStatus:judge.binding.bindingStatus}:null,
  judgePreflightEvents:preflight.map(e=>({event:e.event,at:e.at,passed:e.passed??null,failedChecks:e.failedChecks??null})),
  roleDocumentBound:Boolean(bound),protectedOwnerMatches:ownerMatches,ownerReviewStatus:review.data.server?.status,
  selectedOwnerExtensionExact:review.data.extension?.exact,
  recentEvents:recent.map(e=>({event:e.event,role:e.role,turnId:e.turnId,at:e.at,code:e.code,
   source:e.source,windowId:e.windowId,previousWindowId:e.previousWindowId,tabId:e.tabId}))};
 const file=path.join(dir,'H04-F02-0135-postflight.json');
 fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(report));
}else throw Error('Use resume, poll or postflight');
