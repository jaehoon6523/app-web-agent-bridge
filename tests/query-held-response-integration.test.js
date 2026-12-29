import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {FakeSocket} from "./helpers/web-runtime-socket.js";
import {loadBackground} from "./helpers/extension-world.mjs";
import {createExtensionStateStore} from "../extension/runtime/storage.js";
import {createActiveTurnGate} from "../extension/runtime/turn-guard.js";
import {WebExtensionTransport,WebSessionAdapter} from "../src/runtime/web/session-adapter.js";
import {computeWebChallengeHmac} from "../src/runtime/web/auth.js";
import {createPlainSequentialQuery} from "../src/orchestration/plain-sequential-query.js";

const fingerprint = text=>({sha256:createHash("sha256").update(text).digest("hex"),utf8Bytes:Buffer.byteLength(text)});
const preflight=async({binding})=>({...binding,verified:true,composerEmpty:true,attachmentsPresent:false,
  conflictOwnership:false,visible:true,hasFocus:true,busy:false,generating:false,ownershipFingerprint:"a".repeat(64)});

// Replace the Chrome page, capture receipt and socket only. Both sides of the
// approval boundary restart using the same private ledger and extension data.
test("held query survives adapter and extension restart for both roles",async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"held-query-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  let saved={},tabId=0;
  const area={get:async()=>structuredClone(saved),set:async v=>Object.assign(saved,structuredClone(v))};
  const sends=[],acks=[];
  function start(){
    const sharedSecret="test-only-query-integration-0123456789",expectedExtensionIdentity="fixture-held-response";
    const transport=new WebExtensionTransport({sharedSecret,expectedExtensionIdentity});
    const socket=new FakeSocket();
    transport.attach(socket);
    socket.receive({type:"extension.auth.response",protocolVersion:2,challengeId:socket.sent[0].challengeId,
      extensionIdentity:expectedExtensionIdentity,hmacSha256:computeWebChallengeHmac(socket.sent[0].nonce,sharedSecret)});
    assert.ok(transport.authenticated);
    const web=new WebSessionAdapter({transport});
    const store=createExtensionStateStore(area);
    const send=m=>socket.receive({...m,protocolVersion:2});
    const tab={windowId:3};
    const tabs={get:async()=>({...tab}),sendMessage:async(id,m)=>{
      assert.equal(m.type,"agent.prompt");
      const {runId,expectedDocumentId:documentId}=m.payload,turnId=m.requestId;
      sends.push(turnId);
      const conversationId=randomUUID(),userMessageId=randomUUID(),assistantMessageId=randomUUID();
      tab.url="https://chatgpt.com/c/"+conversationId;
      const text="rendered "+tab.id,copy=fingerprint(text),answer="observed "+tab.id;
      const details={runId,turnId,userMessageId,text,...copy};
      const dom=tab.id===2;
      if (!dom) vm.runInContext("queryCopies",context).set(turnId,details);
      return {ok:false,code:"PLAIN_PROMPT_MISMATCH",error:"review",
        evidence:{sendAttempted:true,stage:"SUBMISSION_CONFIRMATION",documentId,frameId:0,
          observedMessageId:userMessageId,observedBodySha256:copy.sha256,observedBodyUtf8Bytes:copy.utf8Bytes},
        observation:{status:"CAPTURED",...(dom ? {domReview:{...details,source:"USER_MESSAGE_TEXT"}} : {copy}),
          response:{text:answer,confidence:"CONFIRMED_BY_UI_STATE",evidence:{documentId,frameId:0,conversationId,
            conversationUrl:tab.url,userMessageId,userMessageIdentity:{id:userMessageId,kind:"PROVIDER_STABLE"},
            assistantMessageId,responseAssociation:"DIRECT_DOM_ORDER",decisionEvidence:{status:"PERSISTED",
              phase:"COMPLETED",deliveryId:turnId,captureId:randomUUID(),persistedAt:Date.now(),response:fingerprint(answer)}}}}};
    }};
    const context=vm.createContext({chrome:{tabs},store,console:{info(){},warn(){}},turnGate:createActiveTurnGate(),
      send,broadcastPopupState(){},waitForContentScript:async()=>{},inspectBoundDocument:async()=>{},
      readDeliveryPage:async()=>null,resolvePreparedSessionTarget:async()=>tab,bindCurrentUserTarget:async({state})=>state,
      requireExactBoundTab:async()=>tab});
    loadBackground(context);
    context.chrome.storage.local=area;
    socket.send=raw=>{
      const {type,requestId,payload}=JSON.parse(raw);
      queueMicrotask(async()=>{
        if(type==="web.delivery.inspect") return send({type:"web.delivery.inspected",requestId,
          payload:await context.deliveryDetails(await store.read())});
        if(type==="web.session.prepare"){
          const {runId,sessionId}=payload;
          Object.assign(tab,{id:++tabId,url:"https://chatgpt.com/"});
          const binding={tabId:tab.id,frameId:0,windowId:3,documentId:randomUUID(),bindingStatus:"ROOT_READY",
            conversationId:null,conversationUrl:tab.url,lastObservedUserMessageId:null,lastObservedAssistantMessageId:null};
          await store.update({...binding,webProvider:"CHATGPT_WEB",lastBoundRunId:runId,lastBoundSessionId:sessionId});
          return send({type:"web.session.ready",requestId,payload:{session:{...binding,sessionId,runId,title:null}}});
        }
        if(type==="web.prompt.plain") return context.handlePrompt({type,requestId,payload});
        if(type==="web.delivery.ack"){
          acks.push(requestId);
          return context.handleDeliveryAcknowledgement({type,requestId,payload});
        }
        if(type==="web.session.close-preparation") return send({type:"web.session.preparation-closed",
          requestId,payload:{status:"SKIPPED",reason:"NOT_OWNED"}});
        assert.fail("Unexpected operation "+type);
      });
    };
    return createPlainSequentialQuery({root,web,preflight,finalPreflight:preflight});
  }
  let queries=start();
  const requestId=randomUUID();
  const {run}=await queries.create({requestId,question:"Synthetic question",evidence:"Synthetic material"});
  let state=await queries.resume(run.runId);
  for(const role of ["CRITIC","JUDGE"]){
    const item=state.roles[role];
    assert.equal(item.queryObservation?.status,"HELD",state.error ?? item.recovery);
    assert.equal(item.promptReview.source,role==="CRITIC"?"PROVIDER_USER_COPY":"USER_MESSAGE_TEXT");
    assert.ok(!item.response);
    queries=start();
    const blocked=await queries.resume(run.runId);
    assert.equal(blocked.status,"RECOVERY_REQUIRED");
    const disk=JSON.parse(await readFile(path.join(root,"plain-query-"+run.runId,"run.json"),"utf8"));
    assert.equal(disk.status,blocked.status,role+" must remain approvable after restart");
    assert.equal(disk.roles[role].promptReview.status,"PENDING");
    assert.equal(acks.length,sends.length-1);
    await queries.approve(run.runId,{role,requestId,turnId:item.turnId,reviewId:item.promptReview.id,scope:"TURN"});
    queries=start();
    state=await queries.resume(run.runId);
    assert.equal(state.roles[role].state,"ACK_CONFIRMED",state.error ?? state.roles[role].recovery);
    assert.equal(state.roles[role].response,role==="CRITIC"?"observed 1":"observed 2");
  }
  assert.equal(state.status,"COMPLETED");
  assert.deepEqual(sends,[state.roles.CRITIC.turnId,state.roles.JUDGE.turnId]);
  assert.deepEqual(acks,sends);
});
