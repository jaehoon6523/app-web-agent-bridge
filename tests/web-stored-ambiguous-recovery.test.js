import { defaultWebTargetProviderRegistry } from "../extension/runtime/provider-target.js";
import { loadBackground, loadPopup } from './helpers/extension-world.mjs';
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
  BindingRecoveryCode,
  bindingRecoveryMessage,
  classifyStoredAmbiguousRoot,
} from "../extension/runtime/binding-recovery.js";
import { canonicalChatGptUrl, conversationIdFromUrl } from "../extension/runtime/conversation.js";
import { projectPopupConnectionState } from "../extension/runtime/popup-state.js";
import { diagnosticError } from "../extension/runtime/document-binding.js";
import { isLegacyBridgeTestDelivery } from "../extension/runtime/storage.js";


function state(overrides = {}) {
  return {
    bindingStatus: "AMBIGUOUS",
    currentDeliveryId: null,
    tabId: 1490715643,
    windowId: 1490715642,
    conversationUrl: "https://chatgpt.com/",
    conversationId: null,
    ...overrides,
  };
}

function rootPage(overrides = {}) {
  return {
    ok: true,
    ready: true,
    busy: false,
    generating: false,
    url: "https://chatgpt.com/",
    conversationId: null,
    documentId: "document-current",
    frameId: 0,
    ...overrides,
  };
}

const root = { id: 1490715643, windowId: 1490715642, url: "https://chatgpt.com/" };

test("stored AMBIGUOUS with one exact idle root maps to ROOT_READY recovery", () => {
  const result = classifyStoredAmbiguousRoot({ state: state(), roots: [root], rootPage: rootPage(), busy: false });

  assert.deepEqual(result, {
    recovered: true,
    code: "STORED_AMBIGUOUS_ROOT_RECOVERED",
    message: "동일한 서비스 시작 탭 하나를 확인해 새 대화 준비 상태로 복구했습니다.",
    patch: {
      documentId: "document-current",
      frameId: 0,
      bindingStatus: "ROOT_READY",
      bindingError: null,
    },
  });
});

test("stored AMBIGUOUS with an unresolved delivery remains blocked with exact guidance", () => {
  const result = classifyStoredAmbiguousRoot({
    state: state({ currentDeliveryId: "delivery-unresolved" }),
    roots: [root],
    rootPage: rootPage(),
    busy: false,
  });

  assert.deepEqual(result, {
    recovered: false,
    code: "STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED",
    message: "미확정 전송이 남아 있어 자동 복구하지 않았습니다. 전송 상태를 확인하거나 폐기하세요.",
  });
});

test("stored AMBIGUOUS mapping contract is closed and returns user-facing text", () => {
  assert.deepEqual(Object.values(BindingRecoveryCode), [
    "STORED_AMBIGUOUS_ROOT_RECOVERED",
    "STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED",
    "STORED_AMBIGUOUS_REBIND_REQUIRED",
  ]);
  for (const code of Object.values(BindingRecoveryCode)) {
    assert.equal(typeof bindingRecoveryMessage(code), "string");
    assert.ok(bindingRecoveryMessage(code).length > 0);
  }
  assert.equal(bindingRecoveryMessage("UNKNOWN"), null);
});

async function backgroundConnectionState({ currentDeliveryId = null, bindingError = "AMBIGUOUS: previous failure" } = {}) {
  const stored = state({
    currentDeliveryId,
    bindingError,
    lastBoundSessionId: "session-1",
    lastBoundRunId: "run-1",
    documentId: "document-old",
    frameId: 0,
    extensionIdentity: "extension-1",
  });
  const context = vm.createContext({
    projectPopupConnectionState,
    canonicalChatGptUrl,
    conversationIdFromUrl,
    classifyStoredAmbiguousRoot,
    isLegacyBridgeTestDelivery,
    diagnosticError,
    ExtensionOperationError: class extends Error {
      constructor(code, message, details) { super(message); this.code = code; this.details = details; }
    },
    CHATGPT_URL_PATTERNS: ["https://chatgpt.com/*"],
    authenticated: true,
    socket: { readyState: 1 },
    WebSocket: { OPEN: 1, CONNECTING: 0 },
    turnGate: { active: false },
    lastError: null,
    store: {
      read: async () => ({ ...stored }),
      update: async patch => { Object.assign(stored, patch); return { ...stored }; },
      updateIf: async (expected, patch) => { assert.ok(Object.entries(expected).every(([key, value]) => stored[key] === value)); Object.assign(stored, patch); return { ...stored }; },
    },
    chrome: { tabs: {
      query: async () => [root],
      sendMessage: async () => rootPage(),
    } },
  });
  loadBackground(context);
  return { output: await context.connectionState(), stored };
}

test("background maps recoverable stored AMBIGUOUS to ROOT_READY with its recovery text", async () => {
  const { output, stored } = await backgroundConnectionState();

  assert.equal(stored.bindingStatus, "ROOT_READY");
  assert.equal(stored.bindingError, null);
  assert.equal(stored.documentId, "document-current");
  assert.deepEqual({ ...output.bindingRecovery }, {
    recovered: true,
    code: "STORED_AMBIGUOUS_ROOT_RECOVERED",
    message: "동일한 서비스 시작 탭 하나를 확인해 새 대화 준비 상태로 복구했습니다.",
  });
});

