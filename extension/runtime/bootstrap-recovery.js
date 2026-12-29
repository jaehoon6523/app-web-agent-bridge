import { captureTurnBinding, assertRelaySafeCompletion } from "./turn-guard.js";
import { captureQueryPrompt } from "./message-dom-inspection.js";
import { readDeliveryPage } from "./delivery-page.js";
import { createSuccessTrace } from "./document-binding.js";
import { registerCreatedReviewDocument, rememberPreparationTab } from "./preparation-tab-ownership.js";
import { resolveStoredWebTargetProvider } from "./provider-target.js";
export { classifyStoredAmbiguousRoot } from "./binding-recovery.js";

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function documentBinding({tabId, windowId, documentId, frameId}) {
  return {tabId, windowId, documentId, frameId};
}

function sameDocument(left, right) {
  return Boolean(left && right && Object.keys(documentBinding(right)).every(key => left[key] === right[key]));
}

function recoveryLog(stage, fields) {
  // Logging must never interrupt recovery, including when details cannot be serialized.
  try { console.info("[bridge:submitted-root]", JSON.stringify({ stage, ...fields })); } catch {}
}

// Preserve the delivery; replace its tab binding only after verifying the original response.
export async function recoverSubmittedRoot({ tabs, store, expected }) {
  const saved = await store.read(), provider = resolveStoredWebTargetProvider(saved);
  const completed = saved.completedDelivery, relocate = expected?.allowTabRelocation === true;
  const pinned = expected?.documentId != null;
  const replacement = pinned ? expected.replacement : null;
  const previousRebinding = completed?.evidence?.recoveryRebinding;
  const alreadyMoved = replacement && sameDocument(saved, replacement)
    && sameDocument(previousRebinding?.from, expected) && sameDocument(previousRebinding?.to, replacement);
  const closedTabHandoff = replacement && replacement.tabId !== expected.tabId && completed === null
    && saved.bindingStatus === "NEEDS_REBIND"
    && Object.values(documentBinding(saved)).every(value => value === null);
  if (pinned && (relocate !== Boolean(replacement) || (!sameDocument(saved, expected) && !alreadyMoved && !closedTabHandoff)
    || (saved.frameId !== 0 && !closedTabHandoff)
    || saved.lastAcknowledgedDelivery?.deliveryId === expected.currentDeliveryId
    || saved.lastDeliveryDiscard?.deliveryId === expected.currentDeliveryId
    || saved.invalidDeliveryArchives?.[expected.currentDeliveryId]
    || Object.values(saved.deliveryScopes).some(slot => slot.currentDeliveryId))) {
    fail("DELIVERY_RECOVERY_MISMATCH", "Original document or delivery ownership is not confirmed.");
  }
  if (!provider || typeof saved.currentDeliveryId !== "string" || !saved.lastBoundRunId?.startsWith("prep_")
    || saved.currentDeliveryId !== expected?.currentDeliveryId || saved.lastBoundSessionId !== expected?.sessionId
    || saved.lastBoundRunId !== expected?.runId
    || (saved.tabId !== expected?.tabId && !alreadyMoved && !(relocate && (saved.tabId === null || completed !== null)))
    || (saved.completedDelivery === null ? saved.conversationUrl !== provider.rootUrl || saved.conversationId !== null
      : saved.conversationUrl !== expected.conversationUrl || saved.conversationId !== expected.conversationId)
    || !expected.conversationId || provider.conversationIdFromUrl(expected.conversationUrl) !== expected.conversationId
    || provider.canonicalize(expected.conversationUrl) !== expected.conversationUrl) {
    fail("DELIVERY_RECOVERY_MISMATCH", "?먮낯 ?꾩넚怨?蹂듦뎄 ??곸씠 ?쇱튂?섏? ?딆뒿?덈떎.");
  }
  const identity = { requestId:saved.currentDeliveryId, controllerMessageId:saved.currentDeliveryId, runId:saved.lastBoundRunId };
  if (completed !== null) {
    const prior = completed.binding;
    if (completed.turnId !== saved.currentDeliveryId || prior?.sessionId !== saved.lastBoundSessionId
      || prior?.runId !== saved.lastBoundRunId || prior?.bindingStatus !== "BOUND"
      || prior?.conversationUrl !== expected.conversationUrl || prior?.conversationId !== expected.conversationId
      || (saved.tabId !== null && prior?.tabId !== saved.tabId)
      || completed.confidence !== "CONFIRMED_BY_UI_STATE"
      || !completed.evidence?.userMessageId || !completed.evidence?.assistantMessageId
      || completed.evidence.responseAssociation !== "DIRECT_DOM_ORDER"
      || (pinned && (completed.evidence.userMessageId !== expected.userMessageId
        || completed.evidence.assistantMessageId !== expected.assistantMessageId))) {
      fail("DELIVERY_RECOVERY_MISMATCH", "Stored response ownership is not confirmed.");
    }
    assertRelaySafeCompletion({ ...completed, text:completed.rawText }, captureTurnBinding({ ...saved,
      tabId:prior.tabId, windowId:prior.windowId, documentId:prior.documentId, frameId:prior.frameId,
      conversationUrl:prior.conversationUrl, conversationId:prior.conversationId, bindingStatus:"BOUND" }, identity));
  }
  let target = null;
  const sourceTabId = closedTabHandoff ? expected.tabId : saved.tabId;
  if (sourceTabId !== null) {
    try { target = await tabs.get(sourceTabId); }
    catch (error) {
      if (!relocate || (replacement && !/^No tab with id: \d+\.?$/u.test(error?.message ?? ""))) throw error;
    }
  }
  if (replacement && target && target.id !== replacement.tabId) {
    fail("DELIVERY_RECOVERY_UNCONFIRMED", "The original tab still exists.");
  }
  const findUniqueTarget = async () => {
    const candidates = await tabs.query({ url:provider.urlPatterns });
    if (candidates.some(tab => tab.id === sourceTabId)) {
      fail("DELIVERY_RECOVERY_UNCONFIRMED", "The original tab is still listed but cannot be inspected.");
    }
    const matches = candidates.filter(tab => provider.canonicalize(tab.url) === expected.conversationUrl
      && provider.conversationIdFromUrl(tab.url) === expected.conversationId);
    recoveryLog("TAB_LOOKUP", { savedTabId:saved.tabId, candidateCount:candidates.length,
      matchCount:matches.length, matchingTabIds:matches.map(tab => tab.id) });
    if (matches.length !== 1) fail("DELIVERY_RECOVERY_UNCONFIRMED", "A unique original conversation tab is required.");
    return matches[0];
  };
  if (!target && relocate) target = await findUniqueTarget();
  if (!target) fail("DELIVERY_RECOVERY_UNCONFIRMED", "The original conversation tab is unavailable.");
  if (replacement && (target.id !== replacement.tabId || target.windowId !== replacement.windowId)) {
    fail("DELIVERY_RECOVERY_UNCONFIRMED", "The selected replacement tab changed.");
  }
  if (Object.values(saved.deliveryScopes).some(slot => slot.currentDeliveryId
    && (slot.tabId === target.id || slot.conversationUrl === expected.conversationUrl))) {
    fail("DELIVERY_RECOVERY_MISMATCH", "Another delivery owns the target tab or conversation.");
  }
  const checkPage = async () => {
    const tab = await tabs.get(target.id), page = await readDeliveryPage(tabs, target.id);
    const expectedDocumentId = pinned ? (replacement ?? expected).documentId : null;
    const observedDocumentId = page?.documentId ?? null;
    const checks = {
      tabId:tab.id === target.id, windowId:tab.windowId === target.windowId,
      savedWindow:relocate || tab.windowId === saved.windowId,
      tabUrl:provider.canonicalize(tab.url) === expected.conversationUrl,
      pageOk:Boolean(page?.ok), ready:page?.ready === true,
      idle:page?.busy === false, generationStopped:page?.generating === false,
      pageUrl:page?.url === expected.conversationUrl, conversationId:page?.conversationId === expected.conversationId,
      documentId:typeof observedDocumentId === "string" && Boolean(observedDocumentId)
        && (!pinned || observedDocumentId === expectedDocumentId), frameId:page?.frameId === 0,
    };
    const failedChecks = Object.keys(checks).filter(key => !checks[key]);
    recoveryLog("CHECK_PAGE", { tabId:tab.id, targetId:target.id, tabWindowId:tab.windowId,
      targetWindowId:target.windowId, checks, failedChecks,
      ...(pinned ? { documentTokens:{ stored:saved.documentId, expected:expectedDocumentId, observed:observedDocumentId } } : {}) });
    if (failedChecks.length) {
      fail("DELIVERY_RECOVERY_UNCONFIRMED", "?먮옒 ??붿? ?앹꽦 醫낅즺瑜??뺤씤?섏? 紐삵뻽?듬땲??");
    }
    return page;
  };
  const page = await checkPage();
  const binding = { sessionId:saved.lastBoundSessionId, runId:saved.lastBoundRunId,
    tabId:target.id, windowId:target.windowId, documentId:page.documentId, frameId:0,
    conversationUrl:expected.conversationUrl, conversationId:expected.conversationId, bindingStatus:"BOUND", title:null };
  const frozen = captureTurnBinding({ ...saved, ...binding, bindingStatus:"BOUND" },
    { requestId:saved.currentDeliveryId, controllerMessageId:saved.currentDeliveryId, runId:saved.lastBoundRunId });
  if (completed !== null && completed.binding.tabId === binding.tabId && completed.binding.windowId === binding.windowId
    && completed.binding.documentId === binding.documentId && completed.binding.frameId === binding.frameId) {
    assertRelaySafeCompletion({ ...completed, text:completed.rawText }, frozen);
    return saved;
  }
  recoveryLog("RECHECK_SEND", { tabId:target.id });
  const result = await tabs.sendMessage(target.id, { type:"agent.recheck", payload:{
    recoverSubmitted:true, controllerMessageId:saved.currentDeliveryId, runId:saved.lastBoundRunId,
    expectedConversationUrl:binding.conversationUrl, expectedConversationId:binding.conversationId,
    expectedDocumentId:binding.documentId, expectedFrameId:0,
    ...(pinned ? { userMessageId:expected.userMessageId, assistantMessageId:expected.assistantMessageId } : {}),
  } }, { frameId:0 });
  recoveryLog("RECHECK_RESULT", { tabId:target.id, ok:Boolean(result?.ok),
    code:typeof result?.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(result.code) ? result.code : null,
    error:typeof result?.error === "string" ? result.error.slice(0, 500) : null,
    details:result?.details && typeof result.details === "object" ? result.details : null });
  if (!result?.ok) fail(result?.code ?? "RESPONSE_RECHECK_FAILED", "?먮낯 留덉빱? ?묐떟??寃利앺븯吏 紐삵뻽?듬땲??");
  assertRelaySafeCompletion(result, frozen);
  if (result.confidence !== "CONFIRMED_BY_UI_STATE" || !result.evidence?.userMessageId || !result.evidence?.assistantMessageId
    || result.evidence.responseAssociation !== "DIRECT_DOM_ORDER"
    || (pinned && (result.evidence.userMessageId !== expected.userMessageId
      || result.evidence.assistantMessageId !== expected.assistantMessageId))) {
    fail("AMBIGUOUS_COMPLETION", "?먮낯 ?붿껌怨??묐떟??吏곸젒 洹?띿씠 ?꾩슂?⑸땲??");
  }
  if (completed !== null && (result.text !== completed.rawText
    || result.evidence.userMessageId !== completed.evidence.userMessageId
    || result.evidence.assistantMessageId !== completed.evidence.assistantMessageId)) {
    fail("DELIVERY_RECOVERY_MISMATCH", "The response differs from the stored original response.");
  }
  if ((await checkPage()).documentId !== binding.documentId) fail("WEB_DOCUMENT_CHANGED", "寃利?以?臾몄꽌媛 蹂寃쎈릱?듬땲??");
  if (closedTabHandoff && (await findUniqueTarget()).id !== binding.tabId) {
    fail("DELIVERY_RECOVERY_UNCONFIRMED", "The selected replacement tab changed.");
  }
  Object.assign(binding, { lastObservedUserMessageId:result.evidence.userMessageId,
    lastObservedAssistantMessageId:result.evidence.assistantMessageId });
  const completedDelivery = { turnId:saved.currentDeliveryId, binding, rawText:result.text,
    confidence:result.confidence, confidenceReason:result.confidenceReason ?? null,
    evidence:replacement ? { ...result.evidence, recoveryRebinding:{
      from:documentBinding(expected), to:documentBinding(binding) } } : result.evidence,
    trace:createSuccessTrace(saved.currentDeliveryId, binding) };
  return store.updateIf(Object.fromEntries(["currentDeliveryId", "lastBoundSessionId", "lastBoundRunId", "tabId", "windowId",
    "documentId", "frameId", "conversationUrl", "conversationId", "bindingStatus", "webProvider", "completedDelivery",
    "deliveryScopes", ...(pinned ? ["lastAcknowledgedDelivery", "lastDeliveryDiscard", "invalidDeliveryArchives"] : [])]
    .map(key => [key,saved[key]])), {
    tabId:binding.tabId, windowId:binding.windowId,
    conversationUrl:binding.conversationUrl, conversationId:binding.conversationId, documentId:binding.documentId,
    frameId:0, bindingStatus:"BOUND", bindingError:null, completedDelivery,
    lastObservedUserMessageId:binding.lastObservedUserMessageId, lastObservedAssistantMessageId:binding.lastObservedAssistantMessageId,
  });
}

