import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import {
  assertStrongExtensionSharedSecret,
  computeChallengeHmac,
} from "../extension/runtime/hmac.js";
import { computeWebChallengeHmac } from "../src/runtime/web/auth.js";
import {
  createExtensionStateStore,
  ensureExtensionIdentity,
} from "../extension/runtime/storage.js";
import {
  conversationIdFromUrl,
  matchExactConversationTabs,
  validateLocalControllerUrl,
} from "../extension/runtime/conversation.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

class MemoryStorageArea {
  values = {};

  async get(keys) {
    return Object.fromEntries(keys.filter((key) => Object.hasOwn(this.values, key)).map((key) => [key, this.values[key]]));
  }

  async set(value) {
    Object.assign(this.values, structuredClone(value));
  }
}

class DelayedStorageArea extends MemoryStorageArea {
  async get(keys) {
    const snapshot = await super.get(keys);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return snapshot;
  }

  async set(value) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return super.set(value);
  }
}

test("concurrent callers share one persisted extension identity", async () => {
  const store = createExtensionStateStore(new DelayedStorageArea());
  let generated = 0;
  const randomUuid = () => `extension-${++generated}`;
  const identities = await Promise.all([
    ensureExtensionIdentity(store, randomUuid),
    ensureExtensionIdentity(store, randomUuid),
  ]);
  assert.deepEqual(identities, ["extension-1", "extension-1"]);
  assert.equal(generated, 1);
  assert.equal((await store.read()).extensionIdentity, "extension-1");
});

test("extension state survives service-worker store reconstruction", async () => {
  const area = new MemoryStorageArea();
  const firstWorker = createExtensionStateStore(area);
  assert.equal(await ensureExtensionIdentity(firstWorker, () => "extension-fixed"), "extension-fixed");
  await firstWorker.update({
    sharedSecret: "not-logged",
    lastBoundSessionId: "session-1",
    lastBoundRunId: "run-1",
    conversationUrl: "https://chatgpt.com/c/abc",
    conversationId: "abc",
    tabId: 4,
    windowId: 2,
    documentId: "document-1",
    frameId: 0,
    currentDeliveryId: "delivery-1",
    lastObservedUserMessageId: "u1",
    lastObservedAssistantMessageId: "a1",
    bindingStatus: "BOUND",
  });

  const restartedWorker = createExtensionStateStore(area);
  const restored = await restartedWorker.read();
  assert.equal(restored.extensionIdentity, "extension-fixed");
  assert.equal(restored.currentDeliveryId, "delivery-1");
  assert.equal(restored.conversationUrl, "https://chatgpt.com/c/abc");
  assert.equal(restored.bindingStatus, "BOUND");
});

test("controller changes park unresolved legacy state and restore it only at its original URL", async () => {
  const area = new MemoryStorageArea();
  const oldController = "ws://127.0.0.1:8791/ws/extension";
  const nextController = "ws://127.0.0.1:8787/ws/extension";
  const oldSecret = "legacy-controller-secret".repeat(2);
  const nextSecret = "next-controller-secret".repeat(2);
  await area.set({
    controllerUrl: oldController,
    sharedSecret: oldSecret,
    extensionIdentity: "same-installation",
    lastBoundSessionId: "old-session",
    currentDeliveryId: "old-delivery",
    tabId: 42,
    completedDelivery: { turnId: "old-delivery" },
    lastAcknowledgedDelivery: { deliveryId: "previous-delivery" },
    lastDeliveryDiscard: { deliveryId: "discarded-delivery" },
    deliveryScopes: { parked: { currentDeliveryId: "old-second-delivery", tabId: 43 } },
  });
  let store = createExtensionStateStore(area);
  const original = await store.read();
  await assert.rejects(store.selectController(nextController, ""), /sharedSecret/);
  assert.deepEqual(await store.read(), original);

  const next = await store.selectController(nextController, nextSecret);
  assert.equal(next.extensionIdentity, original.extensionIdentity);
  assert.equal(next.sharedSecret, nextSecret);
  assert.equal(next.currentDeliveryId, null);
  assert.equal(next.completedDelivery, null);
  assert.equal(next.lastAcknowledgedDelivery, null);
  assert.deepEqual(next.deliveryScopes, {});
  await store.update({ tabId: 42 });
  await assert.rejects(store.reserveDelivery("next-delivery"), { code: "RECOVERY_REQUIRED" });
  await store.update({ tabId: 43 });
  await assert.rejects(store.reserveDelivery("next-delivery"), { code: "RECOVERY_REQUIRED" });
  await store.update({ tabId: 44 });
  await store.reserveDelivery("next-delivery");

  store = createExtensionStateStore(area);
  assert.deepEqual(await store.selectController(oldController, ""), original);
  assert.equal((await store.selectController(nextController, "")).currentDeliveryId, "next-delivery");
});

