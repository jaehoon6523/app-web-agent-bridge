import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createDeliveryRecoveryActions } from "../../src/orchestration/delivery-recovery-actions.js";
import { exercise } from "./fixture.js";

const digest=value=>"sha256:"+createHash("sha256").update(value).digest("hex");

async function recover({observer,data,spy},fault,linked=false) {
  const response=digest("saved"), packet=digest("packet");
  const input={runId:"run",sessionId:"session",currentDeliveryId:"request",conversationUrl:"synthetic"};
  const {runId,sessionId,currentDeliveryId:deliveryId,conversationUrl}=input;
  const owner={runId,sessionId,activeDeliveryId:deliveryId,role:"JUDGE",conversationId:"conversation",conversationUrl};
  const receipt={role:"JUDGE",sessionId,deliveryId,conversationUrl,state:"ACK_PENDING",
    responseRef:{sha256:response},packetRef:{sha256:packet}};
  let run={runId,conversationBindings:[owner],webDeliveryReceipts:[receipt]};
  const web={
    async inspectDelivery(){spy("inspectDelivery");return {...input,scopedDeliveries:[],hasCompletedDelivery:false};},
    async inspect(){spy("inspect");return {binding:owner};},
    async acknowledgeDelivery({turnId}){
      assert.equal(turnId,deliveryId);
      spy("ack",{turnId});
      assert.equal(run.webDeliveryReceipts[0].state,"ACK_PENDING");
      return {...input,currentDeliveryId:null};
    }
  };
  const codeChanges={
    jobs:new Map(),workers:new Map(),reviewerWebBusy:()=>false,
    artifactStore:{verify(hash){spy("verify");return hash===response||hash===packet;}},
    get(id){assert.equal(id,runId);spy("get");return run;},
    update(id,patch){
      assert.equal(id,runId);
      spy("update");
      run={...run,...patch};
      if(fault==="hash")run.webDeliveryReceipts[0].responseRef={sha256:digest("other")};
      if(fault==="session")run.conversationBindings[0].sessionId="other";
      if(fault==="active")run.conversationBindings[0].activeDeliveryId=deliveryId;
      if(fault==="state")run.webDeliveryReceipts[0].state="ACK_PENDING";
      return run;
    }
  };
  const actions=createDeliveryRecoveryActions({outcome:observer,web,getServices:async()=>({codeChanges}),
    getSources:async()=>({contexts:[],runs:[run]})});
  if (linked && observer) {
    await observer.observe(runId,()=>observer.step("OriginalAck",()=>{
      observer.unconfirmedAck(receipt,owner);
    }));
  }
  const value=await actions.acknowledge(input);
  assert.deepEqual(value,{acknowledged:true,deliveryId});
  assert.equal(data.calls.filter(c=>c.name==="ack").length,1);
  data.ledger={before:receipt.state,after:run.webDeliveryReceipts[0].state,
    active:run.conversationBindings[0].activeDeliveryId,session:run.conversationBindings[0].sessionId,
    sha:run.webDeliveryReceipts[0].responseRef.sha256,stage:run.stage,returned:value};
  if(!observer)return;
  const r=data.reports.at(-1);
  if (linked) {
    const original=data.reports[0];
    const [obligation]=original.unresolved;
    assert.equal(original.state,"PENDING");
    assert.notEqual(r.processId,original.processId);
    const related={processId:original.processId,stepId:obligation.stepId,obligationId:obligation.obligationId};
    const events=data.journal.filter(e=>e.processId===r.processId);
    assert.ok(events.length);
    for (const event of events) assert.deepEqual(event.related,related);
    for (const [field,key] of [["process_id","processId"],["step_id","stepId"],["obligation_id","obligationId"]]) {
      assert.ok(data.lines.some(line=>line.includes("related_"+field+"="+related[key])));
    }
    assert.equal(run.stage,"HOLD");
  } else {
    assert.ok(data.journal.every(event=>event.related===undefined));
  }
  const registered=data.journal.filter(e=>e.processId===r.processId && e.event==="복구의무등록");
  const resolved=data.journal.filter(e=>e.event==="복구의무확정");
  assert.equal(registered.length,1);
  assert.equal(r.hasWarning,true);
  assert.equal(r.hasError,false);
  assert.equal(r.root.children[0].stepId,registered[0].stepId);
  if(fault){
    assert.equal(r.state,"PENDING");
    assert.equal(r.unresolved.length,1);
    assert.equal(resolved.length,0);
  }else{
    assert.equal(r.state,"SUCCESS");
    assert.equal(r.unresolved.length,0);
    assert.equal(resolved.length,1);
    assert.equal(registered[0].values.obligation_id,resolved[0].values.obligation_id);
    assert.equal(registered[0].stepId,resolved[0].stepId);
    assert.equal(r.root.children[0].reconciled[0].evidenceRef,response);
  }
}
for(const fault of [null,"hash","session","active","state"]){
  const id="recovery-"+(fault??"exact");
  test(id,()=>exercise(id,f=>recover(f,fault),{},true));
}

for (const fault of [null,"hash"]) {
  const id="recovery-linked-"+(fault??"exact");
  test(id,()=>exercise(id,f=>recover(f,fault,true),{},true));
}
