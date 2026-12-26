import { createBoundSessionActions } from "../extension/bound-session.js";
import { bindOwnedPlainRoot, rememberPreparationTab } from "../extension/runtime/preparation-tab-ownership.js";
import { loadBackground } from './helpers/extension-world.mjs';
import * as documentBinding from "../extension/runtime/document-binding.js";
import * as conversation from "../extension/runtime/conversation.js";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createStoredTarget } from "../extension/runtime/current-target.js";
import { conversationTabCandidates, createConversationBootstrapTab } from "../extension/runtime/conversation-bootstrap.js";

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
  loadBackground(context);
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
    composerEmpty:true, attachmentCount:0,
    ok: true, ready: true, busy: false, generating: false,
    url: "https://chatgpt.com/", conversationId: null,
    documentId: "document-root", frameId: 0,
  };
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
  loadBackground(context);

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
  loadBackground(context);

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
    composerEmpty:true, attachmentCount:0, conversationId:null, documentId:"new-document", frameId:0 };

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
  const owned = {};
  context.chrome.storage = {local:{
    async get(key) { return { [key]:structuredClone(owned[key]) }; },
    async set(value) { Object.assign(owned,structuredClone(value)); },
  }};
  const sessionId = "web_plain_11111111-1111-4111-8111-111111111111_JUDGE";
  await rememberPreparationTab(context.chrome,rootTab,sessionId);
  const actions = createBoundSessionActions({...context, bindOwnedPlainRoot});

  const prepared = await actions.prepareBoundSession({ sessionId, runId:"plain_11111111-1111-4111-8111-111111111111",
    conversationUrl:null, conversationId:null, createNewConversation:true });
  const bound = await store.read();
  assert.equal(prepared.tabId, rootTab.id);
  assert.equal(bound.currentDeliveryId, null);
  assert.equal(bound.lastBoundRunId, "plain_11111111-1111-4111-8111-111111111111");
  assert.equal(owned["bridge-preparation-tab:8"].documentId,"new-document");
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
  loadBackground(context);
  const request = { sessionId:"web_prep_1", runId:"prep_1", conversationUrl:null, conversationId:null };
  await assert.rejects(context.prepareBoundSession(request), { code:"ROOT_TAB_NOT_FOUND" });
  assert.equal(created, 0);
  await assert.rejects(context.prepareBoundSession({ ...request, createNewConversation:true }), {code:"ROOT_INPUT_NOT_EMPTY"});
  assert.equal((await store.read()).tabId,null);
  const draft = context.waitForContentScript;
  context.waitForContentScript = async () => ({...await draft(), composerEmpty:true, composerState:"EMPTY",
    composerVisibleTextPresent:false, composerDomTextPresent:false, attachmentCount:0});
  const session = await context.prepareBoundSession(request);
  assert.equal(created, 1);
  assert.equal(session.bindingStatus, "ROOT_READY");
  assert.equal(Object.hasOwn(session, "bootstrapReadiness"), false);
  const readinessEvent = events.find(({ event }) => event === "root:ready");
  assert.ok(readinessEvent);
  assert.deepEqual(JSON.parse(JSON.stringify(readinessEvent.details.readiness)), {
    documentId:"doc-19", pageStatus:"READY", composerPresent:true, composerEmpty:true,
    composerState:"EMPTY", composerVisibleTextPresent:false, composerDomTextPresent:false,
    attachmentsPresent:false, busy:false, generating:false,
    pageState:{readyState:"complete",visibilityState:"visible",hasFocus:true},
  });
  assert.doesNotMatch(JSON.stringify(readinessEvent.details), /PRIVATE draft/u);
  assert.equal((await store.read()).tabId, 19);
});

