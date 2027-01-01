import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import path from "node:path";
import test from "node:test";

function promptError(socket, requestId, code, message) {
  socket.receive({ type:"web.prompt.error", protocolVersion:2, requestId, payload:{ code, message } });
}

import { loadConfig } from "../src/config.js";
import {
  ChatGptWebSessionAdapter,
  WebExtensionAuthenticator,
  WebExtensionTransport,
  computeWebChallengeHmac,
  createWebSessionBinding,
} from "../src/runtime/web/index.js";

const SHARED_SECRET = "test-only-shared-secret-0123456789abcdef";
const EXTENSION_IDENTITY = "extension-test-01";

// 기존 web-runtime-core.new.test.js 와 동일한 형태의 최소 유효 packet fixture
const ACCEPT_PACKET = Object.freeze({
  type: "ACCEPT",
  accepted_proposal_sha256: `sha256:${"0".repeat(64)}`,
  blocking_findings: Object.freeze([]),
});

function controllerResponse(body = "ok", packet = ACCEPT_PACKET) {
  return [
    body,
    "",
    "<controller_packet>",
    JSON.stringify(packet),
    "</controller_packet>",
  ].join("\n");
}

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.readyState = 1;
    this.sent = [];
    this.closed = null;
  }

  send(raw) {
    this.sent.push(JSON.parse(String(raw)));
  }

  close(code, reason) {
    this.closed = { code, reason };
    this.readyState = 3;
    this.emit("close", code, reason);
  }

  receive(message) {
    // Simulate the extension's success envelope; explicit trace values are never replaced.
    if (message.type === "web.prompt.result" && message.payload?.trace === undefined) {
      const session = message.payload.session;
      message = { ...message, payload: { ...message.payload,
        trace: { requestId: message.requestId, actionId: message.requestId, result: "success",
          tabId: session?.tabId, bindingId: `${session?.sessionId}:${session?.runId}`,
          documentId: session?.documentId, frameId: session?.frameId },
        evidence: { documentId: session?.documentId, frameId: session?.frameId, ...message.payload.evidence },
      } };
    }
    this.emit("message", JSON.stringify(message));
  }
}

function binding(overrides = {}) {
  return createWebSessionBinding({
    sessionId: "session-1",
    runId: "run-1",
    tabId: 7,
    windowId: 3,
    documentId: "document-1",
    frameId: 0,
    conversationUrl: "https://chatgpt.com/c/conversation-1",
    conversationId: "conversation-1",
    title: "Bound conversation",
    lastObservedUserMessageId: null,
    lastObservedAssistantMessageId: null,
    bindingStatus: "BOUND",
    ...overrides,
  });
}

function authenticatedTransport() {
  const transport = new WebExtensionTransport({
    sharedSecret: SHARED_SECRET,
    expectedExtensionIdentity: EXTENSION_IDENTITY,
  });
  const socket = new FakeSocket();
  transport.attach(socket);
  const challenge = socket.sent[0];
  socket.receive({
    type: "extension.auth.response",
    protocolVersion: 2,
    challengeId: challenge.challengeId,
    extensionIdentity: EXTENSION_IDENTITY,
    hmacSha256: computeWebChallengeHmac(challenge.nonce, SHARED_SECRET),
  });
  assert.equal(transport.authenticated, true);
  return { transport, socket };
}

async function startAdapter() {
  const { transport, socket } = authenticatedTransport();
  const adapter = new ChatGptWebSessionAdapter({ transport, responseTimeoutMs: 100 });
  const sessionBinding = binding();
  const starting = adapter.start({ binding: sessionBinding, focus: false });
  const request = socket.sent.at(-1);
  socket.receive({
    type: "web.session.ready",
    protocolVersion: 2,
    requestId: request.requestId,
    payload: { session: sessionBinding },
  });
  await starting;
  return { adapter, transport, socket, sessionBinding };
}

function recoveredInspection(expected,next) {
  return {currentDeliveryId:expected.currentDeliveryId,sessionId:next.sessionId,runId:next.runId,
    tabId:next.tabId,documentId:next.documentId,observedDocumentId:next.documentId,frameId:next.frameId,
    conversationId:next.conversationId,observedConversationUrl:next.conversationUrl,
    pageReachable:true,generating:false,pageBusy:false,extensionBusy:false,
    completedDelivery:{turnId:expected.currentDeliveryId,binding:next,rawText:'original reply',confidence:'CONFIRMED_BY_UI_STATE',
      evidence:{conversationUrl:next.conversationUrl,conversationId:next.conversationId,documentId:next.documentId,
        frameId:next.frameId,userMessageId:'u1',assistantMessageId:'a1',responseAssociation:'DIRECT_DOM_ORDER'}}};
}

