import test from "node:test";
import assert from "node:assert/strict";
import {fixture,stopAfterAck,reopen} from "../helpers/audit-recovery-fixtures.js";
import {recoverAcknowledgedReviews} from "../../src/orchestration/review-response-recovery.js";
import {persistWebDeliveryReceipt} from "../../src/orchestration/web-delivery-receipts.js";
import {exercise} from "./fixture.js";

for(const [id,change] of [["R01",false],["R02",true]])test(id+" recover",t=>exercise(id,async({observer,spy,data})=>{
  const f=fixture(t);
  const checkpoint=stopAfterAck(f);
  const initial=await f.run();
  const previous=checkpoint();
  const snapshot=JSON.stringify(previous);
  assert.equal(previous.webDeliveryReceipts.at(-1).state,"ACKNOWLEDGED");
  const web=f.options.webSession;
  web.submitTurn=async()=>{spy("submit");throw new Error();};
  web.acknowledgeDelivery=async()=>{spy("ack");throw new Error();};
  f.options.createWorker=async()=>{spy("worker");throw new Error();};
  if(change)f.service.update(initial.runId,{coordination:{...initial.coordination,auditManifestHash:"f".repeat(64)}});
  f.options.outcome=observer;
  await reopen(f);
  await new Promise(resolve=>setImmediate(resolve));
  const run=f.service.get(initial.runId);
  assert.equal(run.reviewRecovery?.status,change?"REFUSED":"READY");
  const before=JSON.stringify(run.reviewArtifacts);
  const reports=JSON.stringify(data.reports);
  const again=recoverAcknowledgedReviews(f.service,run.runId);
  assert.equal(again instanceof Promise,false);
  assert.equal(JSON.stringify(again.reviewArtifacts),before);
  await new Promise(resolve=>setImmediate(resolve));
  data.ledger={recovery:run.reviewRecovery.status,priorUnchanged:snapshot===JSON.stringify(previous)
    && reports===JSON.stringify(data.reports.slice(0,1)),artifacts:run.reviewArtifacts.length,
    receipt:run.webDeliveryReceipts.at(-1).state};
  assert.equal(data.ledger.priorUnchanged,true);
  assert.equal(data.calls.length,0);
}, {},true));
test("R03 T18 same hash wrong owner",()=>exercise("R03",async({observer,spy,data})=>{
  const source={runId:"runA",patchHash:"a".repeat(64),sessionId:"sessionA"};
  const target={runId:"runB",patchHash:source.patchHash,conversationBindings:[{role:"JUDGE",sessionId:"sessionB",activeDeliveryId:"turnB"}]};
  const service={outcome:observer,get:()=>target,update:()=>spy("overwrite")};
  const response={turnId:"turnA",binding:source};
  const operation=()=>persistWebDeliveryReceipt(service,target.runId,"JUDGE","turnB",response);
  await assert.rejects(async()=>observer?observer.observe(target.runId,operation):operation(),{code:"DELIVERY_BINDING_MISMATCH"});
  data.ledger={overwritten:data.calls.filter(c=>c.name==="overwrite").length,sameHash:source.patchHash===target.patchHash};
}, {},true));
