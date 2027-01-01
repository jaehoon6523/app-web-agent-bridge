import { inspectChatGptTabs } from "../extension/runtime/tab-diagnostics.js";
import { projectDiagnostics } from "../src/orchestration/preparation-diagnostics.js";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { preparePlainReviewTab } from "../src/plain-review-preflight.js";
import { WebSessionAdapter, WebExtensionTransport } from "../src/runtime/web/session-adapter.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createBoundSessionActions } from "../extension/bound-session.js";
import { createStoredTarget } from "../extension/runtime/current-target.js";
import { conversationTabCandidates } from "../extension/runtime/conversation-bootstrap.js";
import { bindOwnedPlainRoot, inspectOwnedPreparationTabs } from "../extension/runtime/preparation-tab-ownership.js";
import { handlePrepare } from "../extension/runtime/session-preparation.js";
import { handleDeliveryAcknowledgement } from "../extension/runtime/delivery-ack.js";

function fixture(provider,root,oldRoot) {
  const data = {lastBoundRunId:"query_"+randomUUID(),currentDeliveryId:"old",tabId:9,windowId:2,
    conversationUrl:oldRoot,documentId:randomUUID(),frameId:0,bindingStatus:"AMBIGUOUS",
    completedDelivery:{turnId:"old",rawText:"retained"},bindingError:"keep"};
  data.lastBoundSessionId = "web_"+data.lastBoundRunId+"_JUDGE";
  const local={get:async()=>structuredClone(data),set:async patch=>Object.assign(data,structuredClone(patch))};
  const store=createExtensionStateStore(local);
  const tab={id:12,windowId:1,url:root,status:"complete"};
  const page={ok:true,ready:true,busy:false,generating:false,url:root,conversationId:null,composerEmpty:true,
    attachmentsPresent:false,attachmentCount:0,documentId:randomUUID(),frameId:0,pageStatus:"READY",composerPresent:true,
    transport:{status:"RESPONDED"},pageState:{visibilityState:"visible",hasFocus:true}};
  const chrome={storage:{local},tabs:{get:async id=>id===tab.id?tab:null,query:async()=>[tab],sendMessage:async()=>page}};
  let recheckedDocumentId;
  const actions=createBoundSessionActions({store,chrome,bindOwnedPlainRoot,createStoredTarget,conversationTabCandidates,
    bridgeLog:()=>{},focusTab:async()=>{},waitForContentScript:async()=>page,
    inspectBoundDocument:async()=>({documentId:recheckedDocumentId ?? page.documentId,frameId:0}),
    createConversationBootstrapTab:async (_chrome,_wait,_provider,_window,created)=>{await created(tab);return tab;},
    ExtensionOperationError:class extends Error {constructor(code,message,details){super(message);this.code=code;this.details=details;}},
  });
  class Transport extends WebExtensionTransport {
    get authenticated(){return true;}
    send(message){
      const send=reply=>queueMicrotask(()=>this.emit("message",{protocolVersion:2,...reply}));
      if(message.type==="web.delivery.inspect"){
        send({type:"web.delivery.inspected",requestId:message.requestId,payload:{
          detachedReviewProtocol:1,extensionBusy:false,scopedDeliveries:[],pageReachable:false,
          currentDeliveryId:data.currentDeliveryId,sessionId:data.lastBoundSessionId,runId:data.lastBoundRunId,
          documentId:data.documentId,tabId:data.tabId,frameId:0,conversationUrl:data.conversationUrl,hasCompletedDelivery:true}});
        return;
      }
      assert.equal(message.type,"web.session.prepare");
      void handlePrepare(message,false,{...actions,store,send,turnGate:{reserve:()=>1,release:()=>{}},
        bridgeLog:()=>{},broadcastPopupState:()=>{},connection:{},errorPayload:e=>({code:e.code,message:e.message})});
    }
  }
  const transport=new Transport({sharedSecret:"test-review-01234567890123456789",expectedExtensionIdentity:"fixture"});
  const web=new WebSessionAdapter({provider,transport,responseTimeoutMs:1000});
  const collect=async()=>({tabs:(await inspectChatGptTabs(chrome.tabs)).map(projectDiagnostics),
    preparationTabs:await inspectOwnedPreparationTabs(chrome,await store.read())});
  const runId="plain_"+randomUUID();
  const input={provider,runId,sessionId:"web_"+runId+"_CRITIC",tabId:tab.id,conversationUrl:null,conversationId:null};
  return {data,store,actions,input,local,page,tab,replaceDocument:() => { recheckedDocumentId = randomUUID(); },
    prepare:()=>preparePlainReviewTab({web,collect,role:"CRITIC",freshOnly:true})};
}

