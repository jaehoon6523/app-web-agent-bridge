import { canonicalWebConversationUrl, isWebProviderRootUrl } from "../runtime/web/provider-registry.js";
import { randomUUID } from "node:crypto";
import { diagnosticId } from "../diagnostics/diagnostic-schema.js";
import { projectDiagnostics } from "./preparation-diagnostics.js";

const conversation = value => canonicalWebConversationUrl(value) === value ? value : null;
function receipt(value) {return value ? {deliveryId:diagnosticId(value.deliveryId),sessionId:diagnosticId(value.sessionId),
  runId:diagnosticId(value.runId),conversationUrl:conversation(value.conversationUrl)} : null;}
function deliveryObservation(value) {
  if (!value || typeof value !== "object") return null;
  return {currentDeliveryId:diagnosticId(value.currentDeliveryId),sessionId:diagnosticId(value.sessionId),runId:diagnosticId(value.runId),
    conversationUrl:conversation(value.conversationUrl),documentId:diagnosticId(value.documentId),frameId:value.frameId === 0 ? 0 : null,
    lastAcknowledgedDelivery:receipt(value.lastAcknowledgedDelivery),lastDeliveryDiscard:receipt(value.lastDeliveryDiscard),
    scopedDeliveries:(Array.isArray(value.scopedDeliveries) ? value.scopedDeliveries : []).slice(0,8).map(slot =>
      ({deliveryId:diagnosticId(slot?.deliveryId),sessionId:diagnosticId(slot?.sessionId),
        currentDeliveryId:diagnosticId(slot?.currentDeliveryId),runId:diagnosticId(slot?.runId),
        tabId:Number.isSafeInteger(slot?.tabId) && slot.tabId >= 0 ? slot.tabId : null,
        documentId:diagnosticId(slot?.documentId),frameId:slot?.frameId === 0 ? 0 : null})),
    scopedDeliveriesTruncated:value.scopedDeliveriesTruncated === true
      || (Array.isArray(value.scopedDeliveries) && value.scopedDeliveries.length > 8),
    tabId:Number.isSafeInteger(value.tabId) && value.tabId >= 0 ? value.tabId : null,
    bindingStatus:["BOUND", "AMBIGUOUS", "NEEDS_REBIND", "UNBOUND"].includes(value.bindingStatus) ? value.bindingStatus : null,
    responseObserved:typeof value.responseObserved === "boolean" ? value.responseObserved : null,
    acknowledgedDeliveryId:diagnosticId(value.acknowledgedDeliveryId)};
}
const pending = new WeakMap();
const cancellations = new WeakMap();
export function cancelSelectorDiagnostics(transport) { cancellations.get(transport)?.(); }

