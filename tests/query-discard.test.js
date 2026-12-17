import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createDeliveryRecoveryActions } from "../src/orchestration/delivery-recovery-actions.js";
import { createPlainSequentialQuery, findAbandonableQueryDelivery, recordQueryDiscard } from "../src/orchestration/plain-sequential-query.js";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "query-discard-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = "query_" + randomUUID(), turnId = randomUUID(), sessionId = "session";
  const dir = path.join(root, "plain-query-" + runId);
  await mkdir(dir);
  const binding = { tabId:2, frameId:0, documentId:randomUUID(), conversationUrl:"https://chatgpt.com/c/test", sessionId, runId };
  const role = { binding, turnId, sessionId, state:"SUBMITTING" };
  await writeFile(path.join(dir,"run.json"), JSON.stringify({ runId, status:"RECOVERY_REQUIRED", roles:{ CRITIC:role } }));
  const input = { runId, sessionId, currentDeliveryId:turnId, conversationUrl:binding.conversationUrl,
    reason:"USER_DISCARDED", unresolvedResultConfirmed:true, noAutomaticResendConfirmed:true };
  const state = { ...input, ...binding, hasCompletedDelivery:false, pageReachable:true, pageBusy:false, generating:false,
    observedConversationUrl:binding.conversationUrl, observedDocumentId:binding.documentId, extensionBusy:false };
  const calls = [];
  const web = { inspectDelivery:async () => state, discardDelivery:async request => {
    calls.push(request);
    state.currentDeliveryId = null;
    state.lastDeliveryDiscard = { ...input, deliveryId:turnId };
  } };
  const actions = createDeliveryRecoveryActions({ web, getServices:async () => ({}),
    getSources:async expected => ({ contexts:[], runs:[], plainDelivery:await findAbandonableQueryDelivery(root,expected) }),
    recordQueryDiscard:(owner, confirmed) => recordQueryDiscard(root,owner,confirmed) });
  return { root, dir, state, calls, input, web, discard:() => actions.discard(input),
    read:async () => JSON.parse(await readFile(path.join(dir,"run.json"),"utf8")) };
}

test("lost extension reply is reconciled once without resend or duplicate disposal", async t => {
  const f = await fixture(t);
  const discard = f.web.discardDelivery;
  f.web.discardDelivery = async request => { await discard(request); throw new Error("lost reply"); };
  await assert.rejects(f.discard(), /lost reply/);
  assert.equal((await f.read()).roles.CRITIC.discardIntent.confirmed, false);
  const query = createPlainSequentialQuery({ root:f.root, web:f.web });
  await assert.rejects(query.resume(f.input.runId), { code:"QUERY_DELIVERY_ABANDONED" });
  f.state.pageReachable = false;
  assert.equal((await f.discard()).discarded,true);
  assert.equal((await f.read()).status,"RECOVERY_DISCARDED");
  assert.equal((await f.discard()).discarded,true);
  assert.equal(f.calls.length,1);
});

test("duplicate send events and a rejected first attempt allow retry", async t => {
  const f = await fixture(t);
  delete f.input.reason;
  const event = { runId:f.input.runId, turnId:f.input.currentDeliveryId, role:"CRITIC", event:"UI_SEND_ATTEMPT_CONFIRMED",
    documentId:f.state.documentId, sendAttempted:true };
  await writeFile(path.join(f.dir,"transcript.jsonl"), (JSON.stringify(event)+"\n").repeat(2));
  const discard = f.web.discardDelivery;
  f.web.discardDelivery = async () => { throw new Error("offline"); };
  await assert.rejects(f.discard(), /offline/);
  assert.equal((await f.read()).roles.CRITIC.discardIntent.reason,"USER_DISCARDED");
  f.web.discardDelivery = discard;
  assert.equal((await f.discard()).discarded,true);
  assert.equal(f.calls.length,1);
});

test("changed document, active generation, pending response and stored ACK prevent discard", async t => {
  const f = await fixture(t);
  for (const patch of [{documentId:"changed"}, {generating:true}, {hasCompletedDelivery:true}]) {
    const previous = { ...f.state };
    Object.assign(f.state,patch);
    await assert.rejects(f.discard());
    Object.assign(f.state,previous);
  }
  await writeFile(path.join(f.dir,"transcript.jsonl"),JSON.stringify({ runId:f.input.runId, turnId:f.input.currentDeliveryId, event:"ACK_CONFIRMED" }));
  await assert.rejects(f.discard());
  assert.equal(f.calls.length,0);
  assert.equal((await f.read()).roles.CRITIC.discardIntent,undefined);
});
