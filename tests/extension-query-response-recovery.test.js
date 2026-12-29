import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { validResponse } from "../src/orchestration/query-response-receipt.js";
import { inspectDeliveryRequest } from "../src/runtime/web/delivery-inspection.js";
import { recoverSubmittedQueryResponse } from "../extension/runtime/bootstrap-recovery.js";
import { createControllerConnection } from "../extension/controller-connection.js";

class ExtensionOperationError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function recoveryFixture({ priorDocumentId = randomUUID(), tabCount = 1, observedUserMessageId = null,
  initialGenerating = false, changeDocumentAfterCapture = false, responseOnly = false, providerName = "CHATGPT_WEB",
  duplicatePrompt = false } = {}) {
  const runId = `query_${randomUUID()}`;
  const sessionId = `web_${runId}_CRITIC`;
  const turnId = `plain_turn_${randomUUID()}`;
  const userMessageId = providerName === "CLAUDE_WEB" ? "claude-dom:1" : randomUUID();
  const userMessageIdentity = providerName === "CLAUDE_WEB"
    ? {id:userMessageId,kind:"DOCUMENT_LOCAL",source:"ELEMENT_WEAKMAP",provider:providerName,
      contentScriptInstanceId:priorDocumentId,matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"}
    : {id:userMessageId,kind:"PROVIDER_STABLE",source:"DATA_MESSAGE_ID",provider:providerName,contentScriptInstanceId:priorDocumentId};
  const expectedUserText = "Exact synthetic user prompt";
  const expectedUserBodySha256 = createHash("sha256").update(expectedUserText).digest("hex");
  const expectedUserBodyUtf8Bytes = Buffer.byteLength(expectedUserText);
  const assistantMessageId = randomUUID();
  const conversationId = randomUUID();
  const conversationUrl = providerName === "CLAUDE_WEB" ? `https://claude.ai/chat/${conversationId}`
    : `https://chatgpt.com/c/${conversationId}`;
  const candidate = { id:42, windowId:8, incognito:false, url:conversationUrl, pendingUrl:undefined };
  const page = { ok:true, ready:true, busy:false, generating:initialGenerating, url:conversationUrl,
    conversationId, documentId:providerName === "CLAUDE_WEB" ? priorDocumentId : randomUUID(), frameId:0 };
  const responseText = "Completed response captured from the exact adjacent assistant message.";
  const state = { webProvider:providerName, controllerUrl:"ws://127.0.0.1:8787/ws/extension",
    extensionIdentity:randomUUID(), lastBoundRunId:runId, lastBoundSessionId:sessionId,
    currentDeliveryId:turnId, completedDelivery:null, lastAcknowledgedDelivery:null, lastDeliveryDiscard:null,
    invalidDeliveryArchives:{}, deliveryScopes:{}, conversationUrl:providerName === "CLAUDE_WEB" ? "https://claude.ai/new" : "https://chatgpt.com/", conversationId:null,
    tabId:17, windowId:3, documentId:priorDocumentId, frameId:0, bindingStatus:"AMBIGUOUS" };
  let tabQueries = 0, bindCalls = 0, updateCalls = 0, persisted = 0, pingCount = 0;
  const messages = [];
  const store = {
    async read() { return structuredClone(state); },
    async bindSession(patch,previous) {
      assert.deepEqual(previous,state);
      bindCalls++;
      assert.equal(patch.lastBoundRunId, runId);
      assert.equal(patch.lastBoundSessionId, sessionId);
      assert.equal(Object.hasOwn(patch, "runId"), false);
      assert.equal(Object.hasOwn(patch, "sessionId"), false);
      Object.assign(state, structuredClone(patch));
      return structuredClone(state);
    },
    async updateIf(expected, patch) {
      updateCalls++;
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(state[key], value, key);
      Object.assign(state, structuredClone(patch));
      return structuredClone(state);
    },
  };
  const chrome = {
    tabs:{
      async get() { return candidate; },
      async query() { tabQueries++; return Array.from({length:tabCount},(_,index)=>({...candidate,id:candidate.id+index})); },
      async sendMessage(_tabId, message) {
        if (message.type === "agent.ping") {
          pingCount++;
          return changeDocumentAfterCapture && pingCount > 1 ? { ...page, documentId:randomUUID() } : page;
        }
        if (message.type === "agent.provider-recovery-pair") return duplicatePrompt
          ? {ok:false,code:"QUERY_PROMPT_AMBIGUOUS"}
          : {ok:true,documentId:page.documentId,conversationId,userMessageId:observedUserMessageId ?? userMessageId,
            userMessageIdentity:{...userMessageIdentity,contentScriptInstanceId:page.documentId},assistantMessageId,
            promptFingerprint:{sha256:expectedUserBodySha256,utf8Bytes:expectedUserBodyUtf8Bytes},
            identityVerifiedBy:providerName === "CLAUDE_WEB"
              ? "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT" : "PROVIDER_STABLE_ID_AND_PROMPT",
            association:"DIRECT_DOM_ORDER",messageCount:2};
        assert.equal(message.type, "agent.recheck");
        const expected = message.payload;
        return { ok:true, capture:{ phase:"COMPLETED", captureId:expected.captureId,
          documentId:page.documentId, conversationId, userMessageId, assistantMessageId,
          responseAssociation:"DIRECT_DOM_ORDER", extracted:responseText,
          ...(responseOnly ? {evidenceMode:"RESPONSE_ONLY",bodyHtml:[],observation:{responseTextSource:"DOM_TEXT_ONLY",
            responseTextAccess:"OBSERVED_BODY"}} : {pageHtml:"<evidence>"}) } };
      },
    },
    scripting:{
      async executeScript() { return [{ frameId:0, documentId:page.documentId, result:{ result:"FOUND",
        observedUrl:conversationUrl, userMessageId:observedUserMessageId ?? userMessageId, assistantObservation:"ADJACENT_ASSISTANT",
        adjacentAssistantMessageId:assistantMessageId } }]; },
    },
  };
  const message = { requestId:randomUUID(), payload:{ recoverQuery:{ runId, sessionId, turnId, userMessageId,userMessageIdentity,
    expectedUserBodySha256,expectedUserBodyUtf8Bytes,conversationUrl, conversationId, priorTabId:state.tabId, priorDocumentId } } };
  const deps = {
    chrome, store, turnGate:{ reserve:() => ({id:randomUUID()}), release() {} },
    send:value => messages.push(value), errorPayload:error => ({ code:error.code ?? "UNKNOWN", message:error.message }),
    ExtensionOperationError, deliveryDetails:async saved => ({ currentDeliveryId:saved.currentDeliveryId,
      completedDelivery:saved.completedDelivery }),
    persistRecovered:async capture => {
      persisted++;
      return { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:capture.captureId,
        persistedAt:Date.now(),response:{sha256:createHash("sha256").update(capture.extracted).digest("hex"),
          utf8Bytes:Buffer.byteLength(capture.extracted)} };
    },
  };
  return { message, deps, state, messages, get counts() { return {tabQueries,bindCalls,updateCalls,persisted}; },
    expected:{runId,sessionId,turnId,userMessageId,userMessageIdentity,conversationUrl,conversationId,responseText,assistantMessageId,
      expectedUserBodySha256,expectedUserBodyUtf8Bytes} };
}

test("query copy requires the current authenticated sender and pins its browser document",async t=>{
  const f=recoveryFixture(), owner=f.state, connection={authenticated:true};
  const {conversationUrl:pageUrl,userMessageId,turnId,runId}=f.expected;
  const sender={url:pageUrl,tab:{id:owner.tabId},documentId:randomUUID(),frameId:0};
  const request={type:"agent.captureQueryPrompt",requestId:turnId,
    payload:{turnId,runId,documentId:owner.documentId,pageUrl,userMessageId}};
  let listener, calls=0, changeOwner=false;
  const prior=globalThis.chrome;
  t.after(()=>{if(prior===undefined) delete globalThis.chrome; else globalThis.chrome=prior;});
  globalThis.chrome={runtime:{onMessage:{addListener:fn=>{listener=fn;}}},
    tabs:{get:async id=>({id,url:pageUrl})},scripting:{executeScript:async ({target,args})=>{
      calls++;
      assert.deepEqual(target,{tabId:owner.tabId,documentIds:[sender.documentId]});
      assert.deepEqual(args,[{userMessageId,exactQuery:true},pageUrl]);
      if(changeOwner) owner.currentDeliveryId=null;
      return [{frameId:0,documentId:sender.documentId,result:{status:"CAPTURED",sha256:"a".repeat(64),utf8Bytes:7}}];
    }}};
  createControllerConnection({store:f.deps.store,connection}).registerMessages();
  const query=(from=sender)=>new Promise(resolve=>listener(request,from,resolve));
  for(const invalid of [{frameId:1},{tab:{id:99}},{documentId:null},{url:"https://chatgpt.com/"}]){
    assert.notEqual((await query({...sender,...invalid})).status,"CAPTURED");
  }
  connection.authenticated=false;
  assert.notEqual((await query()).status,"CAPTURED");
  assert.equal(calls,0);
  connection.authenticated=true;
  assert.equal((await query()).status,"CAPTURED");
  changeOwner=true;
  assert.notEqual((await query()).status,"CAPTURED");
  assert.equal(calls,2);
});

for (const mode of ["verified","different-user","partial","conflict","already-acked"]) test("detached root "+mode,async()=>{
  const f=recoveryFixture({observedUserMessageId:mode==="different-user"?randomUUID():null});
  const page=await f.deps.chrome.tabs.sendMessage(42,{type:"agent.ping"});
  const q=f.message.payload.recoverQuery;
  q.recoveryTarget={tabId:42,windowId:8,frameId:0,documentId:page.documentId,detachedRoot:true};
  Object.assign(f.state,{tabId:null,windowId:null,frameId:null,documentId:null,bindingStatus:"NEEDS_REBIND"});
  if(mode==="partial") f.state.frameId=0;
  if(mode==="conflict") f.state.deliveryScopes.other={currentDeliveryId:"other",tabId:42};
  if(mode==="already-acked") f.state.acknowledgedDeliveries=[{deliveryId:q.turnId}];
  const before=structuredClone(f.state);
  await recoverSubmittedQueryResponse(f.message,f.deps);
  if(mode==="verified"){
    assert.equal(f.counts.persisted,1,JSON.stringify(f.messages[0]));
    assert.equal(f.state.currentDeliveryId,q.turnId);
    assert.equal(f.state.completedDelivery.evidence.userMessageId,q.userMessageId);
  } else {
    assert.equal(f.counts.persisted,0);
    assert.deepEqual(f.state,before);
  }
});

test("a changed selected document rejects recovery before pair or copy",async()=>{
  const f=recoveryFixture(), before=structuredClone(f.state);
  f.message.payload.recoverQuery.recoveryTarget={tabId:42,windowId:8,frameId:0,documentId:randomUUID()};
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.equal(f.messages[0].type,"web.session.error");
  assert.match(JSON.stringify(f.messages[0]),/QUERY_RECOVERY_TARGET_CHANGED/u);
  assert.deepEqual(f.state,before);
  assert.equal(f.counts.persisted,0);
});

for (const failure of ["storage","hash"]) test("failed recapture preserves the old owner and response: "+failure, async () => {
  const f = recoveryFixture();
  const { turnId, userMessageId, assistantMessageId, responseText, conversationUrl, conversationId } = f.expected;
  Object.assign(f.state,{conversationUrl,conversationId,bindingStatus:"BOUND",completedDelivery:{
    turnId,rawText:responseText,evidence:{userMessageId,assistantMessageId,decisionEvidence:{
      status:"FAILED",code:"EVIDENCE_INVALID_RECORD"}}}});
  const before = structuredClone(f.state);
  const persist = f.deps.persistRecovered;
  f.deps.persistRecovered = async capture => {
    const receipt = await persist(capture);
    if (failure==="storage") return {status:"FAILED",code:"EVIDENCE_STORAGE_FAILED"};
    receipt.response.sha256 = "0".repeat(64);
    return receipt;
  };
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.equal(f.counts.persisted,1,JSON.stringify(f.messages));
  assert.equal(f.messages[0].type,"web.session.error");
  assert.deepEqual(f.state,before);
});

test("query response recovery accepts only the exact active ambiguous root owner before binding the unique conversation", async () => {
  const fixture = recoveryFixture();
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].type, "web.delivery.inspected");
  assert.equal(fixture.messages[0].payload.completedDelivery.rawText, fixture.expected.responseText);
  assert.equal(fixture.state.currentDeliveryId, fixture.expected.turnId);
  assert.equal(fixture.state.lastBoundRunId, fixture.expected.runId);
  assert.equal(fixture.state.lastBoundSessionId, fixture.expected.sessionId);
  assert.equal(fixture.state.bindingStatus, "BOUND");
  assert.equal(fixture.state.conversationUrl, fixture.expected.conversationUrl);
  assert.equal(fixture.state.conversationId, fixture.expected.conversationId);
  assert.deepEqual(fixture.counts, { tabQueries:2, bindCalls:1, updateCalls:0, persisted:1 });
  assert.equal(fixture.state.completedDelivery.evidence.decisionEvidence.status,"PERSISTED");
});

