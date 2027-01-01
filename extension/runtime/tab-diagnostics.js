import { diagnosticMetadata } from "./document-binding.js";
import { resolveWebTargetProvider, defaultWebTargetProviderRegistry } from "./provider-target.js";
import { inspectDeliveryPage, pageDiagnosticMetadata } from "./delivery-page.js";

// Inspection never injects content, changes ownership, or sends a prompt.
export async function inspectChatGptTabs(tabs, { limit = Infinity, boundTab = null, restoreReceiver = null, reviewRoots = false } = {}) {
  const providers = defaultWebTargetProviderRegistry.list();
  const candidates = (boundTab ? [boundTab] : await tabs.query({ url: providers.flatMap(provider => provider.urlPatterns) }))
    .filter(tab => {
      const provider = resolveWebTargetProvider({ conversationUrl:tab.url });
      return provider && (reviewRoots ? tab.url === provider.rootUrl && !tab.incognito && !tab.pendingUrl
        : provider.canonicalize(tab.url));
    }).slice(0, limit);
  return Promise.all(candidates.map(async tab => {
    const provider = resolveWebTargetProvider({ conversationUrl:tab.url });
    let probe = await inspectDeliveryPage(tabs, tab.id);
    if (restoreReceiver && probe.transport.status === "RECEIVER_MISSING" && probe.tab?.url === tab.url
      && !probe.tab.pendingUrl && probe.tab.status === "complete") {
      await restoreReceiver(tab.id, 8000, false, provider.canonicalize(tab.url));
      probe = await inspectDeliveryPage(tabs, tab.id);
    }
    const { page, transport, tab:observedTab } = probe;
    if (restoreReceiver && (observedTab?.url !== tab.url || observedTab.pendingUrl)) {
      throw Object.assign(new Error("Tab changed during receiver recovery."), {code:"TAB_CHANGED"});
    }
    const pageUrl = provider.canonicalize(page?.pageUrl ?? page?.url);
    const rawUrls = [tab.url, page?.pageUrl, observedTab?.url].filter(url => typeof url === "string" && url);
    // Keep the canonical fields for logs and tab opening. Only return the raw URL verdict.
    const startUrlConfirmed = rawUrls.some(url => url !== provider.rootUrl)
      ? false : rawUrls.length === 3 ? true : null;
    return { tabId: tab.id, url: provider.canonicalize(tab.url), reachable: page?.ok === true,
      navigationInProgress:Boolean(tab.pendingUrl) || tab.status === "loading",
      composerEmpty:page?.composerEmpty ?? null, attachmentsPresent:page?.attachmentsPresent ?? null,
      pageUrl, startUrlConfirmed, ready: page?.ok === true && page.ready === true && page.composerPresent === true
        && page.busy === false && page.generating === false && pageUrl === provider.canonicalize(tab.url)
        && (!observedTab || provider.canonicalize(observedTab.url) === provider.canonicalize(tab.url)),
      busy: page?.busy ?? null, generating: page?.generating ?? null,
      composerPresent: page?.inspectionError ? null : page?.composerPresent ?? null, pageStatus: page?.pageStatus ?? null,
      runtimeVersion: page?.runtimeVersion ?? null, documentId: page?.documentId ?? null,
      frameId:page?.frameId ?? null, transport,
      observedTabUrl:provider.canonicalize(observedTab?.url), inspectedAt:new Date().toISOString(),
      ...pageDiagnosticMetadata(page),
      // Only Chrome may attest the window. A move during inspection needs a fresh probe.
      windowId: Number.isSafeInteger(tab.windowId) && tab.windowId >= 0 && observedTab?.windowId === tab.windowId
        ? tab.windowId : null };
  }));
}