function composerObservation(value, target) {
  if (value?.tabId !== target.tabId || !/^[a-f0-9-]{36}$/iu.test(value.documentId ?? "")
    || (target.documentId !== null && value.documentId !== target.documentId)
    || !["FORM_VALUE", "EMPTY", "VISIBLE_TEXT", "DOM_ONLY_TEXT"].includes(value.composerState)) return null;
  const metrics = {};
  const count = n => Number.isSafeInteger(n) && n >= 0;
  for (const name of ["bridgeInnerText", "bridgeTextContent", "editable", "nonEditable", "hidden"]) {
    const item = value.metrics?.[name];
    if (!count(item?.utf16Units) || !count(item.utf8Bytes) || !/^[a-f0-9]{64}$/u.test(item.sha256 ?? "")
      || typeof item.hasNonWhitespace !== "boolean") return null;
    metrics[name] = { utf16Units:item.utf16Units, utf8Bytes:item.utf8Bytes, sha256:item.sha256,
      hasNonWhitespace:item.hasNonWhitespace };
  }
  const shape = {};
  for (const name of ["emptyBlocks", "breaks", "placeholderAttributes", "pseudoElementsWithContent"]) {
    if (!count(value.shape?.[name])) return null;
    shape[name] = value.shape[name];
  }
  const selectors = ['[data-testid="chat-input"][contenteditable="true"]', '[data-testid="chat-input-ssr"][contenteditable="true"]',
    '.ProseMirror[contenteditable="true"]', 'div[contenteditable="true"][role="textbox"]',
    "#prompt-textarea", "#prompt-textarea[contenteditable='true'][role='textbox']",
    "[data-testid='composer'] [contenteditable='true']", "[contenteditable='true'][data-lexical-editor='true']",
    "form textarea", "[contenteditable='true'][role='textbox']"];
  if (!selectors.includes(value.selector)) return null;
  const attachmentDom = {};
  for (const name of ["removeControls", "inputFiles", "diffLabels", "diffText", "instructionsLabels", "instructionsText"]) {
    if (count(value.attachmentDom?.[name])) attachmentDom[name] = value.attachmentDom[name];
  }
  const readCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 10_000 ? n : null;
  const responseDiagnostics = value.responseDiagnostics && typeof value.responseDiagnostics === "object" ? {
    assistantSelectorNodeCount:readCount(value.responseDiagnostics.assistantSelectorNodeCount),
    assistantSemanticNodeCount:readCount(value.responseDiagnostics.assistantSemanticNodeCount),
    messageAuthorRoleNodeCount:readCount(value.responseDiagnostics.messageAuthorRoleNodeCount),
    assistantLikeTestIdNodeCount:readCount(value.responseDiagnostics.assistantLikeTestIdNodeCount),
    chatMessageTestIdNodeCount:readCount(value.responseDiagnostics.chatMessageTestIdNodeCount),
    messageTestIdNodeCount:readCount(value.responseDiagnostics.messageTestIdNodeCount),
    messageIdentityNodeCount:readCount(value.responseDiagnostics.messageIdentityNodeCount),
    alertNodeCount:readCount(value.responseDiagnostics.alertNodeCount),
  } : null;
  const snapshot = value.messageSnapshot && typeof value.messageSnapshot === "object" ? {
    messageCount:readCount(value.messageSnapshot.messageCount),
    userMessageCount:readCount(value.messageSnapshot.userMessageCount),
    assistantMessageCount:readCount(value.messageSnapshot.assistantMessageCount),
    assistantNonemptyCount:readCount(value.messageSnapshot.assistantNonemptyCount),
  } : null;
  const pageSummary = value.pageSummary && typeof value.pageSummary === "object"
    && ["READY","SESSION_AUTH_REQUIRED","CAPTCHA_REQUIRED","SECURITY_CHECK_REQUIRED","RATE_LIMITED","CLAUDE_ERROR_PAGE","UI_CONTRACT_CHANGED"].includes(value.pageSummary.status)
    && ["generating","authenticationRequired","rateLimited","errorPage"].every(key => typeof value.pageSummary[key] === "boolean")
    ? {status:value.pageSummary.status,generating:value.pageSummary.generating,
      authenticationRequired:value.pageSummary.authenticationRequired,rateLimited:value.pageSummary.rateLimited,errorPage:value.pageSummary.errorPage}
    : null;
  const history = value.editHistory;
  const editHistory = count(history?.observedAt) && count(history.ignoredBefore) && count(history.ignoredAfter)
    && ((history.changedAt === null && history.reason === null) || (count(history.changedAt)
      && ["EDITOR_REMOVED","ANCESTOR_REMOVED","EARLY_DRAFT_REMOVED","EDITOR_SWITCHED","EDITOR_DETACHED"].includes(history.reason)))
    ? {observedAt:history.observedAt, changedAt:history.changedAt, reason:history.reason,
      ignoredBefore:history.ignoredBefore, ignoredAfter:history.ignoredAfter} : null;
  return { ...target, documentId:value.documentId, selector:value.selector, composerState:value.composerState, metrics, shape,
    ...(value.reuseSupported === true ? {reuseSupported:true} : {}),
    ...(editHistory ? {editHistory} : {}),
    editGuard:value.editGuard === null ? null : ["COMPOSER_USER_EDITED","COMPOSER_EDITOR_CHANGED"].includes(value.editGuard)
      ? value.editGuard : "COMPOSER_EDIT_HISTORY_UNCONFIRMED",
    ...(responseDiagnostics && Object.values(responseDiagnostics).every(item => item !== null) ? {responseDiagnostics} : {}),
    ...(snapshot && Object.values(snapshot).every(item => item !== null) ? {messageSnapshot:snapshot} : {}),
    ...(pageSummary ? {pageSummary} : {}),
    ...(Object.keys(attachmentDom).length ? { attachmentDom } : {}) };
}
function preparationTabObservation(value) {
  if (!value || !Number.isSafeInteger(value.tabId) || value.tabId < 0) return null;
  const safe = item => typeof item === "string" && /^[\w.-]{1,200}$/u.test(item) ? item : null;
  const state = ["TAB_MISSING", "PROTECTED", "REVIEW_REQUIRED", "CLEANUP_ELIGIBLE"].includes(value.state)
    ? value.state : "UNVERIFIED";
  return { tabId:value.tabId, windowId:Number.isSafeInteger(value.windowId) ? value.windowId : null,
    sessionId:safe(value.sessionId), documentId:safe(value.documentId), acknowledged:typeof value.acknowledged === "boolean" ? value.acknowledged : null,
    state, reason:safe(value.reason), ...(value.pageKind === "START" || value.pageKind === "CONVERSATION"
      ? { pageKind:value.pageKind } : {}) };
}
// A shared, bounded read. Inspection never prepares, injects or sends a prompt.
export function collectSelectorDiagnostics(transport, { timeoutMs = 10000, restoreBoundReceiver = false, composerTarget = null, receiverTabId = null, inspectTabId = null, reviewRoots = false, requestId:requestedRequestId = null } = {}) {
  if (!transport?.authenticated) return Promise.reject(Object.assign(new Error("Connect the extension first."), { code:"EXTENSION_NOT_AUTHENTICATED" }));
  const targeted = restoreBoundReceiver || composerTarget !== null || receiverTabId !== null || inspectTabId !== null || reviewRoots;
  const active = pending.get(transport);
  if (active) {
    if (!targeted && !active.targeted) return active.result;
    if (!active.targeted && !restoreBoundReceiver && composerTarget === null && receiverTabId === null
      && (inspectTabId !== null || reviewRoots)) {
      const deadline = performance.now() + timeoutMs;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Object.assign(new Error("Tab inspection timed out."), {
          code:"TAB_INSPECTION_TIMEOUT",
        })), timeoutMs);
        active.result.catch(() => {}).then(() => {
          clearTimeout(timeout);
          const remaining = deadline - performance.now();
          if (remaining <= 0) return reject(Object.assign(new Error("Tab inspection timed out."), {code:"TAB_INSPECTION_TIMEOUT"}));
          resolve(collectSelectorDiagnostics(transport, {timeoutMs:remaining, inspectTabId, reviewRoots}));
        });
      });
    }
    return Promise.reject(Object.assign(new Error("Another inspection is active."), { code:"TAB_INSPECTION_BUSY" }));
  }
  const requestId = requestedRequestId ?? randomUUID();
  const result = new Promise((resolve, reject) => {
    let timer, settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; cancellations.delete(transport);
      clearTimeout(timer); transport.off("message", receive);
      error ? reject(error) : resolve(value);
    };
    const receive = message => {
      if (message.type !== "extension.diagnostics.inspected" || message.requestId !== requestId) return;
      if (composerTarget && !message.payload?.errorCode) {
        const observation = composerObservation(message.payload?.composerFingerprint, composerTarget);
        if (observation) return finish(null, { requestId, inspectedAt:new Date().toISOString(), composerFingerprint:observation });
        const code = Array.isArray(message.payload?.tabs) ? "COMPOSER_FINGERPRINT_UNSUPPORTED" : "COMPOSER_FINGERPRINT_INVALID";
        return finish(Object.assign(new Error("Composer fingerprint could not be verified."), { code }));
      }
      const tabs = message.payload?.tabs;
      if (!Array.isArray(tabs)) {
        const code = /^[A-Z_]{1,80}$/u.test(message.payload?.errorCode ?? "") ? message.payload.errorCode : "TAB_INSPECTION_FAILED";
        return finish(Object.assign(new Error("Tab inspection failed."), { code }));
      }
      if (inspectTabId !== null && (tabs.length !== 1 || tabs[0]?.tabId !== inspectTabId)) {
        return finish(Object.assign(new Error("The selected tab was not inspected."), { code:"PLAIN_START_TAB_NOT_VERIFIED" }));
      }
      if (restoreBoundReceiver && message.payload.receiverRecovery !== true) {
        return finish(Object.assign(new Error("The loaded extension does not support receiver recovery."), { code:"RECEIVER_RECOVERY_UNSUPPORTED" }));
      }
      if (receiverTabId !== null && (message.payload.receiverRecovery !== true || message.payload.receiverTargetTabId !== receiverTabId
        || tabs.length !== 1 || tabs[0]?.tabId !== receiverTabId || tabs[0]?.frameId !== 0
        || !/^[a-f0-9-]{36}$/iu.test(tabs[0]?.documentId ?? "") || tabs[0]?.transport?.status !== "RESPONDED")) {
        return finish(Object.assign(new Error("The loaded extension did not confirm targeted receiver recovery."), { code:"TARGETED_RECEIVER_RECOVERY_UNCONFIRMED" }));
      }
      const selectedTabs = reviewRoots && message.payload.reviewRoots !== true
        ? tabs.filter(tab => isWebProviderRootUrl(tab?.url)) : tabs;
      const preparationTabs = (Array.isArray(message.payload?.preparationTabs) ? message.payload.preparationTabs : [])
        .map(preparationTabObservation).filter(Boolean);
      finish(null, { requestId, inspectedAt:new Date().toISOString(), tabs:selectedTabs.slice(0, 8).map(projectDiagnostics),
        preparationTabs, delivery:deliveryObservation(message.payload?.delivery) });
    };
    timer = setTimeout(() => finish(Object.assign(new Error("Tab inspection timed out."), { code:"TAB_INSPECTION_TIMEOUT" })), timeoutMs);
    cancellations.set(transport, () => finish(Object.assign(new Error("Inspection cancelled."), {code:"TAB_INSPECTION_CANCELLED"})));
    transport.on("message", receive);
    try { transport.send({ type:"controller.diagnostics.inspect", requestId,
      ...(composerTarget ? { payload:{ composerTarget } } : receiverTabId !== null ? { payload:{ receiverTabId } }
        : inspectTabId !== null ? { payload:{ inspectTabId } } : reviewRoots ? { payload:{ reviewRoots:true } }
          : restoreBoundReceiver ? { payload:{ restoreBoundReceiver:true } } : {}) }); }
    catch (error) { finish(error); }
  });
  pending.set(transport, { result, targeted });
  result.finally(() => pending.delete(transport)).catch(() => {});
  return result;
}
