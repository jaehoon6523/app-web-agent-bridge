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
export async function plain({data,observer,spy},fault) {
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
      spy("submit",{role,turn:turn(turnId),hash:sha(text),conversation:binding.conversationId});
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
    data.ledger={status:saved.status,error:thrown?.name??null,turns:saved.turns.map(t=>({role:t.role,turn:turn(t.turnId),
      session:t.sessionId,conversation:t.conversationId,receipt:t.receipt,browser:Boolean(t.browserReceipt),hash:t.received?sha(t.received):null}))};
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
  } finally {await rm(root,{recursive:true,force:true});}
}
for(const [i,fault] of ["clean","dispatch","format","owner","disk","ack","receipt","load"].entries()){
  const id="P0"+(i+1);
  test(id+" "+fault,()=>exercise(id,f=>plain(f,fault),{},true));
}
