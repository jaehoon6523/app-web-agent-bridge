import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { ChatGptWebSessionAdapter, WebExtensionTransport, computeWebChallengeHmac, createWebSessionBinding } from "../../src/runtime/web/index.js";
import { FakeSocket } from "../helpers/web-runtime-socket.js";
import { runPlainRoleLoop } from "../../src/orchestration/plain-role-loop.js";
import { exercise, capture, save } from "./fixture.js";
import { validateRaw } from "./raw.js";

const sha = text => createHash("sha256").update(text).digest("hex");

// Fake only the wire peer. The adapter validates and constructs the actual completion.
async function product({observer,spy,data}, fault) {
  const key=randomUUID(), identity="test-extension-01";
  const transport=new WebExtensionTransport({sharedSecret:key,expectedExtensionIdentity:identity});
  const socket=new FakeSocket();
  transport.attach(socket);
  const challenge=socket.sent[0];
  socket.receive({type:"extension.auth.response",protocolVersion:2,challengeId:challenge.challengeId,
    extensionIdentity:identity,hmacSha256:computeWebChallengeHmac(challenge.nonce,key)});
  assert.ok(transport.authenticated);
  const adapter=new ChatGptWebSessionAdapter({transport});
  const runId="product-check";
  const ledger=[];
  let binding, observedError;
  function reply(requestId,type,payload) {
    socket.receive({type,requestId,protocolVersion:2,payload});
  }
  const web={
    async resume(input) {
      const role=input.binding.sessionId.split("_").at(-1);
      spy("resume",{role});
      binding=createWebSessionBinding({...input.binding,tabId:7,windowId:3,documentId:"doc-"+role,frameId:0,
        conversationId:role,conversationUrl:"https://chatgpt.com/c/"+role,title:"test",bindingStatus:"BOUND"});
      const ready=adapter.resume(input);
      const message=socket.sent.at(-1);
      assert.equal(message.type,"web.session.prepare");
      reply(message.requestId,"web.session.ready",{session:binding});
      return ready;
    },
    async submitTurn(input) {
      const role=binding.conversationId;
      spy("submit",{role,digest:sha(input.text)});
      const handle=await adapter.submitTurn(input);
      assert.equal(socket.sent.at(-1).type,"web.prompt.plain");
      const text=fault==="external"?"  ":"동의\nsynthetic";
      const decisionEvidence={status:"PERSISTED",phase:"COMPLETED",deliveryId:input.turnId,captureId:randomUUID(),
        receivedDiff:{utf8Bytes:9,sha256:sha("synthetic")},persistedAt:1,manifestSha256:sha("manifest"),response:{sha256:sha(text),utf8Bytes:Buffer.byteLength(text)}};
      reply(input.turnId,"web.prompt.result",{session:binding,text,confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{conversationId:role,responseAssociation:"DIRECT_DOM_ORDER",decisionEvidence}});
      return {...handle,completion:handle.completion.then(result=>{
        assert.equal(result.rawText,text);
        if(fault!=="rename")return result;
        const {rawText,...rest}=result;
        return {...rest,content:rawText};
      })};
    },
    async acknowledgeDelivery({turnId}) {
      assert.ok(ledger.some(r=>r.turnId===turnId&&r.receipt==="RESPONSE_SAVED"));
      spy("ack",{role:binding.conversationId});
      return {...binding,currentDeliveryId:null};
    }
  };
  const worker=async input=>{
    spy("worker",{initial:input.initial,digest:sha(input.text)});
    return {received:"fixture",diff:"synthetic",diffSha256:sha("synthetic")};
  };
  const record=async row=>{
    ledger.push(row);
    spy("record",{role:row.role,receipt:row.receipt});
  };
  const work=()=>runPlainRoleLoop(web,"fixture",record,worker,runId,observer);
  let result,error;
  try {
    result=await (observer?observer.observe(runId,async()=>{
      try {return await work();}catch(e){observedError=e;throw e;}
    }):work());
  } catch(e) {error=e;}
  finally {transport.close();}
  if(observer)assert.equal(observedError,error);
  data.ledger={result:result??null,error:error?.code??error?.name??null,
    records:ledger.map(row=>[row.role,row.receipt,row.browserReceipt?.response.sha256??null])};
  if(!fault) {
    assert.equal(result,runId);
    assert.deepEqual(ledger.map(row=>row.receipt),["DISPATCH_PENDING","RESPONSE_SAVED","ACK_CONFIRMED","DISPATCH_PENDING","RESPONSE_SAVED","ACK_CONFIRMED"]);
    assert.ok(ledger[1].browserReceipt);
  } else {
    assert.ok(error);
    assert.deepEqual(data.calls.map(c=>c.name),["worker","resume","record","submit","record"]);
    assert.deepEqual(ledger.map(row=>row.receipt),["DISPATCH_PENDING","TURN_FAILED"]);
  }
  if(!observer)return;
  const report=data.reports[0];
  const judge=report.root.children.find(n=>n.name==="Judge검토");
  assert.ok(judge);
  const child=name=>judge.children.find(n=>n.name===name);
  assert.equal(child("요청전송").parentStepId,judge.stepId);
  assert.equal(child("응답수집").parentStepId,judge.stepId);
  assert.equal(report.executionStatus,fault?"THREW":"RETURNED");
  const errors=data.journal.filter(e=>e.level==="ERROR");
  if(fault==="rename"){
    const check=child("응답계약검증");
    assert.equal(check.failureKind,"DEFECT");
    assert.equal(check.parentStepId,judge.stepId);
    assert.equal(check.self,"FAIL");
    assert.equal(judge.self,"OK");
    assert.equal(report.root.self,"OK");
    assert.equal(report.state,"FAIL");
    assert.equal(report.root.causeStepId,judge.stepId);
    assert.equal(judge.causeStepId,check.stepId);
    assert.deepEqual(errors.map(e=>e.stepId),[check.stepId,judge.stepId,report.root.stepId]);
    assert.equal(errors[0].chain,"BridgeRun>Judge검토");
    assert.equal(errors[0].values.expected,"string");
    assert.equal(errors[0].values.actual,"undefined");
    assert.equal(errors[0].values.dependency,"response.rawText");
    assert.ok(errors.every(e=>e.values.code==="RESPONSE_CONTRACT_MISMATCH"));
    if(data.mode==="RELEASE")assert.equal(data.lines.length,3);
    const forged=structuredClone(data);
    forged.reports[0].root.causeStepId=check.stepId;
    assert.throws(()=>validateRaw(forged));
  } else {
    assert.equal(errors.length,0);
    if(fault==="external") {
      assert.equal(report.state,"PENDING");
      assert.equal(report.unresolved.length,1);
      assert.equal(child("응답수집").state,"PENDING");
    } else {
      assert.equal(report.state,"SUCCESS");
      assert.equal(child("브라우저영수증검증").children[0].name,"지문생성");
      assert.equal(child("응답저장").state,"SUCCESS");
      assert.equal(child("ACK확인").state,"SUCCESS");
      assert.ok(report.root.children.some(n=>n.name==="Critic검토"));
      assert.ok(report.root.children.some(n=>n.name==="후속Worker작업"));
    }
  }
}
for(const [id,fault] of [["product-ok",null],["product-defect","rename"],["product-external","external"]])
  test(id,()=>exercise(id,f=>product(f,fault),{},true));

