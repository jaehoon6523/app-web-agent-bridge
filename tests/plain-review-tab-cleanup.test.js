import assert from "node:assert/strict";
import test from "node:test";
import {
  applyClosedPlainTabReceipts,
  filterClosedPlainTabCandidates,
  isCurrentPlainTabListRead,
  isCurrentPlainTabPreflight,
} from "../public/plain-review-tab-state.js";

const tabA = { tabId:470049797, documentId:"doc-a", url:"https://chatgpt.com/" };
const tabB = { tabId:470049798, documentId:"doc-b", url:"https://chatgpt.com/" };
const closedA = { receipt:"TAB_CLEANUP", status:"CLOSED", tabId:tabA.tabId };

test("closed receipt removes only its candidate and invalidates its selection and preflight", () => {
  const result = applyClosedPlainTabReceipts({
    tabs:new Map([[String(tabA.tabId), tabA], [String(tabB.tabId), tabB]]),
    selectedTabId:String(tabA.tabId),
    preflight:{ role:"CRITIC", tabId:tabA.tabId, documentId:tabA.documentId },
    revision:4,
  }, [closedA]);

  assert.equal(result.tabs.has(String(tabA.tabId)), false);
  assert.equal(result.tabs.get(String(tabB.tabId)), tabB);
  assert.equal(result.selectedTabId, "");
  assert.equal(result.preflight, null);
  assert.equal(result.revision, 4);
  assert.equal(result.closedTabIds.get(String(tabA.tabId)), tabA.documentId);
});

test("closing A rejects its late response while an in-flight B response stays valid", () => {
  const result = applyClosedPlainTabReceipts({
    tabs:new Map([[String(tabA.tabId), tabA], [String(tabB.tabId), tabB]]),
    selectedTabId:String(tabB.tabId),
    preflight:{ role:"CRITIC", tabId:tabB.tabId, documentId:tabB.documentId },
    revision:10,
  }, [closedA]);

  assert.equal(isCurrentPlainTabPreflight({
    tab:tabA, selectedTabId:String(tabA.tabId), currentTab:result.tabs.get(String(tabA.tabId)),
    requestRevision:10, currentRevision:result.revision,
  }), false);
  assert.equal(isCurrentPlainTabPreflight({
    tab:tabB, selectedTabId:String(tabB.tabId), currentTab:result.tabs.get(String(tabB.tabId)),
    requestRevision:10, currentRevision:result.revision,
  }), true);
  assert.deepEqual(result.preflight, { role:"CRITIC", tabId:tabB.tabId, documentId:tabB.documentId });
  assert.equal(result.selectedTabId, String(tabB.tabId));
  assert.equal(result.revision, 10);
});

test("late tab list cannot revive A when its CLOSED receipt arrives while only B is known", () => {
  const requestRead = 20;
  const requestRevision = 10;
  const result = applyClosedPlainTabReceipts({
    tabs:new Map([[String(tabB.tabId), tabB]]),
    selectedTabId:String(tabB.tabId),
    preflight:{ role:"CRITIC", tabId:tabB.tabId, documentId:tabB.documentId, result:"PASSED" },
    revision:requestRevision,
    listRead:requestRead,
  }, [closedA]);

  assert.equal(result.closedTabIds.get(String(tabA.tabId)), null);
  assert.equal(result.listRead, requestRead + 1);
  assert.equal(isCurrentPlainTabListRead({
    requestRead, currentRead:result.listRead, requestRevision, currentRevision:result.revision,
  }), false);
  const lateListing = new Map([[String(tabA.tabId), tabA], [String(tabB.tabId), tabB]]);
  const afterLateResponse = isCurrentPlainTabListRead({
    requestRead, currentRead:result.listRead, requestRevision, currentRevision:result.revision,
  }) ? filterClosedPlainTabCandidates(lateListing, result.closedTabIds).tabs : result.tabs;
  assert.equal(afterLateResponse.has(String(tabA.tabId)), false);
  assert.equal(afterLateResponse.has(String(tabB.tabId)), true);
  assert.equal(result.tabs.get(String(tabB.tabId)), tabB);
  assert.deepEqual(result.preflight, {
    role:"CRITIC", tabId:tabB.tabId, documentId:tabB.documentId, result:"PASSED",
  });
  assert.equal(isCurrentPlainTabPreflight({
    tab:tabB, selectedTabId:result.selectedTabId, currentTab:result.tabs.get(String(tabB.tabId)),
    requestRevision, currentRevision:result.revision,
  }), true);
});

test("stale same-document diagnostics stay excluded but a new document can reuse the tab ID", () => {
  const closed = new Map([[String(tabA.tabId), tabA.documentId]]);
  const stale = filterClosedPlainTabCandidates(new Map([[String(tabA.tabId), tabA]]), closed);
  assert.equal(stale.tabs.size, 0);
  const reused = filterClosedPlainTabCandidates(new Map([[String(tabA.tabId), { ...tabA, documentId:"doc-new" }]]), stale.closedTabIds);
  assert.equal(reused.tabs.get(String(tabA.tabId)).documentId, "doc-new");
  assert.equal(reused.closedTabIds.has(String(tabA.tabId)), false);
});