for (const mode of ["exact","wrong-hash","wrong-size","unavailable","changed-page","changed-pair","unproved-four"]) {
  test("same-Turn query copy is independently checked before binding: "+mode, async () => {
    const f = recoveryFixture({responseOnly:true});
    const {chrome}=f.deps;
    const original=chrome.tabs.sendMessage;
    let copies=0, pairs=0;
    chrome.tabs.sendMessage=async (tabId,msg,...args)=>{
      if (msg.type==="agent.provider-recovery-pair") {
        pairs++;
        const selection={userId:f.expected.userMessageId,assistantId:f.expected.assistantMessageId,index:0,messageCount:4};
        if (!msg.payload.promptCopy) return {ok:false,code:"QUERY_PROMPT_COPY_REQUIRED",witnessSha256:"f".repeat(64),
          selection:mode==="unproved-four"?undefined:selection};
        assert.equal(msg.payload.promptCopy.witnessSha256,"f".repeat(64));
        if (mode==="changed-page") return {ok:false,code:"WEB_DOCUMENT_CHANGED"};
        const result=await original(tabId,msg,...args);
        if (mode==="changed-pair") selection.assistantId=randomUUID();
        return {...result,promptBodySource:"PROVIDER_USER_COPY",messageCount:4,
          selection:mode==="unproved-four"?undefined:selection,assistantMessageId:selection.assistantId};
      }
      if (msg.type==="agent.recheck") assert.equal(msg.payload.promptCopy.userMessageId,f.expected.userMessageId);
      return original(tabId,msg,...args);
    };
    chrome.scripting.executeScript=async ({args,world})=>{
      copies++;
      assert.equal(world,"MAIN");
      assert.deepEqual(args,[{userMessageId:f.expected.userMessageId,exactQuery:true},f.expected.conversationUrl]);
      return [{frameId:0,documentId:randomUUID(),result:{
        status:mode==="unavailable"?"COPY_CONTROL_NOT_UNIQUE":"CAPTURED",
        sha256:mode==="wrong-hash"?"0".repeat(64):f.expected.expectedUserBodySha256,
        utf8Bytes:f.expected.expectedUserBodyUtf8Bytes+(mode==="wrong-size"?1:0)}}];
    };
    const before=structuredClone(f.state);
    await recoverSubmittedQueryResponse(f.message,f.deps);
    assert.equal(copies,1);
    assert.equal(pairs,["exact","changed-page","changed-pair","unproved-four"].includes(mode)?2:1);
    if (mode==="exact") {
      assert.equal(f.counts.persisted,1);
      assert.equal(f.state.completedDelivery.evidence.promptBodySource,"PROVIDER_USER_COPY");
      assert.equal(f.state.currentDeliveryId,f.expected.turnId);
    } else {
      assert.equal(f.messages[0].type,"web.session.error");
      assert.deepEqual(f.state,before);
      assert.equal(f.counts.persisted,0);
    }
  });
}

