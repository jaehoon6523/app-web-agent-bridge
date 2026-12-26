import test from "node:test";
import assert from "node:assert/strict";
import { createConversationBootstrapTab } from "../extension/runtime/conversation-bootstrap.js";
import { createBrowserRuntime } from "../extension/runtime/browser-runtime.js";
import { CLAUDE_WEB_TARGET_PROVIDER } from "../extension/runtime/provider-target.js";

const root = { id:41, windowId:2, url:"https://chatgpt.com/" };
const other = { id:9, windowId:2, url:"https://chatgpt.com/c/other" };

function browser({ initial = [other], afterCreate = [], queryTabs, windowCount = 1 } = {}) {
  const calls = [];
  let visible = initial;
  const tabs = {
    query:async () => queryTabs ?? visible,
    create:async options => { calls.push(options); visible = [...visible, root, ...afterCreate]; return root; },
  };
  const windows = { getAll:async () => Array.from({ length:windowCount }, (_, i) =>
    ({ id:2 + i, type:"normal", incognito:false, tabs:visible.filter(tab => tab.windowId === 2 + i) })) };
  return { chrome:{ tabs, windows }, calls };
}

test("fresh reviews select only the unique connected dashboard window and leave user roots alone", async () => {
  const dashboard = {id:77, windowId:2, url:"http://127.0.0.1:8899/"};
  const user = {id:78, windowId:3, url:root.url};
  const start = chrome => createConversationBootstrapTab(chrome, async () => {}, undefined, null,
    null, new Set(), true, undefined, "ws://127.0.0.1:8899/ws/extension");
  const {chrome,calls} = browser({initial:[dashboard,user],windowCount:2});
  chrome.windows.update = async id => assert.equal(id,dashboard.windowId);
  assert.equal((await start(chrome)).id,root.id);
  assert.deepEqual(calls,[{url:root.url,active:true,windowId:2}]);
  for (const initial of [[dashboard,{...dashboard,id:79,windowId:3}], [{...dashboard, pendingUrl:user.url}],
    [{...dashboard,url:"http://127.0.0.1:8898/"}], [{...dashboard,incognito:true}]]) {
    const ambiguous = browser({initial,windowCount:2});
    await assert.rejects(start(ambiguous.chrome), {code:"ROOT_WINDOW_SELECTION_REQUIRED"});
    assert.equal(ambiguous.calls.length,0);
  }
});

test("fresh review selects one provider window without inspecting or adopting existing documents", async () => {
  const stale = {id:70,windowId:2,url:root.url}, unbound = {...stale,id:85};
  const {chrome,calls} = browser({initial:[stale,unbound,{...other,windowId:3}],windowCount:2});
  chrome.windows.update = async id => assert.equal(id,2);
  const created = await createConversationBootstrapTab(chrome, async id => {
    assert.equal(id,root.id);
    return {documentId:"fresh"};
  }, undefined,null,null,new Set(),true,undefined,"ws://127.0.0.1:8787/ws/extension");
  assert.equal(created.id,root.id);
  assert.equal(created.bootstrapReadiness.documentId,"fresh");
  assert.deepEqual(calls,[{url:root.url,active:true,windowId:2}]);
  for (const initial of [[stale,{...unbound,windowId:3}], [{...stale,incognito:true}],
    [{...stale,pendingUrl:other.url}], [{...stale,windowId:99}]]) {
    const f = browser({initial,windowCount:2});
    await assert.rejects(createConversationBootstrapTab(f.chrome,async()=>{},undefined,null,null,new Set(),true),
      {code:"ROOT_WINDOW_SELECTION_REQUIRED"});
    assert.equal(f.calls.length,0);
  }
});

test("fresh Claude review uses a unique existing conversation window only to open a new root tab", async () => {
  const conversation = {id:81,windowId:2,url:"https://claude.ai/chat/existing"};
  const claudeRoot = {id:82,windowId:2,url:"https://claude.ai/new"};
  const visible = [conversation];
  const calls = [];
  const chrome = {
    tabs:{query:async()=>visible,create:async options=>{calls.push(options);visible.push(claudeRoot);return claudeRoot;}},
    windows:{getAll:async()=>[{id:2,type:"normal",incognito:false,tabs:visible},{id:3,type:"normal",incognito:false,tabs:[]}]},
  };
  chrome.windows.update=async id=>assert.equal(id,2);
  const created=await createConversationBootstrapTab(chrome,async()=>{},CLAUDE_WEB_TARGET_PROVIDER,
    null,null,new Set(),true,undefined,null);
  assert.equal(created.id,82);
  assert.deepEqual(calls,[{url:"https://claude.ai/new",active:true,windowId:2}]);
  const otherConversation={...conversation,id:83,windowId:3};
  const ambiguous={
    tabs:{query:async()=>[conversation,otherConversation],create:async()=>{throw new Error("must not create");}},
    windows:{getAll:async()=>[
      {id:2,type:"normal",incognito:false,tabs:[conversation]},
      {id:3,type:"normal",incognito:false,tabs:[otherConversation]},
    ]},
  };
  const before=calls.length;
  await assert.rejects(createConversationBootstrapTab(ambiguous,async()=>{},CLAUDE_WEB_TARGET_PROVIDER,
    null,null,new Set(),true,undefined,null),{code:"ROOT_WINDOW_SELECTION_REQUIRED"});
  assert.equal(calls.length,before);
});

