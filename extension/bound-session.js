import { closedBootstrapRootTabs } from "./runtime/bootstrap-recovery.js";
import { openSavedConversationTab } from "./runtime/conversation-bootstrap.js";
import { clearFreshPlainRootComposer } from "./runtime/preparation-tab-ownership.js";
import { handoffOwnedPreparationTab } from "./runtime/preparation-tab-ownership.js";
import { registerCreatedReviewDocument, rememberPreparationTab } from "./runtime/preparation-tab-ownership.js";
import { resolveWebTargetProvider } from "./runtime/provider-target.js";
export function createBoundSessionActions({ store, bridgeLog, ExtensionOperationError, deliveryDetails, persistBoundTab, getSessionInfo, focusTab, waitForContentScript, chrome, readDeliveryPage, inspectBoundDocument, createConversationBootstrapTab, conversationTabCandidates, createStoredTarget, bindOwnedPlainRoot }) {
async function rollbackCommittedBinding(committed, previous) {
  if (typeof store.updateIf !== "function") return "ROLLBACK_UNAVAILABLE";
  const bindingKeys=["lastBoundSessionId","lastBoundRunId","webProvider","tabId","windowId","documentId",
    "frameId","conversationUrl","conversationId","bindingStatus","bindingError","lastActiveWebTarget",
    "currentDeliveryId","completedDelivery","deliveryScopes","lastObservedUserMessageId","lastObservedAssistantMessageId"];
  const expected=Object.fromEntries([...bindingKeys,"lastAcknowledgedDelivery","acknowledgedDeliveries","lastDeliveryDiscard"]
    .filter(key=>Object.hasOwn(committed ?? {},key)).map(key=>[key,committed[key]]));
  const restore=Object.fromEntries(bindingKeys.filter(key=>Object.hasOwn(previous ?? {},key)).map(key=>[key,previous[key]]));
  try { await store.updateIf(expected, restore); return "RESTORED"; }
  catch (error) {
    const current=await store.read().catch(()=>null);
    if (current && bindingKeys.filter(key=>Object.hasOwn(previous ?? {},key))
      .every(key=>JSON.stringify(current[key] ?? null)===JSON.stringify(previous[key] ?? null))) return "RESTORED";
    const mismatch=current && Object.keys(expected).find(key=>JSON.stringify(current[key] ?? null)!==JSON.stringify(expected[key] ?? null));
    return ["STATE_CHANGED_OR_ROLLBACK_FAILED", typeof error?.code === "string" ? error.code : null,
      typeof mismatch === "string" ? mismatch : null].filter(Boolean).join(":");
  }
}
async function confirmRootOwner(tab, requested, documentId, committed, previous) {
  let result;
  try {
    result = await bindOwnedPlainRoot(chrome, tab, requested.sessionId, documentId, await store.read(), {details:true});
    if (result.ok || !/^(?:plain|query)_/u.test(requested.runId)) return;
  } catch (error) {
    result = {reason:error?.code ?? "OWNERSHIP_STORE_WRITE_FAILED"};
  }
  const bindingRollback = await rollbackCommittedBinding(committed,previous);
  throw new ExtensionOperationError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
    "The review tab could not be safely bound to this role session.",
    {stage:"OWNERSHIP_BIND", reason:result.reason, bindingRollback, ...result.diagnostics});
}
// A generic bind checks only session/run/conversation. An unresolved plain or query
// delivery must not move to another tab or document without message evidence.
async function assertUnresolvedDeliveryStays(requested, tabId, documentId) {
  if (!/^(?:plain|query)_/u.test(requested.runId)) return;
  const state = await store.read();
  const owner = state.lastBoundSessionId === requested.sessionId ? state : state.deliveryScopes?.[requested.sessionId];
  if (!owner?.currentDeliveryId || (owner.tabId === tabId && owner.documentId === documentId)) return;
  throw new ExtensionOperationError("DELIVERY_REBIND_REQUIRES_EVIDENCE",
    "An unresolved delivery cannot move to another tab or document without verifying its messages.",
    { currentDeliveryId:owner.currentDeliveryId, storedTabId:owner.tabId, storedDocumentId:owner.documentId,
      observedTabId:tabId, observedDocumentId:documentId });
}
function requireBindingInput(payload) {
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
  const runId = typeof payload.runId === "string" ? payload.runId : "";
  const requestedProvider = typeof payload.provider === "string" && payload.provider ? payload.provider : null;
  const provider = resolveWebTargetProvider({ provider:requestedProvider, conversationUrl:payload.conversationUrl ?? null });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered or does not match the conversation URL.");
  const conversationUrl = payload.conversationUrl === null ? null : provider.canonicalize(payload.conversationUrl);
  const suppliedConversationId = typeof payload.conversationId === "string" && payload.conversationId
    ? payload.conversationId : null;
  const bootstrap = suppliedConversationId === null
    && (conversationUrl === provider.rootUrl || (conversationUrl === null && payload.conversationUrl === null));
  if (!sessionId || !runId || ((!conversationUrl) && !bootstrap) || (!suppliedConversationId && !bootstrap)) {
    throw new ExtensionOperationError(
      "EXACT_SESSION_BINDING_REQUIRED",
      "Session ID, run ID, and either an exact conversation or the provider start page are required.",
    );
  }
  if (!bootstrap && provider.conversationIdFromUrl(conversationUrl) !== suppliedConversationId) {
    throw new ExtensionOperationError(
      "CONVERSATION_ID_MISMATCH",
      "Conversation URL and conversation ID do not identify the same conversation.",
    );
  }
  return {
    sessionId, runId, provider:provider.provider,
    conversationUrl: bootstrap ? null : conversationUrl,
    conversationId: bootstrap ? null : suppliedConversationId,
    bootstrap,
  };
}
function rootBootstrapDetails(stage, extra = {}) {
  return { flow: "ROOT_BOOTSTRAP_V2", stage, extensionId: chrome.runtime?.id ?? null, extensionVersion: chrome.runtime?.getManifest?.().version ?? null, ...extra };
}
function rootBootstrapError(code, message, stage, extra = {}) {
  return new ExtensionOperationError(code, message, rootBootstrapDetails(stage, extra));
}
async function selectRootBootstrapTab(payload, requested, occupiedTabIds, createFresh, onCreated, reportStage = () => {}, state = null) {
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw rootBootstrapError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.", "DISCOVER");
  let bootstrapStage = "ROOT_TAB_DISCOVERY";
  const reportBootstrapStage = stage => { bootstrapStage = stage; reportStage(stage); };
  if (!createFresh) {
    reportBootstrapStage("ROOT_TAB_DISCOVERY");
    let tabs;
    try { tabs = await chrome.tabs.query({}); }
    catch (error) { throw rootBootstrapError("ROOT_TAB_QUERY_FAILED", error.message, "DISCOVER"); }
    const roots = conversationTabCandidates(tabs.filter(tab => tab.incognito !== true && !occupiedTabIds.has(tab.id)),
      provider, provider.rootUrl, null);
    if (roots.length > 1) throw rootBootstrapError("AMBIGUOUS", "Web provider 시작 탭이 여러 개여서 선택할 수 없습니다.", "SELECT", { rootTabs: roots.map((tab) => ({ tabId: tab.id, windowId: tab.windowId, url: tab.url })) });
    if (roots.length === 1) return roots[0];
  }
  if (payload.createNewConversation === true) {
    let tab;
    const candidate = payload.criticWindow, ack = state?.lastAcknowledgedDelivery;
    const criticWindow = createFresh && candidate && /^query_[a-f0-9-]{36}$/u.test(requested.runId)
      && requested.sessionId === `web_${requested.runId}_JUDGE`
      && ack?.sessionId === `web_${requested.runId}_CRITIC` && ack.runId === requested.runId
      && ack.deliveryId === candidate.deliveryId && ack.conversationUrl === candidate.conversationUrl
      && provider.conversationIdFromUrl(candidate.conversationUrl)
      && (!ack.conversationId || provider.conversationIdFromUrl(candidate.conversationUrl) === ack.conversationId)
      && !occupiedTabIds.has(candidate.tabId) ? candidate : null;
    reportBootstrapStage("ROOT_TAB_CREATE");
    try { tab = await createConversationBootstrapTab(chrome, waitForContentScript, provider, payload.windowId ?? null,
      onCreated, occupiedTabIds, createFresh, reportBootstrapStage,
      createFresh && payload.windowId == null ? (await store.read()).controllerUrl : null, criticWindow); }
    catch (error) { throw rootBootstrapError(error.code ?? "ROOT_TAB_CREATE_FAILED", error.message,
      error.details?.stage ?? "CREATE", { rootCount:0, ...error.details, bootstrapStage, causeDetails:error.details ?? null }); }
    if (!tab) throw rootBootstrapError("ROOT_TAB_CREATE_FAILED", "Web provider 시작 탭을 만들지 못했습니다.", "CREATE", { rootCount:0 });
    return tab;
  }
  throw rootBootstrapError("ROOT_TAB_NOT_FOUND", "Open a start tab in the connected Chrome profile.", "SELECT", { rootCount:0, tabId:null, windowId:payload.windowId ?? null });
}
async function prepareBoundSession(payload, reportStage = () => {}) {
  reportStage("REQUEST_VALIDATION");
  const requested = requireBindingInput(payload);
  reportStage("PROVIDER_RESOLUTION");
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.");
  reportStage("EXTENSION_STATE_READ");
  const state = await store.read();
  const detached = payload.detachedReview === true;
  if (detached && (!requested.bootstrap || payload.createNewConversation !== true || payload.clearFreshComposer
    || !/^plain_[0-9a-f-]{36}$/u.test(requested.runId)
    || !["CRITIC","JUDGE"].some(role => requested.sessionId === `web_${requested.runId}_${role}`)
    || state.lastBoundSessionId === requested.sessionId || state.deliveryScopes?.[requested.sessionId])) {
    throw new ExtensionOperationError("INVALID_DETACHED_REVIEW", "A new independent reviewer session is required.");
  }
  const sameSession = state.lastBoundSessionId === requested.sessionId;
  const sameRun = state.lastBoundRunId === requested.runId;
  const ownsActiveDelivery = state.currentDeliveryId !== null && sameSession && sameRun;
  const persistedBindingDiffers = (state.lastBoundSessionId !== requested.sessionId
    || state.lastBoundRunId !== requested.runId
    || state.conversationUrl !== requested.conversationUrl
    || state.conversationId !== requested.conversationId
  );
  console.info("[bridge:binding:prepare]", {
    requestedSessionId: requested.sessionId, requestedRunId: requested.runId,
    persistedSessionId: state.lastBoundSessionId, persistedRunId: state.lastBoundRunId,
    currentDeliveryId: state.currentDeliveryId, persistedBindingDiffers,
    sameSession, sameRun, ownsActiveDelivery,
    sameConversation: state.conversationUrl === requested.conversationUrl,
    completedDeliveryId: state.completedDelivery?.turnId ?? null,
  });
  if (ownsActiveDelivery && persistedBindingDiffers) {
    const details = await deliveryDetails(state);
    console.warn("[bridge:binding:blocked]", {
      currentDeliveryId: details.currentDeliveryId, sessionId: details.sessionId, runId: details.runId,
      pageReachable: details.pageReachable, pageBusy: details.pageBusy,
      generating: details.generating, extensionBusy: details.extensionBusy,
      pageStatus: details.pageStatus, activeRequestId: details.activeRequestId,
      hasCompletedResult: details.completedDelivery !== null,
    });
    throw new ExtensionOperationError(
      "REBIND_DURING_ACTIVE_DELIVERY",
      "This Web session owns an unresolved delivery and cannot replace its persisted binding.",
      details,
    );
  }
  let matched;
  let openedSavedTab = null;
  if (requested.bootstrap) {
    let root;
    if (payload.createNewConversation === true && requested.runId.startsWith("query_") && state.currentDeliveryId !== null) {
      throw new ExtensionOperationError("WEB_SESSION_BUSY", "A pending delivery cannot be reused for a new query.");
    }
    // A new plain review owns a fresh tab without changing existing drafts or delivery owners.
    const createFresh = payload.createNewConversation === true
      && /^(?:plain|query)_/u.test(requested.runId) && !ownsActiveDelivery;
    const occupiedTabIds = new Set();
    if (createFresh) {
      if (!detached && state.currentDeliveryId) {
        const previousRun = state.lastBoundRunId;
        if (!previousRun?.startsWith("plain_")
          || ![`web_${previousRun}_JUDGE`, `web_${previousRun}_CRITIC`].includes(state.lastBoundSessionId)
          || !Number.isSafeInteger(state.tabId) || !state.documentId || state.frameId !== 0) {
          throw new ExtensionOperationError("PLAIN_PRIOR_DELIVERY_UNCONFIRMED", "The previous delivery owner cannot be safely parked.");
        }
        let page = await readDeliveryPage(chrome.tabs, state.tabId);
        if (!page) {
          try { page = await waitForContentScript(state.tabId, 5_000, false); }
          catch { /* An unreadable owner must remain unresolved. */ }
        }
        const observedConversationId = provider.conversationIdFromUrl(page?.url);
        const sameConversation = state.conversationUrl === page?.url
          || (state.conversationUrl === provider.rootUrl && state.conversationId === null
            && observedConversationId !== null && observedConversationId === page?.conversationId);
        if (page?.ok !== true || page.ready !== true || page.frameId !== 0
          || !provider.canonicalize(page.url) || !sameConversation
          || (page.documentId !== state.documentId && !observedConversationId)) {
          throw new ExtensionOperationError("PLAIN_PRIOR_DELIVERY_UNCONFIRMED", "The previous delivery tab and document could not be verified.");
        }
        if (page.busy !== false || page.generating !== false || page.activeRequestId) {
          throw new ExtensionOperationError("WEB_SESSION_BUSY", "The previous delivery is still active.");
        }
      }
      for (const slot of [state, ...Object.values(state.deliveryScopes)]) {
        if (slot.currentDeliveryId && Number.isSafeInteger(slot.tabId)) occupiedTabIds.add(slot.tabId);
      }
    }
    let createdTab;
    try { root = await selectRootBootstrapTab(payload, requested, occupiedTabIds, createFresh, async tab => {
      await rememberPreparationTab(chrome, tab, requested.sessionId);
      createdTab = { id:tab.id, windowId:tab.windowId };
    }, reportStage, state); }
    catch (error) { if (sameSession) await store.update({ bindingStatus: error.code === "AMBIGUOUS" ? "AMBIGUOUS" : "NEEDS_REBIND" }); throw error; }
    let page;
    try {
      reportStage("ROOT_TAB_LOAD");
      if (payload.focus) await focusTab(root);
      page = root.bootstrapReadiness ?? await waitForContentScript(root.id, 30_000, true);
    }
    catch (error) { throw rootBootstrapError(error.code ?? "ROOT_TAB_LOAD_FAILED", error.message, "LOAD", { tabId:root.id, windowId:root.windowId, rootCount:1, causeDetails:error.details ?? null }); }
    if (!page || provider.canonicalize(page.url) !== provider.rootUrl) {
      throw rootBootstrapError("ROOT_NOT_READY", "Web provider 새 대화 입력창을 사용할 수 없습니다.", "READY", { tabId: root.id, page });
    }
    let documentBinding;
    if (createFresh) {
      if (createdTab?.id !== root.id || createdTab.windowId !== root.windowId || !page.documentId || page.frameId !== 0) {
        throw rootBootstrapError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
          "The new review tab or its first document could not be verified.", "OWNERSHIP_BIND", {tabId:root.id, reason:"INITIAL_DOCUMENT_UNCONFIRMED"});
      }
      documentBinding = await inspectBoundDocument(chrome.tabs, root.id, {
        conversationUrl:provider.rootUrl, conversationId:null, documentId:page.documentId,
      });
      const current = (await chrome.tabs.query({})).find(tab => tab.id === createdTab.id);
      const latest = await store.read();
      if (!current || current.windowId !== createdTab.windowId || current.incognito || current.pendingUrl
        || provider.canonicalize(current.url) !== provider.rootUrl
        || documentBinding.documentId !== page.documentId || documentBinding.frameId !== 0
        || [latest, ...Object.values(latest.deliveryScopes ?? {})].some(owner => owner.currentDeliveryId
          && (!Number.isSafeInteger(owner.tabId) || owner.tabId === root.id))) {
        throw rootBootstrapError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
          "The new review document overlaps an unresolved delivery or changed.", "OWNERSHIP_BIND", {tabId:root.id, reason:"INITIAL_OWNER_CHANGED"});
      }
      await registerCreatedReviewDocument(chrome, createdTab, requested.sessionId, documentBinding.documentId);
    }
    if (!page.ready || page.busy || page.generating) {
      throw rootBootstrapError("ROOT_NOT_READY", "Web provider 새 대화 입력창을 사용할 수 없습니다.", "READY", {tabId:root.id});
    }
    if (page.composerEmpty !== true || page.attachmentCount !== 0) {
      throw rootBootstrapError("ROOT_INPUT_NOT_EMPTY", "새 대화 탭의 빈 작성창과 무첨부 상태를 확인할 수 없습니다.", "PREFLIGHT",
        { tabId:root.id, windowId:root.windowId, documentId:page.documentId ?? null, composerEmpty:page.composerEmpty ?? null,
          attachmentCount:Number.isSafeInteger(page.attachmentCount) ? page.attachmentCount : null });
    }
    let previousBinding, committedBinding;
    try {
      reportStage("DOCUMENT_BIND");
      documentBinding ??= await inspectBoundDocument(chrome.tabs, root.id, { conversationUrl: provider.rootUrl, conversationId: null, documentId: page.documentId });
      const availableTabs = (await chrome.tabs.query({})).filter(tab => tab.incognito !== true
        && !occupiedTabIds.has(tab.id) && (!createFresh || tab.id === root.id));
      const current = conversationTabCandidates(availableTabs, provider, provider.rootUrl, null);
      if (current.length !== 1 || current[0].id !== root.id || current[0].windowId !== root.windowId || current[0].pendingUrl
        || provider.canonicalize(current[0].url) !== provider.rootUrl) {
        throw new ExtensionOperationError(current.length > 1 ? "AMBIGUOUS" : "WEB_TAB_INVENTORY_CHANGED",
          "The start tab changed before it could be bound.", { stage:"BIND", tabId:root.id, windowId:root.windowId, rootCount:current.length });
      }
      previousBinding = detached ? await store.read() : state;
      if (detached) {
        const owners = [previousBinding, ...Object.values(previousBinding.deliveryScopes)];
        if (owners.some(slot => slot.currentDeliveryId && (!Number.isSafeInteger(slot.tabId) || slot.tabId === root.id))
          || !page.documentId || documentBinding.documentId !== page.documentId || documentBinding.frameId !== 0) {
          throw new ExtensionOperationError("PLAIN_START_TAB_OWNERSHIP_CHANGED","Reviewer target is no longer independent.");
        }
        const proof = await bindOwnedPlainRoot(chrome,root,requested.sessionId,page.documentId,previousBinding,{details:true});
        if (!proof.ok) throw new ExtensionOperationError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",proof.reason);
        return { ...documentBinding, sessionId:requested.sessionId, runId:requested.runId, tabId:root.id,
          windowId:root.windowId, conversationUrl:provider.rootUrl, conversationId:null, bindingStatus:"ROOT_READY" };
      }
      committedBinding = await store.bindSession({ ...documentBinding, lastBoundSessionId: requested.sessionId, lastBoundRunId: requested.runId,
        webProvider: requested.provider, tabId: root.id, windowId: root.windowId, conversationUrl: provider.rootUrl, conversationId: null,
        bindingStatus: "ROOT_READY", bindingError: null, lastActiveWebTarget: createStoredTarget({ provider:requested.provider, tabId: root.id, windowId: root.windowId, ...documentBinding, conversationUrl: provider.rootUrl, conversationId: null }) }, state);
    } catch (error) { throw rootBootstrapError(error.code ?? "ROOT_BIND_FAILED", error.message, "BIND", { tabId: root.id }); }
    reportStage("OWNERSHIP_BIND");
    await confirmRootOwner(root, requested, documentBinding.documentId, committedBinding, previousBinding);
    let freshComposer;
    if (payload.clearFreshComposer === true && createFresh && root.bootstrapReadiness && state.currentDeliveryId === null
      && provider.provider === "CHATGPT_WEB") {
      reportStage("FRESH_COMPOSER_CLEAR");
      try {
        freshComposer = await clearFreshPlainRootComposer(chrome, store, { tabId:root.id, windowId:root.windowId,
          documentId:documentBinding.documentId, runId:requested.runId, sessionId:requested.sessionId });
      } catch (error) {
        const bindingRollback = await rollbackCommittedBinding(committedBinding, previousBinding);
        throw rootBootstrapError(error.code ?? "COMPOSER_FRESH_NOT_READY", error.message, "PREFLIGHT",
          { tabId:root.id, documentId:documentBinding.documentId, bindingRollback });
      }
    }
    const bootstrapReadiness = {
      documentId:page.documentId ?? null,
      pageStatus:page.pageStatus ?? page.status ?? null,
      composerPresent:page.composerPresent ?? null,
      composerEmpty:page.composerEmpty ?? null,
      composerState:page.composerState ?? null,
      composerVisibleTextPresent:page.composerVisibleTextPresent ?? null,
      composerDomTextPresent:page.composerDomTextPresent ?? null,
      attachmentsPresent:page.attachmentsPresent ?? null,
      busy:page.busy ?? null,
      generating:page.generating ?? null,
      pageState:page.pageState ?? null,
    };
    bridgeLog("root:ready", rootBootstrapDetails("ROOT_READY", { sessionId: requested.sessionId, tabId: root.id, readiness:bootstrapReadiness }));
    return { ...documentBinding, sessionId: requested.sessionId, runId: requested.runId, tabId: root.id, windowId: root.windowId,
      conversationUrl: provider.rootUrl, conversationId: null, title: root.title || provider.provider,
      lastObservedUserMessageId: null, lastObservedAssistantMessageId: null, bindingStatus: "ROOT_READY", freshComposer };
  } else {
    const tabs = await chrome.tabs.query({});
    const matches = conversationTabCandidates(tabs, provider, requested.conversationUrl, requested.conversationId);
    if (!matches.length && payload.openSavedConversation === true
      && ((requested.runId.startsWith("prep_") && requested.sessionId === `web_${requested.runId}`)
        || (requested.runId.startsWith("code_") && [`web_${requested.runId}`, `web_${requested.runId}_critic`].includes(requested.sessionId)))
      && !ownsActiveDelivery
      && ![state, ...Object.values(state.deliveryScopes)].some(slot => slot.currentDeliveryId
        && (slot.conversationUrl === requested.conversationUrl || slot === state && !slot.conversationUrl))) {
      const window = await chrome.windows.getLastFocused({ windowTypes:["normal"] });
      if (window.type !== "normal" || window.incognito !== false || !Number.isSafeInteger(window.id)) {
        throw new ExtensionOperationError("BROWSER_SCOPE_UNCONFIRMED", "The saved conversation needs a regular Chrome window.");
      }
      const rechecked = conversationTabCandidates(await chrome.tabs.query({}), provider, requested.conversationUrl, requested.conversationId);
      if (rechecked.length) matches.push(...rechecked);
      else {
        const created = await openSavedConversationTab(chrome.tabs, requested.conversationUrl, window.id);
        if (!Number.isSafeInteger(created?.id)) throw new ExtensionOperationError("BROWSER_SCOPE_UNCONFIRMED", "The saved conversation did not open.");
        await rememberPreparationTab(chrome, created, requested.sessionId);
        matches.push(created);
        openedSavedTab = created.id;
      }
    }
    matched = matches.length === 1 ? { status:"BOUND", tab:matches[0] }
      : { status:matches.length > 1 ? "AMBIGUOUS" : "BROWSER_SCOPE_UNCONFIRMED", tab:null };
  }
  if (matched.status !== "BOUND") {
    if (sameSession) await store.update({ bindingStatus: matched.status === "AMBIGUOUS" ? "AMBIGUOUS" : "NEEDS_REBIND" });
    throw new ExtensionOperationError(matched.status, "The exact Web provider conversation tab could not be uniquely recovered.", {
      mode: "EXACT_CONVERSATION_RECOVERY", requested: {
        sessionId: requested.sessionId, runId: requested.runId,
        conversationUrl: requested.conversationUrl, conversationId: requested.conversationId,
      }, persisted: {
        tabId: state.tabId, windowId: state.windowId, conversationUrl: state.conversationUrl,
        conversationId: state.conversationId, bindingStatus: state.bindingStatus,
      }, candidates: (await chrome.tabs.query({ url: provider.urlPatterns })).map((tab) => ({
        tabId: tab.id, windowId: tab.windowId, url: tab.url,
        canonicalUrl: provider.canonicalize(tab.url), conversationId: provider.conversationIdFromUrl(tab.url),
      })),
    });
  }
  if (payload.focus === true) await focusTab(matched.tab);
  const initialUrl = matched.tab.id === openedSavedTab ? requested.conversationUrl : null;
  const ready = await waitForContentScript(matched.tab.id, 30_000, true, initialUrl);
  const current = conversationTabCandidates(await chrome.tabs.query({}),
    provider, requested.conversationUrl, requested.conversationId);
  if (current.length !== 1 || current[0].id !== matched.tab.id || current[0].pendingUrl
    || provider.canonicalize(current[0].url) !== requested.conversationUrl) {
    throw new ExtensionOperationError(current.length > 1 ? "AMBIGUOUS" : "BROWSER_SCOPE_UNCONFIRMED",
      "The conversation tab changed before it could be bound.");
  }
  await assertUnresolvedDeliveryStays(requested, matched.tab.id, ready.documentId);
  await persistBoundTab(matched.tab, { ...requested, documentId: ready.documentId });
  if (payload.sourcePreparationSessionId) {
    await handoffOwnedPreparationTab(chrome, matched.tab, requested, ready.documentId, payload.sourcePreparationSessionId);
  }
  return getSessionInfo();
}
async function rebindSession(payload) {
  const requested = requireBindingInput(payload);
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.");
  if (!Number.isSafeInteger(payload.tabId)) {
    throw new ExtensionOperationError("REBIND_TAB_REQUIRED", "Explicit rebind requires a selected ChatGPT tab ID.");
  }
  const initialBinding = requested.bootstrap ? await store.read() : null;
  let tab;
  try { tab = await chrome.tabs.get(payload.tabId); }
  catch (error) {
    const rootTabs = await closedBootstrapRootTabs(error, { bootstrap:requested.bootstrap, tabId:payload.tabId,
      tabs:chrome.tabs, provider });
    throw rootBootstrapError("AMBIGUOUS", "The selected start tab closed. Select a current tab; no message has been sent.",
      "SELECT", { originalCode:"TAB_CHANGED", browserDispatchStarted:false, rootTabs });
  }
  if (requested.bootstrap) {
    if (
      provider.canonicalize(tab.url) !== provider.rootUrl
      || provider.conversationIdFromUrl(tab.url) !== null
    ) {
      throw new ExtensionOperationError(
        "REBIND_CONVERSATION_MISMATCH",
        "The selected tab is not the requested Web provider start page.",
      );
    }
    if (payload.focus === true) await focusTab(tab);
    const page = await waitForContentScript(tab.id, 30_000, true);
    if (!page?.ready || page.busy || page.generating || provider.canonicalize(page.url) !== provider.rootUrl || page.conversationId !== null) {
      throw new ExtensionOperationError("ROOT_NOT_READY", "The selected Web provider start tab is not ready.");
    }
    const documentBinding = await inspectBoundDocument(chrome.tabs, tab.id, {
      conversationUrl: provider.rootUrl,
      conversationId: null,
      documentId: page.documentId,
    });
    const previousBinding = initialBinding;
    const committedBinding = await store.bindSession({
      ...documentBinding,
      lastBoundSessionId: requested.sessionId,
      lastBoundRunId: requested.runId, webProvider: requested.provider,
      conversationUrl: provider.rootUrl,
      conversationId: null,
      tabId: tab.id,
      windowId: tab.windowId,
      bindingStatus: "ROOT_READY",
      bindingError: null,
      lastActiveWebTarget: createStoredTarget({
        provider:requested.provider, tabId: tab.id, windowId: tab.windowId, ...documentBinding,
        conversationUrl: provider.rootUrl, conversationId: null,
      }),
    }, previousBinding);
    await confirmRootOwner(tab, requested, documentBinding.documentId, committedBinding, previousBinding);
    return {
      ...documentBinding,
      sessionId: requested.sessionId, runId: requested.runId,
      tabId: tab.id, windowId: tab.windowId,
      conversationUrl: provider.rootUrl, conversationId: null,
      title: tab.title || provider.provider,
      lastObservedUserMessageId: null, lastObservedAssistantMessageId: null,
      bindingStatus: "ROOT_READY",
    };
  }
  if (
    provider.canonicalize(tab.url) !== requested.conversationUrl
    || provider.conversationIdFromUrl(tab.url) !== requested.conversationId
  ) {
    throw new ExtensionOperationError(
      "REBIND_CONVERSATION_MISMATCH",
      "The selected tab does not show the requested Web provider conversation.",
    );
  }
  if (payload.focus === true) await focusTab(tab);
  const ready = await waitForContentScript(tab.id, 30_000, true);
  await assertUnresolvedDeliveryStays(requested, tab.id, ready.documentId);
  await persistBoundTab(tab, { ...requested, documentId: ready.documentId });
  return getSessionInfo();
}
  return { prepareBoundSession, rebindSession };
}
