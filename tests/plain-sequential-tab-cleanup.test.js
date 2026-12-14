import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cleanupAcknowledgedRoleTab } from "../src/orchestration/plain-sequential-query.js";

const runId="query_11111111-1111-4111-8111-111111111111";

test("sequential query closes an ACKed role tab and records its cleanup receipt", async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"bridge-sequential-close-"));
  try {
    const calls=[];
    const role={state:"ACK_CONFIRMED",turnId:"plain_turn_22222222-2222-4222-8222-222222222222",
      sessionId:`web_${runId}_CRITIC`,binding:{runId,sessionId:`web_${runId}_CRITIC`,tabId:7,windowId:2,
        documentId:"doc-7",conversationUrl:"https://chatgpt.com/c/conversation",conversationId:"conversation"}};
    const run={runId,roles:{CRITIC:role}};
    await cleanupAcknowledgedRoleTab({closePreparationTab:async target=>{calls.push(target);return{status:"CLOSED",tabId:7};}},root,run,"CRITIC");
    assert.equal(calls.length,1); assert.equal(calls[0].deliveryId,role.turnId);
    assert.equal(role.tabCleanup.status,"CLOSED");
    await cleanupAcknowledgedRoleTab({closePreparationTab:async()=>calls.push("duplicate")},root,run,"CRITIC");
    assert.equal(calls.length,1);
    const transcript=(await readFile(path.join(root,`plain-query-${runId}`,"transcript.jsonl"),"utf8")).trimEnd();
    const event=JSON.parse(transcript);
    assert.equal(event.event,"TAB_CLEANUP"); assert.equal(event.status,"CLOSED");
    assert.equal(event.role,"CRITIC"); assert.equal(event.turnId,role.turnId);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("sequential query preserves a tab until its same-role ACK exists", async()=>{
  let calls=0;
  await cleanupAcknowledgedRoleTab({closePreparationTab:async()=>{calls++;}},os.tmpdir(),
    {runId,roles:{JUDGE:{state:"RESPONSE_SAVED",turnId:"plain_turn_33333333-3333-4333-8333-333333333333"}}},"JUDGE");
  assert.equal(calls,0);
});
