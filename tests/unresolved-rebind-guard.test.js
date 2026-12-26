import assert from "node:assert/strict";
import test from "node:test";
import { createBoundSessionActions } from "../extension/bound-session.js";
import { conversationTabCandidates } from "../extension/runtime/conversation-bootstrap.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";

const url = "https://chatgpt.com/c/11111111-1111-4111-8111-111111111111";
const conversationId = "11111111-1111-4111-8111-111111111111";
const runId = "plain_22222222-2222-4222-8222-222222222222";
const sessionId = `web_${runId}_JUDGE`;
const deliveryId = "plain_turn_33333333-3333-4333-8333-333333333333";
const request = { sessionId, runId, provider:"CHATGPT_WEB", conversationUrl:url, conversationId };

async function setup({ tabId, documentId }) {
  let stored = {};
  const store = createExtensionStateStore({ get:async () => structuredClone(stored),
    set:async value => { stored = { ...stored, ...structuredClone(value) }; } });
  const binding = { lastBoundSessionId:sessionId, lastBoundRunId:runId, webProvider:"CHATGPT_WEB",
    conversationUrl:url, conversationId, windowId:1, frameId:0, bindingStatus:"BOUND" };
  await store.bindSession({ ...binding, tabId:1, documentId:"doc-old" });
  await store.reserveDelivery(deliveryId);
  const tab = { id:tabId, windowId:1, url };
  const actions = createBoundSessionActions({ store, conversationTabCandidates, bridgeLog:() => {},
    chrome:{ tabs:{ query:async () => [tab], get:async () => tab } },
    ExtensionOperationError:class extends Error { constructor(code, message) { super(message); this.code = code; } },
    persistBoundTab:(target, requested) => store.bindSession({ ...binding, tabId:target.id, documentId:requested.documentId }),
    deliveryDetails:async state => state, getSessionInfo:() => store.read(), focusTab:async () => {},
    waitForContentScript:async () => ({ documentId }) });
  return { store, actions };
}

for (const [name, target] of [["new tab", { tabId:2, documentId:"doc-new" }],
  ["reloaded document", { tabId:1, documentId:"doc-new" }]]) {
  for (const method of ["prepareBoundSession", "rebindSession"]) {
    test(`${method} keeps an unresolved delivery off a ${name}`, async () => {
      const { store, actions } = await setup(target);
      await assert.rejects(actions[method]({ ...request, tabId:target.tabId }),
        { code:"DELIVERY_REBIND_REQUIRES_EVIDENCE" });
      const state = await store.read();
      assert.deepEqual([state.tabId, state.documentId, state.currentDeliveryId], [1, "doc-old", deliveryId]);
    });
  }
}

test("re-preparing the same tab and document is still allowed", async () => {
  const { actions } = await setup({ tabId:1, documentId:"doc-old" });
  assert.equal((await actions.prepareBoundSession(request)).currentDeliveryId, deliveryId);
});