for (const change of ["session","witness"]) test("review copy rejects changed "+change,async()=>{
  const f=recoveryFixture(), q=f.message.payload.recoverQuery, chrome=f.deps.chrome;
  const send=chrome.tabs.sendMessage;
  q.reviewMismatch=true;
  let copied=false;
  chrome.tabs.sendMessage=async(id,m,...args)=>m.type==="agent.provider-recovery-pair"
    ? {ok:false,code:"QUERY_PROMPT_COPY_REQUIRED",witnessSha256:(copied && change==="witness"?"e":"f").repeat(64)}
    : send(id,m,...args);
  chrome.scripting.executeScript=async()=>{
    copied=true;
    if(change==="session") f.state.lastBoundSessionId="different";
    return [{frameId:0,documentId:randomUUID(),result:{status:"CAPTURED",text:"other",
      sha256:createHash("sha256").update("other").digest("hex"),utf8Bytes:5}}];
  };
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.equal(copied,true);
  assert.equal(f.messages[0].payload.code,"WEB_DOCUMENT_CHANGED");
  assert.equal(f.messages[0].payload.queryCopy,undefined);
  assert.equal(f.counts.persisted,0);
});

test("pilot review captures only an actual mismatch and rechecks the approved copy",async()=>{
  const f=recoveryFixture({responseOnly:true});
  const {chrome}=f.deps,expected=f.message.payload.recoverQuery;
  const original=chrome.tabs.sendMessage;
  expected.reviewMismatch=true;
  const text="\\*different\\*";
  const fp={sha256:createHash("sha256").update(text).digest("hex"),utf8Bytes:Buffer.byteLength(text)};
  chrome.tabs.sendMessage=async(id,m,...args)=>{
    if(m.type==="agent.provider-recovery-pair"){
      if(!m.payload.promptCopy)return {ok:false,code:"QUERY_PROMPT_COPY_REQUIRED",witnessSha256:"f".repeat(64)};
      assert.equal(m.payload.expectedUserBodySha256,fp.sha256);
      assert.equal(m.payload.promptCopy.text,undefined);
      return {...await original(id,m,...args),promptBodySource:"PROVIDER_USER_COPY",promptFingerprint:fp};
    }
    if(m.type==="agent.recheck")assert.deepEqual(m.payload.promptFingerprint,fp);
    return original(id,m,...args);
  };
  chrome.scripting.executeScript=async ({args})=>{
    assert.equal(args[0].review,true);
    return [{frameId:0,documentId:randomUUID(),result:{status:"CAPTURED",text,...fp}}];
  };
  const before=structuredClone(f.state);
  expected.inspectPromptOnly=true;
  const originalQuery=chrome.tabs.query, originalGet=chrome.tabs.get;
  chrome.tabs.get=async id=>({...await originalGet(id),id});
  chrome.tabs.query=async (...args)=>(await originalQuery(...args)).map(tab=>({...tab,id:expected.priorTabId}));
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.equal(f.messages.at(-1).payload.queryCopy?.text,text,JSON.stringify(f.messages.at(-1)));
  assert.deepEqual(f.state,before);
  assert.equal(f.counts.persisted,0);
  chrome.tabs.query=originalQuery;
  chrome.tabs.get=originalGet;
  delete expected.inspectPromptOnly;
  for(const approvals of [[],[{...fp,sha256:"0".repeat(64)}]]){
    expected.promptApprovals=approvals;
    await recoverSubmittedQueryResponse(f.message,f.deps);
    assert.equal(f.messages.at(-1).payload.queryCopy.text,text);
    assert.deepEqual(f.state,before);
    assert.equal(f.counts.persisted,0);
  }
  expected.promptApprovals=[{...fp,reviewId:"a".repeat(64),scope:"TURN"}];
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.equal(f.counts.persisted,1);
  assert.deepEqual(f.state.completedDelivery.evidence.promptApproval,expected.promptApprovals[0]);
  assert.deepEqual(f.state.completedDelivery.evidence.promptFingerprint,fp);
});