function stableStringify(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  const keys = Object.keys(v).sort();
  return "{" + keys.map(k => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}
function recoverySnapshot(state) {
  const cd = state?.completedDelivery ?? null;
  const slots = state?.deliveryScopes && typeof state.deliveryScopes === "object"
    ? Object.keys(state.deliveryScopes).sort().map(k => [k, state.deliveryScopes[k]?.currentDeliveryId ?? null])
    : [];
  return JSON.stringify([
    state?.currentDeliveryId ?? null,
    state?.lastBoundSessionId ?? null,
    state?.lastBoundRunId ?? null,
    state?.tabId ?? null,
    state?.windowId ?? null,
    state?.documentId ?? null,
    state?.frameId ?? null,
    state?.conversationUrl ?? null,
    state?.conversationId ?? null,
    state?.bindingStatus ?? null,
    state?.webProvider ?? null,
    cd?.turnId ?? null,
    cd?.binding?.tabId ?? null,
    cd?.binding?.documentId ?? null,
    cd?.binding?.conversationUrl ?? null,
    cd?.binding?.conversationId ?? null,
    cd?.confidence ?? null,
    cd?.rawText?.length ?? null,
    slots
  ]);
}

export async function inspectSubmittedRoot(message, { tabs, store, turnGate, send, errorPayload, deliveryDetails }) {
  let reservation, reply;
  try {
    reservation = turnGate.reserve(message.requestId);
    const recovered = await recoverSubmittedRoot({ tabs, store, expected:message.payload.recoverSubmitted });
    const payload = await deliveryDetails(recovered);
    if (recoverySnapshot(await store.read()) !== recoverySnapshot(recovered)) {
      fail("DELIVERY_RECOVERY_MISMATCH", "Delivery ownership changed while preparing the reply.");
    }
    reply = { type:"web.delivery.inspected", requestId:message.requestId, payload };
  } catch (error) {
    reply = { type:"web.session.error", requestId:message.requestId, payload:errorPayload(error) };
  } finally { if (reservation) turnGate.release(reservation); }
  if (reply.type === "web.delivery.inspected") reply.payload.extensionBusy = turnGate.active;
  // One send attempt; transport failure must not cause a second response.
  return send(reply);
}

export async function closedBootstrapRootTabs(error, { bootstrap, tabId, tabs, provider }) {
  if (!bootstrap) throw error;
  const candidates = await tabs.query({ url:provider.urlPatterns });
  if (candidates.some(candidate => candidate.id === tabId)) throw error;
  return candidates.filter(candidate => provider.canonicalize(candidate.url) === provider.rootUrl)
    .map(candidate => ({ tabId:candidate.id, windowId:candidate.windowId, url:candidate.url }));
}

async function recaptureSavedPlain(saved, { chrome, tabs = chrome?.tabs, store, persistRecovered }) {
  const provider = resolveStoredWebTargetProvider(saved);
  const { completedDelivery:completed, conversationUrl, conversationId } = saved;
  if (!provider || !conversationId || provider.conversationIdFromUrl(conversationUrl) !== conversationId
    || provider.canonicalize(conversationUrl) !== conversationUrl) {
    fail("DELIVERY_RECOVERY_MISMATCH", "The exact original conversation is unavailable.");
  }
  const snapshot = Object.fromEntries(["currentDeliveryId","lastBoundSessionId","lastBoundRunId","conversationUrl",
    "conversationId","tabId","windowId","documentId","frameId","completedDelivery","deliveryScopes","lastAcknowledgedDelivery","lastDeliveryDiscard","invalidDeliveryArchives",
    "controllerUrl","extensionIdentity"].map(key => [key,saved[key]]));
  const checkOwner = async () => {
    const current = await store.read();
    if (Object.entries(snapshot).some(([key, value]) => stableStringify(current[key]) !== stableStringify(value))) {
      fail("DELIVERY_RECOVERY_MISMATCH", "The saved delivery changed during recapture.");
    }
  };
  const matches = async () => (await tabs.query({ url:provider.urlPatterns }))
    .filter(tab => provider.canonicalize(tab.url ?? tab.pendingUrl) === conversationUrl);
  const occupied = tabId => Object.entries(saved.deliveryScopes ?? {}).some(([sessionId,slot]) =>
    sessionId !== saved.lastBoundSessionId && slot.currentDeliveryId
      && ((Number.isSafeInteger(tabId) && slot.tabId === tabId) || slot.conversationUrl === conversationUrl));
  let candidates = await matches();
  if (candidates.length > 1 || occupied(candidates[0]?.id ?? null)) {
    fail("DELIVERY_RECOVERY_MISMATCH", "Another owner or duplicate tab overlaps the original conversation.");
  }
  await checkOwner();
  const target = candidates[0] ?? await tabs.create({ url:conversationUrl, active:false });
  const createdByBridge = candidates.length === 0;
  const deadline = Date.now() + 9_000;
  let page;
  do {
    page = await readDeliveryPage(tabs,target.id);
    if (page?.ready === true) break;
    await new Promise(resolve => setTimeout(resolve,200));
  } while (Date.now() < deadline);
  const exactPage = value => value?.ok === true && value.ready === true && value.busy === false && value.generating === false
    && value.url === conversationUrl && value.conversationId === conversationId && value.frameId === 0
    && typeof value.documentId === "string" && value.documentId.length > 0;
  if (!exactPage(page)) fail("DELIVERY_RECOVERY_UNCONFIRMED", "The original conversation did not become idle and ready.");
  if (createdByBridge) {
    if (!await rememberPreparationTab(chrome, target, saved.lastBoundSessionId)) {
      fail("PREPARATION_TAB_OWNERSHIP_UNAVAILABLE", "The recovery tab could not be assigned a managed owner.");
    }
    if (/^web_(?:plain|query)_/u.test(saved.lastBoundSessionId ?? "")) {
      const observed = await readDeliveryPage(tabs, target.id);
      if (!exactPage(observed) || observed.documentId !== page.documentId) {
        fail("WEB_DOCUMENT_CHANGED", "The recovery document changed before ownership registration.");
      }
      await checkOwner();
      await registerCreatedReviewDocument(chrome, target, saved.lastBoundSessionId, page.documentId);
    }
  }
  const result = await tabs.sendMessage(target.id, { type:"agent.recheck", payload:{
    captureSavedPlainResponse:true, captureId:crypto.randomUUID(), expectedConversationUrl:conversationUrl,
    expectedConversationId:conversationId, expectedDocumentId:page.documentId, expectedFrameId:0,
    userMessageId:completed.evidence.userMessageId, assistantMessageId:completed.evidence.assistantMessageId,
  } }, { frameId:0 });
  const capture = result?.capture;
  if (!result?.ok || capture?.documentId !== page.documentId || capture.conversationId !== conversationId
    || capture.extracted !== completed.rawText || capture.userMessageId !== completed.evidence.userMessageId
    || capture.assistantMessageId !== completed.evidence.assistantMessageId) {
    fail(result?.code ?? "DELIVERY_RECOVERY_MISMATCH", "The original message pair or response bytes did not match.");
  }
  const after = await readDeliveryPage(tabs,target.id);
  candidates = await matches();
  if (!exactPage(after) || after.documentId !== page.documentId || candidates.length !== 1 || candidates[0].id !== target.id) {
    fail("WEB_DOCUMENT_CHANGED", "The evidence source changed during recapture.");
  }
  await checkOwner();
  const receipt = await persistRecovered(capture,saved,target.id);
  if (receipt?.status !== "PERSISTED" || receipt.captureId !== capture.captureId
    || receipt.phase !== "COMPLETED" || receipt.deliveryId !== completed.turnId) {
    fail(receipt?.code ?? "EVIDENCE_STORAGE_UNCONFIRMED", "The exact response has no persistence receipt.");
  }
  const binding = { ...completed.binding, tabId:target.id, windowId:target.windowId ?? null,
    documentId:page.documentId, frameId:0, conversationUrl, conversationId };
  const scopes = { ...(saved.deliveryScopes ?? {}), [saved.lastBoundSessionId]:{
    ...(saved.deliveryScopes?.[saved.lastBoundSessionId] ?? {}), lastBoundRunId:saved.lastBoundRunId,
    tabId:target.id, windowId:target.windowId ?? null, documentId:page.documentId,
    conversationUrl, conversationId,
  } };
  return store.updateIf(snapshot, { tabId:target.id, windowId:target.windowId ?? null, documentId:page.documentId,
    frameId:0, bindingStatus:"BOUND", deliveryScopes:scopes,
    completedDelivery:{ ...completed, binding, evidence:{ ...completed.evidence, documentId:page.documentId,
      frameId:0, conversationUrl, conversationId }, decisionEvidence:receipt } });
}

export async function refreshCompletedDelivery(message, { chrome, store, turnGate, send, errorPayload,
  ExtensionOperationError, deliveryDetails, persistRecovered }) {
  let reservation;
  try {
    reservation = turnGate.reserve(message.requestId);
    const saved = await store.read();
    let completed = saved.completedDelivery;
    const plain = saved.lastBoundRunId?.startsWith("plain_") === true;
    const scope = saved.deliveryScopes?.[saved.lastBoundSessionId];
    const plainIdentityValid = !plain || (message.payload?.adoptManualFollowup !== true
      && completed?.binding?.runId === saved.lastBoundRunId
      && completed?.binding?.sessionId === saved.lastBoundSessionId
      && completed?.binding?.conversationId === saved.conversationId
      && typeof completed?.rawText === "string"
      && typeof completed?.evidence?.userMessageId === "string"
      && typeof completed?.evidence?.assistantMessageId === "string"
      && saved.lastObservedUserMessageId === completed.evidence.userMessageId
      && saved.lastObservedAssistantMessageId === completed.evidence.assistantMessageId
      && (!scope || (scope.currentDeliveryId === completed.turnId && scope.lastBoundRunId === saved.lastBoundRunId))
      && saved.lastAcknowledgedDelivery?.deliveryId !== completed?.turnId
      && saved.lastDeliveryDiscard?.deliveryId !== completed?.turnId
      && !saved.invalidDeliveryArchives?.[completed?.turnId]);
    if (!completed || completed.turnId !== saved.currentDeliveryId
      || (!saved.lastBoundRunId?.startsWith("prep_") && !plain) || !plainIdentityValid) {
      throw new ExtensionOperationError("RESPONSE_RECHECK_UNAVAILABLE", "?ㅼ떆 ?뺤씤??以鍮??묐떟???놁뒿?덈떎.");
    }
    if (plain && persistRecovered) {
      await recaptureSavedPlain(saved,{ chrome, tabs:chrome.tabs,store,persistRecovered });
    } else {
    const captureId = plain ? (completed.evidenceRecoveryCaptureId ?? crypto.randomUUID()) : null;
    if (plain && !completed.evidenceRecoveryCaptureId) {
      completed = { ...completed, evidenceRecoveryCaptureId:captureId };
      await store.update({ completedDelivery:completed });
    }
    const result = await chrome.tabs.sendMessage(saved.tabId, { type:"agent.recheck", payload:{
      expectedConversationUrl:saved.conversationUrl, expectedConversationId:saved.conversationId,
      expectedDocumentId:saved.documentId, expectedFrameId:saved.frameId,
      runId:saved.lastBoundRunId, controllerMessageId:completed.turnId,
      userMessageId:completed.evidence?.userMessageId, assistantMessageId:completed.evidence?.assistantMessageId,
      ...(captureId ? { captureId } : {}),
      allowManualFollowup:message.payload?.adoptManualFollowup === true,
    } });
    if (!result?.ok) throw new ExtensionOperationError(result?.code ?? "RESPONSE_RECHECK_FAILED", result?.error ?? "?묐떟 ?ы솗?몄뿉 ?ㅽ뙣?덉뒿?덈떎.");
    const current = await store.read();
    if (current.currentDeliveryId !== completed.turnId || current.lastBoundSessionId !== saved.lastBoundSessionId) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "?ы솗??以??꾩넚 ??곸씠 蹂寃쎈릱?듬땲??");
    }
    const currentScope = current.deliveryScopes?.[saved.lastBoundSessionId];
    if (plain && (current.lastBoundRunId !== saved.lastBoundRunId || current.tabId !== saved.tabId
      || current.documentId !== saved.documentId || current.conversationId !== saved.conversationId
      || current.lastObservedUserMessageId !== completed.evidence.userMessageId
      || current.lastObservedAssistantMessageId !== completed.evidence.assistantMessageId
      || (currentScope && (currentScope.currentDeliveryId !== completed.turnId
        || currentScope.lastBoundRunId !== saved.lastBoundRunId))
      || current.lastAcknowledgedDelivery?.deliveryId === completed.turnId
      || current.lastDeliveryDiscard?.deliveryId === completed.turnId
      || current.invalidDeliveryArchives?.[completed.turnId]
      || current.completedDelivery?.rawText !== completed.rawText
      || current.completedDelivery?.evidence?.userMessageId !== completed.evidence.userMessageId
      || current.completedDelivery?.evidence?.assistantMessageId !== completed.evidence.assistantMessageId
      || result.text !== completed.rawText
      || result.evidence?.userMessageId !== completed.evidence.userMessageId
      || result.evidence?.assistantMessageId !== completed.evidence.assistantMessageId
      || result.evidence?.conversationId !== saved.conversationId
      || result.evidence?.documentId !== saved.documentId
      || result.decisionEvidence?.status !== "PERSISTED"
      || result.decisionEvidence?.phase !== "COMPLETED"
      || result.decisionEvidence?.deliveryId !== completed.turnId)) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "Original Plain response receipt did not match.");
    }
    const adoptedManualFollowup = result.evidence?.responseAssociation === "EXPLICIT_MANUAL_FOLLOWUP";
    await store.update({
      ...(adoptedManualFollowup ? { lastObservedUserMessageId:result.evidence.userMessageId,
        lastObservedAssistantMessageId:result.evidence.assistantMessageId } : {}),
      completedDelivery:{ ...completed, rawText:result.text, confidence:result.confidence,
        confidenceReason:result.confidenceReason ?? null, evidence:result.evidence,
        ...(plain ? { decisionEvidence:result.decisionEvidence } : {}),
        ...(adoptedManualFollowup ? { adoption:{ type:"EXPLICIT_MANUAL_FOLLOWUP",
          originalAssistantMessageId:result.evidence.originalAssistantMessageId,
          userMessageId:result.evidence.userMessageId, assistantMessageId:result.evidence.assistantMessageId } } : {}),
      },
    });
    }
  } catch (error) {
    send({ type:"web.session.error", requestId:message.requestId, payload:errorPayload(error) });
    return;
  } finally { if (reservation) turnGate.release(reservation); }
  send({ type:"web.delivery.inspected", requestId:message.requestId, payload:await deliveryDetails(await store.read()) });
}