test("concurrent extension state patches are serialized without lost updates", async () => {
  const area = new DelayedStorageArea();
  const store = createExtensionStateStore(area);
  await Promise.all([
    store.update({ currentDeliveryId: "delivery-race" }),
    store.update({ bindingStatus: "AUTH_REQUIRED" }),
  ]);
  const state = await store.read();
  assert.equal(state.currentDeliveryId, "delivery-race");
  assert.equal(state.bindingStatus, "AUTH_REQUIRED");
});

test("concurrent delivery reservations persist exactly one winner", async () => {
  const area = new DelayedStorageArea();
  const store = createExtensionStateStore(area);
  const results = await Promise.allSettled([
    store.reserveDelivery("delivery-a"),
    store.reserveDelivery("delivery-b"),
  ]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "DELIVERY_ALREADY_RESERVED");
  assert.equal((await store.read()).currentDeliveryId, fulfilled[0].value.currentDeliveryId);
});

test("held response survives restart and rejects an ordinary or unrelated ACK",async()=>{
  const area=new MemoryStorageArea(),store=createExtensionStateStore(area);
  const expected={runId:"query_held",conversationUrl:"https://chatgpt.com/c/held",conversationId:"held"};
  const pendingPrompt={sha256:"a".repeat(64),utf8Bytes:5};
  await store.update({conversationUrl:expected.conversationUrl,conversationId:expected.conversationId,
    lastBoundRunId:expected.runId,lastBoundSessionId:"session",currentDeliveryId:"turn",
    completedDelivery:{turnId:"turn",evidence:{pendingPrompt,decisionEvidence:{captureId:"capture"}}}});
  const restarted=createExtensionStateStore(area);
  for (const approval of [undefined,{...pendingPrompt,reviewId:"review",captureId:"other"}]) {
    await assert.rejects(restarted.clearDelivery("turn","session",{...expected,promptApproval:approval}),{code:"DELIVERY_ACK_MISMATCH"});
    assert.equal((await restarted.read()).currentDeliveryId,"turn");
  }
  await restarted.clearDelivery("turn","session",{...expected,promptApproval:{...pendingPrompt,reviewId:"review",captureId:"capture"}});
  assert.equal((await restarted.read()).currentDeliveryId,null);
});

test("delivery acknowledgement clears only an exact non-empty persisted ID", async () => {
  const area = new MemoryStorageArea();
  const store = createExtensionStateStore(area);
  await store.reserveDelivery("delivery-exact");

  await assert.rejects(store.clearDelivery(""), { code: "INVALID_DELIVERY_ID" });
  await assert.rejects(store.clearDelivery(undefined), { code: "INVALID_DELIVERY_ID" });
  await assert.rejects(store.clearDelivery("delivery-stale"), { code: "DELIVERY_ACK_MISMATCH" });
  await assert.rejects(store.clearDelivery("delivery-exact", "session-other"), { code: "DELIVERY_ACK_MISMATCH" });
  assert.equal((await store.read()).currentDeliveryId, "delivery-exact");

  const cleared = await store.clearDelivery("delivery-exact");
  assert.equal(cleared.currentDeliveryId, null);
});

test("acknowledgement history retains prior deliveries when lastAcknowledgedDelivery is overwritten", async () => {
  const area = new MemoryStorageArea();
  const store = createExtensionStateStore(area);
  await store.update({ lastBoundSessionId:"session-ack", lastBoundRunId:"plain_run_ack",
    conversationUrl:"https://chatgpt.com/c/conversation-ack", conversationId:"conversation-ack",
    tabId:1, windowId:1, documentId:"document-ack", frameId:0, bindingStatus:"BOUND" });

  await store.reserveDelivery("delivery-ack-a");
  await store.clearDelivery("delivery-ack-a");
  await store.reserveDelivery("delivery-ack-b");
  await store.clearDelivery("delivery-ack-b");

  const state = await store.read();
  assert.equal(state.lastAcknowledgedDelivery.deliveryId, "delivery-ack-b");
  assert.deepEqual(await store.getAcknowledgedDelivery("delivery-ack-a"), {
    deliveryId:"delivery-ack-a", sessionId:"session-ack", runId:"plain_run_ack",
    conversationUrl:"https://chatgpt.com/c/conversation-ack", conversationId:"conversation-ack",
    at:state.acknowledgedDeliveries[0].at,
  });
  assert.equal((await store.getAcknowledgedDelivery("delivery-ack-b")).conversationId, "conversation-ack");
});

test("legacy lastAcknowledgedDelivery is migrated into bounded acknowledgement history", async () => {
  const area = new MemoryStorageArea();
  await area.set({ lastAcknowledgedDelivery:{ deliveryId:"legacy-delivery", sessionId:"legacy-session",
    runId:"legacy-run", conversationUrl:"https://chatgpt.com/c/legacy", at:"2026-01-01T00:00:00.000Z" } });
  const store = createExtensionStateStore(area);
  assert.equal((await store.getAcknowledgedDelivery("legacy-delivery")).deliveryId, "legacy-delivery");
});

