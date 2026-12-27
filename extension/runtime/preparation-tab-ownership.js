import { readDeliveryPage } from "./delivery-page.js";
import { canonicalChatGptUrl } from "./conversation.js";
import { CHATGPT_WEB_TARGET_PROVIDER, defaultWebTargetProviderRegistry } from "./provider-target.js";
import { ExtensionStateError } from "./storage.js";

const ownershipKey = tabId => `bridge-preparation-tab:${tabId}`;
async function persistOwnership(chromeApi, tabId, record) {
  try { await chromeApi.storage.local.set({ [ownershipKey(tabId)]:record }); }
  catch {
    throw new ExtensionStateError("PREPARATION_TAB_OWNERSHIP_WRITE_FAILED",
      "The Bridge tab ownership record could not be saved.", { tabId, sessionId:record.sessionId });
  }
}
const plainSession = sessionId => /^web_plain_[a-f0-9-]{36}_(?:JUDGE|CRITIC|WORKER)$/u.test(sessionId);
const querySession = sessionId => /^web_query_[a-f0-9-]{36}_(?:JUDGE|CRITIC)$/u.test(sessionId);
function roleOwner(sessionId) {
  const plain = /^web_plain_([a-f0-9-]{36})_(JUDGE|CRITIC|WORKER)$/u.exec(sessionId ?? "");
  if (plain) return { sessionId, runId:`plain_${plain[1]}`, role:plain[2], kind:"plain" };
  const query = /^web_query_([a-f0-9-]{36})_(JUDGE|CRITIC)$/u.exec(sessionId ?? "");
  return query ? { sessionId, runId:`query_${query[1]}`, role:query[2], kind:"query" } : null;
}
function roleRunId(sessionId) {
  const owner = roleOwner(sessionId);
  return owner?.runId ?? null;
}
const managedSession = sessionId => plainSession(sessionId)
  || querySession(sessionId)
  || /^web_(?:prep_[a-z0-9-]+|code_[a-z0-9-]+(?:_critic)?)$/iu.test(sessionId);

export async function rememberPreparationTab(chromeApi, tab, sessionId) {
  if (!managedSession(sessionId)) return false;
  if (!chromeApi.storage?.local) throw new ExtensionStateError("PREPARATION_TAB_OWNERSHIP_UNAVAILABLE",
    "Durable browser tab ownership storage is unavailable.", { tabId:tab?.id ?? null, sessionId });
  const key = ownershipKey(tab.id);
  try {
    await chromeApi.storage.local.set({ [key]:{ sessionId, windowId:tab.windowId, registeredAt:Date.now() } });
  } catch (cause) {
    throw new ExtensionStateError("PREPARATION_TAB_OWNERSHIP_WRITE_FAILED",
      "The new Bridge tab could not be registered as owned.",
      { tabId:tab?.id ?? null, windowId:tab?.windowId ?? null, sessionId, cause:cause?.message ?? null });
  }
  return true;
}

export async function forgetPreparationTab(chromeApi, tabId) {
  await chromeApi.storage.local?.remove(ownershipKey(tabId)).catch(() => {});
}

async function ownershipFor(chromeApi, tabId) {
  if (!Number.isSafeInteger(tabId) || !chromeApi.storage?.local) return null;
  const key = ownershipKey(tabId);
  const values = await chromeApi.storage.local.get(key);
  return values[key] ?? null;
}

// Called only by the code that just created this tab, after rechecking its document.
export async function registerCreatedReviewDocument(chromeApi, tab, sessionId, documentId) {
  const record = await ownershipFor(chromeApi, tab.id);
  if (!roleOwner(sessionId) || !record || record.sessionId !== sessionId || record.windowId !== tab.windowId
    || record.ack || record.documentId != null || typeof documentId !== "string" || !documentId.trim()) {
    throw new ExtensionStateError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
      "The newly created review document could not be registered.", { reason:"INITIAL_OWNER_CHANGED", tabId:tab.id });
  }
  await persistOwnership(chromeApi, tab.id, { ...record, documentId });
}