for(const wrongRun of [false,true]) {
  test(`submitted response inspection ${wrongRun?'rejects a foreign':'restores the verified'} binding without a prompt`,async t=>{
    const {transport,socket}=authenticatedTransport();
    const adapter=new ChatGptWebSessionAdapter({transport,responseTimeoutMs:100});
    t.after(()=>adapter.close());
    const expected={sessionId:'s1',runId:'prep_r1',currentDeliveryId:'d1',tabId:7,
      conversationUrl:'https://chatgpt.com/c/created',conversationId:'created'};
    const next=binding({sessionId:expected.sessionId,runId:wrongRun?'prep_other':'prep_r1',tabId:7,
      conversationUrl:expected.conversationUrl,conversationId:expected.conversationId,windowId:3,documentId:'new',frameId:0});
    const pending=adapter.inspectDelivery({recoverSubmitted:expected});
    const request=socket.sent.at(-1);
    assert.equal(request.type,'web.delivery.inspect');
    assert.deepEqual(request.payload,{recoverSubmitted:expected});
    socket.receive({type:'web.delivery.inspected',protocolVersion:2,requestId:request.requestId,
      payload:recoveredInspection(expected,next)});
    if(wrongRun){await assert.rejects(pending,{code:'DELIVERY_RECOVERY_MISMATCH'});assert.equal(transport.snapshot.binding,null);}
    else {await pending;assert.equal(transport.snapshot.binding.conversationId,'created');}
    assert.equal(socket.sent.filter(m=>m.type==='web.prompt').length,0);
  });
}

test("300s 생성 구간 뒤 303s 완료: assistant 진전은 transport 무활동 기한을 연장한다", async t => {
  t.mock.timers.enable({ apis:["setTimeout"] });
  const { adapter, socket } = await startAdapter();
  t.after(() => adapter.close());
  const turn = await adapter.submitTurn({ turnId:"turn-progress-timeout", controllerMessageId:"msg-progress",
    runId:"run-1", text:"review", timeoutMs:10 });
  // The adapter adds its 15s transport allowance. Progress arrives just before
  // that original timer, then the next interval crosses it.
  t.mock.timers.tick(15_000);
  socket.receive({type:"web.prompt.progress",protocolVersion:2,requestId:"turn-progress-timeout",
    payload:{text:"partial",evidence:{documentId:"document-1",conversationUrl:"https://chatgpt.com/c/conversation-1"},
      completion:{generating:true,sendButtonState:"DISABLED",stableForMs:0}}});
  t.mock.timers.tick(15_000);
  socket.receive({type:"web.prompt.progress",protocolVersion:2,requestId:"turn-progress-timeout",
    payload:{text:"partial answer complete",evidence:{documentId:"document-1",conversationUrl:"https://chatgpt.com/c/conversation-1"},
      completion:{generating:false,sendButtonState:"ENABLED",stableForMs:3500,completionSignal:"ASSISTANT_TURN_COMPLETE"}}});
  const session = binding();
  socket.receive({type:"web.prompt.result",protocolVersion:2,requestId:"turn-progress-timeout",payload:{
    text:controllerResponse("done"),confidence:"CONFIRMED_BY_UI_STATE",session,
  }});
  assert.match((await turn.completion).text,/done/u);
});

test("extension completion errors retain an EXTENSION boundary and reason", async t => {
  const { adapter, socket } = await startAdapter();
  t.after(() => adapter.close());
  const turn = await adapter.submitTurn({turnId:"turn-extension-timeout",controllerMessageId:"msg-extension",
    runId:"run-1",text:"review",timeoutMs:1000});
  socket.receive({type:"web.prompt.error",protocolVersion:2,requestId:"turn-extension-timeout",
    payload:{code:"AMBIGUOUS_COMPLETION",message:"safe",details:{boundary:"EXTENSION",reason:"AMBIGUOUS_COMPLETION"}}});
  await assert.rejects(turn.completion,error=>error.code === "AMBIGUOUS_COMPLETION"
    && error.details.boundary === "EXTENSION" && error.details.reason === "AMBIGUOUS_COMPLETION");
});

