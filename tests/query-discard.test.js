import { discardExactDelivery } from "../extension/runtime/delivery-discard.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createActiveTurnGate } from "../extension/runtime/turn-guard.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createDeliveryRecoveryActions } from "../src/orchestration/delivery-recovery-actions.js";
import { createPlainSequentialQuery, findAbandonableQueryDelivery, recordQueryDiscard } from "../src/orchestration/plain-sequential-query.js";

async function fixture(t, rootUrl = "https://claude.ai/new") {
  const root = await mkdtemp(path.join(tmpdir(), "query-discard-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = "query_" + randomUUID(), turnId = randomUUID(), sessionId = "session";
  const dir = path.join(root, "plain-query-" + runId);
  await mkdir(dir);
  const binding = { tabId:2, frameId:0, documentId:randomUUID(), conversationUrl:rootUrl, sessionId, runId };
  const role = { binding, turnId, sessionId, state:"SUBMITTING" };
  await writeFile(path.join(dir,"run.json"), JSON.stringify({ runId, status:"RECOVERY_REQUIRED", roles:{ CRITIC:role } }));
  const input = { runId, sessionId, currentDeliveryId:turnId, conversationUrl:binding.conversationUrl,
    reason:"USER_DISCARDED", unresolvedResultConfirmed:true, noAutomaticResendConfirmed:true };
  const state = { ...input, ...binding, hasCompletedDelivery:false, pageReachable:true, pageBusy:false, generating:false,
    observedConversationUrl:"https://claude.ai/chat/created-1", observedDocumentId:binding.documentId,
    observedFrameId:0, frameId:0, extensionBusy:false };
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

test("same-document Claude root URL transition permits the already-authorized discard and never resumes the turn", async t => {
  const f = await fixture(t);
  assert.equal(f.state.documentId, f.state.observedDocumentId);
  assert.equal(f.state.frameId, f.state.observedFrameId);
  assert.notEqual(f.state.conversationUrl, f.state.observedConversationUrl);
  assert.equal((await f.discard()).discarded,true);
  const run = await f.read();
  assert.equal(run.roles.CRITIC.discardIntent.confirmed,true);
  assert.equal(run.roles.CRITIC.state,"RECOVERY_DISCARDED");
  const query = createPlainSequentialQuery({ root:f.root, web:f.web });
  await assert.rejects(query.resume(f.input.runId), { code:"QUERY_DELIVERY_ABANDONED" });
  assert.equal(f.calls.length,1);
});

test("server verifies the real extension discard receipt after navigation", async t => {
  for (const patch of [{observedDocumentId:"replacement-document"}, {observedFrameId:2},
    {observedConversationUrl:"https://example.com/"}, {},
    {observedConversationUrl:"https://chatgpt.com/c/" + randomUUID()}]) {
    const chatgpt = patch.observedConversationUrl?.startsWith("https://chatgpt.com/");
    const f = await fixture(t, chatgpt ? "https://chatgpt.com/" : undefined);
    const state = Object.assign(f.state,patch);
    let saved = { ...state, lastBoundSessionId:state.sessionId, lastBoundRunId:state.runId,
      webProvider:chatgpt ? "CHATGPT_WEB" : "CLAUDE_WEB", conversationId:null, bindingStatus:"ROOT_READY" };
    const store = createExtensionStateStore({get:async () => structuredClone(saved),
      set:async value => { saved = structuredClone(value); }});
    f.web.discardDelivery = async payload => {
      const replies = [];
      await discardExactDelivery({store,turnGate:createActiveTurnGate(),message:{requestId:randomUUID(),payload},
        tabs:{sendMessage:async () => ({ok:true,busy:false,generating:false,url:state.observedConversationUrl,
          documentId:state.observedDocumentId,frameId:state.observedFrameId})},send:reply => replies.push(reply)});
      assert.equal(replies[0].type,"web.delivery.discarded",replies[0].payload.message);
      const latest = await store.read();
      state.currentDeliveryId = latest.currentDeliveryId;
      state.lastDeliveryDiscard = latest.lastDeliveryDiscard;
    };
    assert.equal((await f.discard()).discarded,true);
    assert.equal((await f.read()).roles.CRITIC.discardIntent.confirmed,true);
    assert.equal(state.lastDeliveryDiscard.conversationUrl,f.input.conversationUrl);
    assert.equal(state.lastDeliveryDiscard.deliveryId,f.input.currentDeliveryId);
    assert.equal(state.currentDeliveryId,null);
  }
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

test("server requires explicit confirmation before recording an unobserved page discard", async t => {
  for (const patch of [{pageReachable:false},{pageBusy:null},{generating:null}]) {
    const f = await fixture(t);
    Object.assign(f.state,patch);
    await assert.rejects(f.discard(), {code:"PAGE_STATE_CONFIRMATION_REQUIRED"});
    assert.equal(f.calls.length,0);
    assert.equal((await f.read()).roles.CRITIC.discardIntent,undefined);
    f.input.pageStateUnconfirmedConfirmed = true;
    assert.equal((await f.discard()).discarded,true);
    assert.equal(f.calls[0].pageStateUnconfirmedConfirmed,true);
  }
});
