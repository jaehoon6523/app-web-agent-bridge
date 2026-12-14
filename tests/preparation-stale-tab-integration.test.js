import * as documentBinding from "../extension/runtime/document-binding.js";
import * as conversation from "../extension/runtime/conversation.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createStoredTarget } from "../extension/runtime/current-target.js";
import { conversationTabCandidates } from "../extension/runtime/conversation-bootstrap.js";

test("exact binding reuses one candidate and blocks missing, duplicate, and late duplicate tabs", async () => {
  let stored = {};
  const store = createExtensionStateStore({
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  });
  const requested = { sessionId: "web_run_judge", runId: "run_1",
    conversationUrl: "https://chatgpt.com/c/judge", conversationId: "judge" };
  const tab = { id: 31, windowId: 1, url: requested.conversationUrl };
  let reopenCount = 0, candidates = [];
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store,
    bridgeLog: () => {},
    CHATGPT_URL_PATTERNS: ["https://chatgpt.com/*"],
    chrome: { tabs: { query: async () => candidates, sendMessage: async () => ({ ready: true }) } },
    reopenExactConversationTab: async (_chrome, _wait, binding) => {
      reopenCount++;
      assert.equal(binding.conversationId, "judge");
      return tab;
    },
    waitForContentScript: async () => ({ documentId: "document-31", frameId: 0 }),
    persistBoundTab: async () => {},
    inspectBoundDocument: async () => ({ documentId: "document-31", frameId: 0 }),
    focusTab: async () => {},
    getSessionInfo: async () => ({ ...requested, tabId: 31, bindingStatus: "BOUND" }),
    ExtensionOperationError: class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
  });
  vm.runInContext(source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function requireExactBoundTab(")), context);
  await assert.rejects(context.prepareBoundSession(requested), { code:"BROWSER_SCOPE_UNCONFIRMED" });
  candidates = [tab];
  const session = await context.prepareBoundSession(requested);
  assert.equal(session.tabId, 31);
  const duplicate = { id:32, windowId:2, pendingUrl:requested.conversationUrl + "?source=manual" };
  candidates.push(duplicate);
  await assert.rejects(context.prepareBoundSession(requested), { code:"AMBIGUOUS" });
  candidates = [tab];
  context.waitForContentScript = async () => { candidates.push(duplicate); return { documentId:"document-31" }; };
  await assert.rejects(context.prepareBoundSession(requested), { code:"AMBIGUOUS" });
  assert.equal(reopenCount, 0);
});

test("root preparation preserves an unresolved delivery and only blocks its own tab", async () => {
  let stored = {
    currentDeliveryId: "turn_1788583228992",
    lastBoundRunId: "manual_run_1788583228656",
    lastBoundSessionId: "manual_session_1788583228656",
    tabId: 7, windowId: 1, documentId: "document-old", frameId: 0,
    conversationUrl: "https://chatgpt.com/c/old", conversationId: "old",
    bindingStatus: "BOUND",
  };
  const storage = {
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  };
  const store = createExtensionStateStore(storage);
  const rootTab = { id: 8, windowId: 1, url: "https://chatgpt.com/", title: "New chat" };
  const rootPage = {
    ok: true, ready: true, busy: false, generating: false,
    url: "https://chatgpt.com/", conversationId: null,
    documentId: "document-root", frameId: 0,
  };
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store,
    bridgeLog: () => {},
    CHATGPT_URL_PATTERNS: ["https://chatgpt.com/*"],
    chrome: { tabs: {
      query: async () => [rootTab],
      sendMessage: async (tabId) => tabId === rootTab.id ? rootPage : null,
    } },
    waitForContentScript: async () => rootPage,
    focusTab: async () => {},
    getSessionInfo: async () => { throw new Error("not used for root bootstrap"); },
    deliveryDetails: async () => { throw new Error("another session must not be inspected or recovered"); },
    ExtensionOperationError: class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
  });
  vm.runInContext(
    source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function rebindSession(")),
    context,
  );

  const request = {
    sessionId: "web_prep_new", runId: "prep_new",
    conversationUrl: null, conversationId: null, focus: true,
  };
  const original = await store.read();
  await store.update({ tabId:rootTab.id, conversationId:null, conversationUrl:rootTab.url });
  const overlapping = await store.read();
  await assert.rejects(context.prepareBoundSession(request), { code:"WEB_SESSION_BUSY" });
  assert.deepEqual(await store.read(), overlapping);

  await store.update({ tabId:original.tabId, conversationId:null, conversationUrl:rootTab.url });
  const prepared = await context.prepareBoundSession(request);
  assert.equal(prepared.tabId, rootTab.id);
  const active = await store.reserveDelivery("delivery-new");
  assert.equal(active.currentDeliveryId, "delivery-new");
  assert.equal(active.lastBoundSessionId, request.sessionId);
  assert.equal(active.deliveryScopes[original.lastBoundSessionId].currentDeliveryId, original.currentDeliveryId);
  await store.clearDelivery("delivery-new", request.sessionId);
  await store.selectDeliveryScope({ sessionId:original.lastBoundSessionId, deliveryId:original.currentDeliveryId });
  assert.equal((await store.read()).currentDeliveryId, original.currentDeliveryId);
});