export async function openInspectedChatGptTab(tabs, expected, windows = null, { trace = () => {}, isCurrent = () => true } = {}) {
  const assertCurrent = () => {
    if (!isCurrent()) throw Object.assign(new Error("The requesting connection changed."), {code:"TAB_CHANGED"});
    if (expected?.expiresAt != null && (!Number.isFinite(expected.expiresAt) || Date.now() >= expected.expiresAt)) {
      throw Object.assign(new Error("The focus request expired."), {code:"TAB_FOCUS_EXPIRED"});
    }
  };
  assertCurrent();
  const provider = resolveWebTargetProvider({ conversationUrl:expected?.url });
  if (!Number.isInteger(expected?.tabId) || !provider?.canonicalize(expected?.url)) {
    throw new Error("확인한 ChatGPT 탭을 선택하세요.");
  }
  trace("tab-query-started");
  const tab = await tabs.get(expected.tabId).catch(() => null);
  trace("tab-query-completed");
  assertCurrent();
  if (!tab || provider.canonicalize(tab.url) !== expected.url) {
    throw new Error("탭이 닫혔거나 주소가 변경됐습니다. 탭 상태를 다시 확인하세요.");
  }
  if (expected.documentId !== undefined) {
    const page = await inspectDeliveryPage(tabs, tab.id);
    if (page.page?.documentId !== expected.documentId || page.transport.status !== "RESPONDED") {
      throw Object.assign(new Error("선택한 탭 문서가 바뀌었거나 응답하지 않습니다."), {code:"TAB_DOCUMENT_CHANGED"});
    }
  }
  trace("tab-activation-started");
  assertCurrent();
  try {
    await tabs.update(tab.id, { active: true });
    trace("tab-activation-completed");
    assertCurrent();
    if (windows && Number.isInteger(tab.windowId)) {
      trace("window-focus-started");
      assertCurrent();
      const focused = await windows.update(tab.windowId, { focused:true });
      trace("window-focus-completed");
      assertCurrent();
      if (focused?.focused !== true) throw new Error("Window focus unconfirmed");
    }
    trace("tab-recheck-started");
    const observed = await tabs.get(tab.id);
    trace("tab-recheck-completed");
    assertCurrent();
    if (!isCurrent() || observed?.active !== true || observed.windowId !== tab.windowId
      || provider.canonicalize(observed.url) !== expected.url) throw new Error("Tab focus unconfirmed");
  } catch {
    // Activation may already have happened. Never label this as not executed.
    throw Object.assign(new Error("탭 이동 결과가 미확인입니다. 현재 탭을 직접 확인하세요."), { code:"TAB_FOCUS_UNCONFIRMED" });
  }
  return { opened: true, tabId: tab.id };
}