export async function listOwnedPreparationTabs(chromeApi) {
  if (!chromeApi.storage?.local) throw new ExtensionStateError("PREPARATION_TAB_OWNERSHIP_UNAVAILABLE",
    "Durable browser tab ownership storage is unavailable.");
  const values = await chromeApi.storage.local.get(null);
  return Object.entries(values).flatMap(([key, value]) => key.startsWith("bridge-preparation-tab:")
    && Number.isSafeInteger(Number(key.slice("bridge-preparation-tab:".length))) && value && typeof value === "object"
    ? [{ tabId:Number(key.slice("bridge-preparation-tab:".length)), ...value }] : []);
}

export async function inspectOwnedPreparationTabs(chromeApi, state) {
  const owners = await listOwnedPreparationTabs(chromeApi);
  const observed = await Promise.all(owners.map(async owner => {
    const ownedDocumentId = owner.documentId ?? owner.ack?.documentId ?? null;
    const base = { tabId:owner.tabId, windowId:owner.windowId ?? null, sessionId:owner.sessionId,
      runId:owner.ack?.runId ?? null, deliveryId:owner.ack?.deliveryId ?? null,
      conversationUrl:owner.ack?.conversationUrl ?? null, conversationId:owner.ack?.conversationId ?? null,
      documentId:ownedDocumentId, acknowledged:owner.ack?.status === "ACKNOWLEDGED" || Boolean(owner.ack?.deliveryId) };
    const tab = await chromeApi.tabs.get(owner.tabId).catch(() => null);
    if (!tab) return { ...base, state:"TAB_MISSING", reason:"TAB_NOT_FOUND" };
    if (tab.pinned) return { ...base, state:"PROTECTED", reason:"PINNED_TAB" };
    if (!ownedDocumentId || tab.incognito || tab.pendingUrl || tab.status === "loading") {
      return { ...base, state:"PROTECTED", reason:"TAB_OR_DOCUMENT_UNCONFIRMED" };
    }
    const page = await readDeliveryPage(chromeApi.tabs, owner.tabId, true).catch(() => null);
    const provider = defaultWebTargetProviderRegistry.providerForUrl(tab.url);
    if (page?.ok !== true || page.documentId !== ownedDocumentId || page.frameId !== 0 || !provider
      || provider.canonicalize(tab.url) !== provider.canonicalize(page.url)) {
      return { ...base, state:"PROTECTED", reason:"DOCUMENT_CHANGED_OR_UNREADABLE" };
    }
    if (page.busy !== false || page.generating !== false || page.activeRequestId) {
      return { ...base, state:"PROTECTED", reason:"GENERATION_OR_DELIVERY_ACTIVE" };
    }
    if (page.composerEmpty !== true || page.attachmentsPresent !== false) {
      return { ...base, state:"PROTECTED", reason:page.attachmentsPresent === true ? "ATTACHMENT_PRESENT" : "DRAFT_OR_COMPOSER_UNCONFIRMED" };
    }
    const active = [state, ...Object.values(state?.deliveryScopes ?? {})].some(slot => slot?.currentDeliveryId
      && (slot.tabId === owner.tabId || slot.conversationUrl === page.url || slot.lastBoundSessionId === owner.sessionId));
    if (active) return { ...base, state:"PROTECTED", reason:"DELIVERY_OWNERSHIP_ACTIVE" };
    const ack = owner.ack;
    const ackMatchesDocument = ack?.sessionId === owner.sessionId && ack.documentId === ownedDocumentId
      && ack.conversationUrl === page.url && ack.conversationId === page.conversationId;
    if (!ackMatchesDocument) return { ...base, state:"REVIEW_REQUIRED", reason:"ACK_UNVERIFIED" };
    return { ...base, state:"CLEANUP_ELIGIBLE", reason:"ACK_AND_IDLE_DOCUMENT_CONFIRMED" };
  }));
  const known = new Set(owners.map(owner => owner.tabId));
  let open;
  try { open = await chromeApi.tabs.query({ url:defaultWebTargetProviderRegistry.list().flatMap(spec => spec.urlPatterns) }); }
  catch { return [...observed, { tabId:0, windowId:null, documentId:null, sessionId:null, acknowledged:false,
    state:"UNVERIFIED", reason:"TAB_INVENTORY_UNAVAILABLE" }]; }
  const unknown = await Promise.all(open.filter(tab => Number.isSafeInteger(tab.id) && !known.has(tab.id)).map(async tab => {
    const provider = defaultWebTargetProviderRegistry.providerForUrl(tab.url);
    const canonicalUrl = provider?.canonicalize(tab.url) ?? null;
    const base = { tabId:tab.id, windowId:tab.windowId ?? null, documentId:null, sessionId:null,
      acknowledged:false, conversationUrl:canonicalUrl, conversationId:provider?.conversationIdFromUrl(tab.url) ?? null,
      pageKind:canonicalUrl === provider?.rootUrl ? "START" : "CONVERSATION" };
    if (tab.incognito || tab.pinned) return { ...base, state:"PROTECTED",
      reason:tab.incognito ? "INCOGNITO_USER_TAB" : "PINNED_USER_TAB", safeForConfirmedClose:false };
    if (tab.pendingUrl || tab.status === "loading" || !provider) return { ...base, state:"PROTECTED",
      reason:"TAB_OR_DOCUMENT_UNCONFIRMED", safeForConfirmedClose:false };
    const page = await readDeliveryPage(chromeApi.tabs, tab.id, true).catch(() => null);
    if (page?.ok !== true || page.frameId !== 0 || !page.documentId
      || provider.canonicalize(page.url) !== canonicalUrl) return { ...base, state:"PROTECTED",
      reason:"DOCUMENT_CHANGED_OR_UNREADABLE", safeForConfirmedClose:false };
    const active = Boolean(state?.currentDeliveryId)
      || Object.values(state?.deliveryScopes ?? {}).some(slot => slot?.currentDeliveryId
        || slot?.tabId === tab.id || slot?.conversationUrl === canonicalUrl);
    if (active || page.busy !== false || page.generating !== false || page.activeRequestId) return { ...base,
      documentId:page.documentId, state:"PROTECTED", reason:"GENERATION_OR_DELIVERY_ACTIVE", safeForConfirmedClose:false };
    if (page.composerEmpty !== true || page.attachmentsPresent !== false) return { ...base,
      documentId:page.documentId, state:"PROTECTED",
      reason:page.attachmentsPresent === true ? "ATTACHMENT_PRESENT" : "DRAFT_OR_COMPOSER_UNCONFIRMED",
      safeForConfirmedClose:false };
    return { ...base, documentId:page.documentId, state:"REVIEW_REQUIRED",
      reason:"OWNERSHIP_UNKNOWN_USER_CONFIRMATION_REQUIRED", safeForConfirmedClose:true };
  }));
  return [...observed, ...unknown];
}

