import {loadConfig} from '../../src/config.js';
import {rejectContaminatedPatch} from '../../src/orchestration/blind-input.js';
import {webConversationProvider} from '../../src/runtime/web/provider-registry.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)), config=loadConfig();
const sha=b=>createHash('sha256').update(b).digest('hex');
const statePath=path.join(dir,'H04-F02-live-state.json');
const state=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,'utf8')):{events:[]};
const save=()=>fs.writeFileSync(statePath,JSON.stringify(state,null,2)+'\n');
const event=(type,details={})=>{state.events.push({at:new Date().toISOString(),type,...details});save();};
async function api(route,body){
  const r=await fetch(new URL(route,config.baseUrl),{method:body===undefined?'GET':'POST',
    headers:{authorization:`Bearer ${config.dashboard.token}`,...(body===undefined?{}:{'content-type':'application/json',origin:new URL(config.baseUrl).origin})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
  const data=await r.json(); if(!r.ok)throw Object.assign(Error(`HTTP ${r.status} ${data.code??'UNKNOWN'}`),{code:data.code,status:r.status});
  return {status:r.status,data};
}
const input=fs.readFileSync(path.join(dir,'H04-F02-Critic-input.txt'));
assert.equal(sha(input),'79b2db7f835d5c45cb68de9425f9f4d795b53641d823e8030e6ba9be1d004ecf');
assert.equal(input.length,123349);
assert.deepEqual(input,fs.readFileSync(path.join(dir,'H04-F02-Judge-input.txt')));
rejectContaminatedPatch(input);
const mode=process.argv[2];
if(mode==='inspect'){
  const {data}=await api('/api/selector-diagnostics');
  const safeTab=t=>Object.fromEntries(Object.entries(t).filter(([k,v])=>['tabId','documentId','role','provider','pageState','composerEmpty','attachmentsPresent','busy','generating','freshComposer','focused','active','reviewRoot','isReviewRoot','windowId'].includes(k)&&['string','number','boolean'].includes(typeof v)));
  console.log(JSON.stringify({tabs:data.tabs?.map(safeTab),preparationTabs:data.preparationTabs?.map(safeTab),
    tabKeys:data.tabs?.map(t=>Object.keys(t)),delivery:{current:Boolean(data.delivery?.currentDeliveryId),scopes:data.delivery?.scopedDeliveries?.length,truncated:data.delivery?.scopedDeliveriesTruncated}},null,2));
}else if(mode==='prepare'){
  for(const role of ['CRITIC','JUDGE']){
    if(state.tabs?.[role])continue;
    const previous=state.events.filter(e=>e.role===role).at(-1);
    if(previous?.type==='PREPARE_INTENT'||(previous?.type==='PREPARE_FAILED'&&previous.status!==403&&!['ERR_ASSERTION','LOCAL_ASSERTION_AFTER_VERIFIED_RESPONSE'].includes(previous.code)))throw Error(`Unresolved preparation for ${role}`);
    event('PREPARE_INTENT',{role});
    try{
      const {data}=await api('/api/plain-worker-loop/prepare-review-tab',{provider:'CHATGPT_WEB',role,freshOnly:true});
      event('PREPARE_RESPONSE',{role,verified:data.verified===true,tabKeys:Object.keys(data.tab??{}),
        ...(Number.isSafeInteger(data.tab?.tabId)&&data.tab?.documentId?{tabId:data.tab.tabId,documentId:data.tab.documentId}:{})});
      assert.equal(data.verified,true); assert.ok(Number.isSafeInteger(data.tab?.tabId)&&data.tab?.documentId);
      (state.tabs??={})[role]={tabId:data.tab.tabId,documentId:data.tab.documentId};
      event('TAB_PREPARED',{role,...state.tabs[role]});
    }catch(e){event('PREPARE_FAILED',{role,code:e.code??(e.code==='ERR_ASSERTION'?'LOCAL_ASSERTION_AFTER_VERIFIED_RESPONSE':'TRANSPORT_UNCERTAIN'),status:e.status??null});throw e;}
  }
  console.log('Prepared',Object.keys(state.tabs));
}else if(mode==='submit'){
  assert.ok(state.tabs?.CRITIC&&state.tabs?.JUDGE);
  const lastIntent=state.events.findLastIndex(e=>e.type==='INDEPENDENT_INTENT');
  assert.ok(lastIntent<0||state.events.slice(lastIntent+1).some(e=>e.type==='INDEPENDENT_FAILED'&&e.status===400&&e.code==='PLAIN_COVERAGE_CONTRACT_REQUIRED'),'Prior submission outcome unresolved');
  for(const role of ['CRITIC','JUDGE']){
    const {data}=await api('/api/plain-worker-loop/tab-preflight',{provider:'CHATGPT_WEB',role,...state.tabs[role]});
    assert.equal(data.verified,true); event('TAB_PREFLIGHT',{role});
  }
  // Compute the exact Git patch expected from the isolated Worker checkout.
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h04-f02-patch-'));
  const git=(args)=>execFileSync('git',['-C',tmp,...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  git(['init','--quiet','--template=']); git(['config','core.autocrlf','true']);
  fs.writeFileSync(path.join(tmp,'h04-f02-review-input.txt'),input);
  git(['add','--','h04-f02-review-input.txt']);
  const patch=git(['diff','--cached','--binary','--full-index','--no-ext-diff','--no-textconv','--no-renames','--']);
  rejectContaminatedPatch(patch);
  const source=path.join(dir,'H04-F02-Critic-input.txt');
  const objective=`H04-F02 독립 검토 자료를 준비한다. 할당된 격리 작업 공간의 루트에 h04-f02-review-input.txt 파일 하나만 만든다. ${source} 파일의 바이트를 그대로 복사한다. 다른 파일 변경, 커밋, 적용은 하지 않는다. 두 검토자는 첨부 자료의 Q1~Q3과 계측 신뢰성을 검토한다.`;
  state.input={sha256:sha(input),bytes:input.length,patchSha256:sha(patch),patchBytes:patch.length,gitNormalization:'core.autocrlf=true',validation:'rejectContaminatedPatch PASS'};
  event('INDEPENDENT_INTENT',{inputSha256:sha(input),patchSha256:sha(patch)});
  try{
    const {status,data}=await api('/api/plain-worker-loop',{provider:'CHATGPT_WEB',objective,targetRoot:config.workspace,
      reviewerOrder:'CRITIC_INDEPENDENT_FIRST',independentOnly:true,startTabs:state.tabs,
      coverageContract:'Q1: Trace submitted and completed session identity through the Generic and Codex paths, including consecutive turns and missing fields. Q2: Trace every persistCapture caller and consumer, including omitted and changed thread IDs. Q3: Trace start, session creation, process spawn and persistence, and assess removal experiments and probe limitations using the attached source and observations.',
      expectedDiffBytes:patch.length,expectedDiffSha256:sha(patch)});
    state.independentRunId=data.run?.runId;event('INDEPENDENT_ACCEPTED',{status,runId:state.independentRunId});
    console.log('Accepted',state.independentRunId);
  }catch(e){event('INDEPENDENT_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status??null});throw e;}
}else if(mode==='cross-submit'){
  assert.ok(state.independentRunId&&!state.crossRequestId,'Cross request already exists or independent Run missing');
  const {data}=await api('/api/plain-worker-loop?runId='+encodeURIComponent(state.independentRunId));
  assert.equal(data.run.status,'COMPLETED');assert.equal(data.run.evidenceStatus,'VERIFIED');
  const answers={};
  for(const role of ['CRITIC','JUDGE']){
    const saved=data.run.turns.find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED');
    const ack=data.run.turns.find(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===saved?.turnId);
    assert.ok(saved?.received&&saved.userMessageId&&saved.assistantMessageId&&ack);
    assert.equal(saved.attachment?.sha256,state.input.patchSha256);
    answers[role]=saved.received;
  }
  const evidence=`Fixed review material:\n${input.toString('utf8')}\n\nCritic independent response:\n${answers.CRITIC}\n\nJudge independent response:\n${answers.JUDGE}`;
  const question='H04-F02 cross review. Examine both independent responses against the same source and observations. Identify code-based counterexamples, missing callers or consumers, claims not supported by tests, responsibilities lost on removal, discrepancies between execution and description, and probe limitations. Separate shared facts from remaining disagreements. Give your own assessment for Q1–Q3 with concrete evidence.';
  assert.ok(evidence.length<=512000);
  const requestId=randomUUID();
  const crossInput=JSON.stringify({requestId,question,evidence});
  fs.writeFileSync(path.join(dir,'H04-F02-cross-request.json'),crossInput,{flag:'wx'});
  state.crossRequestId=requestId;state.crossInputSha256=sha(crossInput);event('CROSS_INTENT',{requestId,inputSha256:sha(crossInput)});
  try{
    const {status,data:result}=await api('/api/plain-sequential-query',{provider:'CHATGPT_WEB',requestId,question,evidence});
    state.crossRunId=result.run?.runId;event('CROSS_ACCEPTED',{status,runId:state.crossRunId});
    console.log('Cross accepted',state.crossRunId,requestId);
  }catch(e){event('CROSS_FAILED',{status:e.status??null,code:e.code??'TRANSPORT_UNCERTAIN'});throw e;}
}else if(mode==='recover-cross'){
  assert.ok(state.crossRunId&&state.crossRequestId);
  assert.ok(!state.events.some(e=>e.type==='CROSS_RECOVERY_INTENT'),'Prior recovery intent must be investigated');
  const {data}=await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId));
  const run=data.run,role=run.roles.CRITIC,b=role.binding;
  assert.equal(run.requestId,state.crossRequestId);assert.equal(run.status,'RECOVERY_REQUIRED');
  assert.equal(role.state,'SUBMITTING');assert.equal(role.recovery,'TURN_OUTCOME_UNCERTAIN');
  const sent=run.turns.filter(e=>e.role==='CRITIC'&&e.turnId===role.turnId&&e.event==='UI_SEND_ATTEMPT_CONFIRMED');
  assert.equal(sent.length,1);assert.equal(sent[0].sendAttempted,true);assert.equal(sent[0].documentId,b.documentId);
  assert.ok(sent[0].observedUserMessageId);
  const resolved=webConversationProvider('CHATGPT_WEB').resolveRecoveryMessageIdentity({id:sent[0].observedUserMessageId,
    identity:sent[0].userMessageIdentity,contentScriptInstanceId:sent[0].documentId});
  assert.ok(resolved,'Official provider identity policy rejected the observed ID');
  const {data:all}=await api('/api/selector-diagnostics');
  const candidates=(all.tabs??[]).filter(t=>/^https:\/\/chatgpt\.com\/c\//u.test(t.url??''));
  assert.equal(candidates.length,1);assert.equal(candidates[0].tabId,b.tabId);assert.equal(candidates[0].documentId,b.documentId);
  assert.equal(candidates[0].busy,false);assert.equal(candidates[0].generating,false);
  const {data:review}=await api('/api/delivery-review?'+new URLSearchParams({runId:run.runId,sessionId:role.sessionId,
    currentDeliveryId:role.turnId,conversationUrl:b.conversationUrl}));
  assert.equal(review.server.status,'MATCHED');assert.equal(review.extension.exact,true);
  assert.equal(review.extension.extensionBusy,false);assert.equal(review.extension.generating,false);
  event('CROSS_RECOVERY_INTENT',{runId:run.runId,requestId:run.requestId,turnId:role.turnId,userMessageId:sent[0].observedUserMessageId});
  try{
    const {status}=await api('/api/plain-sequential-query/'+encodeURIComponent(run.runId)+'/resume',{provider:'CHATGPT_WEB'});
    event('CROSS_RECOVERY_ACCEPTED',{status});console.log('Recovery accepted',status);
  }catch(e){event('CROSS_RECOVERY_FAILED',{code:e.code??'TRANSPORT_UNCERTAIN',status:e.status??null});throw e;}
}else if(mode==='diagnose'){
  const {data}=await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId));
  const run=data.run,role=run.roles?.CRITIC,b=role?.binding;
  const events=(run.turns??[]).filter(e=>e.role==='CRITIC').map(e=>({event:e.event,code:e.code,stage:e.stage,
    sendAttempted:e.sendAttempted,browserDispatchStarted:e.browserDispatchStarted,dispatchStatus:e.dispatchStatus,
    observedUserMessageId:e.observedUserMessageId,diagnostics:e.diagnostics}));
  const out={runId:run.runId,requestId:run.requestId,status:run.status,state:run.state,error:run.error??null,
    role:{state:role?.state,recovery:role?.recovery,turnId:role?.turnId,sessionId:role?.sessionId,binding:b?{tabId:b.tabId,documentId:b.documentId,frameId:b.frameId,conversationId:b.conversationId,conversationUrl:b.conversationUrl}:null},events};
  if(b?.tabId!=null){
    const q=new URLSearchParams({tabId:String(b.tabId),protectedRead:'1',...(b.documentId?{documentId:b.documentId}:{})});
    const {data:diag}=await api('/api/selector-diagnostics?'+q).catch(e=>({data:{code:e.code,status:e.status}}));
    out.tab={keys:Object.keys(diag),code:diag.code,busy:diag.busy,generating:diag.generating,composerEmpty:diag.composerEmpty,
      documentMatches:diag.documentId===b.documentId,pageState:diag.pageState};
    const review=await api('/api/delivery-review?'+new URLSearchParams(Object.fromEntries(Object.entries({runId:run.runId,sessionId:role.sessionId,
      currentDeliveryId:role.turnId,conversationUrl:b.conversationUrl}).filter(([,v])=>v!=null)))).catch(e=>({data:{code:e.code,status:e.status}}));
    const d=review.data;
    out.deliveryReview={keys:Object.keys(d),canAcknowledge:d.canAcknowledge,serverStatus:d.server?.status,
      serverRecords:d.server?.records?.map(r=>({kind:r.kind,processingState:r.processingState,responseStored:r.responseStored,userMessageId:r.userMessageId,assistantMessageId:r.assistantMessageId})),
      extension:d.extension?Object.fromEntries(Object.entries(d.extension).filter(([k,v])=>['available','exact','pageReachable','pageIdentityConfirmed','extensionBusy','pageBusy','generating','hasCompletedDelivery'].includes(k))):null};
    const {data:all}=await api('/api/selector-diagnostics');
    out.candidates=(all.tabs??[]).filter(t=>/^https:\/\/chatgpt\.com\/c\//u.test(t.url??'')).map(t=>({tabId:t.tabId,documentId:t.documentId,ready:t.ready,busy:t.busy,generating:t.generating,composerEmpty:t.composerEmpty}));
    const candidate=(all.tabs??[]).find(t=>t.tabId===b.tabId&&/^https:\/\/chatgpt\.com\/c\//u.test(t.url??''));
    if(candidate){
      const {data:q}=await api('/api/message-dom-inspection?'+new URLSearchParams({runId:run.runId,controllerMessageId:role.turnId,conversationUrl:candidate.url})).catch(e=>({data:{code:e.code,status:e.status}}));
      out.promptInspection={keys:Object.keys(q),result:q.result,code:q.code,body:q.body?{sha256:q.body.sha256,utf8Bytes:q.body.utf8Bytes??q.body.bytes}:null,
        expected:{sha256:sha(role.text),utf8Bytes:Buffer.byteLength(role.text)},bodyMatch:q.bodyMatch,inlineCode:q.inlineCode,
        userMessageMatches:q.userMessageId===events.find(e=>e.event==='UI_SEND_ATTEMPT_CONFIRMED')?.observedUserMessageId,
        adjacentAssistantPresent:Boolean(q.adjacentAssistantMessageId)};
      const normalized=role.text.replace(/\r\n?/gu,'\n');
      const variants={lf:normalized,lfNoTicks:normalized.replace(/`/gu,''),
        lfNoInlineTicks:normalized.replace(/`([^`\r\n]+)`/gu,'$1'),noTicks:role.text.replace(/`/gu,'')};
      out.promptInspection.projectionHypotheses=Object.fromEntries(Object.entries(variants).map(([k,v])=>[k,{bytes:Buffer.byteLength(v),matches:sha(v)===q.body?.sha256}]));
    }
  }
  fs.writeFileSync(path.join(dir,'H04-F02-cross-diagnostics.json'),JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));
}else if(mode==='cross-poll'||mode==='cross-wait'){
  assert.ok(state.crossRunId);
  let run;const deadline=Date.now()+(mode==='cross-wait'?45000:0);
  do{
    const {data}=await api('/api/plain-sequential-query?runId='+encodeURIComponent(state.crossRunId));run=data.run;
    if(run.status!=='RUNNING'||Date.now()>=deadline)break;
    await new Promise(resolve=>setTimeout(resolve,8000));
  }while(true);
  const receipts={};
  for(const role of ['CRITIC','JUDGE']){
    const r=run.roles?.[role];receipts[role]={turnId:r?.turnId??null,sessionId:r?.sessionId??null,state:r?.state??null,
      userMessageId:r?.browserReceipt?.userMessageId??r?.evidence?.userMessageId??null,
      assistantMessageId:r?.browserReceipt?.assistantMessageId??r?.evidence?.assistantMessageId??null,
      responseSha256:typeof r?.response==='string'?sha(r.response):null};
    if(r?.state==='ACK_CONFIRMED'&&typeof r.response==='string'){
      const archive=path.join(dir,`H04-F02-${role}-${state.crossRunId}-${r.turnId}-cross-response.txt`);
      if(fs.existsSync(archive))assert.equal(fs.readFileSync(archive,'utf8'),r.response);
      else fs.writeFileSync(archive,r.response,{flag:'wx'});
    }
  }
  state.crossPoll={at:new Date().toISOString(),runId:run.runId,requestId:run.requestId,status:run.status,state:run.state,receipts};save();
  console.log(JSON.stringify(state.crossPoll,null,2));
}else if(mode==='poll'||mode==='wait'){
  assert.ok(state.independentRunId);
  let run;
  const deadline=Date.now()+(mode==='wait'?45000:0);
  do{
    const {data}=await api('/api/plain-worker-loop?runId='+encodeURIComponent(state.independentRunId));
    run=data.run;
    if(run.status!=='RUNNING'||Date.now()>=deadline)break;
    await new Promise(resolve=>setTimeout(resolve,8000));
  }while(true);
  const receipts=(run.turns??[]).filter(t=>['CRITIC','JUDGE'].includes(t.role)&&['DISPATCH_PENDING','RESPONSE_SAVED','ACK_CONFIRMED','TURN_FAILED'].includes(t.receipt))
    .map(t=>({role:t.role,turnId:t.turnId,receipt:t.receipt,userMessageId:t.userMessageId??null,assistantMessageId:t.assistantMessageId??null,
      responseSha256:typeof t.received==='string'?sha(t.received):null,attachmentSha256:t.attachment?.sha256??null}));
  state.lastPoll={at:new Date().toISOString(),runId:run.runId,status:run.status,evidenceStatus:run.evidenceStatus,error:run.error??null,receipts};save();
  if(run.status!=='RUNNING'){
    for(const role of ['CRITIC','JUDGE']){
      const saved=(run.turns??[]).find(t=>t.role===role&&t.receipt==='RESPONSE_SAVED');
      const ack=(run.turns??[]).find(t=>t.role===role&&t.receipt==='ACK_CONFIRMED'&&t.turnId===saved?.turnId);
      if(saved&&ack&&typeof saved.received==='string'){
        const archive=path.join(dir,`H04-F02-${role}-${state.independentRunId}-${saved.turnId}-response.txt`);
        if(fs.existsSync(archive))assert.equal(fs.readFileSync(archive,'utf8'),saved.received);
        else fs.writeFileSync(archive,saved.received,{flag:'wx'});
        event('RESPONSE_ARCHIVED',{role,turnId:saved.turnId,sha256:sha(saved.received),ack:true});
      }
    }
  }
  console.log(JSON.stringify(state.lastPoll,null,2));
}else throw Error('Use prepare, submit or poll');