test("a query Run creates its owned root in the verified Bridge window and preserves user tabs", async () => {
  let stored = {};
  const store = createExtensionStateStore({ get:async () => structuredClone(stored), set:async value => { stored = structuredClone(value); } });
  const userTab = { id:56, windowId:4, url:"https://chatgpt.com/" };
  const bridgeTab = { id:57, windowId:4, url:"https://chatgpt.com/" };
  const page = { ok:true, ready:true, busy:false, generating:false, url:bridgeTab.url, conversationId:null,
    composerEmpty:true, attachmentCount:0, documentId:"query-root-document", frameId:0 };
  const tabs = [userTab], inspected = [], ownership = {};
  const chrome = { tabs:{ query:async () => [...tabs], get:async id => tabs.find(tab => tab.id === id),
    sendMessage:async id => { inspected.push(id); return id === bridgeTab.id ? page : null; } }, storage:{local:{
    get:async key => key === null ? structuredClone(ownership) : ({[key]:ownership[key]}),
    set:async value => { Object.assign(ownership,structuredClone(value)); },
  }} };
  const context = vm.createContext({
    ...documentBinding, ...conversation, conversationTabCandidates, createStoredTarget, console, store, chrome,
    bridgeLog:() => {}, CHATGPT_URL_PATTERNS:["https://chatgpt.com/*"],
    createConversationBootstrapTab:async (_chrome, _wait, _provider, windowId, onCreated, _occupied, createFresh) => {
      assert.equal(windowId,4);
      assert.equal(createFresh,true);
      assert.deepEqual(tabs.map(tab => tab.id),[userTab.id]);
      tabs.push(bridgeTab);
      await onCreated(bridgeTab);
      const created = {...bridgeTab};
      Object.defineProperty(created,"bootstrapReadiness",{value:page});
      return created;
    },
    waitForContentScript:async () => { throw new Error("the verified fresh tab already has readiness proof"); },
    inspectBoundDocument:async () => ({documentId:page.documentId,frameId:0}), focusTab:async () => {},
    getSessionInfo:async () => { throw new Error("not used for an exact fresh root"); },
    deliveryDetails:async () => { throw new Error("no prior delivery should be inspected"); },
    ExtensionOperationError:class extends Error { constructor(code,message,details) { super(message); this.code=code; this.details=details; } },
  });
  const actions=createBoundSessionActions({...context,bindOwnedPlainRoot});

  const runId="query_11111111-1111-4111-8111-111111111111";
  const sessionId=`web_${runId}_CRITIC`;
  const prepared=await actions.prepareBoundSession({ runId, sessionId, conversationUrl:null, conversationId:null,
    createNewConversation:true, windowId:4 });

  assert.equal(prepared.tabId,bridgeTab.id);
  assert.equal(prepared.windowId,4);
  assert.deepEqual(tabs.map(tab => tab.id),[userTab.id,bridgeTab.id]);
  assert.deepEqual(inspected,[]);
  assert.equal(ownership[`bridge-preparation-tab:${bridgeTab.id}`].sessionId,sessionId);
  assert.equal(ownership[`bridge-preparation-tab:${bridgeTab.id}`].documentId,page.documentId);
  assert.equal(ownership[`bridge-preparation-tab:${userTab.id}`],undefined);
});

