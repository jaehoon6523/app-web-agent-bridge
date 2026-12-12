import test from "node:test";
import assert from "node:assert/strict";
import { setupAudit } from "../helpers/audit-fixtures.js";
import { exercise } from "./fixture.js";
import { GitChangeWorkspace } from "../../src/repository/git-change-workspace.js";
import { persistWebDeliveryReceipt } from "../../src/orchestration/web-delivery-receipts.js";

async function audit(t,{observer,spy,data},fault) {
  const f=setupAudit(t,{configure:project=>{if(fault==="format" || fault==="hold")project.policy.maxFormatRepairs=0;
    if(fault==="limit")project.policy.maxIterations=1;},reviewVerdicts:["rework","limit"].includes(fault)?["UNSATISFIED","SATISFIED"]:["SATISFIED"]});
  const service=f.service;
  service.outcome=observer;
  const web=f.options.webSession;
  const submit=web.submitTurn.bind(web),ack=web.acknowledgeDelivery.bind(web);
  const originalCreate=service.createWorker;
  if(originalCreate) service.createWorker=async function(input){
    spy("worker");
    return originalCreate.call(this,input);
  };
  const ids=new Map();
  function turn(id){if(!ids.has(id))ids.set(id,ids.size+1);return ids.get(id);}
  const applied=t.mock.method(GitChangeWorkspace.prototype,"apply",()=>{spy("apply");throw new Error();});
  web.submitTurn=async input=>{
    const run=service.get(input.runId);
    const request=run.requests.find(r=>r.requestId===input.turnId);
    spy("submit",{turn:turn(input.turnId),role:request?.role,phase:request?.phase,iteration:run.iteration,hash:run.candidate.patchHash});
    if(request?.role==="CRITIC")spy("critic");
    if(fault==="unsent")throw Object.assign(new Error(),{details:{browserDispatchStarted:false}});
    const handle=await submit(input);
    if(fault==="hold")handle.completion=handle.completion.then(r=>({...r,packet:{type:"INVALID_RESPONSE"}}));
    if(fault==="format" || (fault==="corrected" && ids.size===1))handle.completion=handle.completion.then(r=>({...r,packet:{type:"INVALID_RESPONSE"}}));
    if(fault==="conflict")handle.completion=handle.completion.then(r=>{
      const other={...r,rawText:"other",packet:{type:"INVALID_RESPONSE"}};
      const persisted=persistWebDeliveryReceipt(service,input.runId,"JUDGE",input.turnId,other);
      data.ledger.originalHash=persisted.packetRef.sha256;
      return r;
    });
    return handle;
  };
  web.acknowledgeDelivery=async input=>{
    const stored=service.get(web.activeBinding.runId).webDeliveryReceipts.find(row=>row.deliveryId===input.turnId);
    assert.equal(stored.state,"ACK_PENDING");
    assert.ok(stored.responseRef && stored.packetRef && stored.privateResponseRef);
    spy("ack",{turn:turn(input.turnId),role:stored.role});
    const returned=await ack(input);
    return fault==="active"?{...returned,currentDeliveryId:input.turnId}:returned;
  };
  try {
    const run=await f.run();
    const receipts=run.webDeliveryReceipts??[];
    const first=receipts[0];
    const reviews=f.reviewPrompts;
    data.ledger={stage:run.stage,active:run.conversationBindings.some(b=>b.activeDeliveryId!=null),
      round1:reviews.filter(p=>p.phase==="ROUND1").length,candidates:run.candidates.length,
      reusedVerdicts:reviews.filter(p=>p.context.candidateId!==p.candidate.candidateId||p.auditManifest.auditManifestHash!==p.context.auditManifestHash).length,
      receipt:first?.state,validation:first?.validation,
      overwritten:receipts.filter(r=>r.deliveryId===first?.deliveryId && data.ledger.originalHash && r.packetRef.sha256!==data.ledger.originalHash).length,
      receiptHistory:receipts.map(r=>[turn(r.deliveryId),r.role,r.state,r.validation]),patches:run.candidates.map(c=>c.patchHash)};
    assert.equal(applied.mock.callCount(),0);
    if (fault === "limit" || fault === "hold") {
      data.ledger.reason=run.terminationReason;
      data.ledger.auditResult=run.auditResult;
      data.ledger.iteration=run.iteration;
      assert.equal(run.stage,fault === "limit" ? "INCONCLUSIVE" : "HOLD");
      assert.equal(run.terminationReason,fault === "limit" ? "ITERATION_LIMIT" : "REPORT_REPAIR_LIMIT");
      if (fault === "limit") {
        assert.equal(run.iteration,1);
        assert.equal(data.calls.filter(call=>call.name==="worker").length,1);
      }
    }
    if(["clean","rework"].includes(fault))assert.equal(run.stage,"AWAITING_APPLY");
    if(fault==="conflict")assert.ok(first && data.ledger.overwritten===0);
    if(fault==="corrected"){
      assert.equal(run.stage,"AWAITING_APPLY");
      assert.equal(first.validation,"REJECTED_FORMAT");
      assert.equal(receipts[1].validation,"PARSED");
      if(observer) {
        const report=data.reports[0];
        assert.equal(report.state,"SUCCESS");
        assert.ok(report.hasWarning);
        assert.equal(report.hasError,false);
        const judge=report.root.children.find(c=>c.name==="Judge검토");
        assert.equal(judge.children.filter(c=>c.name==="ACK확인").length,2);
      }
    }
    if(fault==="format"){
      assert.equal(first.validation,"REJECTED_FORMAT");
      assert.equal(receipts.length,1);
      assert.equal(first.state,"ACKNOWLEDGED");
    }
  } finally { applied.mock.restore(); }
}
for(const [index,fault] of ["clean","rework","unsent","active","format","conflict"].entries()){
  const id="A0"+(index+1);
  test(id+" "+fault,t=>exercise(id,f=>audit(t,f,fault),{},true));
}

test("real audit repairs format before PASS",t=>exercise("audit-repaired",f=>audit(t,f,"corrected"),{},true));

for (const fault of ["hold","limit"]) {
  test("ledger " + fault + " retains RELEASE evidence", t=>exercise("ledger-"+fault,async fixture=>{
    await audit(t,fixture,fault);
    if (!fixture.observer) return;
    const [report]=fixture.data.reports;
    assert.ok(report);
    assert.notEqual(report.state,"SUCCESS");
    assert.ok(fixture.data.lines.length>1);
    const reason=fault === "limit" ? "ITERATION_LIMIT" : "REPORT_REPAIR_LIMIT";
    assert.ok(fixture.data.lines.some(line=>line.startsWith("[WARN]") && line.includes(reason)));
  },{},true));
}
