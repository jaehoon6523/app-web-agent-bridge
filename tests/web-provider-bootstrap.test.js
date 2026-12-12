import assert from "node:assert/strict";
import test from "node:test";

import { recoverBootstrapAfterNavigation } from "../extension/runtime/bootstrap-recovery.js";
import { conversationTabCandidates, createConversationBootstrapTab } from "../extension/runtime/conversation-bootstrap.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createWebTargetProviderRegistry, resolveWebTargetProvider } from "../extension/runtime/provider-target.js";

function providerFixture() {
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
      url.username = "";
      url.password = "";
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
      return url.origin + path;
    },
    conversationIdFromUrl(value) {
      const canonical = this.canonicalize(value);
      if (!canonical) return null;
      const parts = new URL(canonical).pathname.split("/").filter(Boolean);
      return parts[0] === "chat" && parts[1] ? decodeURIComponent(parts[1]) : null;
    },
  });
}

test("provider resolver is fail-closed for unknown or mismatched providers", () => {
  const provider = providerFixture();
  const registry = createWebTargetProviderRegistry([provider]);
  assert.equal(resolveWebTargetProvider({ provider:"TEST_WEB", registry })?.provider, "TEST_WEB");
  assert.equal(resolveWebTargetProvider({ provider:"MISSING", registry }), null);
  assert.equal(resolveWebTargetProvider({
    provider:"TEST_WEB",
    conversationUrl:"https://other.test/chat/1",
    registry,
  }), null);
  assert.equal(resolveWebTargetProvider()?.provider, "CHATGPT_WEB");
});

test("bootstrap creates the supplied provider root instead of a hard-coded ChatGPT URL", async () => {
  const provider = providerFixture();
  const calls = [];
  let visible = [{ id:9, windowId:2, url:"https://example.test/chat/other" }];
  const chromeApi = { windows:{ getAll:async () => [{ id:2, type:"normal", incognito:false, tabs:visible }] }, tabs:{
    query:async () => visible,
    create:async options => {
      calls.push(options);
      const tab = { id:41, windowId:2, url:provider.rootUrl };
      visible = [...visible, tab];
      return tab;
    },
  } };
  const tab = await createConversationBootstrapTab(chromeApi, async() => {}, provider);
  assert.equal(tab.url, provider.rootUrl);
  assert.deepEqual(calls, [{ url:provider.rootUrl, active:true, windowId:2 }]);
});

test("exact conversation discovery uses the supplied provider identity rules", () => {
  const provider = providerFixture();
  const requested = {
    provider:"TEST_WEB",
    conversationUrl:"https://example.test/chat/abc",
    conversationId:"abc",
  };
  const tab = { id:7, url:requested.conversationUrl };
  assert.deepEqual(conversationTabCandidates([tab, { id:8, url:"https://chatgpt.com/c/abc" }],
    provider, requested.conversationUrl, requested.conversationId), [tab]);
});

test("bootstrap recovery promotes a Claude root to its durable conversation without resending", async () => {
  let saved = {
    controllerUrl:"ws://127.0.0.1:8787/ws/extension",
    sharedSecret:"",
    extensionIdentity:"fixture",
    lastBoundSessionId:"session-claude",
    lastBoundRunId:"run-claude",
    webProvider:"CLAUDE_WEB",
    currentDeliveryId:"delivery-claude",
    completedDelivery:null,
    deliveryScopes:{},
    lastActiveWebTarget:null,
    lastObservedUserMessageId:null,
    lastObservedAssistantMessageId:null,
    bindingError:null,
    tabId:17,
    windowId:4,
    documentId:"document-root",
    frameId:0,
    conversationUrl:"https://claude.ai/new",
    conversationId:null,
    bindingStatus:"ROOT_READY",
  };
  const store = createExtensionStateStore({
    get:async () => structuredClone(saved),
    set:async (value) => { saved = { ...saved, ...structuredClone(value) }; },
  });
  const sent = [];
  const result = await recoverBootstrapAfterNavigation({
    store,
    reservedState:{ ...saved },
    tab:{ id:17 },
    turnIdentity:{ requestId:"delivery-claude", controllerMessageId:"message-claude", runId:"run-claude" },
    payload:{ timeoutMs:1000, stableMs:100 },
    sleep:async () => {},
    tabs:{
      get:async () => ({ id:17, windowId:4, url:"https://claude.ai/chat/claude-1" }),
      sendMessage:async (_tabId, message) => { sent.push(message); return { ok:true }; },
    },
    waitForContentScript:async () => ({
      ok:true,
      url:"https://claude.ai/chat/claude-1",
      conversationId:"claude-1",
      documentId:"document-chat",
      frameId:0,
    }),
  });

  assert.equal(result.frozenTurn.conversationId, "claude-1");
  assert.equal((await store.read()).webProvider, "CLAUDE_WEB");
  assert.equal((await store.read()).conversationUrl, "https://claude.ai/chat/claude-1");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "agent.observeSubmittedPrompt");
});