test("acknowledgement history upserts a repeated delivery and keeps only the latest sixteen", async () => {
  const area = new MemoryStorageArea();
  const store = createExtensionStateStore(area);
  const base = { sessionId:"session-history", runId:"plain_history_run",
    conversationUrl:"https://chatgpt.com/c/history", conversationId:"history", at:"2026-01-01T00:00:00.000Z" };
  await store.update({ acknowledgedDeliveries:[
    ...Array.from({length:16}, (_, index) => ({ ...base, deliveryId:`delivery-${index}` })),
  ] });
  await store.update({ acknowledgedDeliveries:[...(await store.read()).acknowledgedDeliveries,
    { ...base, deliveryId:"delivery-0", at:"2026-02-01T00:00:00.000Z" }] });
  const history = (await store.read()).acknowledgedDeliveries;
  assert.equal(history.length, 16);
  assert.equal(history.at(-1).deliveryId, "delivery-0");
  assert.equal(history.at(-1).at, "2026-02-01T00:00:00.000Z");
  assert.equal(history.filter(item => item.deliveryId === "delivery-0").length, 1);
});

test("unresolved deliveries are parked and restored by owning Web session", async () => {
  const area = new MemoryStorageArea();
  const store = createExtensionStateStore(area);
  await store.update({
    lastBoundSessionId: "session-old",
    currentDeliveryId: "delivery-old",
    completedDelivery: { turnId: "delivery-old", text: "done" },
    lastObservedUserMessageId: "user-old",
    lastObservedAssistantMessageId: "assistant-old",
  });

  const fresh = await store.bindSession({
    lastBoundSessionId: "session-new", lastBoundRunId: "run-new",
    tabId: 2, windowId: 1, documentId: "document-new", frameId: 0,
    conversationUrl: "https://chatgpt.com/", conversationId: null, bindingStatus: "ROOT_READY",
  });
  assert.equal(fresh.currentDeliveryId, null);
  assert.equal(fresh.completedDelivery, null);
  assert.equal(fresh.lastObservedUserMessageId, null);
  assert.equal(fresh.deliveryScopes["session-old"].currentDeliveryId, "delivery-old");

  const restored = await store.bindSession({
    lastBoundSessionId: "session-old", lastBoundRunId: "run-old",
    tabId: 1, windowId: 1, documentId: "document-old", frameId: 0,
    conversationUrl: "https://chatgpt.com/c/old", conversationId: "old", bindingStatus: "BOUND",
  });
  assert.equal(restored.currentDeliveryId, "delivery-old");
  assert.equal(restored.completedDelivery.turnId, "delivery-old");
  assert.equal(restored.lastObservedAssistantMessageId, "assistant-old");
  assert.equal(restored.deliveryScopes["session-old"], undefined);
});

test("extension HMAC matches the controller HMAC contract", async () => {
  assert.equal(
    await computeChallengeHmac("nonce", "secret"),
    computeWebChallengeHmac("nonce", "secret"),
  );
});

test("extension configuration rejects weak shared secrets", () => {
  assert.throws(() => assertStrongExtensionSharedSecret("too-short"), /at least 32/u);
  assert.equal(
    assertStrongExtensionSharedSecret("extension-secret-0123456789abcdef"),
    "extension-secret-0123456789abcdef",
  );
});

test("extension conversation matching is exact and local controller URLs cannot carry tokens", () => {
  assert.equal(conversationIdFromUrl("https://chatgpt.com/c/WEB:temporary"), null);
  assert.equal(conversationIdFromUrl("https://chatgpt.com/c/WEB%3Atemporary"), null);
  assert.equal(conversationIdFromUrl("https://chatgpt.com/uc/guest-abc"), "guest-abc");
  const exact = matchExactConversationTabs([
    { id: 1, active: true, url: "https://chatgpt.com/c/wrong" },
    { id: 2, active: false, url: "https://chatgpt.com/c/right" },
  ], {
    conversationUrl: "https://chatgpt.com/c/right",
    conversationId: "right",
  });
  assert.equal(exact.tab.id, 2);
  assert.equal(matchExactConversationTabs([], {
    conversationUrl: "https://chatgpt.com/c/right",
    conversationId: "right",
  }).status, "NEEDS_REBIND");
  assert.equal(matchExactConversationTabs([
    { id: 2, url: "https://chatgpt.com/c/right" },
    { id: 3, url: "https://chatgpt.com/c/right" },
  ], {
    conversationUrl: "https://chatgpt.com/c/right",
    conversationId: "right",
  }).status, "AMBIGUOUS");
  assert.throws(() => validateLocalControllerUrl("ws://127.0.0.1:8787/ws?token=secret"));
  assert.throws(() => validateLocalControllerUrl("wss://remote.example/ws"));
  assert.equal(validateLocalControllerUrl("ws://127.0.0.1:8787/ws/extension"), "ws://127.0.0.1:8787/ws/extension");
});
