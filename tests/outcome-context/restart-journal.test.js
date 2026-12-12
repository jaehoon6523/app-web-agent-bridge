import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { createOutcomeJournal } from "../../src/diagnostics/outcome/file-journal.js";

const input={runId:"run",currentDeliveryId:"delivery",sessionId:"session",conversationUrl:"synthetic-private-url"};
const owner={...input,conversationId:"conversation",activeDeliveryId:"delivery"};
const receipt={state:"ACK_PENDING",deliveryId:"delivery",sessionId:"session",responseRef:{sha256:"a".repeat(64)}};

function setup(t) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"bridge-outcome-restart-"));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const database=path.join(directory,"controller.sqlite");
  const moduleUrl=name=>new URL("../../src/diagnostics/outcome/"+name+".js",import.meta.url).href;
  const child=spawnSync(process.execPath,["--input-type=module","--eval",`
    import {createBridgeObserver} from "${moduleUrl("bridge-adapter")}";
    import {createOutcomeJournal} from "${moduleUrl("file-journal")}";
    const observer=createBridgeObserver({mode:"RELEASE",journal:createOutcomeJournal(process.argv[1])});
    await observer.observe("run",()=>observer.step("ACK",()=>{
      observer.unconfirmedAck(${JSON.stringify(receipt)},${JSON.stringify(owner)});
      process.exit(73);
    }));
  `,database],{encoding:"utf8",timeout:10000,windowsHide:true});
  assert.equal(child.status,73,child.stderr);
  assert.equal(child.stdout,"");
  const folder=path.join(directory,"diagnostics","outcome");
  const file=path.join(folder,fs.readdirSync(folder)[0]);
  const events=()=>fs.readFileSync(file,"utf8").trim().split("\n").map(line=>JSON.parse(line));
  const pending=events().at(-1);
  assert.equal(pending.event,"복구의무등록");
  assert.ok(!fs.readFileSync(file,"utf8").includes(input.conversationUrl));
  return {database,file,events,pending};
}

async function recover(database,hash) {
  const journal=createOutcomeJournal(database);
  const reports=[];
  const observer=createBridgeObserver({mode:"RELEASE",journal,lookupAck:journal.lookup,
    output:()=>{},onReport:report=>reports.push(report)});
  await observer.recoverAck(input,()=>observer.step("DELIVERY_ACK",()=>{
    const stored={...receipt,responseRef:{sha256:hash}};
    observer.pendingAck(input,owner,stored)({
      runId:"run",conversationBindings:[{...owner,activeDeliveryId:null}],
      webDeliveryReceipts:[{...stored,state:"ACKNOWLEDGED"}],
    });
  }));
  return reports[0];
}

test("restart restores exact ACK reference once and verifies the original hash",async t=>{
  const {database,events,pending}=setup(t);
  const mismatch=await recover(database,"b".repeat(64));
  assert.equal(mismatch.state,"PENDING");
  assert.ok(!events().some(e=>e.event==="복구의무확정"));
  const verified=await recover(database,receipt.responseRef.sha256);
  assert.equal(verified.state,"SUCCESS");
  const resolved=events().filter(e=>e.event==="복구의무확정");
  assert.equal(resolved.length,1);
  assert.deepEqual(resolved[0].related,{processId:pending.processId,stepId:pending.stepId,
    obligationId:pending.values.obligation_id});
  const later=await recover(database,receipt.responseRef.sha256);
  assert.ok(events().filter(e=>e.processId===later.processId).every(e=>!e.related));
});

test("truncated journal prevents a false link and preserves the domain call",async t=>{
  const {database,file}=setup(t);
  fs.appendFileSync(file,"{");
  const result=await recover(database,receipt.responseRef.sha256);
  assert.equal(result.state,"PENDING");
  assert.equal(result.root.children.length,1);
  assert.ok(!fs.readFileSync(file,"utf8").includes('"related":'));
});

test("journal write failure does not replay work or hide degraded status",async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"bridge-outcome-error-"));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  fs.writeFileSync(path.join(directory,"diagnostics"),"occupied");
  const journal=createOutcomeJournal(path.join(directory,"controller.sqlite"));
  const reports=[];
  const observer=createBridgeObserver({mode:"DEBUG",journal,output:()=>{},onReport:r=>reports.push(r)});
  let calls=0;
  assert.equal(await observer.observe("run",()=>++calls),1);
  assert.equal(calls,1);
  assert.equal(reports[0].journalStatus,"FAILED");
  assert.equal(reports[0].outputDegraded,true);
});
