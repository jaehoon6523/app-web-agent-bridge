import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { recoverSubmittedQueryResponse } from "../extension/runtime/bootstrap-recovery.js";

class ExtensionOperationError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function recoveryFixture({ priorDocumentId = randomUUID(), tabCount = 1, observedUserMessageId = null,
  initialGenerating = false, changeDocumentAfterCapture = false, responseOnly = false } = {}) {
  const runId = `query_${randomUUID()}`;
  const sessionId = `web_${runId}_CRITIC`;
  const turnId = `plain_turn_${randomUUID()}`;
  const userMessageId = randomUUID();
  const assistantMessageId = randomUUID();
  const conversationId = randomUUID();
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const candidate = { id:42, windowId:8, incognito:false, url:conversationUrl, pendingUrl:undefined };
  const page = { ok:true, ready:true, busy:false, generating:initialGenerating, url:conversationUrl,
    conversationId, documentId:randomUUID(), frameId:0 };
  const responseText = "Completed response captured from the exact adjacent assistant message.";
  const state = { webProvider:"CHATGPT_WEB", controllerUrl:"ws://127.0.0.1:8787/ws/extension",
    extensionIdentity:randomUUID(), lastBoundRunId:runId, lastBoundSessionId:sessionId,
    currentDeliveryId:turnId, completedDelivery:null, lastAcknowledgedDelivery:null, lastDeliveryDiscard:null,
    invalidDeliveryArchives:{}, deliveryScopes:{}, conversationUrl:"https://chatgpt.com/", conversationId:null,
    tabId:17, windowId:3, documentId:priorDocumentId, frameId:0, bindingStatus:"AMBIGUOUS" };
  let tabQueries = 0, bindCalls = 0, updateCalls = 0, persisted = 0, pingCount = 0;
  const messages = [];
  const store = {
    async read() { return structuredClone(state); },
    async bindSession(patch) {
      bindCalls++;
      assert.equal(patch.lastBoundRunId, runId);
      assert.equal(patch.lastBoundSessionId, sessionId);
      assert.equal(Object.hasOwn(patch, "runId"), false);
      assert.equal(Object.hasOwn(patch, "sessionId"), false);
      Object.assign(state, structuredClone(patch));
      return structuredClone(state);
    },
    async updateIf(expected, patch) {
      updateCalls++;
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(state[key], value, key);
      Object.assign(state, structuredClone(patch));
      return structuredClone(state);
    },
  };
  const chrome = {
    tabs:{
      async query() { tabQueries++; return Array.from({length:tabCount},(_,index)=>({...candidate,id:candidate.id+index})); },
      async sendMessage(_tabId, message) {
        if (message.type === "agent.ping") {
          pingCount++;
          return changeDocumentAfterCapture && pingCount > 1 ? { ...page, documentId:randomUUID() } : page;
        }
        assert.equal(message.type, "agent.recheck");
        const expected = message.payload;
        return { ok:true, capture:{ phase:"COMPLETED", captureId:expected.captureId,
          documentId:page.documentId, conversationId, userMessageId, assistantMessageId,
          responseAssociation:"DIRECT_DOM_ORDER", extracted:responseText,
          ...(responseOnly ? {evidenceMode:"RESPONSE_ONLY",bodyHtml:[],observation:{responseTextSource:"DOM_TEXT_ONLY",
            responseTextAccess:"OBSERVED_BODY"}} : {pageHtml:"<evidence>"}) } };
      },
    },
    scripting:{
      async executeScript() { return [{ frameId:0, documentId:page.documentId, result:{ result:"FOUND",
        observedUrl:conversationUrl, userMessageId:observedUserMessageId ?? userMessageId, assistantObservation:"ADJACENT_ASSISTANT",
        adjacentAssistantMessageId:assistantMessageId } }]; },
    },
  };
  const message = { requestId:randomUUID(), payload:{ recoverQuery:{ runId, sessionId, turnId, userMessageId,
    conversationUrl, conversationId, priorTabId:state.tabId, priorDocumentId } } };
  const deps = {
    chrome, store, turnGate:{ reserve:() => ({id:randomUUID()}), release() {} },
    send:value => messages.push(value), errorPayload:error => ({ code:error.code ?? "UNKNOWN" }),
    ExtensionOperationError, deliveryDetails:async saved => ({ currentDeliveryId:saved.currentDeliveryId,
      completedDelivery:saved.completedDelivery }),
    persistRecovered:async capture => {
      persisted++;
      return { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:capture.captureId };
    },
  };
  return { message, deps, state, messages, get counts() { return {tabQueries,bindCalls,updateCalls,persisted}; },
    expected:{runId,sessionId,turnId,userMessageId,conversationUrl,conversationId,responseText} };
}