export async function closeConfirmedUnownedPreparationTab(chromeApi, store, expected) {
  const { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed } = expected ?? {};
  const skipped = reason => ({ status:"SKIPPED", reason });
  if (userConfirmed !== true || !Number.isSafeInteger(tabId) || !Number.isSafeInteger(windowId)
    || typeof documentId !== "string" || typeof conversationUrl !== "string") return skipped("CONFIRMATION_OR_IDENTITY_MISSING");
  if (await ownershipFor(chromeApi, tabId)) return skipped("TAB_HAS_BRIDGE_OWNERSHIP");
  const state = await store.read();
  const provider = defaultWebTargetProviderRegistry.providerForUrl(conversationUrl);
  const deliveryActive = value => Boolean(value?.currentDeliveryId)
    || Object.values(value?.deliveryScopes ?? {}).some(slot => slot?.currentDeliveryId
      || slot?.tabId === tabId || slot?.conversationUrl === conversationUrl);
  if (!provider || deliveryActive(state)) return skipped("DELIVERY_OWNERSHIP_UNRESOLVED");
  const verify = async () => {
    const tab = await chromeApi.tabs.get(tabId).catch(() => null);
    if (!tab || tab.windowId !== windowId || tab.pinned || tab.incognito || tab.pendingUrl || tab.status === "loading"
      || provider.canonicalize(tab.url) !== provider.canonicalize(conversationUrl)) return null;
    const page = await readDeliveryPage(chromeApi.tabs, tabId, true).catch(() => null);
    if (page?.ok !== true || page.frameId !== 0 || page.documentId !== documentId
      || provider.canonicalize(page.url) !== provider.canonicalize(conversationUrl) || page.conversationId !== conversationId
      || page.composerEmpty !== true || page.attachmentsPresent !== false
      || page.busy !== false || page.generating !== false || page.activeRequestId) return null;
    return tab;
  };
  if (!(await verify())) return skipped("TAB_OR_CONTENT_CHANGED_OR_PROTECTED");
  if (deliveryActive(await store.read())) return skipped("DELIVERY_OWNERSHIP_CHANGED");
  if (!(await verify()) || await ownershipFor(chromeApi, tabId)) return skipped("TAB_OWNERSHIP_CHANGED");
  await chromeApi.tabs.remove(tabId);
  return { status:"CLOSED", tabId, documentId };
}