test("a changed first document is never written into the newly created owner record", async () => {
  const f = fixture("CHATGPT_WEB", "https://chatgpt.com/", "https://claude.ai/new");
  const before = await f.store.read();
  f.replaceDocument();
  await assert.rejects(f.actions.prepareBoundSession({ ...f.input, createNewConversation:true, detachedReview:true }),
    {code:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED"});
  assert.equal(f.data[`bridge-preparation-tab:${f.tab.id}`].documentId,undefined);
  assert.deepEqual(await f.store.read(), before);
});

for (const kind of ["plain", "query"]) {
  for (const [composerEmpty, attachmentCount] of [[false,0],[true,1]]) {
    test(`${kind} registers its new document when draft or attachment blocks readiness (${attachmentCount})`, async () => {
      const f = fixture("CHATGPT_WEB", "https://chatgpt.com/", "https://claude.ai/new");
      await f.store.update({currentDeliveryId:null, completedDelivery:null});
      const before = await f.store.read();
      const runId = kind + "_" + randomUUID(), sessionId = `web_${runId}_CRITIC`;
      Object.assign(f.page, {composerEmpty, attachmentCount});
      await assert.rejects(f.actions.prepareBoundSession({ ...f.input, runId, sessionId, createNewConversation:true,
        detachedReview:kind === "plain" }), { code:"ROOT_INPUT_NOT_EMPTY" });
      const record = f.data[`bridge-preparation-tab:${f.tab.id}`];
      assert.equal(record.documentId, f.page.documentId);
      assert.equal(record.sessionId, sessionId);
      assert.deepEqual(await f.store.read(), before);
    });
  }
}

for (const [provider,root,oldRoot] of [
  ["CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new"],
  ["CLAUDE_WEB","https://claude.ai/new","https://chatgpt.com/"],
  ["CHATGPT_WEB","https://chatgpt.com/","https://chatgpt.com/"],
]) test("independent review preserves missing owner: "+oldRoot+" -> "+root,async()=>{
  const {store,actions,input,prepare}=fixture(provider,root,oldRoot);
  const before=await store.read();
  assert.equal((await prepare()).tabId,12);
  assert.deepEqual(await store.read(),before);
  await actions.rebindSession(input);
  const scope=(await store.read()).deliveryScopes[before.lastBoundSessionId];
  assert.equal(scope.currentDeliveryId,"old");
  assert.deepEqual(scope.completedDelivery,before.completedDelivery);
  await assert.rejects(store.reserveDelivery("old"),{code:"RECOVERY_REQUIRED"});
  await store.reserveDelivery("new");
  await store.update({completedDelivery:{turnId:"new"}});
  let reply;
  await handleDeliveryAcknowledgement({store,message:{requestId:"new",payload:{sessionId:input.sessionId,
    expected:{runId:input.runId,conversationUrl:root,conversationId:null}}},send:r=>{reply=r;},broadcastPopupState:()=>{}});
  assert.equal(reply.type,"web.delivery.acknowledged");
  const after=await store.read();
  assert.equal(after.currentDeliveryId,null);
  assert.deepEqual(after.deliveryScopes[before.lastBoundSessionId],scope);
  const restored=await store.selectDeliveryScope({sessionId:before.lastBoundSessionId,deliveryId:"old"});
  assert.equal(restored.currentDeliveryId,"old");
  assert.deepEqual(restored.completedDelivery,before.completedDelivery);
});

test("role mismatch restores the exact previous owner and receipt",async()=>{
  const {store,actions,input,prepare}=fixture("CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new");
  const before=await store.read();
  await prepare();
  await assert.rejects(actions.rebindSession({...input,sessionId:input.sessionId.replace("CRITIC","JUDGE")}),
    {code:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED"});
  assert.deepEqual(await store.read(),before);
});

test("changed owner cannot be overwritten by stale binding or a missing session",async()=>{
  const {store,input,prepare}=fixture("CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new");
  const before=await store.read();
  await store.update({lastBoundSessionId:null});
  await assert.rejects(prepare(),{code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
  const patch={lastBoundSessionId:input.sessionId,lastBoundRunId:input.runId,bindingStatus:"ROOT_READY",tabId:12};
  await assert.rejects(store.bindSession(patch,before),{code:"DELIVERY_RECOVERY_MISMATCH"});
  await assert.rejects(store.bindSession(patch),{code:"DELIVERY_SCOPE_OWNER_UNCONFIRMED"});
  assert.equal((await store.read()).currentDeliveryId,"old");
});

test("tab ownership write failure rolls back the entire session, including delivery scopes", async()=>{
  const {store,actions,input,prepare,local}=fixture("CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new");
  const before=await store.read();
  await prepare();
  const write=local.set;
  local.set=async patch=>{
    if ("bridge-preparation-tab:12" in patch) throw new Error("fixture write refused");
    await write(patch);
  };
  await assert.rejects(actions.rebindSession(input),error=>
    error.code==="PREPARATION_TAB_OWNERSHIP_BIND_FAILED" && error.details.bindingRollback==="RESTORED");
  assert.deepEqual(await store.read(),before);
});

test("a new receipt during failed handoff prevents rollback from overwriting it",async()=>{
  const {store,actions,input,prepare,local}=fixture("CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new");
  await prepare();
  const write=local.set;
  local.set=async patch=>{
    if ("bridge-preparation-tab:12" in patch) {
      await store.update({lastAcknowledgedDelivery:{deliveryId:"raced"}});
      throw new Error("fixture write refused");
    }
    await write(patch);
  };
  await assert.rejects(actions.rebindSession(input),{code:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED"});
  const state=await store.read();
  assert.equal(state.lastAcknowledgedDelivery.deliveryId,"raced");
  assert.equal(Object.values(state.deliveryScopes)[0].currentDeliveryId,"old");
});

test("change of the original document during detached preparation invalidates the result",async()=>{
  const {local,data,prepare}=fixture("CHATGPT_WEB","https://chatgpt.com/","https://claude.ai/new");
  const write=local.set;
  local.set=async patch=>{await write(patch);data.documentId=randomUUID();};
  await assert.rejects(prepare(),{code:"PLAIN_START_TAB_OWNERSHIP_CHANGED"});
  assert.equal(data.currentDeliveryId,"old");
});