test("a failed new root binding leaves the existing session and delivery untouched", async () => {
  let stored = {
    currentDeliveryId: "delivery-old",
    lastBoundRunId: "run-old",
    lastBoundSessionId: "session-old",
    tabId: 7, windowId: 1, documentId: "document-old", frameId: 0,
    conversationUrl: "https://chatgpt.com/c/old", conversationId: "old",
    bindingStatus: "BOUND",
  };
  const storage = {
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  };
  const store = createExtensionStateStore(storage);
  const before = await store.read();
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store,
    bridgeLog: () => {},
    CHATGPT_URL_PATTERNS: ["https://chatgpt.com/*"],
    chrome: { tabs: { query: async () => [], sendMessage: async () => null } },
    createConversationBootstrapTab: async () => null,
    waitForContentScript: async () => { throw new Error("must not wait without a root tab"); },
    focusTab: async () => {},
    getSessionInfo: async () => { throw new Error("not used"); },
    deliveryDetails: async () => { throw new Error("another session must not be inspected"); },
    ExtensionOperationError: class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
  });
  vm.runInContext(
    source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function rebindSession(")),
    context,
  );

  await assert.rejects(context.prepareBoundSession({
    sessionId: "session-new", runId: "run-new", conversationUrl: null, conversationId: null, focus: true,
  }), { code:"ROOT_TAB_NOT_FOUND" });

  assert.deepEqual(await store.read(), before);
});

test("fresh plain review parks an idle legacy owner whose tab document changed without rewriting it", async () => {
  const conversationUrl = "https://chatgpt.com/c/legacy-conversation";
  const state = {
    currentDeliveryId:"plain_turn_legacy", lastBoundRunId:"plain_legacy",
    lastBoundSessionId:"web_plain_legacy_JUDGE", tabId:7, windowId:1,
    documentId:"stale-document", frameId:0, conversationUrl:"https://chatgpt.com/",
    conversationId:null, bindingStatus:"ROOT_READY",
  };
  let stored = structuredClone(state), tabs = [
    { id:7, windowId:1, url:conversationUrl },
  ];
  const store = createExtensionStateStore({
    get:async () => structuredClone(stored), set:async value => { stored = structuredClone(value); },
  });
  const oldPage = { ok:true, ready:true, busy:false, generating:false, url:conversationUrl,
    conversationId:"legacy-conversation", documentId:"current-document", frameId:0 };
  const rootTab = { id:8, windowId:1, url:"https://chatgpt.com/", title:"New chat" };
  const rootPage = { ok:true, ready:true, busy:false, generating:false, url:rootTab.url,
    conversationId:null, documentId:"new-document", frameId:0 };
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store,
    bridgeLog: () => {},
    CHATGPT_URL_PATTERNS:["https://chatgpt.com/*"],
    chrome:{ tabs:{
      query:async () => tabs,
      sendMessage:async tabId => tabId === 7 ? oldPage : tabId === 8 ? rootPage : null,
    } },
    readDeliveryPage:async () => null,
    createConversationBootstrapTab:async () => { tabs = [...tabs, rootTab]; return rootTab; },
    waitForContentScript:async (tabId, timeoutMs, requireComposer) => {
      if (tabId === 7) {
        assert.equal(timeoutMs, 5_000);
        assert.equal(requireComposer, false);
        return oldPage;
      }
      return rootPage;
    },
    inspectBoundDocument:async () => ({ documentId:"new-document", frameId:0 }),
    focusTab:async () => {},
    ExtensionOperationError:class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
  });
  vm.runInContext(source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function rebindSession(")), context);

  const prepared = await context.prepareBoundSession({ sessionId:"web_plain_next_JUDGE", runId:"plain_next",
    conversationUrl:null, conversationId:null, createNewConversation:true });
  const bound = await store.read();
  assert.equal(prepared.tabId, rootTab.id);
  assert.equal(bound.currentDeliveryId, null);
  assert.equal(bound.lastBoundRunId, "plain_next");
  assert.deepEqual(bound.deliveryScopes.web_plain_legacy_JUDGE, {
    lastBoundRunId:"plain_legacy", webProvider:"CHATGPT_WEB", conversationUrl:"https://chatgpt.com/",
    conversationId:null, tabId:7, windowId:1, documentId:"stale-document", frameId:0,
    currentDeliveryId:"plain_turn_legacy", completedDelivery:null,
    lastObservedUserMessageId:null, lastObservedAssistantMessageId:null,
  });
});

