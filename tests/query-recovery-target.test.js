import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { inspectQueryRecovery } from "../src/orchestration/inspect-query-recovery.js";
import { webConversationProvider } from "../src/runtime/web/provider-registry.js";

const provider=webConversationProvider("CHATGPT_WEB");
function page(tabId) {
  const url=provider.rootUrl+"c/"+randomUUID();
  return {tabId,windowId:8,documentId:randomUUID(),frameId:0,url,pageUrl:url,pageStatus:"READY",
    ready:true,busy:false,generating:false,composerEmpty:true,attachmentsPresent:false};
}
const critic=page(11), judge=page(12), unrelated=page(13);
for (const [name,tabs,code,conflict] of [
  ["both roles",[critic,unrelated,judge]],
  ["only critic",[critic],"QUERY_RECOVERY_TARGET_MISSING"],
  ["duplicate route",[judge,{...judge,tabId:14}],"QUERY_RECOVERY_TARGET_AMBIGUOUS"],
  ["changed document",[{...judge,documentId:randomUUID()}],"QUERY_RECOVERY_TARGET_CHANGED"],
  ["wrong window",[{...judge,windowId:42}],"QUERY_RECOVERY_TARGET_CHANGED"],
  ["busy owner",[{...judge,busy:true},unrelated],"QUERY_RECOVERY_PAGE_NOT_READY"],
  ["scoped owner",[judge],"DELIVERY_RECOVERY_MISMATCH",true],
  ["competing replacements",[unrelated,page(15)],"QUERY_RECOVERY_TARGET_AMBIGUOUS"],
]) test("Judge ROOT_READY recovery "+name,async()=>{
  const runId="query_"+randomUUID(),turnId="plain_turn_"+randomUUID(),sessionId="web_"+runId+"_JUDGE";
  const binding={runId,sessionId,turnId,tabId:12,windowId:8,documentId:judge.documentId,frameId:0,
    bindingStatus:"ROOT_READY",conversationUrl:provider.rootUrl,conversationId:null};
  const role={runId,turnId,sessionId,binding,state:"SUBMITTING",text:"sample"};
  const ack={state:"ACK_CONFIRMED",binding:{tabId:11,conversationUrl:critic.url},response:"saved"};
  const run={runId,roles:{JUDGE:role,CRITIC:structuredClone(ack)}};
  const inspected={...binding,currentDeliveryId:turnId,scopedDeliveries:conflict?[{tabId:12}]:[]};
  const calls=[];
  await inspectQueryRecovery({run,roleName:"JUDGE",provider,inspected,approvals:[],
    userMessageIdentity:{kind:"PROVIDER_STABLE",id:randomUUID()},inspectQueryRecoveryTabs:async()=>({tabs}),
    saveRun:async()=>{},record:async()=>{},web:{inspectDelivery:async options=>calls.push(options)}});
  assert.deepEqual(run.roles.CRITIC,ack);
  assert.equal(role.turnId,turnId);
  assert.equal(role.recovery,code);
  assert.equal(calls.length,code?0:1);
  if (!code) {
    const q=calls[0].recoverQuery;
    assert.equal(q.conversationUrl,judge.url);
    assert.equal(q.turnId,turnId);
    assert.equal(q.recoveryTarget.documentId,judge.documentId);
    assert.equal(q.reviewMismatch,true);
  }
});
