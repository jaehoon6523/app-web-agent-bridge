import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createDecisionEvidenceRelay } from "../extension/runtime/decision-evidence.js";

const runId="plain_11111111-1111-4111-8111-111111111111";
const turnId="plain_turn_22222222-2222-4222-8222-222222222222";
const state={currentDeliveryId:turnId,lastBoundRunId:runId,tabId:7,documentId:"document-7"};
const sender={tab:{id:7},frameId:0};
const payload={phase:"COMPLETED",capturedAt:1,conversationId:"conversation-1",userMessageId:"user-1",
  assistantMessageId:"assistant-1",documentId:"document-7",pageHtml:"<html></html>",extracted:"synthetic response",bodyHtml:[]};

test("decision evidence waits for the authenticated reconnect before persisting the same turn", async () => {
  let connection=null, authenticated=false;
  const messages=[];
  let relay;
  const send=message=>{
    if(!authenticated||!connection)return false;
    messages.push(message);
    queueMicrotask(()=>{
      if(message.type==="extension.decision-evidence.prepare") relay.accept({type:"controller.decision-evidence.receipt",
        requestId:message.requestId,payload:{status:"READY",captureId:message.requestId}});
      else if(message.type==="extension.decision-evidence"){
        const record=JSON.parse(message.payload.chunk);
        relay.accept({type:"controller.decision-evidence.receipt",requestId:message.requestId,payload:{
          status:"PERSISTED",captureId:message.requestId,deliveryId:record.deliveryId,phase:record.phase,
          persistedAt:2,manifestSha256:"a".repeat(64),relativePath:`decision-evidence/${message.requestId}`,
        }});
      }
    });
    return true;
  };
  relay=createDecisionEvidenceRelay({store:{read:async()=>state},send,getConnection:()=>connection,
    isAuthenticated:()=>authenticated,connectionTimeoutMs:100,pollIntervalMs:1});
  setTimeout(()=>{connection={id:"reconnected"};authenticated=true;},10);
  const result=await relay.record({requestId:turnId,payload},sender);
  assert.equal(result.status,"PERSISTED");
  assert.equal(result.deliveryId,turnId);
  assert.deepEqual(messages.map(message=>message.type),[
    "extension.decision-evidence.prepare","extension.decision-evidence",
  ]);
});

test("decision evidence refuses to upload after the owner changes while waiting for reconnect", async () => {
  let current=state, connection=null, authenticated=false, sendCount=0;
  const relay=createDecisionEvidenceRelay({store:{read:async()=>current},send:()=>{sendCount++;return true;},
    getConnection:()=>connection,isAuthenticated:()=>authenticated,connectionTimeoutMs:100,pollIntervalMs:1});
  setTimeout(()=>{current={...state,currentDeliveryId:"plain_turn_33333333-3333-4333-8333-333333333333"};
    connection={id:"reconnected"};authenticated=true;},10);
  const result=await relay.record({requestId:turnId,payload},sender);
  assert.equal(result.status,"FAILED");
  assert.equal(result.code,"EVIDENCE_OWNER_MISMATCH");
  assert.equal(sendCount,0);
});

