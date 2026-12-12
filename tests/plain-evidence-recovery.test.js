import test from "node:test";
import assert from "node:assert/strict";
import { refreshCompletedDelivery } from "../extension/runtime/bootstrap-recovery.js";
import { closeFinishedPreparationTab, recordOwnedTabAcknowledgement } from "../extension/runtime/preparation-tab-ownership.js";

const fixture = () => {
  const runId="plain_11111111-1111-4111-8111-111111111111";
  const sessionId=`web_${runId}_CRITIC`;
  const state = {
    currentDeliveryId:"plain_turn_1", lastBoundRunId:runId, lastBoundSessionId:sessionId,
    tabId:7, documentId:"document_1", frameId:0, conversationUrl:"https://chatgpt.com/c/conversation_1",
    conversationId:"conversation_1", lastObservedUserMessageId:"user_1", lastObservedAssistantMessageId:"assistant_1",
    deliveryScopes:{[sessionId]:{currentDeliveryId:"plain_turn_1",lastBoundRunId:runId}},
    completedDelivery:{turnId:"plain_turn_1",rawText:"exact answer",binding:{runId,sessionId,
      tabId:7,documentId:"document_1",conversationId:"conversation_1"},evidence:{userMessageId:"user_1",assistantMessageId:"assistant_1"}},
  };
  const store = { read:async()=>structuredClone(state), update:async patch=>Object.assign(state,patch) };
  const sent=[];
  const result={ok:true,text:"exact answer",evidence:{userMessageId:"user_1",assistantMessageId:"assistant_1",
    conversationId:"conversation_1",documentId:"document_1"},decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",deliveryId:"plain_turn_1"}};
  const ownership={};
  const deps={chrome:{storage:{local:{get:async key=>key===null?{...ownership}:{[key]:ownership[key]},
      set:async patch=>Object.assign(ownership,patch),remove:async key=>delete ownership[key]}},
    tabs:{sendMessage:async(_tab,message)=>{sent.push(message);return structuredClone(result);}}},store,
    turnGate:{reserve:id=>id,release:()=>{}},send:message=>sent.push(message),errorPayload:error=>({code:error.code}),
    ExtensionOperationError:class extends Error{constructor(code){super(code);this.code=code;}},deliveryDetails:async()=>({})};
  return {state,sent,deps};
};

test("same Plain response can be recaptured with a stable idempotency key",async()=>{
  const f=fixture();
  await refreshCompletedDelivery({requestId:"inspect_1",payload:{refreshCompleted:true}},f.deps);
  await refreshCompletedDelivery({requestId:"inspect_2",payload:{refreshCompleted:true}},f.deps);
  const observations=f.sent.filter(message=>message.type==="agent.recheck");
  assert.equal(observations.length,2);
  assert.match(observations[0].payload.captureId,/^[a-f0-9-]{36}$/u);
  assert.equal(observations[1].payload.captureId,observations[0].payload.captureId);
  assert.ok(f.sent.some(message=>message.type==="web.delivery.inspected"));
});

test("changed owner, response, message pair, or missing PERSISTED receipt is rejected",async t=>{
  for (const scenario of ["owner","owner-race","response","message","receipt"]) await t.test(scenario,async()=>{
    const f=fixture();
    if(scenario==="owner") f.state.deliveryScopes[f.state.lastBoundSessionId].currentDeliveryId="other_turn";
    if(scenario==="owner-race") f.deps.chrome.tabs.sendMessage=async()=>{
      f.state.deliveryScopes[f.state.lastBoundSessionId].currentDeliveryId="other_turn";
      return {ok:true,text:"exact answer",evidence:{userMessageId:"user_1",assistantMessageId:"assistant_1",conversationId:"conversation_1",documentId:"document_1"},decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",deliveryId:"plain_turn_1"}};
    };
    if(scenario==="response") f.deps.chrome.tabs.sendMessage=async()=>({ok:true,text:"changed answer",evidence:{userMessageId:"user_1",assistantMessageId:"assistant_1",conversationId:"conversation_1",documentId:"document_1"},decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",deliveryId:"plain_turn_1"}});
    if(scenario==="message") f.deps.chrome.tabs.sendMessage=async()=>({ok:true,text:"exact answer",evidence:{userMessageId:"other_user",assistantMessageId:"assistant_1",conversationId:"conversation_1",documentId:"document_1"},decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",deliveryId:"plain_turn_1"}});
    if(scenario==="receipt") f.deps.chrome.tabs.sendMessage=async()=>({ok:true,text:"exact answer",evidence:{userMessageId:"user_1",assistantMessageId:"assistant_1",conversationId:"conversation_1",documentId:"document_1"},decisionEvidence:{status:"FAILED",code:"EVIDENCE_DISCONNECTED"}});
    await refreshCompletedDelivery({requestId:"inspect_1",payload:{refreshCompleted:true}},f.deps);
    assert.ok(f.sent.some(message=>message.type==="web.session.error"));
    assert.equal(f.sent.some(message=>message.type==="web.delivery.inspected"),false);
  });
});

test("recaptures a saved Plain response into a durably owned replacement tab", async () => {
  const f = fixture();
  const savedBinding = structuredClone(f.state.completedDelivery.binding);
  Object.assign(f.state,{ tabId:null, documentId:null, frameId:null });
  let target, opened = 0, uploads = 0;
  const page = { ok:true, ready:true, busy:false, generating:false, url:f.state.conversationUrl,
    conversationId:f.state.conversationId, documentId:"new-document", frameId:0,
    composerEmpty:false, attachmentsPresent:false };
  const removed=[];
  f.deps.chrome.tabs = {
    query:async () => target ? [target] : [],
    create:async input => {
      opened++;
      assert.deepEqual(input,{ url:f.state.conversationUrl, active:false });
      return target = { id:13, windowId:3, url:input.url };
    },
    get:async id => ({ ...target, id, status:"complete" }),
    remove:async id => { removed.push(id); },
    sendMessage:async (tabId,message) => {
      assert.equal(tabId,13);
      if (message.type === "agent.ping") return page;
      assert.equal(message.type,"agent.recheck");
      assert.equal(message.payload.captureSavedPlainResponse,true);
      assert.equal(message.payload.expectedDocumentId,"new-document");
      return { ok:true, capture:{ ...message.payload, documentId:page.documentId,
        conversationId:page.conversationId, extracted:f.state.completedDelivery.rawText } };
    },
  };
  f.deps.store.updateIf = async (expected,patch) => {
    for (const [key,value] of Object.entries(expected)) assert.deepEqual(f.state[key],value);
    Object.assign(f.state,patch);
  };
  f.deps.persistRecovered = async (capture,saved,tabId) => {
    uploads++;
    assert.equal(tabId,13);
    assert.equal(saved.tabId,null);
    return { status:"PERSISTED",captureId:capture.captureId,phase:"COMPLETED",deliveryId:saved.currentDeliveryId };
  };
  await refreshCompletedDelivery({requestId:"inspect_1",payload:{refreshCompleted:true}},f.deps);
  assert.equal(f.sent.at(-1).type,"web.delivery.inspected");
  assert.equal(opened,1);
  assert.equal(uploads,1);
  assert.equal(f.state.completedDelivery.binding.tabId,13);
  assert.equal(f.state.completedDelivery.binding.documentId,"new-document");
  assert.notEqual(f.state.completedDelivery.binding.documentId,savedBinding.documentId);
  assert.equal(f.state.completedDelivery.decisionEvidence.status,"PERSISTED");
  assert.ok(f.state.deliveryScopes[f.state.lastBoundSessionId].tabId === 13);
  f.state.currentDeliveryId=null;
  f.state.deliveryScopes[f.state.lastBoundSessionId].currentDeliveryId=null;
  f.state.lastAcknowledgedDelivery={ deliveryId:"plain_turn_1", sessionId:f.state.lastBoundSessionId,
    runId:f.state.lastBoundRunId, conversationUrl:f.state.conversationUrl, conversationId:f.state.conversationId,
    tabId:13, windowId:3, documentId:"new-document" };
  page.composerEmpty=true;
  assert.equal(await recordOwnedTabAcknowledgement(f.deps.chrome, f.state),true);
  const cleanup=await closeFinishedPreparationTab(f.deps.chrome,{ read:async()=>structuredClone(f.state) },{
    runId:f.state.lastBoundRunId, sessionId:f.state.lastBoundSessionId, deliveryId:"plain_turn_1",
    conversationUrl:f.state.conversationUrl, conversationId:f.state.conversationId,
    tabId:13, windowId:3, documentId:"new-document" });
  assert.deepEqual(cleanup,{status:"CLOSED",tabId:13});
  assert.deepEqual(removed,[13]);
});