// Recover a dispatched sequential-query turn only from its one canonical conversation.
// The response is captured by the content agent's exact adjacent-message path; this never sends.
export async function recoverSubmittedQueryResponse(message, { chrome, store, turnGate, send, errorPayload,
  ExtensionOperationError, deliveryDetails, persistRecovered }) {
  let reservation;
  try {
    reservation = turnGate.reserve(message.requestId);
    const expected = message.payload?.recoverQuery;
    const saved = await store.read();
    if (!expected || !/^query_[a-f0-9-]{36}$/u.test(saved.lastBoundRunId ?? "")
      || saved.lastBoundRunId !== expected.runId || saved.lastBoundSessionId !== expected.sessionId
      || saved.currentDeliveryId !== expected.turnId || expected.runId !== saved.lastBoundRunId
      || !/^plain_turn_[a-f0-9-]{36}$/u.test(expected.turnId ?? "")
      || saved.lastAcknowledgedDelivery?.deliveryId === expected.turnId
      || saved.lastDeliveryDiscard?.deliveryId === expected.turnId
      || (saved.completedDelivery && saved.completedDelivery.turnId !== expected.turnId)
      || saved.invalidDeliveryArchives?.[expected.turnId]) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "The dispatched query owner is no longer eligible for response recovery.");
    }
    const identity = expected.userMessageIdentity;
    const validUserMessageIdentity = identity && identity.id === expected.userMessageId
      && typeof identity.id === "string" && identity.id.length > 0 && identity.id.length <= 256
      && !/[\u0000-\u001f\u007f]/u.test(identity.id)
      && identity.provider === saved.webProvider && identity.contentScriptInstanceId === expected.priorDocumentId
      && ["PROVIDER_STABLE", "DOCUMENT_LOCAL"].includes(identity.kind)
      && (identity.kind !== "DOCUMENT_LOCAL" || identity.matchPolicy === "EXACT_PROMPT_UNIQUE_PAIR")
      && /^[a-f0-9]{64}$/u.test(expected.expectedUserBodySha256 ?? "")
      && Number.isSafeInteger(expected.expectedUserBodyUtf8Bytes) && expected.expectedUserBodyUtf8Bytes > 0;
    if (!validUserMessageIdentity) throw new ExtensionOperationError("QUERY_MESSAGE_IDENTITY_UNCONFIRMED",
      "The user message identifier lacks a valid provider, document, or prompt-fingerprint proof.");
    if (saved.completedDelivery?.turnId === expected.turnId
      && saved.completedDelivery.evidence?.decisionEvidence?.status === "PERSISTED") {
      send({ type:"web.delivery.inspected", requestId:message.requestId, payload:await deliveryDetails(saved) });
      return;
    }
    const provider = resolveStoredWebTargetProvider(saved);
    const conversationUrl = provider?.canonicalize(expected.conversationUrl);
    const conversationId = provider?.conversationIdFromUrl(conversationUrl);
    const exactSavedConversation = conversationUrl === saved.conversationUrl && conversationId === saved.conversationId;
    const selected = expected.recoveryTarget;
    const detachedRoot = selected?.detachedRoot===true && saved.webProvider==="CHATGPT_WEB"
      && identity.kind==="PROVIDER_STABLE" && saved.bindingStatus==="NEEDS_REBIND"
      && saved.conversationUrl===provider?.rootUrl && saved.conversationId===null && !saved.completedDelivery
      && saved.tabId===null && saved.windowId===null && saved.documentId===null && saved.frameId===null
      && Number.isSafeInteger(selected.windowId) && Number.isSafeInteger(expected.priorTabId)
      && /^[a-f0-9-]{36}$/u.test(expected.priorDocumentId ?? "")
      && !saved.acknowledgedDeliveries?.some(item=>item.deliveryId===expected.turnId);
    const exactPendingRootOwner = saved.conversationUrl === provider?.rootUrl && saved.conversationId === null
      && ["ROOT_READY", "AMBIGUOUS"].includes(saved.bindingStatus)
      && Number.isSafeInteger(expected.priorTabId) && saved.tabId === expected.priorTabId
      && /^[a-f0-9-]{36}$/u.test(expected.priorDocumentId ?? "")
      && saved.documentId === expected.priorDocumentId && saved.frameId === 0;
    if (!provider || conversationUrl !== expected.conversationUrl || conversationId !== expected.conversationId
      || (selected?.detachedRoot ? !detachedRoot : !exactSavedConversation && !exactPendingRootOwner)
      || Object.entries(saved.deliveryScopes ?? {}).some(([id, slot]) => id !== saved.lastBoundSessionId
        && slot.currentDeliveryId && (slot.conversationUrl === conversationUrl || slot.tabId === expected.priorTabId))) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "The exact query conversation has conflicting ownership.");
    }
    const candidates = (await chrome.tabs.query({ url:provider.urlPatterns }))
      .filter(tab => tab.incognito !== true && provider.canonicalize(tab.url ?? tab.pendingUrl) === conversationUrl);
    if (candidates.length !== 1) throw new ExtensionOperationError(candidates.length ? "AMBIGUOUS" : "TAB_NOT_FOUND",
      "A unique canonical conversation tab is required for query recovery.");
    const target = candidates[0];
    const page = await readDeliveryPage(chrome.tabs, target.id);
    if (page?.ok !== true || page.ready !== true || page.busy !== false || page.generating !== false
      || page.url !== conversationUrl || page.conversationId !== conversationId || page.frameId !== 0
      || typeof page.documentId !== "string" || !page.documentId) {
      throw new ExtensionOperationError("QUERY_RECOVERY_PAGE_NOT_READY", "The original conversation is not idle and readable.");
    }
    if (!["chatgpt-stable-pair","claude-pair","exact-pair"].includes(provider.recovery)
      || (provider.recovery === "chatgpt-stable-pair" && identity.kind !== "PROVIDER_STABLE")) {
      throw new ExtensionOperationError("QUERY_MESSAGE_IDENTITY_UNCONFIRMED", "Recovery policy does not allow this identity.");
    }
    // Chrome injection document IDs and content-script instance IDs are distinct.
    // Use the same content-script identity for the page, pair and capture.
    const tab = await chrome.tabs.get(target.id);
    if (selected && (selected.tabId !== target.id || selected.frameId !== page.frameId
      || selected.documentId !== page.documentId || tab.pendingUrl || tab.url !== conversationUrl
      || (selected.windowId != null && selected.windowId !== tab.windowId)
      || Object.entries(saved.deliveryScopes ?? {}).some(([id,slot])=>id!==saved.lastBoundSessionId
        && slot.currentDeliveryId && slot.tabId===target.id)))
      throw new ExtensionOperationError("QUERY_RECOVERY_TARGET_CHANGED","Selected recovery document changed.");
    const reuse = (!expected.inspectPromptOnly || expected.verifyApproval) && provider.provider === "CHATGPT_WEB"
      && expected.promptApprovals?.find(a=>a.anchor);
    if (reuse) {
      const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(conversationUrl));
      const route = [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
      if (reuse.anchor.route !== route || reuse.anchor.userId !== identity.id || !reuse.anchor.assistantId
        || tab.pendingUrl || tab.url !== conversationUrl || !reuse.anchor.body)
        throw new ExtensionOperationError("QUERY_APPROVED_TARGET_CHANGED","Reviewed query target changed.");
    }
    let pilotApproval = reuse || null;
    const reviewed = reuse?.anchor?.body;
    const readPair = promptCopy => chrome.tabs.sendMessage(target.id, {type:"agent.provider-recovery-pair", payload:{
      promptCopy, reviewedTurn:Boolean(reuse), inspectPromptOnly:expected.inspectPromptOnly===true && !reuse,
      recoveryPolicy:provider.recovery, expectedUrl:conversationUrl, expectedConversationId:conversationId,
      expectedDocumentId:page.documentId, expectedFrameId:0, userMessageId:expected.userMessageId,
      userMessageIdentity:expected.userMessageIdentity, expectedUserBodySha256:reviewed?.sha256 ?? pilotApproval?.sha256 ?? expected.expectedUserBodySha256,
      expectedUserBodyUtf8Bytes:reviewed?.utf8Bytes ?? pilotApproval?.utf8Bytes ?? expected.expectedUserBodyUtf8Bytes,
      allowDocumentLocalRebind:expected.allowDocumentLocalRebind === true,
    }}, {frameId:0});
    let promptCopy = null;
    let pairBinding = await readPair(null);
    const initial = pairBinding?.selection;
    const matchesSelection = result => {
      const selected = result?.selection;
      if (!initial || !selected) return !initial && !selected && result?.messageCount === 2;
      return provider.provider === "CHATGPT_WEB" && identity.kind === "PROVIDER_STABLE"
        && selected.userId === identity.id && selected.assistantId && selected.assistantId !== identity.id
        && Number.isSafeInteger(selected.messageCount) && Number.isSafeInteger(selected.index)
        && selected.index >= 0 && selected.index + 1 < selected.messageCount
        && ["userId","assistantId","index","messageCount"].every(key => selected[key] === initial[key]);
    };
    const returnReviewCopy = async (proof,text) => {
      const after = await readPair(null);
      const current = await store.read();
      const live = await chrome.tabs.get(target.id);
      if (((initial || after?.selection) && !matchesSelection(after))
        || after?.code!==pairBinding.code || after.witnessSha256!==pairBinding.witnessSha256
        || live.url!==conversationUrl || live.pendingUrl || live.windowId!==target.windowId
        || ["lastBoundRunId","lastBoundSessionId","currentDeliveryId","bindingStatus","documentId","tabId","frameId",
          "conversationUrl","deliveryScopes","lastAcknowledgedDelivery","lastDeliveryDiscard","completedDelivery"]
          .some(key=>JSON.stringify(current[key])!==JSON.stringify(saved[key])))
        throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED","Prompt or owner changed during inspection.");
      send({type:"web.delivery.inspected",requestId:message.requestId,payload:{queryCopy:{
        ...proof,text,runId:expected.runId,turnId:expected.turnId}}});
    };
    if (reuse && (!pairBinding?.ok || pairBinding.promptBodySource !== "APPROVED_TURN_DOM"
      || pairBinding.assistantMessageId !== reuse.anchor.assistantId))
      throw new ExtensionOperationError(pairBinding?.code ?? "QUERY_APPROVED_PAIR_CHANGED","Reviewed pair not confirmed.");
    if (expected.verifyApproval && !reuse)
      throw new ExtensionOperationError("QUERY_REVIEW_INVALID","Missing approved turn.");
    if (expected.inspectPromptOnly === true && !reuse) {
      if (pairBinding?.code==="QUERY_RECOVERY_ASSISTANT_MISSING")
        throw new ExtensionOperationError(pairBinding.code,"Prompt matched but no reply is visible.");
      if (provider.provider !== "CHATGPT_WEB" || identity.kind !== "PROVIDER_STABLE"
        || target.id !== (expected.inspectionTabId ?? expected.priorTabId) || tab.url !== conversationUrl || tab.pendingUrl
        || pairBinding?.code !== "QUERY_PROMPT_COPY_REQUIRED" || !/^[a-f0-9]{64}$/u.test(pairBinding.witnessSha256 ?? "")) {
        throw new ExtensionOperationError("QUERY_COPY_CHALLENGE_REQUIRED", "No stable mismatch to inspect.");
      }
      const {text,...proof} = await captureQueryPrompt(chrome,target.id,conversationUrl,expected.userMessageId,null,true);
      if (proof.status !== "CAPTURED" || !text) {
        throw new ExtensionOperationError(proof.reason ?? "QUERY_PROMPT_COPY_UNCONFIRMED","No prompt copy.");
      }
      await returnReviewCopy(proof,text);
      return;
    }
    if (!reuse && provider.provider === "CHATGPT_WEB" && pairBinding?.code === "QUERY_PROMPT_COPY_REQUIRED"
      && identity.kind === "PROVIDER_STABLE" && tab.url === conversationUrl && !tab.pendingUrl) {
      if (!/^[a-f0-9]{64}$/u.test(pairBinding.witnessSha256 ?? "")) {
        throw new ExtensionOperationError("QUERY_PROMPT_WITNESS_MISSING", "Missing user message witness.");
      }
      const {text,...proof} = await captureQueryPrompt(chrome, target.id, conversationUrl, expected.userMessageId,
        null, expected.reviewMismatch === true);
      promptCopy = proof;
      if (proof.status === "CAPTURED" && (proof.sha256 !== expected.expectedUserBodySha256
        || proof.utf8Bytes !== expected.expectedUserBodyUtf8Bytes)) {
        pilotApproval = expected.promptApprovals?.find(a=>a.sha256 === proof.sha256 && a.utf8Bytes === proof.utf8Bytes);
        if (!pilotApproval && expected.reviewMismatch === true && text) {
          await returnReviewCopy(proof,text);
          return;
        }
      }
      if (proof.status !== "CAPTURED" || (!pilotApproval && (proof.sha256 !== expected.expectedUserBodySha256
        || proof.utf8Bytes !== expected.expectedUserBodyUtf8Bytes))) {
        throw new ExtensionOperationError(proof.reason ?? "QUERY_PROMPT_COPY_UNCONFIRMED", "The original prompt copy was not confirmed.");
      }
      promptCopy.witnessSha256 = pairBinding.witnessSha256;
      pairBinding = await readPair(promptCopy);
    }
    const sameDocument = expected.priorDocumentId === page.documentId;
    const localIdentityProof = expected.userMessageIdentity.kind === "DOCUMENT_LOCAL"
      && (sameDocument ? pairBinding?.userMessageId === expected.userMessageId
        : expected.allowDocumentLocalRebind === true
          && pairBinding?.identityVerifiedBy === "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT")
      && pairBinding?.userMessageIdentity?.id === pairBinding?.userMessageId
      && (pairBinding?.identityVerifiedBy === "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"
        || pairBinding?.identityVerifiedBy === "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT")
      && pairBinding.userMessageIdentity?.kind === "DOCUMENT_LOCAL"
      && pairBinding.userMessageIdentity?.provider === provider.provider
      && pairBinding.userMessageIdentity?.contentScriptInstanceId === page.documentId
      && (pairBinding.identityVerifiedBy !== "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"
        || expected.allowDocumentLocalRebind === true);
    if ((pairBinding?.promptBodySource === "PROVIDER_USER_COPY" && !promptCopy)
      || tab.url !== conversationUrl || pairBinding?.ok !== true || pairBinding.documentId !== page.documentId
      || pairBinding.conversationId !== conversationId
      || (identity.kind === "PROVIDER_STABLE" && (pairBinding.userMessageId !== expected.userMessageId
        || pairBinding.userMessageIdentity?.kind !== "PROVIDER_STABLE"
        || pairBinding.userMessageIdentity.id !== expected.userMessageId
        || pairBinding.userMessageIdentity.provider !== provider.provider
        || pairBinding.userMessageIdentity.contentScriptInstanceId !== page.documentId
        || pairBinding.identityVerifiedBy !== "PROVIDER_STABLE_ID_AND_PROMPT"))
      || (expected.userMessageIdentity.kind === "DOCUMENT_LOCAL" && !localIdentityProof)
      || (pilotApproval && !reuse && pairBinding.promptBodySource !== "PROVIDER_USER_COPY")
      || pairBinding.promptFingerprint?.sha256 !== (reviewed?.sha256 ?? pilotApproval?.sha256 ?? expected.expectedUserBodySha256)
      || pairBinding.promptFingerprint?.utf8Bytes !== (reviewed?.utf8Bytes ?? pilotApproval?.utf8Bytes ?? expected.expectedUserBodyUtf8Bytes)
      || typeof pairBinding.assistantMessageId !== "string" || !pairBinding.assistantMessageId
      || pairBinding.association !== "DIRECT_DOM_ORDER" || !matchesSelection(pairBinding)
      || (initial && (pairBinding.messageCount !== initial.messageCount || pairBinding.assistantMessageId !== initial.assistantId))) {
      const code = /^[A-Z][A-Z0-9_]{1,79}$/u.test(pairBinding?.code ?? "") ? pairBinding.code : "QUERY_RECOVERY_PAIR_INVALID";
      throw new ExtensionOperationError(code, "The provider did not confirm the exact adjacent response pair.");
    }
    if (expected.inspectPromptOnly) {
      if ((await store.read()).currentDeliveryId!==expected.turnId || target.id!==expected.inspectionTabId)
        throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH","Inspection owner changed.");
      send({type:"web.delivery.inspected",requestId:message.requestId,payload:{verifiedReview:{
        reviewId:reuse.reviewId,turnId:expected.turnId,tabId:target.id,source:pairBinding.promptBodySource,
        sha256:pairBinding.promptFingerprint.sha256,utf8Bytes:pairBinding.promptFingerprint.utf8Bytes}}});
      return;
    }
    const { assistantMessageId, userMessageId:recoveredUserMessageId,
      userMessageIdentity:recoveredUserMessageIdentity, identityVerifiedBy, promptFingerprint } = pairBinding;
    const binding = { sessionId:saved.lastBoundSessionId, runId:saved.lastBoundRunId, tabId:target.id,
      windowId:target.windowId ?? null, documentId:page.documentId, frameId:0, conversationUrl, conversationId,
      title:typeof target.title === "string" ? target.title : null,
      bindingStatus:"BOUND", lastObservedUserMessageId:recoveredUserMessageId,
      lastObservedAssistantMessageId:assistantMessageId };
    const captureId = crypto.randomUUID();
    const captured = await chrome.tabs.sendMessage(target.id, { type:"agent.recheck", payload:{
      captureSavedPlainResponse:true, requireStablePair:Boolean(initial), captureId, promptFingerprint, promptCopy, reviewedTurn:Boolean(reuse), expectedConversationUrl:conversationUrl, expectedConversationId:conversationId,
      expectedDocumentId:page.documentId, expectedFrameId:0, runId:expected.runId, controllerMessageId:expected.turnId,
      userMessageId:recoveredUserMessageId, assistantMessageId,
    } }, { frameId:0 });
    const capture = captured?.capture;
    if (!captured?.ok || capture?.phase !== "COMPLETED" || capture.captureId !== captureId
      || capture.documentId !== page.documentId || capture.conversationId !== conversationId
      || (expected.userMessageIdentity.kind === "PROVIDER_STABLE" && capture.userMessageId !== expected.userMessageId)
      || (expected.userMessageIdentity.kind === "DOCUMENT_LOCAL" && capture.userMessageId !== recoveredUserMessageId)
      || capture.assistantMessageId !== assistantMessageId
      || (capture.responseAssociation ?? capture.observation?.responseAssociation) !== "DIRECT_DOM_ORDER"
      || typeof capture.extracted !== "string" || !capture.extracted.trim()
      || (capture.evidenceMode === "RESPONSE_ONLY" ? capture.pageHtml != null || !Array.isArray(capture.bodyHtml)
        || capture.bodyHtml.length !== 0 : typeof capture.pageHtml !== "string" || !capture.pageHtml)) {
      throw new ExtensionOperationError(captured?.code ?? "QUERY_RECOVERY_CAPTURE_INVALID", "The exact completed response evidence was not captured.");
    }
    if (saved.completedDelivery?.turnId === expected.turnId
      && (saved.completedDelivery.rawText !== capture.extracted
        || saved.completedDelivery.evidence?.userMessageId !== expected.userMessageId
        || saved.completedDelivery.evidence?.assistantMessageId !== assistantMessageId)) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "The recaptured response differs from the previously retained query response.");
    }
    const afterTabs = (await chrome.tabs.query({ url:provider.urlPatterns }))
      .filter(tab => tab.incognito !== true && provider.canonicalize(tab.url ?? tab.pendingUrl) === conversationUrl);
    const afterPage = await readDeliveryPage(chrome.tabs, target.id);
    if (afterTabs.length !== 1 || afterTabs[0].id !== target.id || afterPage?.documentId !== page.documentId
      || (selected && (afterTabs[0].windowId!==selected.windowId || afterTabs[0].pendingUrl))
      || afterPage.frameId !== 0 || afterPage.busy !== false || afterPage.ready !== true || afterPage.ok !== true
      || afterPage.generating !== false || afterPage.url !== conversationUrl || afterPage.conversationId !== conversationId) {
      throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED", "Conversation ownership changed during response capture.");
    }
    await store.bindSession({ lastBoundSessionId:binding.sessionId, lastBoundRunId:binding.runId,
      webProvider:saved.webProvider, tabId:binding.tabId, windowId:binding.windowId, documentId:binding.documentId,
      frameId:binding.frameId, conversationUrl:binding.conversationUrl, conversationId:binding.conversationId,
      bindingStatus:binding.bindingStatus, lastObservedUserMessageId:binding.lastObservedUserMessageId,
      lastObservedAssistantMessageId:binding.lastObservedAssistantMessageId, bindingError:null }, saved);
    const completedDelivery = { turnId:expected.turnId, binding, rawText:capture.extracted,
      confidence:"CONFIRMED_BY_UI_STATE", confidenceReason:"DIRECT_DOM_ORDER_CONFIRMED",
      evidence:{ documentId:page.documentId, frameId:0, userMessageId:recoveredUserMessageId,
        assistantMessageId, conversationUrl, conversationId, responseAssociation:"DIRECT_DOM_ORDER",
        promptFingerprint, promptBodySource:pairBinding.promptBodySource, userMessageIdentity:recoveredUserMessageIdentity,
        ...(pilotApproval ? {promptApproval:pilotApproval} : {}),
        identityVerifiedBy,
        decisionEvidence:null, savedResponseRecovery:true, recoveryCaptureId:captureId,
        responseTextSource:capture.observation?.responseTextSource,
        responseTextAccess:capture.observation?.responseTextAccess } };
    const owner = await store.read();
    await store.updateIf({ currentDeliveryId:expected.turnId, lastBoundSessionId:expected.sessionId,
      lastBoundRunId:expected.runId, tabId:target.id, documentId:page.documentId, conversationUrl, conversationId,
      completedDelivery:owner.completedDelivery }, { completedDelivery });
    const receipt = await persistRecovered(capture, { ...owner, ...binding, currentDeliveryId:expected.turnId,
      completedDelivery, controllerUrl:owner.controllerUrl, extensionIdentity:owner.extensionIdentity }, target.id);
    if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== expected.turnId
      || receipt.captureId !== captureId) throw new ExtensionOperationError(receipt?.code ?? "EVIDENCE_STORAGE_UNCONFIRMED",
      "The recovered response has no durable decision-evidence receipt.");
    // The storage receipt is authoritative only after it is attached to the
    // same durable owner record. ACK is a later operation and must not observe
    // an unreceipted completedDelivery.
    const persistedOwner = await store.read();
    if (persistedOwner.currentDeliveryId !== expected.turnId
      || persistedOwner.lastBoundRunId !== expected.runId
      || persistedOwner.lastBoundSessionId !== expected.sessionId
      || persistedOwner.tabId !== target.id || persistedOwner.documentId !== page.documentId
      || persistedOwner.conversationUrl !== conversationUrl || persistedOwner.conversationId !== conversationId
      || persistedOwner.completedDelivery?.turnId !== expected.turnId
      || persistedOwner.completedDelivery.rawText !== capture.extracted
      || persistedOwner.completedDelivery.evidence?.userMessageId !== recoveredUserMessageId
      || persistedOwner.completedDelivery.evidence?.assistantMessageId !== assistantMessageId
      || persistedOwner.completedDelivery.evidence?.decisionEvidence?.status === "PERSISTED") {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "The owner changed or already has a persistence receipt.");
    }
    const receiptedDelivery = { ...persistedOwner.completedDelivery,
      evidence:{ ...persistedOwner.completedDelivery.evidence, decisionEvidence:receipt }, decisionEvidence:receipt };
    await store.updateIf({ currentDeliveryId:expected.turnId, lastBoundRunId:expected.runId,
      lastBoundSessionId:expected.sessionId, tabId:target.id, documentId:page.documentId,
      conversationUrl, conversationId, completedDelivery:persistedOwner.completedDelivery },
    { completedDelivery:receiptedDelivery });
    const receiptCheck = await store.read();
    if (receiptCheck.currentDeliveryId !== expected.turnId
      || receiptCheck.completedDelivery?.evidence?.decisionEvidence?.captureId !== captureId
      || receiptCheck.completedDelivery?.decisionEvidence?.manifestSha256 !== receipt.manifestSha256
      || receiptCheck.completedDelivery.rawText !== capture.extracted) {
      throw new ExtensionOperationError("EVIDENCE_STORAGE_UNCONFIRMED", "The persistence receipt could not be re-read from the owner ledger.");
    }
    send({ type:"web.delivery.inspected", requestId:message.requestId, payload:await deliveryDetails(await store.read()) });
  } catch (error) {
    send({ type:"web.session.error", requestId:message.requestId, payload:errorPayload(error) });
  } finally { if (reservation) turnGate.release(reservation); }
}

