import test from "node:test";
import assert from "node:assert/strict";
import { createHash,randomUUID } from "node:crypto";
import { mkdtemp,rm,appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPlainRoleLoop } from "../../src/orchestration/plain-role-loop.js";
import { plainRunDirectory,savePlainRun,readPlainRun } from "../../src/plain-run-history.js";
import { exercise } from "./fixture.js";
const sha=v=>createHash("sha256").update(v).digest("hex");
const head="diff --git a/file.txt b/file.txt\n--- a/file.txt\n+++ b/file.txt\n@@ -1 +1 @@\n-base\n+";
const patch=Buffer.from(head+"x".repeat(194-Buffer.byteLength(head))+"\n");
export async function plain(fixture,fault) {
  const {data,observer,spy}=fixture;
  const root=await mkdtemp(join(tmpdir(),"plain-outcome-"));
  const runId="plain_00000000-0000-4000-8000-000000000001";
  const run={runId,status:"RUNNING"};
  const path=join(plainRunDirectory(root,runId),"transcript.jsonl");
  let binding,attempt=0,thrown;
  const ids=new Map();
  function turn(id){if(!ids.has(id))ids.set(id,ids.size+1);return ids.get(id);}
  const failure=Object.assign(new Error(),{code:fault==="dispatch"?"PLAIN_PROMPT_MISMATCH":"ENOSPC"});
  const web={
    async resume(input){
      spy("resume",{create:input.createNewConversation,session:input.binding.sessionId});
      if(fault==="load" && !attempt++)throw Object.assign(new Error(),{code:"CONTENT_SCRIPT_MESSAGE_TIMEOUT",details:{stage:"LOAD"}});
      const role=input.binding.sessionId.split("_").at(-1);
      binding={...input.binding,conversationId:role,conversationUrl:"synthetic-"+role};
      return binding;
    },
    async submitTurn({turnId,text}){
      const role=binding.conversationId;
      spy("submit",{runId:binding.runId,session:binding.sessionId,role,turn:turn(turnId),hash:sha(text),conversation:binding.conversationId});
      if(role==="CRITIC")spy("critic");
      if(fault==="dispatch")throw failure;
      const rawText=fault==="format" && ids.size===1?"invalid":"동의\n검증";
      const receipt={receivedDiff:{utf8Bytes:patch.length,sha256:sha(patch)},status:"PERSISTED",phase:"COMPLETED",deliveryId:turnId,captureId:randomUUID(),persistedAt:1,
        manifestSha256:sha("fixture"),response:{sha256:sha(rawText),utf8Bytes:Buffer.byteLength(rawText)}};
      return {completion:Promise.resolve({turnId,rawText,binding:fault==="owner"?{...binding,runId:"other"}:binding,
        confidence:"CONFIRMED_BY_UI_STATE",evidence:{responseAssociation:"DIRECT_DOM_ORDER",conversationId:role,
          decisionEvidence:fault==="receipt" && role==="JUDGE"?null:receipt}})};
    },
    async acknowledgeDelivery({turnId}){
      spy("ack",{turn:turn(turnId)});
      return {...binding,currentDeliveryId:null,sessionId:fault==="ack"?"other":binding.sessionId};
    }
  };
  async function worker({text,initial}) {
    spy("worker",{hash:sha(text),initial});
    assert.equal(patch.length,195);
    return {received:"synthetic",diff:patch.toString(),diffSha256:sha(patch)};
  }
  async function record(row){
    spy("record",{turn:turn(row.turnId),receipt:row.receipt});
    if(fault==="disk")throw failure;
    await appendFile(path,JSON.stringify(row)+"\n");
  }
  try {
    await savePlainRun(root,run);
    const work=()=>runPlainRoleLoop(web,"fixture",record,worker,runId,observer);
    try {
      const result=await (observer?observer.observe(runId,work):work());
      assert.equal(result,runId);
      run.status="COMPLETED";
    } catch(error) {
      thrown=error;
      run.status="FAILED";
    }
    if(["dispatch","disk"].includes(fault))assert.equal(thrown,failure);
    await savePlainRun(root,run);
    const saved=await readPlainRun(root,runId);
    data.ledger={runId:saved.runId,status:saved.status,error:thrown?.name??null,turns:saved.turns.map(t=>({runId:t.runId,role:t.role,turn:t.turnId ? turn(t.turnId) : null,
      session:t.sessionId,conversation:t.conversationId,receipt:t.receipt,browser:Boolean(t.browserReceipt),
      browserTurn:t.browserReceipt?.deliveryId ? turn(t.browserReceipt.deliveryId) : null,
      hash:t.received?sha(t.received):null}))};
    if(fault==="format" || fault==="receipt") {
      const submitted=data.calls.filter(c=>c.name==="submit");
      const responses=saved.turns.filter(t=>t.receipt==="RESPONSE_SAVED");
      assert.equal(responses[0].runId,runId);
      assert.equal(responses[0].role,"JUDGE");
      assert.equal(turn(responses[0].turnId),submitted[0].turn);
      if(fault==="format"){
        assert.ifError(thrown);
        assert.deepEqual(submitted.map(c=>c.role),["JUDGE","CRITIC"]);
        assert.equal(responses[0].received,"invalid");
        assert.deepEqual(data.calls.filter(c=>c.name==="ack").map(c=>c.turn),submitted.map(c=>c.turn));
        assert.ok(!data.journal.some(event=>event.event==="FORMAT_RETRY" || event.values?.code==="FORMAT_RETRY"));
      } else {
        assert.equal(thrown?.code,"PLAIN_BROWSER_RECEIPT_INVALID");
        assert.equal(responses.length,1);
        assert.equal(responses[0].received,"동의\n검증");
        assert.equal(responses[0].browserReceipt,null);
        assert.deepEqual(submitted.map(c=>c.role),["JUDGE"]);
        assert.ok(!data.calls.some(c=>c.name==="ack" || c.name==="critic" || (c.name==="worker" && !c.initial)));
        assert.ok(!saved.turns.some(t=>t.receipt==="ACK_CONFIRMED"));
      }
    }
    if(fault==="dispatch") {
      assert.equal(saved.status,"FAILED");
      assert.deepEqual(data.calls.map(c=>c.name),["worker","resume","record","submit","record"]);
      assert.deepEqual(data.calls.filter(c=>c.name==="record").map(c=>c.receipt),["DISPATCH_PENDING","TURN_FAILED"]);
      assert.equal(data.calls.filter(c=>c.name==="submit").length,1);
      assert.equal(data.calls.some(c=>c.name==="ack"),false);
      if(observer){
        assert.equal(data.reports[0].state,"PENDING");
        assert.equal(data.reports[0].unresolved.length,1);
        assert.ok(data.lines.some(l=>l.includes("bytes=195")));
        assert.equal(data.journal.filter(e=>e.level==="ERROR").length,0);
      }
    }
    // Keep exact identifiers in raw evidence and stable ordinal relationships in the mode comparison.
    const actualIds=[...ids.keys()];
    fixture.turnIdFor = ordinal => actualIds[ordinal-1] ?? null;
  } finally {await rm(root,{recursive:true,force:true});}
}
for(const [i,fault] of ["clean","dispatch","format","owner","disk","ack","receipt","load"].entries()){
  const id="P0"+(i+1);
  test(id+" "+fault,()=>exercise(id,f=>plain(f,fault),{},true));
}
