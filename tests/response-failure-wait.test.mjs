import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source = file => readFileSync(new URL("../extension/runtime/"+file,import.meta.url),"utf8");

function fixture(mode, observedMessages = []) {
  const messages = [], events = [], data = {currentDeliveryId:"held"};
  const provider = {provider:"TEST_WEB",mutationRoot:()=>({}),detectGeneration:()=>false,
    inspectPageState:()=>({status:"READY",composerPresent:true,composerEmpty:true,attachmentsPresent:false}),
    responseDiagnostics:()=>({assistantSelectorNodeCount:0,assistantSemanticNodeCount:0,messageAuthorRoleNodeCount:1,
      assistantLikeTestIdNodeCount:0,chatMessageTestIdNodeCount:1,messageTestIdNodeCount:1,messageIdentityNodeCount:1,alertNodeCount:0})};
  const abort = new AbortController();
  let listener, markStarted;
  const started = new Promise(resolve => {markStarted=resolve;});
  const chrome = {
    runtime:{id:"test",getURL:p=>"ext://"+p,onMessage:{addListener(fn){listener=fn;}},
      async sendMessage(message) {
        messages.push(message);
        events.push("write-started");
        markStarted();
        if (mode==="stall" || mode==="cancel") return new Promise(()=>{});
        if (mode==="reject") throw new Error("writer offline");
        return new Promise(resolve=>listener(message,{id:"test",url:"https://example.test/",frameId:0,tab:{id:1}},value=>{
          events.push("write-finished");resolve(value);
        }));
      }},
    storage:{local:{get:async key=>({[key]:structuredClone(data[key])}),set:async patch=>Object.assign(data,structuredClone(patch))}},
  };
  const context=vm.createContext({
    chrome,crypto:globalThis.crypto,TextEncoder,URL,location:{href:"https://example.test/"},setTimeout,clearTimeout,
    DOMException,MutationObserver:class {observe(){} disconnect(){}},console,
  });
  for (const file of ["response-text.js","assistant-response.js"]) vm.runInContext(source(file),context);
  context.WebBridgeResponseText.installResponseWriter(chrome,()=>provider);
  class ContractError extends Error {constructor(code,message,details){super(message);this.code=code;this.details=details;}}
  const wait=context.ChatGptBridgeAssistantWait({
    requirePageProvider:()=>provider,requirePageContract:()=>provider,ContentContractError:ContractError,
    messageSnapshot:()=>observedMessages,locateAssociatedAssistant:()=>({status:"UNKNOWN",message:null}),
    captureDecision:async()=>({status:"FAILED"}),canonicalConversationUrl:value=>value,
    selectedSelectorEvidence:()=>({}),contentTrace:(event,detail)=>events.push(event+":"+detail.code),
  });
  const result=wait({expected:{},baseline:[],userMessage:{id:"u"},timeoutMs:0,stableMs:0,
    signal:abort.signal,requestId:"request-1"}).then(()=>null,error=>{
      events.push("returned");return error;
    });
  return {result,messages,events,data,started,abort,send:chrome.runtime.sendMessage};
}

test("stalled diagnostics cannot indefinitely block the original response timeout",{timeout:2500},async()=>{
  const f=fixture("stall");
  assert.equal((await f.result).code,"RESPONSE_TIMEOUT");
  assert.deepEqual(f.messages.map(m=>m.type),["response.failure"]);
  assert.equal(f.data.currentDeliveryId,"held");
});

test("diagnostic rejection preserves the original error and delivery owner",async()=>{
  const f=fixture("reject");
  assert.equal((await f.result).code,"RESPONSE_TIMEOUT");
  assert.ok(f.events.includes("response-attempt-write-failed:RESPONSE_TIMEOUT"));
  assert.equal(f.data.currentDeliveryId,"held");
  assert.equal(f.messages.length,1);
});

test("provider with no bodyRules persists a failure before returning the original error",async()=>{
  const f=fixture("persist");
  assert.equal((await f.result).code,"RESPONSE_TIMEOUT");
  assert.deepEqual(f.events.filter(e=>["write-started","write-finished","returned"].includes(e)),
    ["write-started","write-finished","returned"]);
  const state=f.data["bridge.responseBody.TEST_WEB"];
  assert.equal(state.recoveryAttempts[0].stage,"ASSOCIATION");
  assert.equal(state.recoveryAttempts[0].code,"RESPONSE_TIMEOUT");
  assert.equal(state.versions.length,0);
  assert.equal(f.data.currentDeliveryId,"held");
  assert.equal(f.messages.length,1);
});

test("response timeout exposes only bounded role counts and association status",async()=>{
  const f=fixture("reject",[
    {role:"user",id:"synthetic-user-id",text:"private synthetic prompt"},
    {role:"assistant",id:"synthetic-assistant-id",text:"private synthetic response"},
  ]);
  const error=await f.result;
  assert.equal(error.code,"RESPONSE_TIMEOUT");
  const observation=JSON.parse(JSON.stringify(error.details.responseObservation));
  const {lastDomMutationAgeMs,lastTextChangeAgeMs,...boundedObservation}=observation;
  assert.ok(Number.isSafeInteger(lastDomMutationAgeMs) && lastDomMutationAgeMs>=0);
  assert.ok(Number.isSafeInteger(lastTextChangeAgeMs) && lastTextChangeAgeMs>=0);
  assert.deepEqual(boundedObservation,{
    observedMessageCount:2,observedUserMessageCount:1,observedAssistantMessageCount:1,
    observedAssistantNonemptyCount:1,associatedAssistantCount:0,associationStatus:"UNKNOWN",generating:false,
    conversationUrlKind:"OTHER",pageStatus:"READY",composerPresent:true,composerEmpty:true,attachmentsPresent:false,
    sendButtonState:null,stableForMs:null,observedGeneration:false,completionSignal:null,
    assistantSelectorNodeCount:0,assistantSemanticNodeCount:0,messageAuthorRoleNodeCount:1,assistantLikeTestIdNodeCount:0,
    chatMessageTestIdNodeCount:1,messageTestIdNodeCount:1,messageIdentityNodeCount:1,alertNodeCount:0,
  });
  assert.equal(JSON.stringify(error.details.responseObservation).includes("private"),false);
});

test("cancellation stops waiting for diagnostic persistence and preserves the original error",{timeout:500},async()=>{
  const f=fixture("cancel");
  await f.started;f.abort.abort();
  assert.equal((await f.result).code,"RESPONSE_TIMEOUT");
  assert.equal(f.data.currentDeliveryId,"held");
  assert.equal(f.messages.length,1);
});

test("attempt deduplication is bounded to the retained 64 observations",async()=>{
  const f=fixture("persist");
  await f.result;
  const key="bridge.responseBody.TEST_WEB";
  const rule={version:"v",status:"ACTIVE",failures:0,recent:Array.from({length:64},(_,i)=>"attempt-"+(i+1))};
  f.data[key].versions.push(rule);
  const observe=attempt=>f.send({type:"response.observe",provider:"TEST_WEB",version:"v",attempt,
    matched:false,sourceHash:"a".repeat(64)});
  assert.equal((await observe("attempt-64")).ok,true);
  assert.equal(f.data[key].versions[0].failures,0);
  assert.equal((await observe("attempt-0")).ok,true);
  assert.equal(f.data[key].versions[0].failures,1);
  assert.equal(f.data[key].versions[0].recent.length,64);
});