export async function recoverBootstrapAfterNavigation({
  tabs,
  store,
  tab,
  reservedState,
  turnIdentity,
  payload,
  waitForContentScript,
  sleep,
}) {
  const provider = resolveStoredWebTargetProvider(reservedState);
  if (!provider) fail("WEB_PROVIDER_UNAVAILABLE", "The bootstrap Web provider is not registered.");
  const deadline = Date.now() + 30_000;
  let observed = null;
  let url = null;
  let id = null;
  while (Date.now() < deadline) {
    const current = await store.read();
    if (current.currentDeliveryId !== turnIdentity.requestId
      || current.lastBoundSessionId !== reservedState.lastBoundSessionId
      || current.lastBoundRunId !== reservedState.lastBoundRunId
      || current.tabId !== tab.id) {
      fail("TURN_BINDING_CHANGED", "??????꾪솚 以??꾩넚 identity媛 蹂寃쎈릺?덉뒿?덈떎.");
    }
    observed = await tabs.get(tab.id);
    url = provider.canonicalize(observed.url);
    id = provider.conversationIdFromUrl(url);
    if (id) break;
    await sleep(150);
  }
  if (!observed || !url || !id) {
    fail("NEW_CONVERSATION_TIMEOUT", "泥?硫붿떆吏 ?꾩넚 ?????二쇱냼媛 ?앹꽦?섏? ?딆븯?듬땲?? ?먮룞 ?ъ쟾?≫븯吏 ?딆뒿?덈떎.");
  }
  if (observed.windowId !== reservedState.windowId) {
    fail("TURN_BINDING_CHANGED", "????붽? ?먮옒 李쎄낵 ?ㅻⅨ ?꾩튂?먯꽌 ?대졇?듬땲??");
  }

  const page = await waitForContentScript(tab.id, 30_000, true);
  if (page.url !== url || page.conversationId !== id || typeof page.documentId !== "string" || page.frameId !== 0) {
    fail("WEB_DOCUMENT_CHANGED", "?????臾몄꽌???뺥솗??諛붿씤?⑹쓣 ?뺤씤?섏? 紐삵뻽?듬땲??");
  }
  const promoted = await store.update({
    conversationUrl: url, conversationId: id, documentId: page.documentId, frameId: page.frameId,
    bindingStatus: "BOUND", bindingError: null,
  });
  const frozenTurn = captureTurnBinding(promoted, turnIdentity);
  const result = await tabs.sendMessage(tab.id, {
    type: "agent.observeSubmittedPrompt",
    requestId: turnIdentity.requestId,
    payload: {
      controllerMessageId: turnIdentity.controllerMessageId,
      runId: turnIdentity.runId,
      expectedConversationUrl: url,
      expectedConversationId: id,
      expectedDocumentId: page.documentId,
      expectedFrameId: page.frameId,
      timeoutMs: payload.timeoutMs,
      preparationVersion: payload.preparationVersion,
      stableMs: payload.stableMs,
    },
  });
  return { result, frozenTurn };
}
