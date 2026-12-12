export function applyClosedPlainTabReceipts(state, turns) {
  const tabs = new Map(state.tabs);
  const closedTabIds = new Map(state.closedTabIds ?? []);
  let selectedTabId = state.selectedTabId ?? "";
  let preflight = state.preflight ?? null;
  let revision = state.revision ?? 0;
  let listRead = state.listRead ?? 0;
  let changed = false;

  for (const turn of turns ?? []) {
    if (turn?.receipt !== "TAB_CLEANUP" || turn.status !== "CLOSED"
      || !Number.isSafeInteger(turn.tabId)) continue;
    const id = String(turn.tabId);
    const candidate = tabs.get(id);
    const alreadyClosed = closedTabIds.has(id);
    if (alreadyClosed && !candidate && selectedTabId !== id && preflight?.tabId !== turn.tabId) continue;
    closedTabIds.set(id, candidate?.documentId
      ?? (preflight?.tabId === turn.tabId ? preflight.documentId : null));
    tabs.delete(id);
    if (selectedTabId === id) selectedTabId = "";
    if (preflight?.tabId === turn.tabId) preflight = null;
    listRead += 1;
    changed = true;
  }
  return { tabs, closedTabIds, selectedTabId, preflight, revision, listRead, changed };
}

export function isCurrentPlainTabListRead({ requestRead, currentRead, requestRevision, currentRevision }) {
  return requestRead === currentRead && requestRevision === currentRevision;
}

export function filterClosedPlainTabCandidates(tabs, closedTabIds) {
  const next = new Map();
  const pending = new Map(closedTabIds ?? []);
  for (const [id, tab] of tabs) {
    if (!pending.has(id)) {
      next.set(id, tab);
      continue;
    }
    const closedDocumentId = pending.get(id);
    if (closedDocumentId === null) {
      // The receipt has no document identity. Drop one fresh listing before allowing tab-ID reuse.
      pending.delete(id);
      continue;
    }
    if (closedDocumentId === tab.documentId) continue;
    // A later diagnostic can expose a new document after Chrome reuses a tab ID.
    pending.delete(id);
    next.set(id, tab);
  }
  return { tabs:next, closedTabIds:pending };
}

export function isCurrentPlainTabPreflight({ tab, selectedTabId, currentTab, requestRevision, currentRevision }) {
  return requestRevision === currentRevision
    && String(selectedTabId) === String(tab?.tabId)
    && currentTab?.tabId === tab?.tabId
    && currentTab?.documentId === tab?.documentId;
}
