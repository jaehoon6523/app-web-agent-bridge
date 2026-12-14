export function plainStartTabFailedFields(tab, expected) {
  if (!tab) return ["tabId"];
  return [
    ["documentId", tab.documentId === expected.documentId],
    ["pageStatus", tab.pageStatus === "READY"],
    ["composerPresent", tab.composerPresent === true],
    ["composerEmpty", tab.composerEmpty === true],
    ["attachmentsPresent", tab.attachmentsPresent === false],
    ["busy", tab.busy === false],
    ["generating", tab.generating === false],
    ["frameId", tab.frameId === 0],
    ["transport.status", tab.transport?.status === "RESPONDED"],
    ["conversationUrl", !expected.conversationUrl || (tab.url ?? tab.pageUrl) === expected.conversationUrl],
  ].filter(([, passed]) => !passed).map(([field]) => field);
}

export function plainStartTabResponseFailedFields(result, expected) {
  const tab = result?.tab;
  return [
    ["verified", result?.verified === true],
    ["tabId", tab?.tabId === expected.tabId],
    ["documentId", tab?.documentId === expected.documentId],
    ["composerEmpty", tab?.composerEmpty === true],
    ["attachmentsPresent", tab?.attachmentsPresent === false],
    ["busy", tab?.busy === false],
    ["generating", tab?.generating === false],
  ].filter(([, passed]) => !passed).map(([field]) => field);
}

function urlType(value) {
  try {
    const url = new URL(value);
    if (url.origin !== "https://chatgpt.com") return "OTHER";
    return url.pathname === "/" ? "START" : url.pathname.startsWith("/c/") ? "CONVERSATION" : "OTHER";
  } catch { return "UNKNOWN"; }
}

export function plainStartTabFailureDiagnostics(snapshot, expected, failureStage = null) {
  const tab = snapshot?.tabs?.find(item => item.tabId === expected?.tabId) ?? null;
  const failedChecks = snapshot ? plainStartTabFailedFields(tab, expected) : [];
  const firstFailureStage = !snapshot ? (failureStage ?? "EXTENSION_RESPONSE") : !tab ? "TAB_LOOKUP"
    : tab.transport?.status !== "RESPONDED" ? "CONTENT_SCRIPT_RESPONSE"
      : failedChecks.length ? `SERVER_VALIDATE_${String(failedChecks[0]).replace(/[^a-z0-9]/giu, "_").toUpperCase()}` : null;
  return {
    requestId:snapshot?.requestId ?? null,
    requestedTabId:expected?.tabId ?? null,
    requestedDocumentId:expected?.documentId ?? null,
    requestedUrlType:urlType(expected?.conversationUrl),
    responseTabId:tab?.tabId ?? null,
    responseDocumentId:tab?.documentId ?? null,
    responseUrlType:urlType(tab?.observedTabUrl ?? tab?.pageUrl ?? tab?.url),
    navigationInProgress:typeof tab?.navigationInProgress === "boolean" ? tab.navigationInProgress : null,
    transportStatus:tab?.transport?.status ?? null,
    failedChecks,
    firstFailureStage,
  };
}