test("same delivery evidence is required and local to the live owner",async()=>{
  for(const mode of ["DEBUG","RELEASE"]){
    const {observer:o,data}=capture(mode);
    const owner={runId:"r",turnId:"t",sessionId:"s",deliveryId:"t",conversationId:"c",responseSha256:sha("fixture")};
    const proof={...owner,receipt:{state:"ACKNOWLEDGED",deliveryId:"t",sessionId:"s",responseRef:{sha256:owner.responseSha256}},
      binding:{runId:"r",sessionId:"s",activeDeliveryId:null,conversationId:"c"}};
    let id;
    await o.observe("r",async()=>{
      id=o.event("REMOTE_UNKNOWN",owner,"PENDING");
      o.event("JUDGE_ACK",owner);
      for(const key of ["runId","turnId","sessionId","deliveryId","conversationId"])
        assert.equal(o.reconcile(id,{...proof,[key]:"wrong"}),false);
      assert.equal(o.reconcile(id,{...proof,receipt:{...proof.receipt,responseRef:{sha256:sha("wrong")}}}),false);
      await o.step("other",()=>assert.equal(o.reconcile(id,proof),false));
      assert.equal(o.reconcile(id,proof),true);
      assert.equal(o.reconcile(id,proof),false);
    });
    assert.equal(o.reconcile(id,proof),false);
    const r=data.reports[0];
    assert.equal(r.root.reconciled[0].obligationId,id);
    assert.equal(r.unresolved.length,0);
    assert.equal(r.state,"SUCCESS");
    assert.ok(r.hasWarning);
    save("reconciled",data);
  }
});
test("separate runs, failed returns, throw after pending, correction history",async()=>{
  for(const mode of ["DEBUG","RELEASE"]){
    for(const [name,fn] of Object.entries({
      async failed(o,data) {
        const value={status:"FAILED"};
        assert.equal(await o.observe("one",()=>value),value);
        assert.equal(data.reports[0].state,"FAIL");
      },
      async corrected(o,data) {
        await o.observe("one",()=>{o.event("REJECTED_FORMAT",{},"FAIL");o.event("PASS");});
        assert.ok(data.reports[0].hasWarning);
        assert.equal(data.reports[0].state,"SUCCESS");
      },
      async exception(o,data) {
        const err=new TypeError();
        await assert.rejects(o.observe("one",()=>{o.event("REMOTE_UNKNOWN",{},"PENDING");throw err;}),e=>e===err);
        assert.equal(data.reports[0].executionStatus,"THREW");
        assert.equal(data.reports[0].state,"PENDING");
        assert.equal(data.reports[0].unresolved.length,1);
        assert.ok(data.journal.some(e=>e.event==="EXCEPTION_OBSERVED"));
      },
      async nested(o,data) {
        await o.observe("one",async()=>{
          o.event("BEFORE");
          await o.observe("two",()=>o.event("REMOTE_UNKNOWN",{},"PENDING"));
          o.event("AFTER");
        });
        const [inside,outside]=data.reports;
        assert.notEqual(inside.processId,outside.processId);
        assert.notEqual(inside.traceId,outside.traceId);
        assert.equal(inside.state,"PENDING");
        assert.equal(outside.state,"SUCCESS");
        assert.ok(data.journal.filter(e=>["BEFORE","AFTER"].includes(e.event)).every(e=>e.processId===outside.processId));
      }
    })){
      const {observer,data}=capture(mode);
      await fn(observer,data);
      save(name,data);
    }
  }
});