export async function replyToSelectorDiagnostics(tabs, send, requestId, extensionVersion, state = null, restoreReceiver = null, composerTarget = null, receiverTarget = null, inspectTabId = null, reviewRoots = false, preparationTabs = []) {
  try {
    if (receiverTarget) {
      const { tabId, readState } = receiverTarget;
      if (!restoreReceiver || composerTarget || !Number.isSafeInteger(tabId) || tabId < 0) {
        throw Object.assign(new Error("Invalid receiver recovery target."), { code:"INVALID_RECEIVER_TARGET" });
      }
      const assertUnowned = async () => {
        const current = await readState();
        if (!current?.deliveryScopes || typeof current.deliveryScopes !== "object") {
          throw Object.assign(new Error("Delivery ownership is unavailable."), { code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN" });
        }
        if (current.tabId === tabId) {
          throw Object.assign(new Error("The target is the current bound tab."), { code:"RECEIVER_TARGET_BOUND" });
        }
        const owners = [current, ...Object.values(current.deliveryScopes)].filter(slot => slot?.currentDeliveryId);
        if (owners.some(slot => slot.tabId === tabId || !Number.isSafeInteger(slot.tabId))) {
          throw Object.assign(new Error("The target tab may belong to a pending delivery."), { code:"PLAIN_START_TAB_OWNED" });
        }
      };
      const tab = await tabs.get(tabId).catch(() => null);
      if (!tab || tab.incognito || tab.pendingUrl || tab.status !== "complete" || tab.url !== defaultWebTargetProviderRegistry.providerForUrl(tab.url)?.rootUrl) {
        throw Object.assign(new Error("The target is not a loaded provider start tab."), { code:"TAB_CHANGED" });
      }
      await assertUnowned();
      let recoveredDocumentId;
      const [result] = await inspectChatGptTabs(tabs, { boundTab:tab, restoreReceiver:async (...args) => {
        await assertUnowned();
        recoveredDocumentId = (await restoreReceiver(...args))?.documentId;
        if (!recoveredDocumentId) throw Object.assign(new Error("Receiver did not identify its document."), { code:"WEB_DOCUMENT_CHANGED" });
      } });
      await assertUnowned();
      if (result?.transport.status !== "RESPONDED" || result.frameId !== 0 || !result.documentId
        || result.startUrlConfirmed !== true || (recoveredDocumentId && recoveredDocumentId !== result.documentId)) {
        throw Object.assign(new Error("Receiver inspection did not confirm the target document."), { code:"RECEIVER_RECOVERY_UNCONFIRMED" });
      }
      return send({ type:"extension.diagnostics.inspected", requestId,
        payload:{ receiverRecovery:true, receiverTargetTabId:tabId, tabs:[diagnosticMetadata({ ...result, extensionVersion })] } });
    }
    if (composerTarget) {
      const { tabId, documentId:requestedDocumentId, protectedRead } = composerTarget;
      if (restoreReceiver || !Number.isSafeInteger(tabId) || tabId < 0
        || (!(protectedRead === true && requestedDocumentId === null) && !/^[a-f0-9-]{36}$/iu.test(requestedDocumentId ?? ""))) {
        throw Object.assign(new Error("Invalid composer fingerprint target."), { code:"INVALID_PLAIN_START_TAB" });
      }
      const rejectTab = code => { throw Object.assign(new Error("Cannot inspect the requested tab."), { code }); };
      const verifyTab = async () => {
        const tab = await tabs.get(tabId).catch(error => {
          rejectTab(/No tab with id/iu.test(error?.message ?? "") ? "TAB_NOT_FOUND" : "TAB_LOOKUP_FAILED");
        });
        if (!tab) rejectTab("TAB_NOT_FOUND");
        if (tab.incognito) rejectTab("TAB_INCOGNITO");
        if (tab.pendingUrl || tab.status === "loading") rejectTab("TAB_NAVIGATION_IN_PROGRESS");
        const url = defaultWebTargetProviderRegistry.canonicalize(tab.url);
        const provider = defaultWebTargetProviderRegistry.providerForUrl(tab.url);
        if (!provider || (protectedRead !== true && tab.url !== provider.rootUrl)) {
          rejectTab("TAB_URL_NOT_SUPPORTED");
        }
        return tab.url;
      };
      const url = await verifyTab();
      let documentId = requestedDocumentId;
      if (documentId === null) {
        const { page, transport } = await inspectDeliveryPage(tabs, tabId);
        if (transport.status !== "RESPONDED") rejectTab(transport.status);
        if (page.frameId !== 0 || !/^[a-f0-9-]{36}$/iu.test(page.documentId ?? "")) rejectTab("WEB_DOCUMENT_CHANGED");
        if (await verifyTab() !== url) rejectTab("TAB_CHANGED");
        documentId = page.documentId;
      }
      const reply = await tabs.sendMessage(tabId, { type:"agent.composerFingerprint",
        payload:{ expectedDocumentId:documentId, expectedFrameId:0,
          ...(protectedRead === true ? { expectedUrl:url } : {}) } }, { frameId:0 });
      if (reply?.ok !== true || reply.documentId !== documentId || reply.frameId !== 0) {
        throw Object.assign(new Error("Target document did not confirm the inspection."),
          { code:reply?.code ?? "WEB_DOCUMENT_CHANGED" });
      }
      if (await verifyTab() !== url) rejectTab("TAB_CHANGED");
      return send({ type:"extension.diagnostics.inspected", requestId,
        payload:{ composerFingerprint:{ tabId, documentId, ...reply.fingerprint } } });
    }
    const boundUrl = restoreReceiver ? defaultWebTargetProviderRegistry.canonicalize(state?.conversationUrl) : null;
    const tabId = inspectTabId ?? (restoreReceiver && boundUrl ? state?.tabId : null);
    const boundTab = Number.isSafeInteger(tabId) ? await tabs.get(tabId).catch(() => null) : null;
    if (inspectTabId !== null && (!boundTab || boundTab.incognito || boundTab.pendingUrl || !defaultWebTargetProviderRegistry.canonicalize(boundTab.url))) {
      return send({ type:"extension.diagnostics.inspected", requestId, payload:{ errorCode:"TAB_CHANGED" } });
    }
    if (restoreReceiver && (!boundTab || boundTab.incognito || boundTab.pendingUrl
      || defaultWebTargetProviderRegistry.canonicalize(boundTab.url) !== boundUrl)) {
      return send({ type:"extension.diagnostics.inspected", requestId, payload:{ errorCode:"TAB_CHANGED" } });
    }
    const results = await inspectChatGptTabs(tabs, { limit:8, boundTab, restoreReceiver, reviewRoots });
    const scopes = Object.entries(state?.deliveryScopes ?? {});
    send({ type:"extension.diagnostics.inspected", requestId,
      payload:{ ...(restoreReceiver ? { receiverRecovery:true } : {}), ...(reviewRoots ? { reviewRoots:true } : {}),
        tabs:results.map(tab => diagnosticMetadata({ ...tab, extensionVersion })),
        preparationTabs:preparationTabs.map(({ tabId, windowId, sessionId, documentId, acknowledged, state:ownerState, reason }) =>
          ({ tabId, windowId, sessionId, documentId, acknowledged, state:ownerState, reason })),
        delivery:state ? { currentDeliveryId:state.currentDeliveryId, tabId:state.tabId,
          bindingStatus:state.bindingStatus,sessionId:state.lastBoundSessionId,runId:state.lastBoundRunId,
          conversationUrl:defaultWebTargetProviderRegistry.canonicalize(state.conversationUrl),documentId:state.documentId,frameId:state.frameId,
          lastAcknowledgedDelivery:state.lastAcknowledgedDelivery,lastDeliveryDiscard:state.lastDeliveryDiscard,
          scopedDeliveriesTruncated:scopes.length > 8,
          scopedDeliveries:scopes.slice(0,8).map(([sessionId,slot]) =>
            ({sessionId,currentDeliveryId:slot.currentDeliveryId,runId:slot.lastBoundRunId,tabId:slot.tabId})),
          responseObserved:Boolean(state.currentDeliveryId && state.completedDelivery?.turnId === state.currentDeliveryId),
          acknowledgedDeliveryId:state.lastAcknowledgedDelivery?.deliveryId ?? null } : null } });
  } catch (error) {
    const code = /^[A-Z_]{1,80}$/u.test(error?.code ?? "") ? error.code : "TAB_INSPECTION_FAILED";
    send({ type:"extension.diagnostics.inspected", requestId, payload:{ errorCode:code } });
  }
}

let pendingFocus = null;
export async function replyToTabFocus(chromeApi, send, message, {isCurrent = () => true, turnGate = null} = {}) {
  const trace = (phase, code = null) => console.info("[bridge:tab-focus]", JSON.stringify({
    phase, requestId:message.requestId, tabId:message.payload?.tabId ?? null, code,
    extensionVersion:chromeApi.runtime?.getManifest?.().version ?? null,
  }));
  trace("extension-received");
  let response, reservation, ownsFocus = false;
  try {
    if (pendingFocus) throw Object.assign(new Error("A focus operation is still running."), {code:"WEB_SESSION_BUSY"});
    reservation = turnGate?.reserve(message.requestId);
    pendingFocus = message;
    ownsFocus = true;
    const payload = await openInspectedChatGptTab(chromeApi.tabs, message.payload, chromeApi.windows, {trace,isCurrent});
    response = { type:"web.tab.focused", requestId:message.requestId, payload };
  } catch (error) {
    response = { type:"web.session.error", requestId:message.requestId,
      payload:{ code:error.code ?? "TAB_CHANGED", message:error.code === "TAB_FOCUS_UNCONFIRMED"
        ? error.message : "탭을 열지 못했습니다. 최신 후보를 확인하세요.",
        details:{executionOutcome:error.code === "TAB_FOCUS_UNCONFIRMED" ? "UNKNOWN" : "NOT_EXECUTED"} } };
  } finally {
    // Only the operation that actually settled may release its reservation.
    if (ownsFocus && pendingFocus === message) pendingFocus = null;
    if (reservation) turnGate.release(reservation);
  }
  trace("extension-result", response.payload.code ?? null);
  try { trace(send(response) === false ? "response-not-sent" : "response-send-returned"); }
  catch { trace("response-send-failed"); }
}

export async function replyToConnectedTabFocus(chromeApi, send, message, getSocket, isAuthenticated, turnGate = null) {
  const requestSocket = getSocket();
  const isCurrent = () => getSocket() === requestSocket && isAuthenticated() && requestSocket?.readyState === 1;
  await replyToTabFocus(chromeApi, response => isCurrent() ? send(response) : false, message, {isCurrent,turnGate});
}