test("opens the approved start tab in the verified existing window", async () => {
  const { chrome, calls } = browser();
  const tab = await createConversationBootstrapTab(chrome, async (id) => {
    assert.equal(id, 41);
  });
  assert.deepEqual(calls, [{ url: "https://chatgpt.com/", active: true, windowId:2 }]);
  assert.equal(tab.id, 41);
});

test("allows a slow first ChatGPT load within the session preparation deadline", async () => {
  const { chrome } = browser();
  let readinessTimeout;
  await createConversationBootstrapTab(chrome, async (_id, timeoutMs) => {
    readinessTimeout = timeoutMs;
  });
  assert.equal(readinessTimeout, 110_000);
});

test("keeps readiness from the verified fresh root instead of requiring a second ping", async () => {
  const { chrome } = browser();
  const readiness = { ok:true, ready:true, documentId:"ready-document", frameId:0 };
  let pings = 0;
  const tab = await createConversationBootstrapTab(chrome, async () => { pings++; return readiness; });
  assert.equal(pings, 1);
  assert.equal(tab.bootstrapReadiness, readiness);
  assert.equal(Object.keys(tab).includes("bootstrapReadiness"), false);
});

test("startup navigation during readiness rechecks the new document on the same tab", async () => {
  const { chrome, calls } = browser();
  let onUpdated, pings = 0;
  chrome.tabs.onUpdated = { addListener(listener) { onUpdated = listener; } };
  chrome.tabs.get = async () => ({ ...root, status:"complete" });
  chrome.tabs.sendMessage = async (id, message) => {
    assert.equal(id, root.id);
    assert.equal(message.type, "agent.ping");
    if (++pings <= 2) {
      onUpdated(id, { status:"loading" });
      onUpdated(id, { url:root.url });
    }
    return { ok:true, ready:true, documentId:`document-${pings}`, frameId:0 };
  };
  const runtime = createBrowserRuntime(chrome);
  assert.equal((await createConversationBootstrapTab(chrome, runtime.waitForContentScript)).id, root.id);
  assert.equal(pings, 3);
  assert.equal(calls.length, 1);
});

test("a new start tab waits through loading and URL events before its first content ping", async () => {
  const { chrome, calls } = browser();
  let update, reads = 0, pings = 0;
  chrome.tabs.onUpdated = { addListener(listener) { update = listener; } };
  chrome.tabs.get = async () => {
    if (++reads === 1) {
      update(root.id, {status:"loading"});
      update(root.id, {url:root.url});
      return { ...root, url:"about:blank", pendingUrl:root.url, status:"loading" };
    }
    if (reads === 2) {
      update(root.id, {status:"loading"});
      return { ...root, status:"loading" };
    }
    return { ...root, status:"complete" };
  };
  chrome.tabs.sendMessage = async (id) => {
    assert.equal(id, root.id);
    assert.ok(reads >= 3);
    pings++;
    return {ok:true, ready:true, documentId:"first-committed", frameId:0};
  };
  const runtime = createBrowserRuntime(chrome);
  assert.equal((await createConversationBootstrapTab(chrome, runtime.waitForContentScript)).id, root.id);
  assert.equal(pings, 1);
  assert.equal(calls.length, 1);
});

test("startup recheck refuses a navigated or replaced tab and retries only once", async () => {
  const changed = () => Object.assign(new Error("document changed"), { code:"WEB_DOCUMENT_CHANGED" });
  for (const replacement of [{ ...root, id:42 }, { ...root, url:other.url }, root]) {
    const { chrome, calls } = browser();
    let waits = 0;
    chrome.tabs.query = async () => waits ? [other, replacement] : [other];
    chrome.windows.getAll = async () => [{ id:2, type:"normal", incognito:false, tabs:await chrome.tabs.query() }];
    await assert.rejects(createConversationBootstrapTab(chrome, async () => { waits++; throw changed(); }), {
      code:replacement === root ? "WEB_DOCUMENT_CHANGED" : "WEB_TAB_INVENTORY_CHANGED",
    });
    assert.equal(waits, replacement === root ? 2 : 1);
    assert.equal(calls.length, 1);
  }
});