export async function cleanupEligiblePreparationTabs(chromeApi, store, confirmedTargets) {
  if (!Array.isArray(confirmedTargets) || confirmedTargets.length === 0) {
    return { status:"REJECTED", reason:"CONFIRMED_TARGETS_REQUIRED", eligibleCount:0, closedCount:0, results:[] };
  }
  const identity = item => [item.tabId,item.windowId,item.documentId,item.conversationUrl,item.conversationId,
    item.sessionId,item.runId,item.deliveryId].join("\u0000");
  const keys = confirmedTargets.map(identity);
  if (new Set(keys).size !== keys.length || confirmedTargets.some(item => !Number.isSafeInteger(item?.tabId)
    || !Number.isSafeInteger(item?.windowId) || typeof item.documentId !== "string"
    || typeof item.conversationUrl !== "string" || typeof item.sessionId !== "string"
    || typeof item.runId !== "string" || typeof item.deliveryId !== "string")) {
    return { status:"REJECTED", reason:"CONFIRMED_TARGET_IDENTITY_INVALID", eligibleCount:0, closedCount:0, results:[] };
  }
  const entries = await inspectOwnedPreparationTabs(chromeApi, await store.read());
  const eligible = new Map(entries.filter(item => item.state === "CLEANUP_ELIGIBLE")
    .map(item => [identity(item),item]));
  const results = [];
  for (const target of confirmedTargets) {
    const item = eligible.get(identity(target));
    if (!item) { results.push({ ...target, status:"SKIPPED", reason:"NO_LONGER_ELIGIBLE_OR_IDENTITY_CHANGED" }); continue; }
    try {
      const result = await closeFinishedPreparationTab(chromeApi, store, { tabId:item.tabId, windowId:item.windowId,
        sessionId:item.sessionId, runId:item.runId, deliveryId:item.deliveryId, documentId:item.documentId,
        conversationUrl:item.conversationUrl, conversationId:item.conversationId });
      results.push({ tabId:item.tabId, documentId:item.documentId, ...result });
    } catch (error) { results.push({ tabId:item.tabId, documentId:item.documentId, status:"FAILED",
      reason:error?.code ?? "TAB_CLOSE_FAILED" }); }
  }
  return { status:"COMPLETE", eligibleCount:confirmedTargets.length,
    closedCount:results.filter(item => item.status === "CLOSED").length, results };
}

export async function clearFreshPlainRootComposer(chromeApi, store, expected) {
  const { tabId, windowId, sessionId, runId, documentId } = expected;
  const root = CHATGPT_WEB_TARGET_PROVIDER.rootUrl;
  const reject = code => { throw new ExtensionStateError(code, "The fresh review composer could not be safely cleared."); };
  const verify = async () => {
    const owner = await ownershipFor(chromeApi, tabId);
    const state = await store.read();
    if (!plainSession(sessionId) || owner?.sessionId !== sessionId || owner?.documentId !== documentId
      || owner.windowId !== windowId || owner.ack || state.lastBoundSessionId !== sessionId
      || state.lastBoundRunId !== runId || state.tabId !== tabId || state.documentId !== documentId
      || state.conversationUrl !== root || state.currentDeliveryId !== null
      || Object.values(state.deliveryScopes ?? {}).some(slot => slot.currentDeliveryId
        && (!Number.isSafeInteger(slot.tabId) || slot.tabId === tabId))) reject("COMPOSER_FRESH_OWNER_UNCONFIRMED");
    const tab = await chromeApi.tabs.get(tabId);
    if (canonicalChatGptUrl(tab.url) !== root || tab.incognito || tab.pendingUrl || tab.windowId !== windowId) {
      reject("COMPOSER_FRESH_TAB_CHANGED");
    }
    const page = await readDeliveryPage(chromeApi.tabs, tabId, true);
    if (page?.ok !== true || page.documentId !== documentId || page.frameId !== 0
      || page.url !== root || page.conversationId != null) reject("COMPOSER_FRESH_DOCUMENT_CHANGED");
    if (page.attachmentsPresent !== false || page.busy !== false || page.generating !== false
      || page.activeRequestId || typeof page.composerEmpty !== "boolean") reject("COMPOSER_FRESH_NOT_READY");
    return page;
  };
  if (!(await verify()).composerEmpty) reject("ROOT_INPUT_NOT_EMPTY");
  return "ALREADY_EMPTY";
}