test("bound prompt stage progress is emitted as TURN_STAGE without response text", async t => {
  const { adapter, socket } = await startAdapter();
  t.after(() => adapter.close());
  const events = [];
  adapter.onEvent(event => events.push(event));
  const turn = await adapter.submitTurn({turnId:"turn-stage",controllerMessageId:"msg-stage",
    runId:"run-1",text:"review",timeoutMs:1000});
  socket.receive({type:"web.prompt.progress",protocolVersion:2,requestId:"turn-stage",payload:{
    stage:{stage:"COMPLETION",elapsedMs:123,gateSnapshot:{associationStatus:"MATCHED",assistantIdPresent:true,
      lastTextLength:8,sendButtonState:"DISABLED",stopVisible:true,observedGeneration:true}},
    evidence:{documentId:"document-1",conversationUrl:"https://chatgpt.com/c/conversation-1"},
  }});
  assert.equal(events.at(-1).type,"TURN_STAGE");
  assert.equal(events.at(-1).turnId,"turn-stage");
  assert.equal(events.at(-1).payload.stage,"COMPLETION");
  assert.equal(events.at(-1).payload.gateSnapshot.stopVisible,true);
  assert.equal(JSON.stringify(events.at(-1)).includes("review"),false);
  promptError(socket,"turn-stage","RATE_LIMITED","fixture complete");
  await assert.rejects(turn.completion,{code:"RATE_LIMITED"});
});

test("stall: stableForMs growth alone does not re-arm the transport timeout", async t => {
  t.mock.timers.enable({ apis:["setTimeout"] });
  const { adapter, socket } = await startAdapter();
  t.after(() => adapter.close());
  const turn = await adapter.submitTurn({turnId:"turn-stall",controllerMessageId:"msg-stall",
    runId:"run-1",text:"review",timeoutMs:10});
  const progress = stableForMs => socket.receive({type:"web.prompt.progress",protocolVersion:2,
    requestId:"turn-stall",payload:{text:"partial",
      evidence:{documentId:"document-1",conversationUrl:"https://chatgpt.com/c/conversation-1"},
      completion:{generating:false,sendButtonState:"DISABLED",stableForMs,completionSignal:null}}});
  // First progress arrives before timeoutMs + 15s. Subsequent messages change
  // only stall age, which is diagnostic and must not keep the request alive.
  t.mock.timers.tick(15_000);
  progress(3500);
  for (const stable of [4500,5500,6500,7500]) {
    t.mock.timers.tick(500);
    progress(stable);
  }
  t.mock.timers.tick(15_000);
  await assert.rejects(turn.completion,error=>error.code === "WEB_TURN_AMBIGUOUS"
    && error.details.boundary === "TRANSPORT" && error.details.reason === "RESPONSE_TIMEOUT");
  await adapter.close();
});

test("progress re-arm then result cancels the latest timer", async t => {
  t.mock.timers.enable({ apis:["setTimeout"] });
  const { adapter, socket } = await startAdapter();
  t.after(() => adapter.close());
  const turn = await adapter.submitTurn({turnId:"turn-rearm-cancel",controllerMessageId:"msg-rearm",
    runId:"run-1",text:"review",timeoutMs:10});
  t.mock.timers.tick(15_000);
  socket.receive({type:"web.prompt.progress",protocolVersion:2,requestId:"turn-rearm-cancel",
    payload:{text:"partial",evidence:{documentId:"document-1",conversationUrl:"https://chatgpt.com/c/conversation-1"},
      completion:{generating:true,sendButtonState:"DISABLED",stableForMs:0}}});
  socket.receive({type:"web.prompt.result",protocolVersion:2,requestId:"turn-rearm-cancel",payload:{
    text:controllerResponse("done"),confidence:"CONFIRMED_BY_UI_STATE",session:binding(),
  }});
  assert.match((await turn.completion).text,/done/u);
  t.mock.timers.tick(40_000);
  assert.equal((await adapter.inspect()).ambiguousTurnId,null,
    "a completed turn must not become ambiguous when an old timer deadline passes");
  await adapter.close();
});

test("close() with an active interrupt rejects it and clears #interrupts", async t => {
  const { adapter } = await startAdapter();
  t.after(() => adapter.close());
  const turn = await adapter.submitTurn({turnId:"turn-interrupt-close",controllerMessageId:"msg-int-close",
    runId:"run-1",text:"review",timeoutMs:1000});
  const interruptPromise = adapter.interrupt({turnId:"turn-interrupt-close"});
  await adapter.close();
  await assert.rejects(interruptPromise,error=>error.code === "EXTENSION_DISCONNECTED");
  await assert.rejects(turn.completion,error=>error.code === "EXTENSION_DISCONNECTED");
  await assert.rejects(adapter.interrupt({turnId:"turn-interrupt-close"}),
    error=>error.code === "EXTENSION_DISCONNECTED");
});
