import { ok } from "../../src/diagnostics/outcome/context.js";
import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../../src/config.js";
import { createDeliveryRecoveryActions } from "../../src/orchestration/delivery-recovery-actions.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { capture,save } from "./fixture.js";

test("configuration defaults OFF and rejects unsupported modes",()=>{
  assert.equal(loadConfig({env:{}}).outcomeMode,"OFF");
  assert.throws(()=>loadConfig({env:{BRIDGE_OUTCOME_MODE:"ON"}}));
  assert.equal(createBridgeObserver(),undefined);
  for(const mode of ["DEBUG","RELEASE"])assert.equal(loadConfig({env:{BRIDGE_OUTCOME_MODE:mode}}).outcomeMode,mode);
});
test("terminal ownership disposal and rejected ACK retain the original service contract",async()=>{
  let baseline;
  for(const mode of ["OFF","DEBUG","RELEASE"]){
    const {observer,data,spy}=capture(mode);
    const owner={currentDeliveryId:"d",sessionId:"s",runId:"r",conversationUrl:"synthetic"};
    const context={preparationId:"r",webSession:{sessionId:"s",conversationUrl:owner.conversationUrl,activeDeliveryId:null},
      lifecycle:"ABANDONED",deliveries:[{deliveryId:"d",sessionId:"s",state:"RECOVERY_DISCARDED"}]};
    const state={...owner,tabId:7,documentId:"doc",frameId:0,terminalDiscardProtocol:1,extensionBusy:false,
      hasCompletedDelivery:false,scopedDeliveries:[],pageReachable:false};
    const actions=createDeliveryRecoveryActions({outcome:observer,getSources:async()=>({contexts:[context],runs:[]}),
      getServices:async()=>({preparationService:{jobs:new Map()},codeChanges:{jobs:new Map(),workers:new Map(),reviewerWebBusy:()=>false}}),
      audit:async e=>spy(e.phase),web:{
        async inspectDelivery(){spy("inspect");return structuredClone(state);},
        async discardDelivery(input){
          assert.equal(input.currentDeliveryId,owner.currentDeliveryId);
          spy("discard");
          state.currentDeliveryId=null;
          state.lastDeliveryDiscard={...owner,deliveryId:input.currentDeliveryId};
        }
      }});
    const input={...owner,reason:"fixture",unresolvedResultConfirmed:true,noAutomaticResendConfirmed:true,
      terminalDiscardConfirmed:true,pageStateUnconfirmedConfirmed:true};
    const result=await actions.discard(input);
    assert.equal(result.resultStatus,"COMPLETION_RESPONSE_UNCONFIRMED");
    assert.equal(result.disposalStatus,"BOTH_DISCARDED");
    data.ledger=result;
    save("discard",data);
    let rejected;
    try{await actions.acknowledge(input);}catch(err){rejected=err.code;}
    assert.ok(rejected);
    const evidence={calls:data.calls,result,rejected};
    if(mode==="OFF")baseline=evidence;else assert.deepEqual(evidence,baseline);
  }
});
test("observer preserves returned object and thrown identity under observer faults",async()=>{
  const fail=()=>{throw new Error();};
  for(const mode of ["OFF","DEBUG","RELEASE"]){
    for(const kind of ["output","write","flush","report"]){
      const sink={output:()=>{},journal:{write(){},flush(){}},onReport:()=>{}};
      if(kind==="report")sink.onReport=fail;
      else if(kind==="output")sink.output=fail;
      else sink.journal[kind]=fail;
      const observer=createBridgeObserver({mode,...sink});
      const value={},err=new Error();
      const calls=[];
      const call=fn=>observer?observer.observe("service",fn):fn();
      const success=()=>{calls.push("work");observer?.event("DIFF",{bytes:1});return value;};
      const failure=async()=>{calls.push("failure");observer?.event("REMOTE_UNKNOWN",{},"PENDING");throw err;};
      assert.equal(await call(success),value);
      await assert.rejects(call(failure),e=>e===err);
      assert.deepEqual(calls,["work","failure"]);
    }
  }
});

test("T01 T06 nested lifecycle counts and closed owner",async()=>{
  const {core,run,data}=capture("DEBUG");
  let detached;
  await run(async()=>{
    await core.step("same",async()=>{
      await core.step("same",()=>{
        const id=core.markPending("PENDING");
        detached=new Promise(resolve=>setImmediate(()=>{
          assert.throws(()=>core.resolvePending(id, ok(), "proof"));
          resolve();
        }));
        core.resolvePending(id,ok(),"proof");
        return ok();
      });
      return ok();
    });
    return ok();
  });
  await detached;
  const events=data.journal;
  const root=data.reports[0].root, child=root.children[0], grandchild=child.children[0];
  assert.equal(new Set(events.map(e=>e.eventId)).size,events.length);
  assert.equal(new Set(events.map(e=>e.stepId)).size,3);
  assert.deepEqual(events.filter(e=>e.stepId===root.stepId).map(e=>e.event),["BridgeRun시작","BridgeRun종료"]);
  for(const [node,parent,chain] of [[child,root,"BridgeRun"],[grandchild,child,"BridgeRun>same"]]){
    const own=events.filter(e=>e.stepId===node.stepId);
    assert.ok(own.every(e=>e.parentStepId===parent.stepId&&e.chain===chain));
    assert.deepEqual(own.filter(e=>e.event.startsWith("same")).map(e=>e.event),["same시작","same성공","same종료"]);
  }
});