export async function assertOwnedReviewDraft(chromeApi, { tabId, windowId, documentId, sessionId }, state) {
  const owner = await ownershipFor(chromeApi, tabId);
  const role = roleOwner(sessionId);
  const reject = code => { throw new ExtensionStateError(code, "The review draft's owner could not be confirmed."); };
  if (!owner) reject("OWNERSHIP_RECORD_MISSING");
  if (!owner.documentId) reject("DOCUMENT_ID_MISSING");
  if (owner.documentId !== documentId) reject("DOCUMENT_ID_MISMATCH");
  if (owner.windowId !== windowId) reject("WINDOW_ID_MISMATCH");
  if (!role || role.role === "WORKER" || owner.sessionId !== sessionId) reject("COMPOSER_OWNER_MISMATCH");
  if (owner.ack || state.lastAcknowledgedDelivery?.sessionId === sessionId
    || Object.values(state.acknowledgedDeliveries ?? {}).some(receipt => receipt?.sessionId === sessionId)) reject("OWNER_ACKNOWLEDGED");
  if (state.currentDeliveryId || Object.entries(state.deliveryScopes ?? {}).some(([key, slot]) =>
    slot.currentDeliveryId && (!Number.isSafeInteger(slot.tabId) || slot.tabId === tabId || key === sessionId))) {
    reject("COMPOSER_DELIVERY_CONFLICT");
  }
}

function ownershipBindFailure(reason, tab, target, source = null) {
  return { ok:false, reason, diagnostics:{
    tabId:Number.isSafeInteger(tab?.id) ? tab.id : null,
    windowId:Number.isSafeInteger(tab?.windowId) ? tab.windowId : null,
    documentId:typeof source?.documentId === "string" ? source.documentId : null,
    requestedDocumentId:typeof target?.documentId === "string" ? target.documentId : null,
    requestedRole:target?.role ?? null, ownerRole:source?.role ?? null,
  } };
}