test("preparation requires an explicit creation request when no root is visible", async () => {
  let stored = {};
  const store = createExtensionStateStore({
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  });
  const root = { id: 19, windowId: 1, url: "https://chatgpt.com/" };
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  let created = 0, tabs = [];
  const events = [];
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store,
    bridgeLog: (event, details) => events.push({ event, details }),
    CHATGPT_URL_PATTERNS: ["https://chatgpt.com/*"],
    chrome: { tabs: { query: async () => tabs, sendMessage: async () => ({ ok: true, ready: true,
      busy: false, generating: false, url: root.url, conversationId: null, documentId: "doc-19", frameId: 0 }) } },
    createConversationBootstrapTab: async () => { created++; tabs = [root]; return root; },
    inspectBoundDocument: async () => ({ documentId:"doc-19", frameId:0 }),
    waitForContentScript: async () => ({ ok: true, ready: true, busy: false, generating: false,
      url: root.url, conversationId: null, documentId: "doc-19", frameId: 0, pageStatus:"READY",
      composerPresent:true, composerEmpty:false, composerState:"VISIBLE_TEXT", composerVisibleTextPresent:true,
      composerDomTextPresent:true, attachmentsPresent:false,
      pageState:{readyState:"complete",visibilityState:"visible",hasFocus:true}, composerText:"PRIVATE draft" }), focusTab: async () => {},
    getSessionInfo: async () => { throw new Error("not used"); },
    ExtensionOperationError: class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
  });
  vm.runInContext(source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function rebindSession(")), context);
  const request = { sessionId:"web_prep_1", runId:"prep_1", conversationUrl:null, conversationId:null };
  await assert.rejects(context.prepareBoundSession(request), { code:"ROOT_TAB_NOT_FOUND" });
  assert.equal(created, 0);
  const session = await context.prepareBoundSession({ ...request, createNewConversation:true });
  assert.equal(created, 1);
  assert.equal(session.bindingStatus, "ROOT_READY");
  assert.equal(Object.hasOwn(session, "bootstrapReadiness"), false);
  const readinessEvent = events.find(({ event }) => event === "root:ready");
  assert.ok(readinessEvent);
  assert.deepEqual(JSON.parse(JSON.stringify(readinessEvent.details.readiness)), {
    documentId:"doc-19", pageStatus:"READY", composerPresent:true, composerEmpty:false,
    composerState:"VISIBLE_TEXT", composerVisibleTextPresent:true, composerDomTextPresent:true,
    attachmentsPresent:false, busy:false, generating:false,
    pageState:{readyState:"complete",visibilityState:"visible",hasFocus:true},
  });
  assert.doesNotMatch(JSON.stringify(readinessEvent.details), /PRIVATE draft/u);
  assert.equal((await store.read()).tabId, 19);
});

test("explicit rebind can select one ChatGPT start tab when several roots are open", async () => {
  let stored = {};
  const store = createExtensionStateStore({
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  });
  const selected = { id:22, windowId:4, url:"https://chatgpt.com/", title:"Selected new chat" };
  const page = { ok:true, ready:true, busy:false, generating:false, url:selected.url,
    conversationId:null, documentId:"document-22", frameId:0 };
  const source = fs.readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const context = vm.createContext({
    ...documentBinding, ...conversation, createStoredTarget, console, store,
    bridgeLog: () => {},
    CHATGPT_URL_PATTERNS:["https://chatgpt.com/*"],
    chrome:{ tabs:{
      get:async (id) => { assert.equal(id, 22); return selected; },
      sendMessage:async () => page,
    } },
    waitForContentScript:async () => page,
    inspectBoundDocument:async () => ({ documentId:"document-22", frameId:0 }),
    focusTab:async () => {},
    getSessionInfo:async () => { throw new Error("root rebind returns directly"); },
    ExtensionOperationError:class extends Error {
      constructor(code, message, details) { super(message); this.code=code; this.details=details; }
    },
  });
  vm.runInContext(
    source.slice(source.indexOf("function requireBindingInput("), source.indexOf("async function requireExactBoundTab(")),
    context,
  );
  const rebound = await context.rebindSession({
    sessionId:"web_prep_root", runId:"prep_root",
    conversationUrl:null, conversationId:null, tabId:22, focus:true,
  });
  assert.equal(rebound.bindingStatus, "ROOT_READY");
  assert.equal(rebound.tabId, 22);
  const state = await store.read();
  assert.equal(state.bindingStatus, "ROOT_READY");
  assert.equal(state.tabId, 22);
  assert.equal(state.conversationUrl, "https://chatgpt.com/");
  assert.equal(state.conversationId, null);
});