for (const composerEmpty of [true,false]) {
  test(`query opens one managed tab despite stale and unbound roots (empty=${composerEmpty})`, async () => {
    const url = "https://chatgpt.com/";
    const tabs = [{id:70,windowId:4,url},{id:85,windowId:4,url},{id:32,windowId:2,url:"about:blank"}];
    const prior = {"bridge-preparation-tab:70":{windowId:4,sessionId:"old",documentId:"stale"}};
    const storage = structuredClone(prior);
    const local = {
      get:async () => structuredClone(storage),
      set:async values => Object.assign(storage,structuredClone(values)),
    };
    const store = createExtensionStateStore(local);
    const page = {ok:true,ready:true,frameId:0,documentId:"fresh-document",url,conversationId:null,
      composerEmpty,attachmentCount:0,busy:false,generating:false};
    const inspected = [];
    const chrome = {storage:{local}, windows:{
      getAll:async () => [2,4].map(id => ({id,type:"normal",incognito:false,tabs:tabs.filter(tab => tab.windowId === id)})),
      update:async id => assert.equal(id,4),
    },tabs:{
      query:async () => [...tabs],
      create:async options => {
        assert.deepEqual(options,{url,active:true,windowId:4});
        const tab = {id:86,...options};
        tabs.push(tab);
        return tab;
      },
      sendMessage:async (id,message) => {
        inspected.push(id);
        assert.equal(message.type,"agent.ping");
        return page;
      },
    }};
    const actions = createBoundSessionActions({
      chrome,store,bridgeLog:()=>{},conversationTabCandidates,createConversationBootstrapTab,createStoredTarget,bindOwnedPlainRoot,
      inspectBoundDocument:documentBinding.inspectBoundDocument,
      waitForContentScript:async id => {assert.equal(id,86);return page;},
      ExtensionOperationError:class extends Error {
        constructor(code,message,details) {super(message);this.code=code;this.details=details;}
      },
    });
    const runId = "query_11111111-1111-4111-8111-111111111111", sessionId = `web_${runId}_CRITIC`;
    const operation = actions.prepareBoundSession({runId,sessionId,conversationId:null,conversationUrl:null,createNewConversation:true});
    if (composerEmpty) {
      const prepared = await operation;
      assert.equal(prepared.tabId,86);
      assert.equal(prepared.windowId,4);
      assert.equal(prepared.documentId,page.documentId);
    } else {
      await assert.rejects(operation,error => error.code === "ROOT_INPUT_NOT_EMPTY"
        && error.details.tabId === 86 && error.details.windowId === 4 && error.details.documentId === page.documentId);
      assert.notEqual((await store.read()).bindingStatus,"ROOT_READY");
    }
    assert.deepEqual(inspected,[86]);
    assert.deepEqual(tabs.map(tab => tab.id),[70,85,32,86]);
    assert.deepEqual(storage["bridge-preparation-tab:70"],prior["bridge-preparation-tab:70"]);
    assert.equal(storage["bridge-preparation-tab:85"],undefined);
    assert.equal(storage["bridge-preparation-tab:86"].sessionId,sessionId);
    assert.equal(storage["bridge-preparation-tab:86"].documentId,page.documentId);
  });
}

test("explicit rebind can select one ChatGPT start tab when several roots are open", async () => {
  let stored = {};
  const store = createExtensionStateStore({
    get: async () => structuredClone(stored),
    set: async (value) => { stored = structuredClone(value); },
  });
  const selected = { id:22, windowId:4, url:"https://chatgpt.com/", title:"Selected new chat" };
  const page = { ok:true, ready:true, busy:false, generating:false, url:selected.url,
    conversationId:null, documentId:"document-22", frameId:0 };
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
  loadBackground(context);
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

test("failed plain ownership bind after store.bindSession leaves the newly committed ROOT_READY binding", async () => {
  let stored = {};
  const local = {get:async key=>key ? {} : structuredClone(stored),set:async value=>{stored=structuredClone(value);}};
  const store = createExtensionStateStore(local);
  const selected={id:23,windowId:4,url:"https://chatgpt.com/",title:"Selected new chat"};
  const page={ok:true,ready:true,busy:false,generating:false,url:selected.url,conversationId:null,
    documentId:"document-23",frameId:0};
  const context=vm.createContext({
    ...documentBinding,...conversation,createStoredTarget,console,store,bridgeLog:()=>{},
    CHATGPT_URL_PATTERNS:["https://chatgpt.com/*"],
    chrome:{storage:{local},tabs:{get:async()=>selected,sendMessage:async()=>page}},
    waitForContentScript:async()=>page,inspectBoundDocument:async()=>({documentId:page.documentId,frameId:0}),
    focusTab:async()=>{},getSessionInfo:async()=>({}),
    ExtensionOperationError:class extends Error {constructor(code,message,details){super(message);this.code=code;this.details=details;}},
  });
  loadBackground(context);
  const bindError=await context.rebindSession({
    sessionId:"web_plain_11111111-1111-4111-8111-111111111111_CRITIC",
    runId:"plain_11111111-1111-4111-8111-111111111111",
    conversationUrl:null,conversationId:null,tabId:selected.id,focus:true,
  }).catch(error=>error);
  assert.equal(bindError.code,"PREPARATION_TAB_OWNERSHIP_BIND_FAILED");
  assert.equal(bindError.details.reason,"OWNERSHIP_STORE_READ_FAILED");
  assert.equal(bindError.details.bindingRollback,"RESTORED");
  const state=await store.read();
  assert.equal(state.lastBoundSessionId,null);
  assert.notEqual(state.bindingStatus,"ROOT_READY");
  assert.equal(state.tabId,null);
});