test("a restarted relay persists a disconnected capture without a live tab or another prompt", async () => {
  const scope = { ...state, lastBoundSessionId:"session-1", controllerUrl:"ws://localhost:56527/bridge",
    extensionIdentity:"extension-1" };
  let current = scope;
  let pending;
  const outbox = {
    get:async id => pending?.turnId === id ? pending : undefined,
    put:async entry => { pending = entry; },
    remove:async id => { assert.equal(id, pending.turnId); pending = undefined; },
  };
  const store = {
    read:async () => current,
    updateIf:async (expected, patch) => {
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(current[key], value);
      current = { ...current, ...patch };
    },
  };
  const first = createDecisionEvidenceRelay({ store, outbox, getConnection:() => null,
    connectionTimeoutMs:0, send:() => assert.fail("disconnected upload") });
  const failure = await first.record({ requestId:turnId, payload }, sender);
  assert.equal(failure.code,"EVIDENCE_DISCONNECTED");
  const original = structuredClone(pending);
  assert.equal(original.captureId,failure.captureId);
  current = { ...scope, tabId:null, documentId:null, completedDelivery:{
    turnId, binding:{ runId, sessionId:scope.lastBoundSessionId, documentId:payload.documentId, conversationId:payload.conversationId },
    rawText:payload.extracted, evidence:{
      userMessageId:payload.userMessageId, assistantMessageId:payload.assistantMessageId, decisionEvidence:failure,
    },
  } };
  const connection = {};
  const messages = [];
  const restarted = createDecisionEvidenceRelay({ store, outbox, getConnection:() => connection,
    send(message) {
      messages.push(message);
      const result = { captureId:message.requestId,
        ...(message.type === "extension.decision-evidence.prepare" ? { status:"READY" } : {
          status:"PERSISTED", deliveryId:turnId, phase:"COMPLETED", persistedAt:2, manifestSha256:"a".repeat(64),
          response:{ utf8Bytes:Buffer.byteLength(payload.extracted),
            sha256:createHash("sha256").update(payload.extracted).digest("hex") },
        }),
      };
      restarted.accept({ type:"controller.decision-evidence.receipt", requestId:message.requestId, payload:result });
      return true;
    },
  });
  current.controllerUrl = "ws://localhost:8787/bridge";
  await restarted.replayPending();
  assert.equal(messages.length,0);
  assert.deepEqual(pending,original);
  current.controllerUrl = scope.controllerUrl;
  await restarted.replayPending();
  await restarted.replayPending();
  assert.deepEqual(messages.map(message => message.type),[
    "extension.decision-evidence.prepare","extension.decision-evidence",
  ]);
  assert.ok(messages.every(message => message.requestId === original.captureId));
  assert.equal(messages[1].payload.chunk,original.serialized);
  assert.equal(current.completedDelivery.evidence.decisionEvidence.status,"PERSISTED");
  assert.equal(pending,undefined);
});

test("linked evidence persists after ACK and cannot reuse the same anchor twice", async () => {
  let current = state;
  const connection = {};
  const stored = [];
  const relay = createDecisionEvidenceRelay({
    store: { read: async () => current },
    getConnection: () => connection,
    send(message) {
      const { requestId } = message;
      const result = { status: "READY", captureId: requestId };
      if (message.type === "extension.decision-evidence") {
        const record = JSON.parse(message.payload.chunk);
        stored.push(record.phase);
        Object.assign(result, { status: "PERSISTED", phase: record.phase, deliveryId: record.deliveryId });
      }
      relay.accept({ type: "controller.decision-evidence.receipt", requestId, payload: result });
      return true;
    },
  });
  for (const phase of ["AFTER_CHANGE", "TURN_TIMELINE"]) {
    current = state;
    const timelineIdentity = { preparationId: "prep-1", preparationVersion: 2 };
    const initial = phase === "TURN_TIMELINE" ? { ...payload, ...timelineIdentity, dataUrl: "https://chatgpt.com/c/test",
      observation: { timelineIdentity } } : payload;
    const anchor = await relay.record({ requestId: turnId, payload: initial }, sender);
    assert.equal(anchor.status, "PERSISTED");
    current = { ...state, currentDeliveryId: null };
    const linked = { requestId: turnId, payload: {
      ...initial, phase, observation: { previousCaptureId: anchor.captureId },
    } };
    assert.equal((await relay.record(linked, sender)).status, "PERSISTED");
    assert.equal((await relay.record(linked, sender)).code, "EVIDENCE_OWNER_MISMATCH");
  }
  assert.deepEqual(stored, ["COMPLETED", "AFTER_CHANGE", "COMPLETED", "TURN_TIMELINE"]);
});