test("ChatGPT recovery carries observed stable identity and fingerprint through server receipt validation", async () => {
  const f = recoveryFixture({responseOnly:true});
  for (let id=1; id<=4; id++) {
    f.state.deliveryScopes["protected-"+id] = {currentDeliveryId:"turn-"+id,lastBoundRunId:"run-"+id,
      tabId:id,frameId:0,documentId:randomUUID(),conversationUrl:"https://chatgpt.com/c/"+randomUUID()};
  }
  const protectedOwners = structuredClone(f.state.deliveryScopes);
  f.deps.chrome.scripting.executeScript = async()=>assert.fail("must not compare Chrome IDs to script UUIDs");
  await recoverSubmittedQueryResponse(f.message,f.deps);
  assert.deepEqual(f.state.deliveryScopes,protectedOwners);
  assert.equal(f.state.currentDeliveryId,f.expected.turnId);
  assert.equal(f.state.lastAcknowledgedDelivery,null);
  const recoverQuery = f.message.payload.recoverQuery;
  const state = {binding:recoverQuery,runtimeIdentity:{provider:"CHATGPT_WEB"},activeTurnId:null,sessionOperation:null,
    pendingCount:0,request:async()=>f.messages[0],acceptReturnedBinding(){},setAmbiguousTurnId(){},setReady(){}};
  const check = () => inspectDeliveryRequest(state,{recoverQuery});
  await check();
  const completed = f.messages[0].payload.completedDelivery;
  const evidence = completed.evidence;
  const role = {...recoverQuery,text:"Exact synthetic user prompt"};
  assert.equal(validResponse(completed,role,recoverQuery.userMessageIdentity),true);
  for (const invalidate of [
    e=>e.userMessageIdentity.provider="OTHER",
    e=>e.userMessageIdentity.id=e.userMessageId=randomUUID(),
    e=>e.promptFingerprint.sha256="0".repeat(64), e=>e.promptFingerprint.utf8Bytes++,
    e=>e.userMessageIdentity.contentScriptInstanceId=randomUUID(),e=>e.userMessageIdentity=null,
  ]) {
    const copy = structuredClone(evidence);
    invalidate(evidence);
    assert.equal(validResponse(completed,role,recoverQuery.userMessageIdentity),false);
    await assert.rejects(check(),{code:"DELIVERY_RECOVERY_MISMATCH"});
    Object.assign(evidence,copy);
  }
});

