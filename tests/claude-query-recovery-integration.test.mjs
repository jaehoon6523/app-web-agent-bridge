import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { handleDeliveryAcknowledgement } from "../extension/runtime/delivery-ack.js";
import { recoverSubmittedQueryResponse } from "../extension/runtime/bootstrap-recovery.js";
import { createDecisionEvidenceRelay } from "../extension/runtime/decision-evidence.js";
import { installDecisionEvidenceStorage } from "../src/evidence/decision-evidence-store.js";
import { inspectDeliveryRequest } from "../src/runtime/web/delivery-inspection.js";
import { WebExtensionTransport, WebSessionAdapter } from "../src/runtime/web/session-adapter.js";
import { createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";

const sha256 = text => createHash("sha256").update(text).digest("hex");
class ExtensionOperationError extends Error { constructor(code,message){super(message);this.code=code;} }

function recoveryAdapterFixture(provider, identityProvider = provider) {
  const runId=`query_${randomUUID()}`, sessionId=`web_${runId}_CRITIC`, documentId=randomUUID();
  const binding={runId,sessionId,tabId:17,windowId:3,documentId,frameId:0,
    conversationUrl:provider==="CLAUDE_WEB"?"https://claude.ai/new":"https://chatgpt.com/c/fixture",
    conversationId:provider==="CLAUDE_WEB"?null:"fixture",title:null,lastObservedUserMessageId:null,
    lastObservedAssistantMessageId:null,bindingStatus:provider==="CLAUDE_WEB"?"ROOT_READY":"BOUND"};
  const transport=new WebExtensionTransport({sharedSecret:"recovery-adapter-fixture-secret-0123456789",
    expectedExtensionIdentity:"recovery-adapter-fixture-extension"});
  transport.setBinding(binding);
  const sent=[];
  // Exercise the real adapter and transport instance. Only the socket send and
  // extension response are simulated, so identity validation remains product code.
  transport.send=message=>{sent.push(structuredClone(message));queueMicrotask(()=>transport.emit("message",{
    type:"web.session.error",requestId:message.requestId,payload:{code:"SYNTHETIC_EXTENSION_RESPONSE",message:"dispatch reached"},
  }));};
  const adapter=new WebSessionAdapter({transport,provider});
  const userMessageId=provider==="CLAUDE_WEB"?"claude-dom:1":randomUUID();
  const recoverQuery={runId,sessionId,turnId:`plain_turn_${randomUUID()}`,priorTabId:17,priorDocumentId:documentId,
    userMessageId,userMessageIdentity:{id:userMessageId,provider:identityProvider,
      kind:provider==="CLAUDE_WEB"?"DOCUMENT_LOCAL":"PROVIDER_STABLE",contentScriptInstanceId:documentId,
      ...(provider==="CLAUDE_WEB"?{matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"}:{})},
    expectedUserBodySha256:"a".repeat(64),expectedUserBodyUtf8Bytes:12};
  return {adapter,transport,sent,recoverQuery};
}

// Boundary test: the recovery orchestrator, bootstrap handler, inspection, and ACK
// code are real. JUDGE starts ACK_CONFIRMED, chrome.tabs.sendMessage is stubbed,
// and persistRecovered used to synthesize a receipt. Stronger tests below cover
// provider/content identity and the production persistence implementation.
async function runRecoveryScenario(t,{judgeState="ACK_CONFIRMED"}={}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "claude-query-recovery-integration-"));
  t.after(() => fs.rm(root, {recursive:true,force:true}));
  const storageRoot=path.join(root,"decision-store");
  const priorDocumentId = randomUUID();
  const userMessageId = "claude-dom:1";
  let userText;
  const assistantText = "Recovered assistant response from the original Claude conversation.";
  const web = {runtimeIdentity:{provider:"CLAUDE_WEB"}};
  let recoveryTabs = {tabs:[]};
  const ownershipFingerprint=turnId=>sha256(`verified:${turnId}`);
  const verifiedPreflight=async({turnId,binding})=>({verified:true,tabId:binding.tabId,documentId:binding.documentId,
    composerEmpty:true,attachmentsPresent:false,conflictOwnership:false,visible:true,hasFocus:true,busy:false,generating:false,
    ownershipFingerprint:ownershipFingerprint(turnId)});
  const queries = createPlainSequentialQuery({root,web,inspectQueryRecoveryTabs:async()=>recoveryTabs,
    preflight:verifiedPreflight,finalPreflight:verifiedPreflight});
  const {run:created} = await queries.create({requestId:randomUUID(),question:"Synthetic integration objective",evidence:"No user data."});
  const runId=created.runId, turnId=`plain_turn_${randomUUID()}`, sessionId=`web_${runId}_CRITIC`;
  const conversationId=randomUUID(), conversationUrl=`https://claude.ai/chat/${conversationId}`;
  const priorBinding={runId,sessionId,turnId,tabId:17,windowId:3,documentId:priorDocumentId,frameId:0,
    conversationId:null,conversationUrl:"https://claude.ai/new",bindingStatus:"ROOT_READY"};
  const liveBinding={...priorBinding,conversationUrl,conversationId,bindingStatus:"BOUND"};
  const page={ok:true,ready:true,busy:false,generating:false,url:conversationUrl,conversationId,documentId:priorDocumentId,frameId:0};
  const candidate={id:17,windowId:3,incognito:false,url:conversationUrl,pendingUrl:undefined};
  recoveryTabs={tabs:[{tabId:17,windowId:3,url:conversationUrl,pageUrl:conversationUrl,documentId:priorDocumentId,frameId:0,
    pageStatus:"READY",ready:true,busy:false,generating:false,composerEmpty:true,attachmentsPresent:false}]};
  const runDir=path.join(root,`plain-query-${runId}`);
  const stored=JSON.parse(await fs.readFile(path.join(runDir,"run.json"),"utf8"));
  const roleText=`근거:\n${stored.evidence}\n\n쟁점:\n${stored.question}\n\n내 판단이 틀릴 수 있는 반례는 무엇이며, 이를 가를 최소 검증은 무엇인가? 관련 파일·함수·호출부와 관측값을 구체적으로 제시하라.`;
  userText=roleText;
  stored.status="RECOVERY_REQUIRED"; stored.state="RECOVERY_REQUIRED";
  stored.roles.CRITIC={runId,sessionId,turnId,state:"SUBMITTING",text:roleText,binding:priorBinding,response:"",browserReceipt:null};
  // This legacy boundary test deliberately skips JUDGE execution to isolate
  // same-turn Critic recovery; a separate end-to-end test covers NOT_STARTED.
  stored.roles.JUDGE={runId,sessionId:`web_${runId}_JUDGE`,turnId:`plain_turn_${randomUUID()}`,state:judgeState,text:"",response:""};
  await fs.writeFile(path.join(runDir,"run.json"),JSON.stringify(stored,null,2)+"\n");
  await fs.appendFile(path.join(runDir,"transcript.jsonl"),JSON.stringify({event:"UI_SEND_ATTEMPT_CONFIRMED",runId,role:"CRITIC",
    turnId,documentId:priorDocumentId,sendAttempted:true,observedUserMessageId:userMessageId,at:new Date().toISOString()})+"\n");
  const extensionState={webProvider:"CLAUDE_WEB",controllerUrl:"ws://127.0.0.1:8787/ws/extension",extensionIdentity:randomUUID(),
    lastBoundRunId:runId,lastBoundSessionId:sessionId,currentDeliveryId:turnId,completedDelivery:null,lastAcknowledgedDelivery:null,
    lastDeliveryDiscard:null,invalidDeliveryArchives:{},deliveryScopes:{},conversationUrl:"https://claude.ai/new",conversationId:null,
    tabId:17,windowId:3,documentId:priorDocumentId,frameId:0,bindingStatus:"ROOT_READY"};
  const extensionStore={
    async read(){return structuredClone(extensionState);},
    async bindSession(patch){Object.assign(extensionState,structuredClone(patch));return structuredClone(extensionState);},
    async updateIf(expected,patch){for(const [k,v] of Object.entries(expected))assert.deepEqual(extensionState[k],v,k);Object.assign(extensionState,structuredClone(patch));return structuredClone(extensionState);},
    async clearDelivery(id,sid,expected){assert.equal(extensionState.currentDeliveryId,id);assert.equal(extensionState.lastBoundSessionId,sid);assert.equal(expected.runId,runId);assert.equal(expected.conversationUrl,extensionState.conversationUrl);
      extensionState.currentDeliveryId=null;extensionState.completedDelivery=null;extensionState.lastAcknowledgedDelivery={deliveryId:id,sessionId:sid,runId,
        conversationUrl:expected.conversationUrl,at:new Date().toISOString()};return structuredClone(extensionState);},
  };
  const assistantMessageId="claude-dom:2";
  const extensionMessages=[];
  const chrome={tabs:{
    async get(){return candidate;}, async query(){return [candidate];},
    async sendMessage(_tabId,message){
      if(message.type==="agent.ping")return page;
      if(message.type==="agent.provider-recovery-pair"){
        const p=message.payload;
        assert.equal(p.expectedDocumentId,priorDocumentId);assert.equal(p.userMessageId,"claude-dom:1");
        assert.equal(p.expectedUserBodySha256,sha256(userText));assert.equal(p.expectedUserBodyUtf8Bytes,Buffer.byteLength(userText));
        return {ok:true,documentId:priorDocumentId,conversationId,userMessageId,
          userMessageIdentity:{id:userMessageId,kind:"DOCUMENT_LOCAL",source:"ELEMENT_WEAKMAP",provider:"CLAUDE_WEB",contentScriptInstanceId:priorDocumentId},
          assistantMessageId,promptFingerprint:{sha256:p.expectedUserBodySha256,utf8Bytes:p.expectedUserBodyUtf8Bytes},
          identityVerifiedBy:"SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT",association:"DIRECT_DOM_ORDER",messageCount:2};
      }
      assert.equal(message.type,"agent.recheck");
      return {ok:true,capture:{phase:"COMPLETED",captureId:message.payload.captureId,capturedAt:Date.now(),documentId:priorDocumentId,
        conversationId,userMessageId,assistantMessageId,responseAssociation:"DIRECT_DOM_ORDER",extracted:assistantText,
        evidenceMode:"RESPONSE_ONLY",pageHtml:null,bodyHtml:[]}};
    },
  },scripting:{async executeScript(){throw new Error("Claude must not use ChatGPT DOM inspection");}}};
  const turnGate={reserve:()=>({id:randomUUID()}),release(){}};
  const ackSend=[];
  let activeBinding=priorBinding, criticSendCount=0, judgeSendCount=0, ackCount=0, judgeBinding=null;
  const evidenceConnection={authenticated:true};
  const evidenceListeners=new Map();
  const evidenceTransport={
    on:(event,listener)=>evidenceListeners.set(event,listener),
    send:message=>{queueMicrotask(()=>{if(message.type==="controller.decision-evidence.receipt")evidenceRelay.accept(message);
      else void evidenceListeners.get("message")?.(message);});return true;},
  };
  const evidenceRelay=createDecisionEvidenceRelay({store:extensionStore,send:message=>evidenceTransport.send(message),
    getConnection:()=>evidenceConnection,isAuthenticated:()=>true,connectionTimeoutMs:1000,receiptTimeoutMs:1000});
  installDecisionEvidenceStorage(evidenceTransport,storageRoot,undefined,{allowPrepare:context=>context?.runId===runId});
  const extensionDeps={chrome,store:extensionStore,turnGate,send:m=>extensionMessages.push(m),errorPayload:e=>({code:e.code??"UNKNOWN",message:e.message}),
    ExtensionOperationError,deliveryDetails:async s=>({currentDeliveryId:s.currentDeliveryId,sessionId:s.lastBoundSessionId,runId:s.lastBoundRunId,
      conversationUrl:s.conversationUrl,conversationId:s.conversationId,tabId:s.tabId,documentId:s.documentId,frameId:s.frameId,
      completedDelivery:s.completedDelivery,lastAcknowledgedDelivery:s.lastAcknowledgedDelivery}),
    persistRecovered:(capture,saved,tabId)=>evidenceRelay.persistRecovered(capture,saved,tabId)};
  const deliverySnapshot=()=>({currentDeliveryId:extensionState.currentDeliveryId,sessionId:extensionState.lastBoundSessionId,
    runId:extensionState.lastBoundRunId,conversationUrl:extensionState.conversationUrl,conversationId:extensionState.conversationId,
    tabId:extensionState.tabId,documentId:extensionState.documentId,frameId:extensionState.frameId,
    completedDelivery:extensionState.completedDelivery,lastAcknowledgedDelivery:extensionState.lastAcknowledgedDelivery,
    extensionBusy:false,scopedDeliveries:[],scopedDeliveriesTruncated:false});
  Object.assign(web,{
    async inspect(){return {binding:activeBinding};},
    async inspectDelivery(options={}){
      if(options.recoverQuery){
        const bridgeState={runtimeIdentity:{provider:"CLAUDE_WEB"},activeTurnId:null,sessionOperation:null,pendingCount:0,binding:activeBinding,
          request:async request=>{await recoverSubmittedQueryResponse({requestId:randomUUID(),payload:request.payload},extensionDeps);const response=extensionMessages.shift();
            if(response.type==="web.session.error")throw Object.assign(new Error(response.payload.message),{code:response.payload.code});return response;},
          messageError:message=>Object.assign(new Error(message.payload.message),{code:message.payload.code}),
          acceptReturnedBinding:next=>{activeBinding=next;},setAmbiguousTurnId(){},setReady(){}};
        return await inspectDeliveryRequest(bridgeState,options);
      }
      return deliverySnapshot();
    },
    async resume({binding}){
      const conversation=randomUUID();
      judgeBinding={...binding,tabId:29,windowId:3,documentId:randomUUID(),frameId:0,
        conversationUrl:`https://claude.ai/chat/${conversation}`,conversationId:conversation,bindingStatus:"BOUND"};
      activeBinding=judgeBinding;
      return judgeBinding;
    },
    async submitTurn(input){
      judgeSendCount++;
      const responseText="Synthetic Judge completed the independent follow-up review.";
      const currentBinding={...judgeBinding,lastObservedUserMessageId:"judge-user",lastObservedAssistantMessageId:"judge-assistant"};
      activeBinding=currentBinding;
      Object.assign(extensionState,{currentDeliveryId:input.turnId,lastBoundRunId:runId,lastBoundSessionId:currentBinding.sessionId,
        tabId:currentBinding.tabId,windowId:currentBinding.windowId,documentId:currentBinding.documentId,frameId:0,
        conversationUrl:currentBinding.conversationUrl,conversationId:currentBinding.conversationId,bindingStatus:"BOUND",
        completedDelivery:{turnId:input.turnId,binding:currentBinding,rawText:responseText,confidence:"CONFIRMED_BY_UI_STATE",
          evidence:{userMessageId:"judge-user",assistantMessageId:"judge-assistant",conversationId:currentBinding.conversationId,
            responseAssociation:"DIRECT_DOM_ORDER",decisionEvidence:null}}});
      const judgeCapture={captureId:randomUUID(),phase:"COMPLETED",capturedAt:Date.now(),documentId:currentBinding.documentId,
        conversationId:currentBinding.conversationId,
        userMessageId:"judge-user",assistantMessageId:"judge-assistant",extracted:responseText,
        evidenceMode:"RESPONSE_ONLY",pageHtml:null,bodyHtml:[]};
      const responseCapture=await evidenceRelay.persistRecovered(judgeCapture,await extensionStore.read(),currentBinding.tabId);
      if(responseCapture.status!=="PERSISTED") console.error("JUDGE_EVIDENCE_PERSIST_FAILED",responseCapture);
      assert.equal(responseCapture.status,"PERSISTED");
      extensionState.completedDelivery.evidence.decisionEvidence=responseCapture;
      extensionState.completedDelivery.decisionEvidence=responseCapture;
      return {completion:Promise.resolve({turnId:input.turnId,rawText:responseText,binding:currentBinding,
        confidence:"CONFIRMED_BY_UI_STATE",evidence:{userMessageId:"judge-user",assistantMessageId:"judge-assistant",
          conversationId:currentBinding.conversationId,responseAssociation:"DIRECT_DOM_ORDER",decisionEvidence:responseCapture}})};
    },
    async acknowledgeDelivery({turnId:id}){
      ackCount++;
      const owner={sessionId:extensionState.lastBoundSessionId,conversationUrl:extensionState.conversationUrl,
        conversationId:extensionState.conversationId};
      await handleDeliveryAcknowledgement({store:extensionStore,turnGate,message:{requestId:id,payload:{sessionId:owner.sessionId,expected:{runId,...owner}}},
        send:m=>ackSend.push(m),broadcastPopupState(){}});
      const response=ackSend.at(-1);assert.equal(response.type,"web.delivery.acknowledged");return response.payload;
    },
    async confirmDeliveryAcknowledgement(expected){assert.equal(extensionState.currentDeliveryId,null);assert.equal(extensionState.lastAcknowledgedDelivery.deliveryId,expected.turnId);
      assert.equal(extensionState.lastAcknowledgedDelivery.sessionId,expected.sessionId);},
  });
  const result=await queries.resume(runId);
  assert.equal(result.status,"COMPLETED",JSON.stringify({critic:result.roles?.CRITIC?.recovery,judge:result.roles?.JUDGE?.recovery,error:result.error,judgeState:result.roles?.JUDGE?.state}));
  assert.equal(result.roles.CRITIC.response,assistantText);
  assert.equal(result.roles.CRITIC.browserReceipt.status,"PERSISTED");
  assert.equal(result.roles.CRITIC.state,"ACK_CONFIRMED");
  assert.equal(extensionState.currentDeliveryId,null);
  assert.equal(extensionState.lastAcknowledgedDelivery.deliveryId,judgeState==="NOT_STARTED"?result.roles.JUDGE.turnId:turnId);
  assert.equal(criticSendCount,0);assert.equal(judgeSendCount,judgeState==="NOT_STARTED"?1:0);
  assert.equal(ackCount,judgeState==="NOT_STARTED"?2:1);
  const captureId=result.roles.CRITIC.browserReceipt.captureId;
  const receipt=result.roles.CRITIC.browserReceipt;
  assert.equal(receipt.status,"PERSISTED");
  const relativePath=receipt.relativePath;
  assert.ok(relativePath,"the production store must return a durable relative path");
  const persistedDirectory=path.join(storageRoot,...relativePath.split("/"));
  assert.equal(await fs.readFile(path.join(persistedDirectory,"response-extracted.txt"),"utf8"),assistantText);
  const persistedMetadata=JSON.parse(await fs.readFile(path.join(persistedDirectory,"decision.json"),"utf8"));
  assert.equal(persistedMetadata.deliveryId,turnId);
  assert.equal(persistedMetadata.runId,runId);
  assert.equal(persistedMetadata.files["response-extracted.txt"].sha256,sha256(assistantText));
  assert.match(await fs.readFile(path.join(persistedDirectory,"manifest.sha256"),"utf8"),/response-extracted\.txt/u);
  assert.equal(extensionState.currentDeliveryId,null,"ACK must release the exact owner after storage verification");
  assert.equal(persistedMetadata.captureId,captureId);
  const final=await queries.get(runId);
  const events=final.turns.map(e=>e.event);
  assert.ok(events.includes("QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED"));
  assert.ok(events.includes("RESPONSE_RECOVERED"));assert.ok(events.includes("PERSISTED"));
  assert.ok(events.includes("ACK_CONFIRMED"));assert.ok(events.includes("RUN_COMPLETED"));
  assert.ok(events.indexOf("RESPONSE_RECOVERED")<events.indexOf("PERSISTED"));
  assert.ok(events.indexOf("PERSISTED")<events.indexOf("ACK_CONFIRMED"));
  assert.ok(events.indexOf("ACK_CONFIRMED")<events.indexOf("RUN_COMPLETED"));
  if(judgeState==="NOT_STARTED"){
    assert.equal(result.roles.JUDGE.state,"ACK_CONFIRMED");
    assert.match(result.roles.JUDGE.response,/independent follow-up review/u);
    assert.ok(events.includes("TURN_CALL_STARTED")&&events.includes("BROWSER_PROMPT_REQUEST_ACCEPTED"));
    assert.equal(events.filter(event=>event==="ACK_CONFIRMED").length,2);
  }
}

test("Claude same-turn recovery boundary test integrates Run selection, mocked browser and ACK",async t=>{
  await runRecoveryScenario(t,{judgeState:"ACK_CONFIRMED"});
});

test("Claude recovery integration proceeds through a NOT_STARTED Judge and normal Run completion",async t=>{
  await runRecoveryScenario(t,{judgeState:"NOT_STARTED"});
});

for (const provider of ["CLAUDE_WEB","CHATGPT_WEB"]) {
  test(`real ${provider} WebSessionAdapter dispatches provider-valid recovery identity`,async t=>{
    const fixture=recoveryAdapterFixture(provider);
    t.after(()=>fixture.adapter.close());
    await assert.rejects(fixture.adapter.inspectDelivery({recoverQuery:fixture.recoverQuery},randomUUID()),error=>{
      assert.equal(error.code,"SYNTHETIC_EXTENSION_RESPONSE");
      assert.equal(error.receiptDiagnostics.failureBoundary,"EXTENSION_ERROR_RESPONSE");
      assert.equal(error.receiptDiagnostics.sendOutcome,"CALL_RETURNED");
      return true;
    });
    assert.equal(fixture.sent.length,1);
    assert.deepEqual(fixture.sent[0].payload,{recoverQuery:fixture.recoverQuery});
  });
}

test("regression witness: an inspection caller without adapter runtimeIdentity fails before dispatch",async t=>{
  const fixture=recoveryAdapterFixture("CLAUDE_WEB");
  t.after(()=>fixture.adapter.close());
  let dispatches=0;
  await assert.rejects(inspectDeliveryRequest({binding:fixture.transport.snapshot.binding,activeTurnId:null,
    sessionOperation:null,pendingCount:0,ambiguousTurnId:null,
    request:async()=>{dispatches++;throw new Error("dispatch should not be reached without runtimeIdentity");},
    messageError:message=>new Error(message.payload?.message),acceptReturnedBinding(){},setAmbiguousTurnId(){},setReady(){}},
  {recoverQuery:fixture.recoverQuery},randomUUID()),error=>{
    assert.equal(error.code,"DELIVERY_RECOVERY_MISMATCH");
    assert.equal(error.receiptDiagnostics.failureBoundary,"INSPECTION_PRE_DISPATCH");
    assert.deepEqual(error.receiptDiagnostics.failedChecks,["validUserMessageIdentity"]);
    return true;
  });
  assert.equal(dispatches,0);
  assert.equal(fixture.sent.length,0);
});

test("real WebSessionAdapter rejects a recovery identity from a different provider before dispatch",async t=>{
  const fixture=recoveryAdapterFixture("CLAUDE_WEB","CHATGPT_WEB");
  t.after(()=>fixture.adapter.close());
  await assert.rejects(fixture.adapter.inspectDelivery({recoverQuery:fixture.recoverQuery},randomUUID()),error=>{
    assert.equal(error.code,"DELIVERY_RECOVERY_MISMATCH");
    assert.equal(error.receiptDiagnostics.failureBoundary,"INSPECTION_PRE_DISPATCH");
    assert.deepEqual(error.receiptDiagnostics.failedChecks,["validUserMessageIdentity"]);
    return true;
  });
  assert.equal(fixture.sent.length,0);
});