test("reuses a single root and refuses to create when the tab inventory changes or scope is unclear", async () => {
  const existing = browser({ initial:[other, root] });
  assert.equal(await createConversationBootstrapTab(existing.chrome, async () => {}), root);
  assert.deepEqual(existing.calls, []);
  for (const [options, code] of [[{ windowCount:0 }, "BROWSER_SCOPE_UNCONFIRMED"],
    [{ windowCount:2 }, "ROOT_WINDOW_SELECTION_REQUIRED"], [{ queryTabs:[other, root] }, "WEB_TAB_INVENTORY_CHANGED"],
    [{ queryTabs:[] }, "WEB_TAB_INVENTORY_CHANGED"]]) {
    const { chrome, calls } = browser(options);
    await assert.rejects(createConversationBootstrapTab(chrome, async () => {}), { code });
    assert.deepEqual(calls, []);
  }
  const multiWindow = browser({ initial:[other, { ...root, windowId:3 }], windowCount:2 });
  assert.equal((await createConversationBootstrapTab(multiWindow.chrome, async () => {})).windowId, 3);
  assert.deepEqual(multiWindow.calls, []);
});

test("duplicate start tabs block creation or prevent returning the created tab for binding", async () => {
  const duplicate = { ...root, id:42 };
  const before = browser({ initial:[other, root, duplicate] });
  await assert.rejects(createConversationBootstrapTab(before.chrome, async () => {}), { code:"AMBIGUOUS" });
  assert.deepEqual(before.calls, []);
  const after = browser({ afterCreate:[duplicate] });
  await assert.rejects(createConversationBootstrapTab(after.chrome, async () => {}), { code:"AMBIGUOUS" });
  assert.equal(after.calls.length, 1);
});

test("a start tab with a retained delivery is left open while a separate root is created", async () => {
  const occupied = { ...root, id:42 };
  const { chrome, calls } = browser({ initial:[other, occupied] });
  const result = await createConversationBootstrapTab(chrome, async () => {}, undefined, null, null, new Set([occupied.id]));
  assert.equal(result.id, root.id);
  assert.equal(calls.length, 1);
  assert.ok((await chrome.tabs.query({})).some(tab => tab.id === occupied.id));
});

test("fresh review binds the created tab even with multiple existing start tabs", async () => {
  const existing = [{ ...root, id:42 }, { ...root, id:43 }];
  const { chrome, calls } = browser({ initial:[other, ...existing] });
  let focused = false;
  chrome.windows.update = async (id, options) => {
    assert.equal(id, root.windowId);
    assert.deepEqual(options, { focused:true });
    focused = true;
  };
  const result = await createConversationBootstrapTab(chrome, async id => {
    assert.equal(id, root.id);
    assert.equal(focused, true);
  }, undefined, null, null, new Set([42]), true);
  assert.equal(result.id, root.id);
  assert.equal(calls.length, 1);
  const openIds = (await chrome.tabs.query({})).map(tab => tab.id);
  assert.ok(existing.every(tab => openIds.includes(tab.id)));
});

test("a Bridge-created failed preparation tab is closed only after empty idle document rechecks", async () => {
  const { chrome } = browser();
  const removed = [];
  chrome.tabs.get = async id => ({ ...root, id, status:"complete" });
  chrome.tabs.sendMessage = async () => ({ ok:true, ready:true, documentId:"created-doc", frameId:0,
    url:root.url, conversationId:null, busy:false, generating:false, composerEmpty:true, attachmentsPresent:false });
  chrome.tabs.remove = async id => { removed.push(id); };
  await assert.rejects(createConversationBootstrapTab(chrome, async () => {}, undefined, null,
    async () => { throw Object.assign(new Error("ownership write failed"), { code:"PREPARATION_TAB_OWNERSHIP_WRITE_FAILED" }); }), error => {
      assert.equal(error.code, "PREPARATION_TAB_OWNERSHIP_WRITE_FAILED");
      assert.deepEqual(error.details.tabCleanup, { status:"CLOSED", tabId:41, reason:"UNSENT_EMPTY_BRIDGE_CREATED" });
      return true;
    });
  assert.deepEqual(removed, [41]);
});

test("a failed preparation tab with user draft or incomplete page state is preserved", async () => {
  for (const page of [
    { ok:true, ready:true, documentId:"created-doc", frameId:0, url:root.url, conversationId:null,
      busy:false, generating:false, composerEmpty:false, attachmentsPresent:false },
    { ok:true, ready:true, documentId:"created-doc", frameId:0, url:root.url, conversationId:null,
      busy:false, generating:false, composerEmpty:true },
  ]) {
    const { chrome } = browser();
    const removed = [];
    chrome.tabs.get = async id => ({ ...root, id, status:"complete" });
    chrome.tabs.sendMessage = async () => page;
    chrome.tabs.remove = async id => { removed.push(id); };
    await assert.rejects(createConversationBootstrapTab(chrome, async () => {}, undefined, null,
      async () => { throw Object.assign(new Error("ownership write failed"), { code:"PREPARATION_TAB_OWNERSHIP_WRITE_FAILED" }); }), error => {
        assert.equal(error.details.tabCleanup.status, "SKIPPED");
        return true;
      });
    assert.deepEqual(removed, []);
  }
});
