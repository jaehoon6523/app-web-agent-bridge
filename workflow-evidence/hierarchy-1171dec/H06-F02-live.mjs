import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {rejectContaminatedPatch} from '../../src/orchestration/blind-input.js';
import {conversationRoot} from '../../src/conversation-store.js';

const dir=path.dirname(fileURLToPath(import.meta.url)),c=loadConfig();
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const statePath=path.join(dir,'H06-F02-live-state.json');
const state=fs.existsSync(statePath)?read('H06-F02-live-state.json'):{events:[],tabs:{}};
const save=()=>fs.writeFileSync(statePath,JSON.stringify(state,null,2)+'\n');
function event(type,data={}){state.events.push({at:new Date().toISOString(),type,...data});save();}
async function api(route,body){
 const r=await fetch(new URL(route,c.baseUrl),{method:body===undefined?'GET':'POST',
  headers:{authorization:'Bearer '+c.dashboard.token,...(body===undefined?{}:{'content-type':'application/json',origin:new URL(c.baseUrl).origin})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
 let data;try{data=await r.json();}catch{data=null;}
 if(!r.ok)throw Object.assign(Error('HTTP '+r.status+' '+(data?.code??'UNKNOWN')),{code:data?.code,status:r.status});
 return {status:r.status,data};
}
const input=fs.readFileSync(path.join(dir,'H06-F02-Critic-input.txt'));
assert.deepEqual(input,fs.readFileSync(path.join(dir,'H06-F02-Judge-input.txt')));
rejectContaminatedPatch(input);
const h05=read('H05-F02-proof.json'),h05Completed=read('H05-F02-0138-completed.json');
function verifyH05Files(){
 assert.equal(h05.status,'H05_F02_COMPLETED');assert.equal(h05.cross.status,'COMPLETED');
 assert.equal(h05Completed.status,'COMPLETED');assert.equal(h05Completed.runId,h05.cross.runId);
 const rows=[];
 for(const role of ['CRITIC','JUDGE']){
  const a=h05.independent.responses[role],file=path.join(dir,a.file),b=fs.readFileSync(file);
  assert.equal(sha(b),a.responseSha256);assert.ok(a.ack);
  const c=h05.cross[role.toLowerCase()],cf=path.join(dir,'H05-F02-Cross-'+role+'-response.txt'),cb=fs.readFileSync(cf);
  assert.equal(sha(cb),c.responseSha256);assert.equal(c.state,'ACK_CONFIRMED');assert.equal(c.receipt,'PERSISTED');
  rows.push({role,independentTurnId:a.turnId,independentResponseSha256:a.responseSha256,independentAck:a.ack,
   crossTurnId:c.turnId,crossResponseSha256:c.responseSha256,crossAck:true});
 }
 assert.equal(h05Completed.after.protectedMatched,4);assert.deepEqual(h05Completed.sends,[1,1]);
 return rows;
}
async function preflight(){
 const h=(await api('/api/health')).data,release=JSON.parse(fs.readFileSync("scripts/managed-release.json","utf8"));
 assert.equal(h.release.serverVersion,release.version);assert.equal(h.release.extensionVersion,release.version);
 assert.equal(h.release.extensionBuildId,release.buildId);assert.ok(h.release.runtimeReady&&h.webConnected&&h.preservePendingDeliveries);
 const rows=verifyH05Files();
 for(const id of ['query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff',h05.cross.runId]){
  const run=(await api('/api/plain-sequential-query?runId='+id)).data.run;
  assert.equal(run.status,'COMPLETED');for(const r of Object.values(run.roles))assert.equal(r.state,'ACK_CONFIRMED');
 }
 const prior=(await api('/api/plain-worker-loop?runId='+h05.independent.runId)).data.run;
 assert.equal(prior.status,'COMPLETED');assert.equal(prior.evidenceStatus,'VERIFIED');
 const owners=read('H03-F02-X4-0128-preflight.json').protected,first=owners[0];
 const root=conversationRoot(path.dirname(c.persistence.databasePath));
 const ownerRun=JSON.parse(fs.readFileSync(path.join(root,'plain-query-'+first.runId,'run.json'),'utf8'));
 const q=new URLSearchParams({runId:first.runId,sessionId:first.sessionId,currentDeliveryId:first.deliveryId,conversationUrl:ownerRun.roles.CRITIC.binding.conversationUrl});
 const scopes=(await api('/api/delivery-review?'+q)).data.extension.otherActiveDeliveries;
 assert.equal(scopes.length,4);
 assert.ok(owners.every(o=>scopes.some(s=>s.runId===o.runId&&s.sessionId===o.sessionId&&s.deliveryId===o.deliveryId&&s.tabId===o.tabId&&sha(s.documentId??'')===o.documentDigest&&s.frameId===o.frame)));
 return {version:release.version,buildId:release.buildId,pid:h.release.serverProcessId,boot:h.release.extensionBootId,
 runtimeReady:h.release.runtimeReady,webConnected:h.webConnected,preserve:h.preservePendingDeliveries,protectedMatched:4,h05Responses:rows};
}
const mode=process.argv[2];
if(mode==='inspect'||mode==='after'){
 const result=await preflight();
 fs.writeFileSync(path.join(dir,mode==='inspect'?'H06-F02-before.json':'H06-F02-after.json'),JSON.stringify({at:new Date().toISOString(),...result},null,2)+'\n');
 console.log(JSON.stringify(result));
}
else if(mode==='prepare'){
 const release=await preflight();
 for(const role of ['CRITIC','JUDGE']){
  if(state.tabs[role])continue;
  assert.ok(!state.events.some(e=>e.type==='PREPARE_INTENT'&&e.role===role));
  event('PREPARE_INTENT',{role,release});
  try{const {data}=await api('/api/plain-worker-loop/prepare-review-tab',{provider:'CHATGPT_WEB',role,freshOnly:true});
   assert.ok(data.verified&&Number.isSafeInteger(data.tab?.tabId)&&data.tab?.documentId);
   state.tabs[role]={tabId:data.tab.tabId,documentId:data.tab.documentId};event('TAB_PREPARED',{role,...state.tabs[role]});
  }catch(e){event('PREPARE_FAILED',{role,code:e.code??'UNCERTAIN',status:e.status});throw e;}
 }
 console.log(JSON.stringify(state.tabs));
}else if(mode==='independent-submit'||mode==='independent-submit-after-preworker-failure'||mode==='independent-submit-after-worker-failure'){
 const release=await preflight();assert.ok(state.tabs.CRITIC&&state.tabs.JUDGE);
 if(mode==='independent-submit')assert.ok(!state.events.some(e=>e.type==='INDEPENDENT_INTENT'));
 else if(mode==='independent-submit-after-preworker-failure'){
  assert.equal(state.independentRunId,'plain_3ac8920b-4cb3-4a58-ac22-b4f06147d89f');
  assert.ok(!state.events.some(e=>e.type==='CHECKOUT_RETRY_INTENT'));
  const failed=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).data.run;
  assert.equal(failed.status,'FAILED');assert.equal(failed.error,'PLAIN_WORKER_FAILED');assert.equal(failed.turns.length,0);
  const failedDir=path.join(conversationRoot(path.dirname(c.persistence.databasePath)),'plain-worker-'+failed.runId);
  assert.ok(!fs.existsSync(path.join(failedDir,'worker-thread.json'))&&!fs.existsSync(path.join(failedDir,'transcript.jsonl')));
  assert.equal(execFileSync('git',['config','--local','--get','core.longpaths'],{encoding:'utf8'}).trim(),'true');
  state.failedIndependentRunId=failed.runId;event('CHECKOUT_RETRY_INTENT',{priorRunId:failed.runId,reason:'failed before any worker turn or transcript; repo-local Git longpaths enabled'});
 }else{
  assert.equal(state.independentRunId,'plain_abdbff7c-3faa-4846-934d-bd13daa15339');
  assert.ok(!state.events.some(e=>e.type==='WORKER_RETRY_INTENT'));
  const failed=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).data.run;
  assert.equal(failed.status,'FAILED');assert.equal(failed.error,'PLAIN_WORKER_FAILED');assert.equal(failed.turns.length,0);
  const failedDir=path.join(conversationRoot(path.dirname(c.persistence.databasePath)),'plain-worker-'+failed.runId);
  assert.ok(fs.existsSync(path.join(failedDir,'worker-thread.json'))&&!fs.existsSync(path.join(failedDir,'transcript.jsonl')));
  state.failedWorkerRunId=failed.runId;
  event('WORKER_RETRY_INTENT',{priorRunId:failed.runId,reason:'Codex staging worker interrupted before any ChatGPT role turn; no transcript or provider dispatch'});
 }
 for(const role of ['CRITIC','JUDGE']){const {data}=await api('/api/plain-worker-loop/tab-preflight',{provider:'CHATGPT_WEB',role,...state.tabs[role]});assert.equal(data.verified,true);}
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h06-f02-input-'));
 const git=args=>execFileSync('git',['-C',tmp,...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 let patch;try{git(['init','--quiet','--template=']);git(['config','core.autocrlf','true']);fs.writeFileSync(path.join(tmp,'h06-f02-review-input.txt'),input);
  git(['add','--','h06-f02-review-input.txt']);patch=git(['diff','--cached','--binary','--full-index','--no-ext-diff','--no-textconv','--no-renames','--']);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 rejectContaminatedPatch(patch);
 state.input={sha256:sha(input),bytes:input.length,patchSha256:sha(patch),patchBytes:patch.length};
 event('INDEPENDENT_INTENT',{...state.input,release});
 const objective='In the assigned isolated workspace, create one file named h06-f02-review-input.txt at its root. Copy the bytes exactly from '+path.join(dir,'H06-F02-Critic-input.txt')+'. Do not read other task documents. Do not create or change other files, commit, apply changes, or send a provider message.';
 try{const {status,data}=await api('/api/plain-worker-loop',{provider:'CHATGPT_WEB',objective,targetRoot:c.workspace,
   reviewerOrder:'CRITIC_INDEPENDENT_FIRST',independentOnly:true,startTabs:state.tabs,
   coverageContract:'Review session identity pinning, validation order, concurrent pending turns, rejected completion cleanup, capture and candidate boundaries, and probe limits.',
   expectedDiffBytes:patch.length,expectedDiffSha256:sha(patch)});
  state.independentRunId=data.run?.runId;assert.ok(state.independentRunId);event('INDEPENDENT_ACCEPTED',{status,runId:state.independentRunId});console.log(state.independentRunId);
 }catch(e){event('INDEPENDENT_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='independent-status'){
 assert.ok(state.independentRunId);const run=(await api('/api/plain-worker-loop?runId='+encodeURIComponent(state.independentRunId))).data.run;
 const receipts=(run.turns??[]).map(t=>({role:t.role,turnId:t.turnId,receipt:t.receipt,userMessageId:t.userMessageId,
  assistantMessageId:t.assistantMessageId,responseSha256:typeof t.received==='string'?sha(t.received):null,attachmentSha256:t.attachment?.sha256??null}));
 const runDir=path.join(conversationRoot(path.dirname(c.persistence.databasePath)),'plain-worker-'+run.runId);
 state.independentPoll={at:new Date().toISOString(),status:run.status,evidenceStatus:run.evidenceStatus,error:run.error??null,turnCount:run.turns?.length??0,
  workerThreadPresent:fs.existsSync(path.join(runDir,'worker-thread.json')),transcriptPresent:fs.existsSync(path.join(runDir,'transcript.jsonl')),receipts};save();
 if(run.status==='COMPLETED'&&run.evidenceStatus==='VERIFIED')for(const role of ['CRITIC','JUDGE']){
  const s=run.turns.find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED'),a=run.turns.find(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===s?.turnId);
  assert.ok(s?.received&&s.userMessageId&&s.assistantMessageId&&a);assert.equal(s.attachment?.sha256,state.input.patchSha256);
  const f=path.join(dir,'H06-F02-'+role+'-'+run.runId+'-'+s.turnId+'-response.txt');
  if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),s.received);else fs.writeFileSync(f,s.received,{flag:'wx'});
 }
 console.log(JSON.stringify(state.independentPoll));
}else if(mode==='cross-submit'){
 await preflight();assert.ok(state.independentRunId&&!state.events.some(e=>e.type==='CROSS_INTENT'));
 const run=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).data.run;
 assert.equal(run.status,'COMPLETED');assert.equal(run.evidenceStatus,'VERIFIED');
 const answers={};for(const role of ['CRITIC','JUDGE']){
  const s=run.turns.find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED');
  assert.ok(s?.received&&s.userMessageId&&s.assistantMessageId&&run.turns.some(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===s.turnId));
  assert.equal(s.attachment?.sha256,state.input.patchSha256);answers[role]=s.received;
 }
 const evidence='Fixed material:\n'+input+'\nCritic independent response:\n'+answers.CRITIC+'\nJudge independent response:\n'+answers.JUDGE;
 assert.ok(evidence.length<=512000);const requestId=randomUUID();
 const question='Review the independent findings against the fixed source, variant changes and observations. Identify concrete counterexamples, missing callers or consumers, claims the experiment does not establish, responsibilities lost by rejection, disagreement between runtime and explanation, probe limits, agreed facts and unresolved contract questions. Do not simply endorse either answer.';
 fs.writeFileSync(path.join(dir,'H06-F02-cross-request.json'),JSON.stringify({requestId,question,evidence}),{flag:'wx'});
 state.crossRequestId=requestId;state.crossInputSha256=sha(Buffer.from(JSON.stringify({requestId,question,evidence}),'utf8'));
 event('CROSS_INTENT',{requestId,sha256:state.crossInputSha256});
 try{const {status,data}=await api('/api/plain-sequential-query',{provider:'CHATGPT_WEB',requestId,question,evidence});
  state.crossRunId=data.run?.runId;assert.ok(state.crossRunId);event('CROSS_ACCEPTED',{status,runId:state.crossRunId});console.log(state.crossRunId);
 }catch(e){event('CROSS_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='cross-status'){
 assert.ok(state.crossRunId);const run=(await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId))).data.run;
 const poll={at:new Date().toISOString(),status:run.status,error:run.error??null,roles:{}};
 for(const role of ['CRITIC','JUDGE']){
  const r=run.roles[role];poll.roles[role]={state:r.state,turnId:r.turnId,responseSha256:typeof r.response==='string'?sha(r.response):null,
   reviewStatus:r.promptReview?.status??null,reviewId:r.promptReview?.reviewId??null,
   error:r.error??null,sendAttempted:r.sendAttempted??null,browserDispatchStarted:r.browserDispatchStarted??null,
   pendingDraftPresent:Boolean(r.pendingDraft),browserReceiptPresent:Boolean(r.browserReceipt),
   roleKeys:Object.keys(r),bindingKeys:Object.keys(r.binding??{}),conversationUrlPresent:Boolean(r.binding?.conversationUrl),
   recovery:r.recovery??null,transmission:r.transmission??null,queryObservation:r.queryObservation?.status??null,
   notDispatched:r.notDispatched?{status:r.notDispatched.status,stage:r.notDispatched.stage,sendAttempted:r.notDispatched.sendAttempted,browserDispatchStarted:r.notDispatched.browserDispatchStarted}:null};
  if(run.status==='COMPLETED'){
   assert.equal(r.state,'ACK_CONFIRMED');assert.ok(r.response&&r.browserReceipt?.response?.sha256===sha(r.response));
   const f=path.join(dir,'H06-F02-Cross-'+role+'-response.txt');
   if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),r.response);else fs.writeFileSync(f,r.response,{flag:'wx'});
  }
 }
 poll.recentEvents=(run.turns??[]).slice(-12).map(t=>({event:t.event??t.receipt,role:t.role,turnId:t.turnId,
  code:t.code??t.error??null,userMessageId:t.userMessageId??null,assistantMessageId:t.assistantMessageId??null}));
 state.crossPoll=poll;save();console.log(JSON.stringify(poll));
}else if(mode==='cross-dom-check'){
 assert.ok(state.crossRunId);const run=(await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId))).data.run;
 const role=run.roles.CRITIC;assert.equal(role.state,'SUBMITTING');assert.ok(role.turnId&&role.binding?.conversationUrl);
 const q=new URLSearchParams({runId:run.runId,controllerMessageId:role.turnId,conversationUrl:role.binding.conversationUrl,inspectControls:'1'});
 const data=(await api('/api/message-dom-inspection?'+q)).data;const x=data.inspection??data;
 const keep=['status','code','identityFailure','userMessageId','assistantMessageId','userCount','assistantCount','bodyMatch','bodySha256','bodyUtf8Bytes','conversationId','documentId','frameId','tabId','controls','messages'];
 const out={at:new Date().toISOString(),runId:run.runId,turnId:role.turnId,expectedBodySha256:sha(role.text),expectedBodyUtf8Bytes:Buffer.byteLength(role.text),inspection:{}};
 for(const k of keep)if(x[k]!==undefined){if(k==='messages')out.inspection[k]=Array.isArray(x[k])?x[k].map(m=>({id:m.id,role:m.role,sha256:typeof m.text==='string'?sha(m.text):null,utf8Bytes:typeof m.text==='string'?Buffer.byteLength(m.text):null})):x[k];else out.inspection[k]=x[k];}
 const f=path.join(dir,'H06-F02-cross-dom-check.json');if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),JSON.stringify(out,null,2)+'\n');else fs.writeFileSync(f,JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 event('CROSS_DOM_CHECK',{runId:run.runId,turnId:role.turnId,code:x.code??null,identityFailure:x.identityFailure??null,userMessageId:x.userMessageId??null,assistantMessageId:x.assistantMessageId??null});console.log(JSON.stringify(out));
}else if(mode==='cross-delivery-check'){
 assert.ok(state.crossRunId);const run=(await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId))).data.run;
 const role=run.roles.CRITIC;assert.equal(role.state,'SUBMITTING');
 const q=new URLSearchParams({currentDeliveryId:role.turnId,sessionId:role.sessionId,runId:run.runId,conversationUrl:role.binding.conversationUrl});
 const data=(await api('/api/delivery-review?'+q)).data;const ext=data.extension??{};
 const out={at:new Date().toISOString(),runId:run.runId,turnId:role.turnId,server:data.server??null,extension:{currentDeliveryId:ext.currentDeliveryId??null,sessionId:ext.sessionId??null,runId:ext.runId??null,conversationUrl:ext.conversationUrl??null,exact:ext.exact??null,scopedDeliveriesTruncated:ext.scopedDeliveriesTruncated??null,otherActiveDeliveries:ext.otherActiveDeliveries??null},code:data.code??null};
 const f=path.join(dir,'H06-F02-cross-delivery-check-2.json');if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),JSON.stringify(out,null,2)+'\n');else fs.writeFileSync(f,JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 event('CROSS_DELIVERY_CHECK',{runId:run.runId,turnId:role.turnId,exact:ext.exact??null,currentDeliveryId:ext.currentDeliveryId??null,code:data.code??null});console.log(JSON.stringify(out));
}else if(mode==='cross-recover-inspect'){
 assert.ok(state.crossRunId&&!state.events.some(e=>e.type==='CROSS_RECOVERY_INSPECT_INTENT'));
 const run=(await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId))).data.run;
 const role=run.roles.CRITIC;assert.equal(run.status,'RECOVERY_REQUIRED');assert.equal(role.state,'SUBMITTING');
 assert.equal(role.recovery,'TURN_OUTCOME_UNCERTAIN');assert.ok(run.turns.some(t=>t.event==='TURN_OUTCOME_UNCERTAIN'&&t.turnId===role.turnId));
 assert.ok(!run.turns.some(t=>t.event==='UI_SEND_ATTEMPT_CONFIRMED'&&t.turnId===role.turnId));
 assert.ok(!role.response&&!role.browserReceipt);event('CROSS_RECOVERY_INSPECT_INTENT',{runId:run.runId,turnId:role.turnId,code:'WEB_TURN_AMBIGUOUS',noUiSendConfirmation:true});
 try{const {status,data}=await api('/api/plain-sequential-query/'+run.runId+'/resume',{provider:'CHATGPT_WEB'});
  const out={at:new Date().toISOString(),httpStatus:status,runId:data.run?.runId,status:data.run?.status,
   criticState:data.run?.roles?.CRITIC?.state,criticRecovery:data.run?.roles?.CRITIC?.recovery,
   criticResponseStored:Boolean(data.run?.roles?.CRITIC?.response),criticAck:data.run?.roles?.CRITIC?.state==='ACK_CONFIRMED',
   judgeState:data.run?.roles?.JUDGE?.state,turnCount:data.run?.turns?.length??null};
  event('CROSS_RECOVERY_INSPECT_RESULT',out);console.log(JSON.stringify(out));
 }catch(e){event('CROSS_RECOVERY_INSPECT_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else throw Error('Unknown mode');