export async function bindOwnedPlainRoot(chromeApi, tab, sessionId, documentId, bindingState = null, { details = false } = {}) {
  const target = roleOwner(sessionId);
  if (!target) return details ? ownershipBindFailure("INVALID_TARGET_SESSION", tab, target) : false;
  if (!Number.isSafeInteger(tab?.id) || !Number.isSafeInteger(tab?.windowId)) {
    return details ? ownershipBindFailure("TAB_IDENTITY_INVALID", tab, target) : false;
  }
  if (typeof documentId !== "string" || !documentId.trim()) {
    return details ? ownershipBindFailure("DOCUMENT_ID_INVALID", tab, target) : false;
  }
  if (!chromeApi.storage?.local) return details ? ownershipBindFailure("OWNERSHIP_STORE_UNAVAILABLE", tab, target) : false;
  let record;
  try { record = await ownershipFor(chromeApi, tab.id); }
  catch { return details ? ownershipBindFailure("OWNERSHIP_STORE_READ_FAILED", tab, target) : false; }
  if (!record) return details ? ownershipBindFailure("OWNERSHIP_RECORD_MISSING", tab, target) : false;
  const source = roleOwner(record?.sessionId);
  if (!source) return details ? ownershipBindFailure("OWNER_SESSION_INVALID", tab, target) : false;
  if (record.windowId !== tab.windowId) return details ? ownershipBindFailure("WINDOW_ID_MISMATCH", tab, target, source) : false;
  if (record.ack) return details ? ownershipBindFailure("OWNER_ACKNOWLEDGED", tab, target, source) : false;
  if (!record.documentId) return details ? ownershipBindFailure("DOCUMENT_ID_MISSING", tab, target, source) : false;
  if (record.documentId !== documentId) return details ? ownershipBindFailure("DOCUMENT_ID_MISMATCH", tab, target, source) : false;
  if (record.sessionId === sessionId) {
    return details ? { ok:true, reason:"SAME_SESSION", diagnostics:{ tabId:tab.id, windowId:tab.windowId,
      documentId, requestedRole:target.role, ownerRole:source.role } } : true;
  }

  // Preparation-to-execution handoff is permitted only for the same reviewer role
  // and exact document, with the live Bridge binding already committed to the
  // target Run. Existing source ACK or pending-delivery ownership blocks transfer.
  const bindingMatches = bindingState?.lastBoundSessionId === sessionId
    && bindingState?.lastBoundRunId === roleRunId(sessionId)
    && bindingState?.tabId === tab.id && bindingState?.windowId === tab.windowId
    && bindingState?.documentId === documentId
    && ["ROOT_READY", "BOUND"].includes(bindingState?.bindingStatus)
    && bindingState?.currentDeliveryId === null;
  // Persisted scopes use the session as their key, not a repeated field inside the slot.
  const sourceStillOwnsDelivery = Boolean(bindingState?.deliveryScopes?.[source.sessionId]?.currentDeliveryId)
    || [bindingState, ...Object.values(bindingState?.deliveryScopes ?? {})].some(slot => slot?.currentDeliveryId
      && (slot.tabId === tab.id || slot.lastBoundSessionId === source.sessionId));
  const sourceWasAcknowledged = bindingState?.lastAcknowledgedDelivery?.sessionId === source.sessionId;
  if (source.role !== target.role) return details ? ownershipBindFailure("ROLE_MISMATCH", tab, target, source) : false;
  if (!bindingMatches) return details ? ownershipBindFailure("SESSION_HANDOFF_BINDING_MISMATCH", tab, target, source) : false;
  if (sourceStillOwnsDelivery) return details ? ownershipBindFailure("OWNER_DELIVERY_CONFLICT", tab, target, source) : false;
  if (sourceWasAcknowledged) return details ? ownershipBindFailure("OWNER_ACKNOWLEDGED", tab, target, source) : false;
  await persistOwnership(chromeApi, tab.id, { ...record, sessionId, documentId,
    handoff:{ fromSessionId:source.sessionId, toSessionId:sessionId, runId:roleRunId(sessionId), documentId, at:Date.now() } });
  return details ? { ok:true, reason:"SAME_ROLE_HANDOFF", diagnostics:{ tabId:tab.id, windowId:tab.windowId,
    documentId, requestedRole:target.role, ownerRole:source.role } } : true;
}

export async function recordOwnedTabAcknowledgement(chromeApi, state) {
  const record = await ownershipFor(chromeApi, state.tabId);
  if (!record || record.sessionId !== state.lastBoundSessionId || record.windowId !== state.windowId) return false;
  const ack = state.lastAcknowledgedDelivery;
  if (!ack?.deliveryId || ack.sessionId !== record.sessionId || ack.runId !== state.lastBoundRunId
    || ack.conversationUrl !== state.conversationUrl) return false;
  const proof = { ...ack, tabId:state.tabId, windowId:state.windowId,
    conversationId:state.conversationId, documentId:state.documentId };
  await chromeApi.storage.local.set({ [ownershipKey(state.tabId)]:{ ...record, ack:proof } });
  return true;
}

export async function handoffOwnedPreparationTab(chromeApi, tab, requested, documentId, sourceSessionId) {
  if (typeof sourceSessionId !== "string" || !/^web_prep_[a-z0-9-]+$/iu.test(sourceSessionId)
    || !requested.runId.startsWith("code_") || requested.sessionId !== `web_${requested.runId}`) return;
  const record = await ownershipFor(chromeApi, tab.id);
  if (record?.sessionId !== sourceSessionId || record.windowId !== tab.windowId
    || record.ack?.conversationUrl !== requested.conversationUrl || record.ack?.conversationId !== requested.conversationId
    || record.ack?.documentId !== documentId) return;
  await rememberPreparationTab(chromeApi, tab, requested.sessionId);
}

