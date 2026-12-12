import assert from "node:assert/strict";
import test from "node:test";

import {
  installCurrentTargetTracking,
  isPendingRootPromotion,
  resolveCurrentUserTarget,
  resolvePreparedSessionTarget,
} from "../extension/runtime/current-target.js";
import { createWebTargetProviderRegistry } from "../extension/runtime/provider-target.js";
import { createExtensionStateStore, normalizeExtensionState } from "../extension/runtime/storage.js";

function testProvider() {
  return Object.freeze({
    provider:"TEST_WEB",
    rootUrl:"https://example.test/",
    urlPatterns:Object.freeze(["https://example.test/*"]),
    canonicalize(value) {
      let url;
      try { url = new URL(value); } catch { return null; }
      if (url.protocol !== "https:" || url.hostname !== "example.test") return null;
      url.search = "";
      url.hash = "";
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/u, "") : url.pathname;
      return `${url.origin}${path}`;
    },
    conversationIdFromUrl(value) {
      const canonical = this.canonicalize(value);
      if (!canonical) return null;
      const parts = new URL(canonical).pathname.split("/").filter(Boolean);
      return parts[0] === "chat" && parts[1] ? decodeURIComponent(parts[1]) : null;
    },
  });
}

test("cleanup preserves a new observation and clears only the expired target", async () => {
  let stored = {};
  const store = createExtensionStateStore({
    get: async () => structuredClone(stored),
    set: async value => { stored = structuredClone(value); },
  });
  const target = (tabId, documentId) => ({
    provider:"CHATGPT_WEB", tabId, windowId:1, documentId, frameId:0,
    conversationUrl:"https://chatgpt.com/", conversationId:null, observedAt:1,
  });
  const old = target(1, "old");
  await store.update({ lastActiveWebTarget:old });
  const snapshot = (await store.read()).lastActiveWebTarget;
  await Promise.all([
    store.update({ lastActiveWebTarget:target(2, "new-tab") }),
    store.clearActiveWebTarget(1),
  ]);
  assert.equal((await store.read()).lastActiveWebTarget.documentId, "new-tab");
  await Promise.all([
    store.update({ lastActiveWebTarget:target(1, "new-document") }),
    store.clearActiveWebTarget(1, snapshot),
  ]);
  assert.equal((await store.read()).lastActiveWebTarget.documentId, "new-document");
  const sameTarget = Object.fromEntries(Object.entries((await store.read()).lastActiveWebTarget).reverse());
  await store.updateIf({ lastActiveWebTarget:sameTarget }, {});
  await assert.rejects(store.updateIf({ lastActiveWebTarget:snapshot }, {}),
    { code:"DELIVERY_RECOVERY_MISMATCH" });
  await store.clearActiveWebTarget(1);
  assert.equal((await store.read()).lastActiveWebTarget, null);
});

test("a late observation cannot restore a removed tab", async () => {
  const listeners = {};
  const started = Promise.withResolvers();
  const page = Promise.withResolvers();
  const removed = Promise.withResolvers();
  const updates = [];
  const tab = { id:11, windowId:3, url:"https://example.test/chat/abc" };
  installCurrentTargetTracking({
    registry:createWebTargetProviderRegistry([testProvider()]),
    tabs:{
      query:async () => [],
      get:async () => tab,
      onActivated:{ addListener:listener => { listeners.activate = listener; } },
      onRemoved:{ addListener:listener => { listeners.remove = listener; } },
    },
    store:{
      update:async patch => { updates.push(patch); },
      clearActiveWebTarget:async tabId => { removed.resolve(tabId); },
    },
    waitForContentScript:() => { started.resolve(); return page.promise; },
  });
  listeners.activate({ tabId:tab.id });
  await started.promise;
  listeners.remove(tab.id);
  assert.equal(await removed.promise, tab.id);
  page.resolve({ ok:true, ready:true, url:tab.url, conversationId:"abc", documentId:"old-document", frameId:0 });
  await new Promise(setImmediate);
  assert.deepEqual(updates, []);
});

test("current target resolution uses the registered provider instead of ChatGPT URL rules", async () => {
  const provider = testProvider();
  const registry = createWebTargetProviderRegistry([provider]);
  const tab = { id:11, windowId:3, url:"https://example.test/chat/abc" };
  const page = { ok:true, ready:true, busy:false, generating:false,
    url:tab.url, conversationId:"abc", documentId:"doc-11", frameId:0 };
  const updates = [];
  const target = await resolveCurrentUserTarget({
    registry,
    state:{ bindingStatus:"NEEDS_REBIND", lastActiveWebTarget:null },
    tabs:{
      query:async ({ url }) => {
        assert.deepEqual(url, ["https://example.test/*"]);
        return [tab];
      },
      get:async () => tab,
      sendMessage:async () => page,
    },
    store:{ update:async (patch) => { updates.push(patch); return patch; } },
    waitForContentScript:async () => {},
  });
  assert.equal(target.provider, "TEST_WEB");
  assert.equal(target.conversationUrl, tab.url);
  assert.equal(target.conversationId, "abc");
  assert.equal(updates.at(-1).lastActiveWebTarget.provider, "TEST_WEB");
});

test("prepared target and root promotion use the persisted provider identity", async () => {
  const provider = testProvider();
  const registry = createWebTargetProviderRegistry([provider]);
  const state = {
    webProvider:"TEST_WEB", bindingStatus:"BOUND", tabId:7,
    conversationUrl:"https://example.test/chat/judge", conversationId:"judge",
  };
  const target = await resolvePreparedSessionTarget({
    registry,
    state,
    tabs:{
      get:async () => ({ id:7, windowId:1, url:state.conversationUrl }),
      sendMessage:async () => ({ ok:true, ready:true, busy:false, generating:false,
        url:state.conversationUrl, conversationId:"judge", documentId:"doc-7", frameId:0 }),
    },
    waitForContentScript:async () => {},
  });
  assert.equal(target.provider, "TEST_WEB");
  assert.equal(isPendingRootPromotion({
    registry,
    state:{ ...state, bindingStatus:"ROOT_READY", conversationUrl:provider.rootUrl,
      conversationId:null, currentDeliveryId:"d1" },
    tab:{ id:7, url:"https://example.test/chat/created" },
    activeRequestId:"d1",
  }), true);
});

test("legacy ChatGPT state is normalized into provider-neutral binding fields", () => {
  const state = normalizeExtensionState({
    lastBoundSessionId:"s1", lastBoundRunId:"r1",
    bindingStatus:"ROOT_READY",
    tabId:1, windowId:2, documentId:"doc-1", frameId:0,
    conversationUrl:"https://chatgpt.com/", conversationId:null,
    lastActiveChatGptTarget:{
      tabId:1, windowId:2, documentId:"doc-1", frameId:0,
      conversationUrl:"https://chatgpt.com/", conversationId:null, observedAt:1,
    },
  });
  assert.equal(state.webProvider, "CHATGPT_WEB");
  assert.equal(state.lastActiveWebTarget.provider, "CHATGPT_WEB");
  assert.equal(state.bindingStatus, "ROOT_READY");
});