for (const fault of ["body","document","capture"]) {
  test("ChatGPT recovery leaves the original owner unchanged on "+fault+" mismatch",async()=>{
    const f=recoveryFixture(), send=f.deps.chrome.tabs.sendMessage;
    const prior=structuredClone(f.state);
    f.deps.chrome.tabs.sendMessage=async(...args)=>{
      const reply=await send(...args);
      if(fault==="document" && reply.userMessageIdentity) reply.userMessageIdentity.contentScriptInstanceId=randomUUID();
      if(fault==="body" && reply.promptFingerprint) reply.promptFingerprint.utf8Bytes--;
      if(fault==="capture" && reply.capture) reply.capture.assistantMessageId=randomUUID();
      return reply;
    };
    await recoverSubmittedQueryResponse(f.message,f.deps);
    assert.equal(f.messages[0].payload.code,fault==="capture"?"QUERY_RECOVERY_CAPTURE_INVALID":"QUERY_RECOVERY_PAIR_INVALID");
    assert.equal(f.counts.bindCalls,0);
    assert.equal(f.counts.persisted,0);
    assert.deepEqual(f.state,prior);
  });
}

test("Claude query recovery accepts the historical claude-dom:1 only with exact document and prompt evidence", async () => {
  const fixture=recoveryFixture({providerName:"CLAUDE_WEB"});
  let inspected=false;
  fixture.deps.chrome.scripting.executeScript=async()=>{inspected=true;return[];};
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(inspected,false);
  assert.equal(fixture.messages.at(-1).type,"web.delivery.inspected",JSON.stringify(fixture.messages));
  assert.equal(fixture.state.completedDelivery.rawText,fixture.expected.responseText);
  assert.equal(fixture.state.completedDelivery.evidence.identityVerifiedBy,
    "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT");
  assert.equal(fixture.state.completedDelivery.evidence.userMessageId,"claude-dom:1");
  assert.equal(fixture.counts.persisted,1);
});