test("background maps unresolved delivery to a stable blocked code and text", async () => {
  const { output, stored } = await backgroundConnectionState({ currentDeliveryId: "delivery-unresolved", bindingError: null });

  assert.equal(stored.bindingStatus, "AMBIGUOUS");
  assert.match(stored.bindingError, /^STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED:/u);
  assert.deepEqual({ ...output.bindingRecovery }, {
    recovered: false,
    code: "STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED",
    message: "미확정 전송이 남아 있어 자동 복구하지 않았습니다. 전송 상태를 확인하거나 폐기하세요.",
  });
});

function renderPopupState(state) {
  const html = readFileSync(new URL("../extension/popup.html", import.meta.url), "utf8");
  const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(match => [match[1], {
    textContent:"", className:"", hidden:false, value:"", placeholder:"", options:[], checked:false,
    replaceChildren(...children){this.options=children;}
  }]));
  const context = vm.createContext({
    document: { querySelector: selector => elements[selector.slice(1)] },
    chrome: { runtime: { sendMessage() {} } },
  });
  loadPopup(context)(state);
  elements.exportedConnectionDetail = vm.runInContext("connectionDiagnosticText", context);
  return elements;
}

test("popup retains the original cause alongside actionable recovery guidance", () => {
  const message = bindingRecoveryMessage(BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED);
  const elements = renderPopupState({
    connected: true,
    transportConnected: true,
    busy: false,
    tabId: 1490715643,
    bindingStatus: "AMBIGUOUS",
    bindingError: "AMBIGUOUS: previous generic error",
    currentDeliveryId: "delivery-unresolved",
    extensionIdentity: "extension-1",
    bindingRecovery: { code: BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED, message, recovered: false },
  });

  assert.match(elements.detail.textContent, new RegExp(message, "u"));
  assert.doesNotMatch(elements.detail.textContent, /previous generic error/u);
  assert.match(elements.exportedConnectionDetail, /previous generic error/u);
});

test("popup renders the successful root recovery text", () => {
  const message = bindingRecoveryMessage(BindingRecoveryCode.ROOT_RECOVERED);
  const elements = renderPopupState({
    connected: true,
    transportConnected: true,
    busy: false,
    tabId: 1490715643,
    bindingStatus: "ROOT_READY",
    currentDeliveryId: null,
    extensionIdentity: "extension-1",
    startTab: { tabId: 1490715643, ready: true },
    bindingRecovery: { code: BindingRecoveryCode.ROOT_RECOVERED, message, recovered: true },
  });

  assert.match(elements.detail.textContent, new RegExp(message, "u"));
});


test("popup discovers a registered provider without changing the shared lookup", async () => {
  const url = "https://nova.invalid/new";
  const provider = "NOVA_WEB";
  defaultWebTargetProviderRegistry.register({provider,rootUrl:url,urlPatterns:["https://nova.invalid/*"],
    canonicalize:value=>value===url?url:null,conversationIdFromUrl:()=>null});
  const stored = state({webProvider:provider,conversationUrl:url});
  const output = await projectPopupConnectionState({
    store:{read:async()=>stored,updateIf:async(expected,patch)=>{
      assert.equal(expected.webProvider,provider);
      assert.equal(expected.conversationUrl,url);
      return {...stored,...patch};
    }},
    chromeApi:{tabs:{
      async query({url:patterns}){assert.deepEqual(patterns,["https://nova.invalid/*"]);return [{...root,url}]},
      async sendMessage(){return rootPage({url,provider})}
    }},turnGate:{active:false}
  });
  assert.equal(output.bindingStatus,"ROOT_READY");
  assert.equal(output.bindingRecovery.recovered,true);
});

test("stored root requires matching provider, tab, page and idle delivery scopes", () => {
  const url="https://claude.ai/new";
  const provider="CLAUDE_WEB";
  const classify=(saved={},page={},tab={})=>classifyStoredAmbiguousRoot({
    state:state({webProvider:provider,conversationUrl:url,...saved}),
    roots:[{...root,url,...tab}],rootPage:rootPage({url,provider,...page}),busy:false});
  assert.equal(classify().recovered,true);
  assert.equal(classify({webProvider:"CHATGPT_WEB"}).recovered,false);
  assert.equal(classify({webProvider:"UNKNOWN_WEB"}).recovered,false);
  assert.equal(classify({},{provider:"CHATGPT_WEB"}).recovered,false);
  assert.equal(classify({},{},{url:root.url}).recovered,false);
  assert.equal(classify({},{},{pendingUrl:root.url}).recovered,false);
  assert.equal(classify({currentDeliveryId:"active"}).code,BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED);
  assert.equal(classify({deliveryScopes:{other:{currentDeliveryId:"active",tabId:root.id}}}).code,
    BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED);
});

test("popup does not report success on concurrent provider switch", async () => {
  const saved = state({bindingError:"previous"});
  const output = await projectPopupConnectionState({
    store:{read:async()=>({...saved}),updateIf:async()=>{
      Object.assign(saved,{webProvider:"CLAUDE_WEB",conversationUrl:"https://claude.ai/new"});
      throw new Error("changed");
    }},
    chromeApi:{tabs:{query:async()=>[root],sendMessage:async()=>rootPage()}},turnGate:{active:false}
  });
  assert.equal(output.bindingRecovery.recovered,false);
  assert.equal(output.startTab,null);
  assert.equal(output.bindingStatus,"AMBIGUOUS");
});
