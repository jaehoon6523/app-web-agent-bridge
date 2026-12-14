import { loadBackground } from './helpers/extension-world.mjs';
import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import {
  assertRelaySafeCompletion,
  assertTurnSessionBinding,
  assertTurnStateBinding,
  assertTurnTabBinding,
  captureTurnBinding,
  createActiveTurnGate,
} from "../extension/runtime/turn-guard.js";

function boundState(overrides = {}) {
  return {
    lastBoundSessionId: "session-1",
    lastBoundRunId: "run-1",
    conversationUrl: "https://chatgpt.com/c/conversation-1",
    conversationId: "conversation-1",
    tabId: 7,
    windowId: 3,
    documentId: "document-1",
    frameId: 0,
    currentDeliveryId: "delivery-1",
    bindingStatus: "BOUND",
    ...overrides,
  };
}

function frozenTurn() {
  return captureTurnBinding(boundState(), {
    requestId: "delivery-1",
    controllerMessageId: "message-1",
    runId: "run-1",
  });
}

test("active turn reservation is synchronous, exclusive, and released only by its token", () => {
  const gate = createActiveTurnGate();
  const reservation = gate.reserve("delivery-1");
  assert.equal(gate.active, true);
  assert.equal(gate.activeRequestId, "delivery-1");
  assert.throws(() => gate.reserve("delivery-2"), { code: "WEB_SESSION_BUSY" });
  assert.throws(() => gate.assertIdle("Session rebind"), { code: "WEB_SESSION_BUSY" });
  assert.equal(gate.release(Object.freeze({ requestId: "delivery-1" })), false);
  assert.equal(gate.active, true);
  assert.equal(gate.release(reservation), true);
  assert.equal(gate.active, false);
  assert.throws(() => gate.reserve(" "), { code: "INVALID_DELIVERY" });
});

test("a frozen turn rejects state, tab, or returned-session binding drift", () => {
  const expected = frozenTurn();
  assert.equal(assertTurnStateBinding(expected, boundState()).currentDeliveryId, "delivery-1");
  assert.equal(assertTurnTabBinding(
    expected,
    { id: 7, windowId: 3 },
    expected.conversationUrl,
    expected.conversationId,
  ).id, 7);
  const session = {
    sessionId: expected.sessionId,
    runId: expected.runId,
    conversationUrl: expected.conversationUrl,
    conversationId: expected.conversationId,
    tabId: expected.tabId,
    windowId: expected.windowId,
    documentId: expected.documentId,
    frameId: expected.frameId,
    bindingStatus: "BOUND",
  };
  assert.equal(assertTurnSessionBinding(expected, session), session);

  assert.throws(
    () => assertTurnStateBinding(expected, boundState({ currentDeliveryId: "delivery-2" })),
    { code: "TURN_BINDING_CHANGED" },
  );
  assert.throws(
    () => assertTurnTabBinding(expected, { id: 8, windowId: 3 }, expected.conversationUrl, expected.conversationId),
    { code: "TURN_BINDING_CHANGED" },
  );
  assert.throws(
    () => assertTurnSessionBinding(expected, { ...session, conversationId: "other" }),
    { code: "TURN_BINDING_CHANGED" },
  );
});

test("only exact relay-safe completion confidences with frozen conversation evidence pass", () => {
  const expected = frozenTurn();
  const completion = {
    text: "Reviewed",
    confidence: "CONFIRMED_BY_UI_STATE",
    evidence: {
      conversationUrl: expected.conversationUrl,
      conversationId: expected.conversationId,
      documentId: expected.documentId,
      frameId: expected.frameId,
    },
  };
  assert.equal(assertRelaySafeCompletion(completion, expected), completion);
  assert.equal(
    assertRelaySafeCompletion({ ...completion, confidence: "HEURISTIC" }, expected).confidence,
    "HEURISTIC",
  );
  for (const confidence of [undefined, null, "AMBIGUOUS", "TOTALLY_DONE"]) {
    assert.throws(
      () => assertRelaySafeCompletion({ ...completion, confidence }, expected),
      { code: "AMBIGUOUS_COMPLETION" },
    );
  }
  assert.throws(
    () => assertRelaySafeCompletion({
      ...completion,
      evidence: { ...completion.evidence, conversationId: "other" },
    }, expected),
    { code: "TURN_BINDING_CHANGED" },
  );
});

test("background integration reserves a prompt before its first await and guards binding mutations", async () => {
  const turnGate = createActiveTurnGate(), sent = [];
  let blocker, reached;
  const context = loadBackground(vm.createContext({
    turnGate, send:reply=>sent.push(reply), broadcastPopupState(){},
    store:{async read(){ await blocker; reached="handlePrompt"; throw Error('read failed'); }, async update(){}},
    async prepareBoundSession(){ await blocker; reached="handlePrepare"; throw Error('prepare failed'); },
  }));
  for (const action of ['handlePrompt','handlePrepare']) {
    const request = {requestId:action, payload:{}};
    let release;
    blocker = new Promise(resolve=>{ release=resolve; });
    const pending = context[action](request);
    assert.equal(turnGate.activeRequestId, action);
    await assert.rejects(context.handleDeliveryAcknowledgement(request), {code:'WEB_SESSION_BUSY'});
    await context.handleFocus(request);
    assert.ok(sent.some(m=>m.type==='web.session.error' && m.payload.code==='WEB_SESSION_BUSY'));
    release(); await pending;
    assert.equal(turnGate.active,false);
    assert.equal(reached,action);
    assert.equal(sent.at(-1).requestId,action);
    assert.equal(sent.at(-1).type,action==='handlePrompt'?'web.prompt.error':'web.session.error');
    assert.equal(sent.at(-1).payload.code,'WEB_EXTENSION_ERROR');
    sent.length=0;
  }
});