test("Claude recovery rejects duplicate exact prompt matches with a specific boundary", async () => {
  const fixture=recoveryFixture({providerName:"CLAUDE_WEB",duplicatePrompt:true});
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages[0].type,"web.session.error");
  assert.equal(fixture.messages[0].payload.code,"QUERY_PROMPT_AMBIGUOUS");
  assert.equal(fixture.counts.persisted,0);
});

test("Claude recovery refuses a different conversation even when the root owner and temporary ID match", async () => {
  const fixture=recoveryFixture({providerName:"CLAUDE_WEB"});
  const wrongConversationId=randomUUID();
  fixture.message.payload.recoverQuery.conversationId=wrongConversationId;
  fixture.message.payload.recoverQuery.conversationUrl=`https://claude.ai/chat/${wrongConversationId}`;
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages[0].type,"web.session.error");
  assert.equal(fixture.messages[0].payload.code,"TAB_NOT_FOUND");
  assert.equal(fixture.counts.bindCalls,0);
  assert.equal(fixture.counts.persisted,0);
  assert.equal(fixture.state.currentDeliveryId,fixture.expected.turnId);
});

test("a document-local message ID cannot be reused under a different document scope", async () => {
  const fixture=recoveryFixture({providerName:"CLAUDE_WEB"});
  fixture.message.payload.recoverQuery.userMessageIdentity.contentScriptInstanceId=randomUUID();
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages[0].type,"web.session.error");
  assert.equal(fixture.messages[0].payload.code,"QUERY_MESSAGE_IDENTITY_UNCONFIRMED");
  assert.equal(fixture.counts.tabQueries,0);
  assert.equal(fixture.counts.persisted,0);
});

