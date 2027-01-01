import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';
import {rejectContaminatedPatch} from '../../src/orchestration/blind-input.js';
const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const stateFile=path.join(dir,'H05-F02-live-state.json');
const state=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile,'utf8')):{events:[],tabs:{}};
const save=()=>fs.writeFileSync(stateFile,JSON.stringify(state,null,2)+'\n');
function event(type,data={}){state.events.push({at:new Date().toISOString(),type,...data});save();}
async function api(route,body){
  const r=await fetch(new URL(route,c.baseUrl),{method:body===undefined?'GET':'POST',
    headers:{authorization:`Bearer ${c.dashboard.token}`,...(body===undefined?{}:{'content-type':'application/json',origin:new URL(c.baseUrl).origin})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
  const data=await r.json();if(!r.ok)throw Object.assign(Error(`HTTP ${r.status} ${data.code??'UNKNOWN'}`),{code:data.code,status:r.status});
  return {status:r.status,data};
}
const input=fs.readFileSync(path.join(dir,'H05-F02-Critic-input.txt'));
assert.deepEqual(input,fs.readFileSync(path.join(dir,'H05-F02-Judge-input.txt')));rejectContaminatedPatch(input);
async function preflight(){
  const h=(await api('/api/health')).data;
  const release=JSON.parse(fs.readFileSync('scripts/managed-release.json','utf8'));
  assert.equal(release.version,'0.2.138');assert.equal(h.release.serverVersion,release.version);
  assert.equal(h.release.extensionVersion,release.version);assert.equal(h.release.extensionBuildId,release.buildId);
  assert.ok(h.release.runtimeReady&&h.webConnected&&h.preservePendingDeliveries);
  const h04=(await api('/api/plain-sequential-query?runId=query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff')).data.run;
  assert.equal(h04.status,'COMPLETED');for(const r of Object.values(h04.roles))assert.equal(r.state,'ACK_CONFIRMED');
  const owners=read('H03-F02-X4-0128-preflight.json').protected, first=owners[0];
  const {conversationRoot}=await import('../../src/conversation-store.js');
  const root=conversationRoot(path.dirname(c.persistence.databasePath));
  const ownerRun=JSON.parse(fs.readFileSync(path.join(root,'plain-query-'+first.runId,'run.json'),'utf8'));
  const q=new URLSearchParams({runId:first.runId,sessionId:first.sessionId,currentDeliveryId:first.deliveryId,conversationUrl:ownerRun.roles.CRITIC.binding.conversationUrl});
  const scopes=(await api('/api/delivery-review?'+q)).data.extension.otherActiveDeliveries;
  assert.equal(scopes.length,4);
  assert.ok(owners.every(o=>scopes.some(s=>s.runId===o.runId&&s.sessionId===o.sessionId&&s.deliveryId===o.deliveryId&&s.tabId===o.tabId&&sha(s.documentId??'')===o.documentDigest&&s.frameId===o.frame)));
  return {version:release.version,buildId:release.buildId,pid:h.release.serverProcessId,boot:h.release.extensionBootId,protectedMatched:4};
}
const mode=process.argv[2];
if(mode==='inspect'){console.log(JSON.stringify(await preflight()));}
else if(mode==='prepare'){
  const release=await preflight();
  for(const role of ['CRITIC','JUDGE']){
    if(state.tabs[role])continue;
    assert.ok(!state.events.some(e=>e.type==='PREPARE_INTENT'&&e.role===role),'Unresolved preparation');
    event('PREPARE_INTENT',{role,release});
    try{const {data}=await api('/api/plain-worker-loop/prepare-review-tab',{provider:'CHATGPT_WEB',role,freshOnly:true});
      assert.ok(data.verified&&Number.isSafeInteger(data.tab?.tabId)&&data.tab?.documentId);
      state.tabs[role]={tabId:data.tab.tabId,documentId:data.tab.documentId};event('TAB_PREPARED',{role,...state.tabs[role]});
    }catch(e){event('PREPARE_FAILED',{role,code:e.code??'UNCERTAIN',status:e.status});throw e;}
  }
  console.log(JSON.stringify(state.tabs));
}else if(mode==='submit'||mode==='submit-after-checkout-failure'){
  const release=await preflight();assert.ok(state.tabs.CRITIC&&state.tabs.JUDGE);
  if(mode==='submit-after-checkout-failure'){
    assert.equal(state.independentRunId,'plain_5182e756-b074-4ddc-9ca6-84c840fc119c');
    assert.ok(!state.events.some(e=>e.type==='CHECKOUT_RETRY_INTENT'));
    const prior=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).data.run;
    assert.equal(prior.status,'FAILED');assert.equal(prior.error,'PLAIN_WORKER_FAILED');assert.equal(prior.turns.length,0);
    const {conversationRoot}=await import('../../src/conversation-store.js');
    const priorDir=path.join(conversationRoot(path.dirname(c.persistence.databasePath)),'plain-worker-'+prior.runId);
    assert.ok(!fs.existsSync(path.join(priorDir,'worker-thread.json'))&&!fs.existsSync(path.join(priorDir,'transcript.jsonl')));
    assert.equal(execFileSync('git',['config','--local','--get','core.longpaths'],{encoding:'utf8'}).trim(),'true');
    state.failedRunId=prior.runId;event('CHECKOUT_RETRY_INTENT',{priorRunId:prior.runId,reason:'pre-worker checkout failure; no reviewer dispatch'});
  }else assert.ok(!state.events.some(e=>e.type==='INDEPENDENT_INTENT'),'Prior submission must be reconciled');
  for(const role of ['CRITIC','JUDGE']){const {data}=await api('/api/plain-worker-loop/tab-preflight',{provider:'CHATGPT_WEB',role,...state.tabs[role]});assert.equal(data.verified,true);}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h05-f02-patch-'));
  const git=args=>execFileSync('git',['-C',tmp,...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let patch;try{git(['init','--quiet','--template=']);git(['config','core.autocrlf','true']);fs.writeFileSync(path.join(tmp,'h05-f02-review-input.txt'),input);
    git(['add','--','h05-f02-review-input.txt']);patch=git(['diff','--cached','--binary','--full-index','--no-ext-diff','--no-textconv','--no-renames','--']);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
  rejectContaminatedPatch(patch);
  const objective=`H05-F02 독립 검토 자료를 준비한다. 할당된 격리 작업 공간의 루트에 h05-f02-review-input.txt 파일 하나만 만든다. ${path.join(dir,'H05-F02-Critic-input.txt')} 파일의 바이트를 그대로 복사한다. 다른 파일 변경, 커밋, 적용은 하지 않는다. 두 검토자는 첨부 자료의 질문과 계측 신뢰성을 검토한다.`;
  state.input={sha256:sha(input),bytes:input.length,patchSha256:sha(patch),patchBytes:patch.length};
  event('INDEPENDENT_INTENT',{...state.input,release});
  try{const {status,data}=await api('/api/plain-worker-loop',{provider:'CHATGPT_WEB',objective,targetRoot:c.workspace,
    reviewerOrder:'CRITIC_INDEPENDENT_FIRST',independentOnly:true,startTabs:state.tabs,
    coverageContract:'Trace explicit same-turn session mismatch, compare early and late rejection, next turn and pending state, persistence and capture responsibilities, and probe limitations.',
    expectedDiffBytes:patch.length,expectedDiffSha256:sha(patch)});
    state.independentRunId=data.run?.runId;assert.ok(state.independentRunId);event('INDEPENDENT_ACCEPTED',{status,runId:state.independentRunId});console.log(state.independentRunId);
  }catch(e){event('INDEPENDENT_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='status'){
  assert.ok(state.independentRunId);const {data}=await api('/api/plain-worker-loop?runId='+encodeURIComponent(state.independentRunId));const run=data.run;
  const receipts=(run.turns??[]).map(t=>({role:t.role,turnId:t.turnId,receipt:t.receipt,userMessageId:t.userMessageId,assistantMessageId:t.assistantMessageId,
    responseSha256:typeof t.received==='string'?sha(t.received):null,attachmentSha256:t.attachment?.sha256??null}));
  state.lastPoll={at:new Date().toISOString(),status:run.status,evidenceStatus:run.evidenceStatus,error:run.error??null,receipts};save();
  if(run.status==='COMPLETED'&&run.evidenceStatus==='VERIFIED')for(const role of ['CRITIC','JUDGE']){
    const s=run.turns.find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED');const a=run.turns.find(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===s?.turnId);
    assert.ok(s?.received&&s.userMessageId&&s.assistantMessageId&&a);assert.equal(s.attachment?.sha256,state.input.patchSha256);
    const f=path.join(dir,`H05-F02-${role}-${run.runId}-${s.turnId}-response.txt`);
    if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),s.received);else fs.writeFileSync(f,s.received,{flag:'wx'});
  }
  console.log(JSON.stringify(state.lastPoll));
}else if(mode==='cross-submit'){
  await preflight();assert.ok(state.independentRunId&&!state.events.some(e=>e.type==='CROSS_INTENT'),'Prior cross submission must be reconciled');
  const {data}=await api('/api/plain-worker-loop?runId='+encodeURIComponent(state.independentRunId));const run=data.run;
  assert.equal(run.status,'COMPLETED');assert.equal(run.evidenceStatus,'VERIFIED');const answers={};
  for(const role of ['CRITIC','JUDGE']){const s=run.turns.find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED');
    assert.ok(s?.received&&s.userMessageId&&s.assistantMessageId&&run.turns.some(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===s.turnId));
    assert.equal(s.attachment?.sha256,state.input.patchSha256);answers[role]=s.received;}
  const question='H05-F02 cross review. Compare the two independent answers against the fixed source and isolated observations. Seek code based counterexamples, omitted consumers, untested claims, effects of removal and probe limitations. Identify shared facts and remaining disagreements. Give your own assessment of the minimum safe validation boundary.';
  const evidence=`Fixed material:\n${input}\nCritic independent response:\n${answers.CRITIC}\nJudge independent response:\n${answers.JUDGE}`;
  assert.ok(evidence.length<=512000);const requestId=randomUUID();
  fs.writeFileSync(path.join(dir,'H05-F02-cross-request.json'),JSON.stringify({requestId,question,evidence}),{flag:'wx'});
  state.crossRequestId=requestId;state.crossInputSha256=sha(JSON.stringify({requestId,question,evidence}));event('CROSS_INTENT',{requestId,sha256:state.crossInputSha256});
  try{const {status,data:result}=await api('/api/plain-sequential-query',{provider:'CHATGPT_WEB',requestId,question,evidence});
    state.crossRunId=result.run?.runId;assert.ok(state.crossRunId);event('CROSS_ACCEPTED',{status,runId:state.crossRunId});console.log(state.crossRunId);
  }catch(e){event('CROSS_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='cross-resume-proven-unsent'){
  await preflight();assert.ok(state.crossRunId&&!state.events.some(e=>e.type==='CROSS_RESUME_INTENT'));
  const {data}=await api('/api/plain-sequential-query?runId='+state.crossRunId);const run=data.run,role=run.roles.CRITIC;
  assert.equal(run.status,'RECOVERY_REQUIRED');assert.equal(role.state,'NOT_DISPATCHED');assert.equal(run.roles.JUDGE.state,'NOT_STARTED');
  const p=role.notDispatched;assert.equal(p?.status,'NOT_DISPATCHED');assert.equal(p.sendAttempted,false);assert.equal(p.browserDispatchStarted,false);
  assert.ok(run.turns.some(t=>t.event==='TURN_NOT_DISPATCHED'&&t.turnId===role.turnId&&t.sendAttempted===false&&t.browserDispatchStarted===false));
  assert.ok(!run.turns.some(t=>t.role==='CRITIC'&&['UI_SEND_ATTEMPT_CONFIRMED','PERSISTED','ACK_CONFIRMED','TURN_OUTCOME_UNCERTAIN'].includes(t.event)));
  event('CROSS_RESUME_INTENT',{runId:run.runId,turnId:role.turnId,proof:p.status,code:run.error});
  try{const {status}=await api('/api/plain-sequential-query/'+run.runId+'/resume',{provider:'CHATGPT_WEB'});event('CROSS_RESUME_ACCEPTED',{status});}
  catch(e){event('CROSS_RESUME_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='cross-resume-verified-draft'){
  await preflight();assert.ok(!state.events.some(e=>e.type==='CROSS_DRAFT_RESUME_INTENT'));
  const {data}=await api('/api/plain-sequential-query?runId='+state.crossRunId);const run=data.run,role=run.roles.CRITIC;
  assert.equal(run.status,'RECOVERY_REQUIRED');assert.equal(role.state,'PREPARING');assert.equal(run.roles.JUDGE.state,'NOT_STARTED');
  const proof=role.priorNotDispatched,target=role.pendingDraft;
  assert.equal(proof?.code,'DOCUMENT_NOT_FOCUSED');assert.equal(proof.sendAttempted,false);assert.equal(proof.browserDispatchStarted,false);
  assert.ok(target?.documentId&&target.documentId!==proof.documentId);
  const q=new URLSearchParams({tabId:String(target.tabId),documentId:target.documentId,protectedRead:'1'});
  const fp=(await api('/api/selector-diagnostics?'+q)).data.composerFingerprint;
  assert.equal(fp?.reuseSupported,true);assert.equal(fp.editGuard,null);assert.equal(fp.editHistory?.reason,null);assert.equal(fp.editHistory?.changedAt,null);
  assert.equal(fp.metrics?.editable?.sha256,sha(role.text));assert.equal(fp.metrics.editable.utf8Bytes,Buffer.byteLength(role.text));
  assert.equal(fp.metrics.hidden.utf8Bytes,0);assert.equal(fp.metrics.nonEditable.utf8Bytes,0);
  event('CROSS_DRAFT_RESUME_INTENT',{runId:run.runId,turnId:role.turnId,tabId:target.tabId,documentId:target.documentId,sha256:fp.metrics.editable.sha256});
  try{const {status}=await api('/api/plain-sequential-query/'+run.runId+'/resume',{provider:'CHATGPT_WEB',
    rebind:{requestId:run.requestId,role:'CRITIC',turnId:role.turnId,target:{tabId:target.tabId,documentId:target.documentId},reuseUnsent:true}});
    event('CROSS_DRAFT_RESUME_ACCEPTED',{status});}
  catch(e){event('CROSS_DRAFT_RESUME_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status});throw e;}
}else if(mode==='cross-status'){
  assert.ok(state.crossRunId);const {data}=await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId));const run=data.run;
  state.crossPoll={at:new Date().toISOString(),status:run.status,roles:{}};
  for(const role of ['CRITIC','JUDGE']){const r=run.roles?.[role];state.crossPoll.roles[role]={state:r?.state,turnId:r?.turnId,responseSha256:typeof r?.response==='string'?sha(r.response):null};
    if(run.status==='COMPLETED'){assert.equal(r.state,'ACK_CONFIRMED');assert.ok(r.response&&r.browserReceipt?.response?.sha256===sha(r.response));
      const f=path.join(dir,`H05-F02-Cross-${role}-${run.runId}-${r.turnId}-response.txt`);
      if(fs.existsSync(f))assert.equal(fs.readFileSync(f,'utf8'),r.response);else fs.writeFileSync(f,r.response,{flag:'wx'});}}
  save();console.log(JSON.stringify(state.crossPoll));
}else throw Error('Unknown mode');