export async function closeFinishedPreparationTab(chromeApi, store, expected) {
  const { tabId, windowId, sessionId, runId, deliveryId, conversationUrl, conversationId, documentId } = expected;
  const plain = plainSession(sessionId), query = querySession(sessionId);
  const unsent = expected.unsent === true;
  const matchesRun = plain ? ["JUDGE", "CRITIC", "WORKER"].some(role => sessionId === `web_${runId}_${role}`)
    : query ? ["JUDGE", "CRITIC"].some(role => sessionId === `web_${runId}_${role}`)
    : sessionId === `web_${runId}` || (runId?.startsWith("code_") && sessionId === `web_${runId}_critic`);
  if (!Number.isSafeInteger(tabId) || !managedSession(sessionId) || !matchesRun
    || !deliveryId || !documentId || !conversationUrl
    || (!unsent && !conversationId)) return { status:"SKIPPED", reason:"IDENTITY_UNCONFIRMED" };
  const record = await ownershipFor(chromeApi, tabId);
  if (record?.sessionId !== sessionId || record.windowId !== windowId) {
    return { status:"SKIPPED", reason:"TAB_NOT_BRIDGE_OWNED" };
  }
  const canClose = state => {
    const ack = record.ack;
    const deliverySafe = unsent
      ? state.currentDeliveryId === null && state.completedDelivery?.turnId !== deliveryId
        && state.lastAcknowledgedDelivery?.deliveryId !== deliveryId && state.lastDeliveryDiscard?.deliveryId !== deliveryId
      : ack?.deliveryId === deliveryId && ack.sessionId === sessionId && ack.runId === runId
        && ack.conversationUrl === conversationUrl && ack.conversationId === conversationId && ack.documentId === documentId;
    const currentTouchesTab = state.currentDeliveryId && (state.tabId === tabId
      || state.lastBoundSessionId === sessionId || state.conversationUrl === conversationUrl);
    const scopedDeliveryTouchesTab = Object.entries(state.deliveryScopes ?? {}).some(([owner, slot]) =>
      slot && (slot.tabId === tabId || slot.conversationUrl === conversationUrl || slot.lastBoundSessionId === sessionId)
        && (owner !== sessionId || Boolean(slot.currentDeliveryId)));
    const stateBindingMatches = state.lastBoundSessionId === sessionId && state.lastBoundRunId === runId
      && state.tabId === tabId && state.windowId === windowId && state.documentId === documentId
      && state.conversationUrl === conversationUrl && state.conversationId === conversationId;
    return deliverySafe && !currentTouchesTab && !scopedDeliveryTouchesTab
      && (unsent ? stateBindingMatches && ["ROOT_READY", "BOUND"].includes(state.bindingStatus)
        // Older ACKs did not repeat the tab key and window from the owning record.
        : (ack.tabId === undefined || ack.tabId === tabId) && (ack.windowId === undefined || ack.windowId === windowId));
  };
  if (!canClose(await store.read())) return { status:"SKIPPED", reason:"ACK_OR_BINDING_UNCONFIRMED" };
  const provider = defaultWebTargetProviderRegistry.providerForUrl(conversationUrl);
  if (!provider) return { status:"SKIPPED", reason:"PROVIDER_UNCONFIRMED" };
  const page = await readDeliveryPage(chromeApi.tabs, tabId, true);
  if (page?.ok !== true || page.frameId !== 0 || page.documentId !== documentId
    || provider.canonicalize(page.url) !== provider.canonicalize(conversationUrl) || page.conversationId !== conversationId
    || page.busy !== false || page.generating !== false || page.activeRequestId) {
    return { status:"SKIPPED", reason:"DOCUMENT_OR_ACTIVITY_UNCONFIRMED" };
  }
  if (page.composerEmpty !== true || page.attachmentsPresent !== false) {
    return { status:"SKIPPED", reason:"COMPOSER_NOT_EMPTY_OR_UNCONFIRMED" };
  }
  if (!canClose(await store.read())) return { status:"SKIPPED", reason:"ACK_OR_BINDING_UNCONFIRMED" };
  const tab = await chromeApi.tabs.get(tabId).catch(() => null);
  if (!tab || tab.windowId !== windowId || provider.canonicalize(tab.url) !== provider.canonicalize(conversationUrl)
    || tab.pendingUrl || tab.pinned) {
    return { status:"SKIPPED", reason:"TAB_CHANGED" };
  }
  await chromeApi.tabs.remove(tabId);
  await forgetPreparationTab(chromeApi, tabId);
  return { status:"CLOSED", tabId };
}