test("recovery rejects a changed active delivery without touching the conversation", async () => {
  const fixture=recoveryFixture({providerName:"CLAUDE_WEB"});
  fixture.state.currentDeliveryId=`plain_turn_${randomUUID()}`;
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages[0].type,"web.session.error");
  assert.equal(fixture.messages[0].payload.code,"DELIVERY_RECOVERY_MISMATCH");
  assert.equal(fixture.counts.tabQueries,0);
  assert.equal(fixture.counts.persisted,0);
});

test("query response recovery rejects a root owner whose saved document differs from the Run", async () => {
  const fixture = recoveryFixture({ priorDocumentId:randomUUID() });
  fixture.message.payload.recoverQuery.priorDocumentId = randomUUID();
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].type, "web.session.error");
  assert.equal(fixture.messages[0].payload.code, "QUERY_MESSAGE_IDENTITY_UNCONFIRMED");
  assert.equal(fixture.counts.tabQueries, 0);
  assert.equal(fixture.counts.persisted, 0);
});

test("query response recovery refuses zero or duplicate canonical tabs", async t => {
  for (const scenario of [{tabCount:0,code:"TAB_NOT_FOUND"},{tabCount:2,code:"AMBIGUOUS"}]) {
    await t.test(scenario.code, async () => {
      const fixture = recoveryFixture({tabCount:scenario.tabCount});
      await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
      assert.equal(fixture.messages[0].type, "web.session.error");
      assert.equal(fixture.messages[0].payload.code, scenario.code);
      assert.equal(fixture.counts.bindCalls, 0);
      assert.equal(fixture.counts.persisted, 0);
    });
  }
});

test("query response recovery refuses a different user message ID or active generation", async t => {
  for (const scenario of [
    { title:"user message ID mismatch", options:{observedUserMessageId:randomUUID()}, code:"QUERY_RECOVERY_PAIR_INVALID" },
    { title:"page is generating", options:{initialGenerating:true}, code:"QUERY_RECOVERY_PAGE_NOT_READY" },
  ]) {
    await t.test(scenario.title, async () => {
      const fixture = recoveryFixture(scenario.options);
      await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
      assert.equal(fixture.messages[0].type, "web.session.error");
      assert.equal(fixture.messages[0].payload.code, scenario.code);
      assert.equal(fixture.counts.bindCalls, 0);
      assert.equal(fixture.counts.persisted, 0);
    });
  }
});

test("query response recovery refuses a document change during capture", async () => {
  const fixture = recoveryFixture({changeDocumentAfterCapture:true});
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages[0].type, "web.session.error");
  assert.equal(fixture.messages[0].payload.code, "WEB_DOCUMENT_CHANGED");
  assert.equal(fixture.counts.updateCalls, 0);
  assert.equal(fixture.counts.persisted, 0);
  assert.equal(fixture.state.currentDeliveryId, fixture.expected.turnId);
});