test("query response recovery accepts only the exact active ambiguous root owner before binding the unique conversation", async () => {
  const fixture = recoveryFixture();
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].type, "web.delivery.inspected");
  assert.equal(fixture.messages[0].payload.completedDelivery.rawText, fixture.expected.responseText);
  assert.equal(fixture.state.currentDeliveryId, fixture.expected.turnId);
  assert.equal(fixture.state.lastBoundRunId, fixture.expected.runId);
  assert.equal(fixture.state.lastBoundSessionId, fixture.expected.sessionId);
  assert.equal(fixture.state.bindingStatus, "BOUND");
  assert.equal(fixture.state.conversationUrl, fixture.expected.conversationUrl);
  assert.equal(fixture.state.conversationId, fixture.expected.conversationId);
  assert.deepEqual(fixture.counts, { tabQueries:2, bindCalls:1, updateCalls:1, persisted:1 });
});

test("query response recovery rejects a root owner whose saved document differs from the Run", async () => {
  const fixture = recoveryFixture({ priorDocumentId:randomUUID() });
  fixture.message.payload.recoverQuery.priorDocumentId = randomUUID();
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].type, "web.session.error");
  assert.equal(fixture.messages[0].payload.code, "DELIVERY_RECOVERY_MISMATCH");
  assert.equal(fixture.counts.tabQueries, 0);
  assert.equal(fixture.counts.persisted, 0);
});

test("query response recovery refuses zero or duplicate canonical tabs", async t => {
  for (const scenario of [{tabCount:0,code:"TAB_NOT_FOUND"},{tabCount:2,code:"AMBIGUOUS"}]) {
    await t.test(scenario.code, async () => {
      const fixture = recoveryFixture({tabCount:scenario.tabCount});
      await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
      assert.equal(fixture.messages[0].type, "web.session.error");
      assert.equal(fixture.messages[0].payload.code, scenario.code);
      assert.equal(fixture.counts.bindCalls, 0);
      assert.equal(fixture.counts.persisted, 0);
    });
  }
});

test("query response recovery refuses a different user message ID or active generation", async t => {
  for (const scenario of [
    { title:"user message ID mismatch", options:{observedUserMessageId:randomUUID()}, code:"DELIVERY_RECOVERY_UNCONFIRMED" },
    { title:"page is generating", options:{initialGenerating:true}, code:"DELIVERY_RECOVERY_UNCONFIRMED" },
  ]) {
    await t.test(scenario.title, async () => {
      const fixture = recoveryFixture(scenario.options);
      await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
      assert.equal(fixture.messages[0].type, "web.session.error");
      assert.equal(fixture.messages[0].payload.code, scenario.code);
      assert.equal(fixture.counts.bindCalls, 0);
      assert.equal(fixture.counts.persisted, 0);
    });
  }
});

test("query response recovery refuses a document change during capture", async () => {
  const fixture = recoveryFixture({changeDocumentAfterCapture:true});
  await recoverSubmittedQueryResponse(fixture.message, fixture.deps);
  assert.equal(fixture.messages[0].type, "web.session.error");
  assert.equal(fixture.messages[0].payload.code, "WEB_DOCUMENT_CHANGED");
  assert.equal(fixture.counts.updateCalls, 0);
  assert.equal(fixture.counts.persisted, 0);
  assert.equal(fixture.state.currentDeliveryId, fixture.expected.turnId);
});

test("query recovery accepts response-only evidence from the exact pair without a full DOM snapshot",async()=>{
  const fixture=recoveryFixture({responseOnly:true});
  await recoverSubmittedQueryResponse(fixture.message,fixture.deps);
  assert.equal(fixture.messages.at(-1).type,"web.delivery.inspected");
  assert.equal(fixture.state.completedDelivery.rawText,fixture.expected.responseText);
  assert.equal(fixture.state.completedDelivery.evidence.responseTextAccess,"OBSERVED_BODY");
  assert.equal(fixture.counts.persisted,1);
});
