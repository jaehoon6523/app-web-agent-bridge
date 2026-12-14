import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { setupAudit } from "../helpers/audit-fixtures.js";
import { killAtBoundary } from "../helpers/audit-crash-checkpoint.js";
import { ArtifactStore } from "../../src/evidence/artifact-store.js";
import { CodeChangeService } from "../../src/orchestration/code-change-service.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { createOutcomeJournal } from "../../src/diagnostics/outcome/file-journal.js";

function observer(filename) {
  const journal=createOutcomeJournal(filename);
  return createBridgeObserver({mode:"RELEASE",journal,lookupAck:journal.lookup,output:()=>{}});
}
function events(filename) {
  const dir=path.join(path.dirname(filename),"diagnostics","outcome");
  return fs.readdirSync(dir).flatMap(file=>fs.readFileSync(path.join(dir,file),"utf8").trim().split("\n").map(line=>JSON.parse(line)));
}

for (const code of ["TIMEOUT","CONNECTION_CLOSED","REJECTED"]) {
  test("review ACK "+code+" retains the exact unresolved reference",async t=>{
    const f=setupAudit(t,{reviewVerdicts:["SATISFIED"]});
    const {filename,webSession}=f.options;
    f.service.outcome=observer(filename);
    let calls=0;
    webSession.acknowledgeDelivery=()=>{
      calls++;
      if (code==="TIMEOUT") return new Promise(()=>{});
      if (code==="CONNECTION_CLOSED") {
        return new Promise((_,reject)=>setImmediate(()=>reject(Object.assign(new Error("connection closed"),{code}))));
      }
      return Promise.reject(new Error(code));
    };
    const run=await f.run();
    const [receipt]=run.webDeliveryReceipts;
    assert.equal(calls,1);
    assert.equal(receipt.state,"ACK_PENDING");
    assert.ok(run.conversationBindings.some(b=>b.activeDeliveryId===receipt.deliveryId));
    const rows=events(filename);
    const refs=rows.filter(e=>e.values.code==="ACK_UNCONFIRMED" && e.values.deliveryKey);
    assert.equal(refs.length,1);
    assert.equal(rows.at(-1).values.state,"PENDING");
    t.diagnostic(JSON.stringify({code,calls,stage:run.stage,receipt:receipt.state,events:rows}));
    assert.equal(rows.filter(e=>e.event==="복구의무확정").length,0);
  });
}

test("SIGKILL after saved recovery ACK resolves exactly once without another ACK",async t=>{
  const childFile=fileURLToPath(new URL("../helpers/ack-gap-child.mjs",import.meta.url));
  const {metadata,boundary,closure}=await killAtBoundary(t,[],{childFile});
  t.after(()=>fs.rmSync(metadata.directory,{recursive:true,force:true}));
  assert.equal(closure.signal,"SIGKILL");
  assert.equal(boundary.ackCalls,2);
  const {filename,project,directory}=metadata;
  const before=events(filename);
  const ref=before.find(e=>e.values.deliveryKey);
  assert.ok(ref);
  assert.equal(before.filter(e=>e.event==="복구의무확정").length,0);
  let calls=0;
  for (let i=0;i<2;i++) {
    const service=new CodeChangeService({filename,project,outcome:observer(filename),
      artifactStore:new ArtifactStore(path.join(directory,"artifacts")),
      webSession:{acknowledgeDelivery(){calls++;throw new Error("unexpected ACK");}},codex:{}});
    try {
      const saved=service.get(boundary.runId);
      assert.equal(saved.webDeliveryReceipts[0].state,"ACKNOWLEDGED");
      assert.equal(saved.stage,"HOLD");
    } finally { await service.close(); }
  }
  assert.equal(calls,0);
  const resolved=events(filename).filter(e=>e.event==="복구의무확정");
  t.diagnostic(JSON.stringify({calls,signal:closure.signal,deliveryId:boundary.deliveryId,events:events(filename)}));
  assert.equal(resolved.length,1);
  assert.deepEqual(resolved[0].related,{processId:ref.processId,stepId:ref.stepId,obligationId:ref.values.obligation_id});
});

for (const persistent of [false,true]) {
  test("duplicate observations preserve a single ACK identity, journal="+persistent,async t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),"ack-duplicate-"));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const file=path.join(directory,"controller.sqlite");
    const reports=[];
    function create() {
      const journal=persistent ? createOutcomeJournal(file) : undefined;
      return createBridgeObserver({mode:"RELEASE",journal,lookupAck:journal?.lookup,
        output:()=>{},onReport:r=>reports.push(r)});
    }
    const receipt={deliveryId:"d",sessionId:"s",role:"JUDGE",state:"ACK_PENDING",
      responseRef:{sha256:"b".repeat(64)}};
    const owner={runId:"r",sessionId:"s",conversationId:"c",conversationUrl:"synthetic",
      activeDeliveryId:"d",role:"JUDGE"};
    let current=create();
    for (let i=0;i<3;i++) {
      if (persistent && i===2) current=create();
      await current.observe("r",()=>current.unconfirmedAck(receipt,owner));
    }
    const ids=reports.map(report=>report.unresolved[0].obligationId);
    assert.equal(new Set(ids).size,1);
    const input={...owner,currentDeliveryId:"d"};
    await current.recoverAck(input,()=>current.step("ACK",()=>{
      const settle=current.pendingAck(input,owner,receipt);
      const saved={runId:"r",webDeliveryReceipts:[{...receipt,state:"ACKNOWLEDGED"}],
        conversationBindings:[{...owner,activeDeliveryId:null}]};
      assert.equal(settle(saved),true);
      assert.equal(settle(saved),false);
    }));
    assert.equal(reports.at(-1).state,"SUCCESS");
    if (persistent) {
      const log=events(file);
      assert.equal(log.filter(e=>e.event==="복구의무확정").length,1);
      assert.equal(log.filter(e=>e.values.deliveryKey).length,1);
    }
  });
}