test("query recovery accepts response-only evidence from the exact pair without a full DOM snapshot",async()=>{
  const fixture=recoveryFixture({responseOnly:true});
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages.at(-1).type,"web.delivery.inspected");
  assert.equal(fixture.state.completedDelivery.rawText,fixture.expected.responseText);
  assert.equal(fixture.state.completedDelivery.evidence.responseTextAccess,"OBSERVED_BODY");
  assert.equal(fixture.counts.persisted,1);
});

test("restart: approved turn checks live DOM without user Copy in inspection and recovery",async()=>{
  const {readFileSync}=await import("node:fs");
  const {runInNewContext}=await import("node:vm");
  for(const mutation of ["none","inspect","body","route","assistant","user","duplicate","different document"]){
    const f=recoveryFixture({responseOnly:true,changeDocumentAfterCapture:mutation==="different document"});
    const {chrome}=f.deps, q=f.message.payload.recoverQuery;
    const sha=s=>createHash("sha256").update(s).digest("hex");
    const text="reviewed body";
    const anchor={route:sha(q.conversationUrl),userId:q.userMessageId,assistantId:f.expected.assistantMessageId,
      body:{sha256:sha(text),utf8Bytes:Buffer.byteLength(text)}};
    if(mutation==="route")anchor.route=sha("other");
    if(mutation==="assistant")anchor.assistantId=randomUUID();
    if(mutation==="user")anchor.userId=randomUUID();
    q.promptApprovals=[{anchor,reviewId:"a".repeat(64),scope:"TURN",sha256:sha("old copy"),utf8Bytes:8}];
    if(mutation==="inspect")Object.assign(q,{inspectPromptOnly:true,verifyApproval:true,inspectionTabId:42});
    const node={getAttribute:key=>({"data-message-id":q.userMessageId,"data-message-author-role":"user"})[key],
      querySelector:()=>({isConnected:true,textContent:mutation==="body"?"reviewed BODY":text})};
    const context={crypto,TextEncoder,document:{querySelectorAll:()=>mutation==="duplicate"?[node,node]:[node]}};
    runInNewContext(readFileSync("extension/runtime/response-text.js","utf8"),context);
    let copies=0;
    chrome.scripting.executeScript=async()=>{copies++;throw Error("Copy forbidden");};
    const send=chrome.tabs.sendMessage;
    chrome.tabs.sendMessage=async(id,m)=>{
      const result=await send(id,m);
      if(!["agent.provider-recovery-pair","agent.recheck"].includes(m.type))return result;
      const p=m.payload;
      assert.equal(p.reviewedTurn,true);
      const fp=p.promptFingerprint??{sha256:p.expectedUserBodySha256,utf8Bytes:p.expectedUserBodyUtf8Bytes};
      const v=await context.WebBridgeResponseText.verifyPromptBody({id:q.userMessageId,identity:q.userMessageIdentity},
        fp,{provider:"CHATGPT_WEB"},p.promptCopy,p.reviewedTurn);
      return {...result,promptBodySource:v.source,promptFingerprint:v.fingerprint};
    };
    await recoverSubmittedQueryResponse(f.message,f.deps);
    assert.equal(copies,0);
    assert.equal(f.counts.persisted,mutation==="none"?1:0,mutation+JSON.stringify(f.messages.at(-1)?.payload.code));
    if(mutation==="inspect")assert.equal(f.messages.at(-1).payload.verifiedReview.reviewId,q.promptApprovals[0].reviewId);
    if(mutation!=="none"){assert.equal(f.counts.bindCalls,0);continue;}
    const response=f.state.completedDelivery,role={...q,text:"Exact synthetic user prompt"};
    assert.equal(validResponse(response,role,q.userMessageIdentity,q.promptApprovals),true);
    assert.equal(validResponse(response,role,q.userMessageIdentity,[]),false);
    response.evidence.assistantMessageId=randomUUID();
    assert.equal(validResponse(response,role,q.userMessageIdentity,q.promptApprovals),false);
  }
});
