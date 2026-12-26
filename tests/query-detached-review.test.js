import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";
import { WebSessionAdapter, WebExtensionTransport } from "../src/runtime/web/session-adapter.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createBoundSessionActions } from "../extension/bound-session.js";
import { createStoredTarget } from "../extension/runtime/current-target.js";
import { conversationTabCandidates } from "../extension/runtime/conversation-bootstrap.js";
import { bindOwnedPlainRoot } from "../extension/runtime/preparation-tab-ownership.js";
import { handlePrepare } from "../extension/runtime/session-preparation.js";

const root = "https://chatgpt.com/";

async function fixture({ detachedReviewProtocol = 1 } = {}) {
  const oldRun = `query_${randomUUID()}`, oldSession = `web_${oldRun}_JUDGE`;
  const data = { lastBoundRunId:oldRun, lastBoundSessionId:oldSession, webProvider:"CHATGPT_WEB",
    currentDeliveryId:"old", tabId:9, windowId:1, documentId:randomUUID(), frameId:0,
    conversationUrl:`${root}c/${randomUUID()}`, bindingStatus:"AMBIGUOUS" };
  const local = { get:async () => structuredClone(data), set:async patch => Object.assign(data, structuredClone(patch)) };
  const store = createExtensionStateStore(local);
  const tab = { id:12, windowId:1, url:root, status:"complete" };
  const page = { ready:true, busy:false, generating:false, url:root, conversationId:null, composerEmpty:true,
    ok:true, attachmentsPresent:false, attachmentCount:0, composerPresent:true, pageStatus:"READY",
    documentId:randomUUID(), frameId:0 };
  let created = 0;
  const actions = createBoundSessionActions({ store, chrome:{ storage:{ local },
      tabs:{ get:async () => tab, query:async () => [tab], sendMessage:async () => page } },
    bindOwnedPlainRoot, createStoredTarget, conversationTabCandidates, bridgeLog:() => {}, focusTab:async () => {},
    waitForContentScript:async () => page, inspectBoundDocument:async () => ({ documentId:page.documentId, frameId:0 }),
    createConversationBootstrapTab:async (_c, _w, _p, _id, onCreated) => { created++; await onCreated(tab); return tab; },
    ExtensionOperationError:class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    } });
  class Transport extends WebExtensionTransport {
    get authenticated() { return true; }
    send(message) {
      const send = reply => queueMicrotask(() => this.emit("message", { protocolVersion:2, ...reply }));
      if (message.type === "web.delivery.inspect") {
        void store.read().then(state => send({ type:"web.delivery.inspected", requestId:message.requestId, payload:{
          detachedReviewProtocol, extensionBusy:false, scopedDeliveriesTruncated:false, pageReachable:false,
          currentDeliveryId:state.currentDeliveryId, sessionId:state.lastBoundSessionId, runId:state.lastBoundRunId,
          tabId:state.tabId, documentId:state.documentId, frameId:state.frameId, conversationUrl:state.conversationUrl,
          hasCompletedDelivery:false, lastAcknowledgedDelivery:null, completedDelivery:null,
          scopedDeliveries:Object.entries(state.deliveryScopes).map(([sessionId, slot]) =>
            ({ sessionId, deliveryId:slot.currentDeliveryId, tabId:slot.tabId })) } }));
        return;
      }
      if (message.type === "web.session.rebind") {
        void actions.rebindSession(message.payload).then(
          session => send({ type:"web.session.ready", requestId:message.requestId, payload:{ session } }),
          error => send({ type:"web.session.error", requestId:message.requestId,
            payload:{ code:error.code, message:error.message } }));
        return;
      }
      assert.equal(message.type, "web.session.prepare");
      void handlePrepare(message, false, { ...actions, store, send, turnGate:{ reserve:() => 1, release:() => {} },
        bridgeLog:() => {}, broadcastPopupState:() => {}, connection:{},
        errorPayload:error => ({ code:error.code, message:error.message }) });
    }
  }
  const transport = new Transport({ sharedSecret:"test-review-01234567890123456789", expectedExtensionIdentity:"fixture" });
  const web = new WebSessionAdapter({ provider:"CHATGPT_WEB", transport, responseTimeoutMs:1000 });
  const directory = await mkdtemp(path.join(os.tmpdir(), "query-detached-"));
  const queries = createPlainSequentialQuery({ root:directory, web });
  const { run } = await queries.create({ requestId:randomUUID(), question:"q", evidence:"e" });
  return { store, oldSession, directory, created:() => created, resume:() => queries.resume(run.runId) };
}

test("a query reviewer gets its own tab while another delivery stays parked", async () => {
  const f = await fixture();
  try {
    const before = await f.store.read();
    const run = await f.resume();
    // Preflight is not wired here: stopping there proves preparation completed.
    assert.equal(run.error, "QUERY_PREFLIGHT_UNAVAILABLE");
    assert.equal(run.roles.CRITIC.state, "READY_TO_SUBMIT");
    const after = await f.store.read();
    assert.equal(after.lastBoundSessionId, run.roles.CRITIC.sessionId);
    assert.deepEqual([after.tabId, after.currentDeliveryId, f.created()], [12, null, 1]);
    const parked = after.deliveryScopes[f.oldSession];
    assert.deepEqual([parked.currentDeliveryId, parked.tabId, parked.documentId],
      ["old", before.tabId, before.documentId]);
  } finally { await rm(f.directory, { recursive:true, force:true }); }
});

test("an extension without detached review keeps the query blocked and untouched", async () => {
  const f = await fixture({ detachedReviewProtocol:0 });
  try {
    const before = await f.store.read();
    const run = await f.resume();
    assert.equal(run.error, "PLAIN_START_TAB_OWNERSHIP_UNKNOWN");
    assert.equal(f.created(), 0);
    assert.deepEqual(await f.store.read(), before);
  } finally { await rm(f.directory, { recursive:true, force:true }); }
});
