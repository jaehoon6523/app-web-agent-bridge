import { CHATGPT_WEB_PROVIDER, webConversationProvider } from "./runtime/web/provider-registry.js";
import { collectSelectorDiagnostics } from "./orchestration/selector-diagnostics.js";
import { canonicalJson } from "./domain/canonical-json.js";
import { createHash, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { loadConfig } from "./config.js";
import {
  ChatGptWebSessionAdapter,
  createWebSessionBinding,
  createReviewerWebProviderSessions,
  WebExtensionTransport,
} from "./runtime/web/index.js";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "./orchestration/plain-sequential-query.js";
import { plainStartTabFailedFields, plainStartTabFailureDiagnostics } from "../public/plain-start-tab-checks.js";
export function verifyPlainStartTab(snapshot, startTab, requireFocus = false, reuseDraft = null) {
  const tab = snapshot?.tabs?.find(item => item.tabId === startTab.tabId);
  const failedChecks = plainStartTabFailedFields(tab, startTab);
  const restored = reuseDraft && reuseDraft.tabId === startTab.tabId && reuseDraft.documentId === startTab.documentId
    && tab?.composerEmpty === false && failedChecks.length === 1 && failedChecks[0] === "composerEmpty";
  if (reuseDraft ? !restored : failedChecks.length) {
    const diagnostics = plainStartTabFailureDiagnostics(snapshot, startTab);
    throw Object.assign(new Error("Selected review tab is not verified as the same ready, empty document."), {
      code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks, diagnostics,
    });
  }
  const delivery = snapshot.delivery;
  if (!delivery || delivery.extensionBusy !== false || !Array.isArray(delivery.scopedDeliveries)
    || delivery.scopedDeliveriesTruncated === true) {
    throw Object.assign(new Error("Extension delivery ownership could not be inspected."), { code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN" });
  }
  const activeOwners = [
    ...(delivery.currentDeliveryId ? [{ deliveryId:delivery.currentDeliveryId, tabId:delivery.tabId }] : []),
    ...(delivery.scopedDeliveries ?? []).filter(owner => owner.deliveryId || owner.currentDeliveryId),
  ];
  if (activeOwners.some(owner => owner.tabId === startTab.tabId || !Number.isSafeInteger(owner.tabId))) {
    throw Object.assign(new Error("Selected review tab is owned by an unresolved delivery."), { code:"PLAIN_START_TAB_OWNED" });
  }
  if (requireFocus) {
    const focusChecks = [];
    if (tab.pageState?.visibilityState !== "visible") focusChecks.push("visibilityState");
    if (tab.pageState?.hasFocus !== true) focusChecks.push("hasFocus");
    if (focusChecks.length) {
      throw Object.assign(new Error("Selected review tab is not visible and focused."), {
        code:"PLAIN_START_TAB_NOT_FOCUSED", failedChecks:focusChecks,
      });
    }
  }
  return tab;
}

export function plainDeliveryOwnershipFingerprint(snapshot) {
  const delivery = snapshot?.delivery;
  if (!delivery || delivery.extensionBusy !== false || !Array.isArray(delivery.scopedDeliveries)
    || delivery.scopedDeliveriesTruncated === true) {
    throw Object.assign(new Error("Full Bridge delivery ownership is required before reviewer submission."), {
      code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN",
    });
  }
  return createHash("sha256").update(canonicalJson({
    currentDeliveryId:delivery.currentDeliveryId ?? null,
    ...(delivery.currentDeliveryId ? {
      runId:delivery.runId ?? null, sessionId:delivery.sessionId ?? null,
      documentId:delivery.documentId ?? null, frameId:delivery.frameId ?? null,
      conversationUrl:delivery.conversationUrl ?? null, conversationId:delivery.conversationId ?? null,
      hasCompletedDelivery:delivery.hasCompletedDelivery ?? null,
    } : {}),
    tabId:delivery.tabId ?? null,
    scopedDeliveries:delivery.scopedDeliveries,
    lastAcknowledgedDelivery:delivery.lastAcknowledgedDelivery ?? null,
    acknowledgedDeliveries:delivery.acknowledgedDeliveries ?? [],
    lastDeliveryDiscard:delivery.lastDeliveryDiscard ?? null,
    extensionBusy:delivery.extensionBusy,
    scopedDeliveriesTruncated:delivery.scopedDeliveriesTruncated ?? false,
  })).digest("hex");
}

export function validatePlainStartTabs(value, reviewerOrder, provider = CHATGPT_WEB_PROVIDER) {
  if (value === undefined || value === null) {
    if (reviewerOrder === "CRITIC_INDEPENDENT_FIRST") {
      throw Object.assign(new Error("Critic must be preflighted before the independent Run starts."), { code:"PLAIN_CRITIC_START_TAB_REQUIRED" });
    }
    return null;
  }
  const valid = tab => tab && Number.isSafeInteger(tab.tabId) && tab.tabId >= 0
    && /^[a-f0-9-]{36}$/iu.test(tab.documentId ?? "");
  if (!value || typeof value !== "object" || (reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && !valid(value.CRITIC))
    || (value.CRITIC !== undefined && !valid(value.CRITIC)) || (value.JUDGE !== undefined && !valid(value.JUDGE))
    || (value.CRITIC && value.JUDGE && (value.CRITIC.tabId === value.JUDGE.tabId
      || value.CRITIC.documentId === value.JUDGE.documentId))) {
    throw Object.assign(new Error("Every selected reviewer tab must have an exact tab and document identity."), { code:"INVALID_PLAIN_START_TABS" });
  }
  return Object.fromEntries(["CRITIC", "JUDGE"].filter(role => value[role] !== undefined).map(role => [role, {
    tabId:value[role].tabId, documentId:value[role].documentId, conversationUrl:provider.rootUrl,
  }]));
}

export function verifyPlainStartTabs(snapshot, startTabs, firstRole = "CRITIC", requireFocus = false) {
  if (!startTabs?.[firstRole]) {
    throw Object.assign(new Error(`The ${firstRole} start tab was not preflighted.`), {code:`PLAIN_${firstRole}_START_TAB_REQUIRED`});
  }
  const tab = verifyPlainStartTab(snapshot, startTabs[firstRole], requireFocus);
  const owners = snapshot?.preparationTabs;
  if (!Array.isArray(owners)) {
    throw Object.assign(new Error("Bridge tab ownership could not be inspected."), {code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
  }
  // A new Worker run uses rebind, not the preparation-session resume path.
  // Its source must already support an exact-document, same-role handoff.
  const matches = owners.filter(item => item?.tabId === tab.tabId);
  const owner = matches.length === 1 ? matches[0] : null;
  const managedOwner = typeof owner?.sessionId === "string"
    && new RegExp(`^web_(?:plain|query)_[a-f0-9-]{36}_${firstRole}$`, "u").test(owner.sessionId);
  const sameWindow = Number.isSafeInteger(tab.windowId) && tab.windowId >= 0 && owner?.windowId === tab.windowId;
  if (!owner || !sameWindow || owner.documentId !== tab.documentId
    || owner.acknowledged !== false || !managedOwner) {
    throw Object.assign(new Error("The selected tab is not a confirmed Bridge-owned tab for this reviewer role."), {
      code:"PLAIN_START_TAB_OWNERSHIP_NOT_READY",
      failedChecks:[!owner ? "ownerRecord" : null, owner && !sameWindow ? "windowId" : null,
        owner && owner.documentId !== tab.documentId ? "ownerDocumentId" : null,
        owner && owner.acknowledged !== false ? "ownerAcknowledgement" : null, owner && !managedOwner ? "ownerRole" : null].filter(Boolean),
    });
  }
  return { [firstRole]:tab };
}

export function validatePlainCoverageContract(value, reviewerOrder, hasExpectedDiff) {
  if (reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || !hasExpectedDiff) return null;
  if (typeof value !== "string" || value.trim().length < 100 || value.length > 32_000) {
    throw Object.assign(new Error("Independent code review requires the shared file coverage contract."), {code:"PLAIN_COVERAGE_CONTRACT_REQUIRED"});
  }
  return value.trim();
}

// Session resume can inspect a page without a handoff. Worker preparation must prove the role.
function verifyPreflight(snapshot, target, role, focused, reuseDraft) {
  if (role === undefined) return verifyPlainStartTab(snapshot, target, focused, reuseDraft);
  if (role !== "CRITIC" && role !== "JUDGE") {
    throw Object.assign(new Error("Invalid reviewer role."), {code:"INVALID_PLAIN_ROLE"});
  }
  return verifyPlainStartTabs(snapshot, { [role]:target }, role, focused)[role];
}

export async function waitForFocusedPlainStartTab(collect, target, timeoutMs = 2_500, role = undefined, reuseDraft = null) {
  const deadline = performance.now() + timeoutMs;
  while (true) {
    try {
      return verifyPreflight(await collect(), target, role, true, reuseDraft);
    } catch (error) {
      const remaining = deadline - performance.now();
      if (error.code !== "PLAIN_START_TAB_NOT_FOCUSED" || remaining <= 0) throw error;
      await delay(Math.min(200, remaining));
      if (performance.now() >= deadline) throw error;
    }
  }
}

export async function preflightPlainStartTab({ target, collect, focus, focusTimeoutMs = 2_500, role = undefined, reuseDraft = null }) {
  verifyPreflight(await collect(), target, role, false, reuseDraft);
  await focus();
  return waitForFocusedPlainStartTab(collect, target, focusTimeoutMs, role, reuseDraft);
}

export async function readPlainTabOwnership(web) {
  const state = await web.inspectDelivery();
  if (state?.extensionBusy !== false || !Array.isArray(state.scopedDeliveries)
    || state.scopedDeliveriesTruncated === true
    || state.scopedDeliveries.some(owner => !owner?.deliveryId || !Number.isSafeInteger(owner.tabId))) {
    throw Object.assign(new Error("Review-tab ownership could not be verified."), { code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN" });
  }
  return state;
}

function assertDraftHistory(observed, target) {
  const fail = code => { throw Object.assign(new Error("The review draft could not be verified."), {code}); };
  if (observed?.tabId !== target.tabId || observed.documentId !== target.documentId) fail("COMPOSER_TARGET_CHANGED");
  if (observed.metrics?.hidden?.utf8Bytes !== 0 || observed.metrics?.nonEditable?.utf8Bytes !== 0) fail("COMPOSER_DRAFT_CHANGED");
  if (observed.editGuard !== null) fail(["COMPOSER_USER_EDITED","COMPOSER_EDITOR_CHANGED"].includes(observed.editGuard)
    ? observed.editGuard : "COMPOSER_EDIT_HISTORY_UNCONFIRMED");
}

export async function verifyPlainDraftCopy({ web, target, expectedDraft, collect, fingerprint, isBusy }) {
  const fail = code => { throw Object.assign(new Error("The review draft could not be verified."), { code }); };
  if (isBusy()) fail("WEB_SESSION_BUSY");
  const before = await readPlainTabOwnership(web);
  if (before.currentDeliveryId !== null || before.scopedDeliveries.some(owner => owner.tabId === target.tabId)) {
    fail("COMPOSER_DELIVERY_CONFLICT");
  }
  const snapshot = await collect();
  const tab = snapshot.tabs.find(candidate => candidate.tabId === target.tabId);
  if (tab?.attachmentsPresent === true) fail("ATTACHMENT_PRESENT");
  if (tab?.composerEmpty !== false || plainStartTabFailedFields(tab, target).some(field => field !== "composerEmpty")) {
    fail("COMPOSER_TARGET_CHANGED");
  }
  const owners = snapshot.preparationTabs?.filter(entry => entry.tabId === target.tabId) ?? [];
  if (owners.length !== 1) fail("OWNERSHIP_RECORD_MISSING");
  const [owner] = owners;
  if (!owner.documentId) fail("DOCUMENT_ID_MISSING");
  if (owner.documentId !== target.documentId) fail("DOCUMENT_ID_MISMATCH");
  if (!Number.isSafeInteger(tab.windowId) || owner.windowId !== tab.windowId) fail("WINDOW_ID_MISMATCH");
  if (owner.acknowledged !== false) fail("OWNER_ACKNOWLEDGED");
  if (!/^web_(?:plain|query)_[a-f0-9-]{36}_(?:CRITIC|JUDGE)$/u.test(owner.sessionId ?? "")) fail("COMPOSER_OWNER_MISMATCH");
  const observed = (await fingerprint()).composerFingerprint;
  assertDraftHistory(observed, target);
  const { editable } = observed.metrics;
  if (editable?.sha256 !== expectedDraft.sha256 || editable?.utf8Bytes !== expectedDraft.utf8Bytes) fail("COMPOSER_DRAFT_CHANGED");
  const after = await readPlainTabOwnership(web);
  if (isBusy() || plainDeliveryOwnershipFingerprint({delivery:after}) !== plainDeliveryOwnershipFingerprint({delivery:before})) {
    fail("COMPOSER_OWNERSHIP_CHANGED");
  }
  return { sessionId:owner.sessionId, windowId:owner.windowId };
}

export async function clearVerifiedPlainDraftCopy({ web, target, sessionId, expectedDraft = null, resolveSource = null, collect, fingerprint, isBusy, rebind, clear }) {
  const fail = code => { throw Object.assign(new Error("The saved prompt copy could not be cleared safely."), { code }); };
  const ownerState = async () => {
    const state = await readPlainTabOwnership(web);
    if (state.currentDeliveryId !== null || state.scopedDeliveries.some(owner => owner.tabId === target.tabId)) {
      fail("COMPOSER_DELIVERY_CONFLICT");
    }
    return state;
  };
  const ownerProof = state => canonicalJson({ currentDeliveryId:state.currentDeliveryId ?? null,
    scopedDeliveries:state.scopedDeliveries, lastAcknowledgedDelivery:state.lastAcknowledgedDelivery ?? null,
    acknowledgedDeliveries:state.acknowledgedDeliveries ?? [],
    lastDeliveryDiscard:state.lastDeliveryDiscard ?? null, extensionBusy:state.extensionBusy,
    scopedDeliveriesTruncated:state.scopedDeliveriesTruncated ?? false });
  const collectOwned = async (empty = false) => {
    const snapshot = await collect();
    const owners = snapshot.preparationTabs?.filter(item => item.tabId === target.tabId) ?? [];
    const owner = owners[0];
    const tab = snapshot.tabs.find(item => item.tabId === target.tabId);
    if (!sessionId || owners.length !== 1 || owner.sessionId !== sessionId || owner.documentId !== target.documentId
      || !Number.isSafeInteger(owner.windowId) || (target.windowId != null && owner.windowId !== target.windowId)
      || (tab?.windowId != null && tab.windowId !== owner.windowId) || owner.acknowledged !== false
      || owner.reason !== (empty ? "ACK_UNVERIFIED" : "DRAFT_OR_COMPOSER_UNCONFIRMED")) fail("COMPOSER_OWNERSHIP_CHANGED");
    return {snapshot, tab, owner};
  };
  const inspectCopy = async () => {
    const {tab, owner} = await collectOwned();
    const failed = plainStartTabFailedFields(tab, target);
    if (tab?.composerEmpty !== false || failed.length !== 1 || failed[0] !== "composerEmpty") fail("COMPOSER_TARGET_CHANGED");
    const observed = (await fingerprint())?.composerFingerprint;
    assertDraftHistory(observed, target);
    const editable = observed.metrics.editable;
    if (resolveSource) {
      const source = await resolveSource(editable);
      if (!source || (expectedDraft && (expectedDraft.sourceRunId !== source.sourceRunId
        || expectedDraft.sourceTurnId !== source.sourceTurnId || expectedDraft.sourceRole !== source.sourceRole))) {
        fail("COMPOSER_DRAFT_CHANGED");
      }
      expectedDraft ??= source;
    }
    if (!expectedDraft || editable?.sha256 !== expectedDraft.sha256 || editable?.utf8Bytes !== expectedDraft.utf8Bytes) {
      fail("COMPOSER_DRAFT_CHANGED");
    }
    return owner.windowId;
  };
  if ((!resolveSource && (!expectedDraft || !/^[a-f0-9]{64}$/u.test(expectedDraft.sha256 ?? "")
    || !Number.isSafeInteger(expectedDraft.utf8Bytes) || expectedDraft.utf8Bytes <= 0))
    || typeof rebind !== "function" || typeof clear !== "function") fail("COMPOSER_DRAFT_UNVERIFIED");
  if (isBusy()) fail("WEB_SESSION_BUSY");
  const before = await ownerState();
  const original = canonicalJson((await web.inspect())?.binding ?? null);
  const windowId = await inspectCopy();
  const unchanged = async () => {
    if (ownerProof(await ownerState()) !== ownerProof(before) || isBusy()
      || canonicalJson((await web.inspect())?.binding ?? null) !== original) fail("COMPOSER_OWNERSHIP_CHANGED");
  };
  await unchanged();
  if (await inspectCopy() !== windowId) fail("COMPOSER_OWNERSHIP_CHANGED");
  await unchanged();
  const cleared = await clear({ tabId:target.tabId, documentId:target.documentId, expectedDraft,
    reviewOwner:{sessionId, windowId} });
  if (cleared?.empty !== true || cleared.tabId !== target.tabId || cleared.documentId !== target.documentId) {
    fail(cleared?.code ?? "COMPOSER_CLEAR_UNCONFIRMED");
  }
  const {snapshot, owner} = await collectOwned(true);
  const tab = verifyPlainStartTab(snapshot, target, true);
  const observed = (await fingerprint())?.composerFingerprint;
  const editable = observed?.metrics?.editable;
  if (owner.windowId !== windowId || observed?.tabId !== target.tabId || observed.documentId !== target.documentId
    || editable?.utf8Bytes !== 0 || editable.hasNonWhitespace !== false || tab.attachmentsPresent !== false
    || tab.busy !== false || tab.generating !== false) fail("COMPOSER_CLEAR_UNCONFIRMED");
  await unchanged();
  // Never replace a live binding while a draft can still fail validation or clearing.
  const binding = await rebind();
  if (binding?.sessionId !== sessionId || binding.tabId !== target.tabId || binding.documentId !== target.documentId
    || binding.frameId !== 0 || binding.conversationUrl !== target.conversationUrl
    || !["ROOT_READY", "BOUND"].includes(binding.bindingStatus)) fail("COMPOSER_TARGET_CHANGED");
  const active = (await web.inspect())?.binding;
  if (active?.tabId !== target.tabId || active.documentId !== target.documentId
    || active.runId !== binding.runId || active.sessionId !== sessionId || isBusy()
    || ownerProof(await ownerState()) !== ownerProof(before)) fail("COMPOSER_CLEAR_UNCONFIRMED");
  return { verified:true, tabId:target.tabId, documentId:target.documentId, composerEmpty:true,
    attachmentsPresent:false, busy:false, generating:false, conflictOwnership:false, visible:true, hasFocus:true,
    ownershipFingerprint:plainDeliveryOwnershipFingerprint(snapshot), clearedDraft:expectedDraft };
}

export function createQueryPromptClearer({ web, collect, fingerprint, isBusy, clear }) {
  return async ({ binding, target, resolveSource }) => {
    let bound;
    const result = await clearVerifiedPlainDraftCopy({
      web, target, sessionId:binding.sessionId, resolveSource, isBusy,
      collect:() => collect(target), fingerprint:() => fingerprint(target),
      rebind:async () => {
        bound = binding.tabId == null
          ? await web.rebind({ binding, tabId:target.tabId, focus:false })
          : (await web.inspect()).binding;
        if (bound?.runId !== binding.runId || bound.sessionId !== binding.sessionId || bound.windowId !== target.windowId) {
          throw Object.assign(new Error("The query owner changed."), {code:"QUERY_BINDING_CHANGED"});
        }
        return bound;
      },
      clear:args => clear({ ...args, verified:true }),
    });
    return {binding:bound,clearedDraft:result.clearedDraft};
  };
}

function newReviewerBinding(role) {
  const runId = `plain_${randomUUID()}`;
  return createWebSessionBinding({
    sessionId:`web_${runId}_${role}`, runId, bindingStatus:"NEEDS_REBIND",
    tabId:null, windowId:null, conversationId:null, conversationUrl:null, title:null,
    lastObservedUserMessageId:null, lastObservedAssistantMessageId:null,
  });
}

export async function preparePlainReviewTab({ web, collect, role, parkFailedDelivery, freshOnly = false }) {
  const root = webConversationProvider(web.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider).rootUrl;
  const before = await readPlainTabOwnership(web);
  // Stage only a browser tab. The active binding is switched by the actual Run, never by this probe.
  if ((before.currentDeliveryId || before.scopedDeliveries.length) && !parkFailedDelivery && before.detachedReviewProtocol === 1) {
    const fingerprint = plainDeliveryOwnershipFingerprint({delivery:before});
    if (before.currentDeliveryId && (!Number.isSafeInteger(before.tabId) || !before.runId || !before.sessionId || !before.documentId
      || before.frameId !== 0 || !before.conversationUrl || before.scopedDeliveries.some(owner =>
        owner.sessionId === before.sessionId || owner.deliveryId === before.currentDeliveryId || owner.tabId === before.tabId))) {
      throw Object.assign(new Error("The prior delivery has no unique recoverable owner."),
        {code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
    }
    const binding = newReviewerBinding(role);
    const tab = await web.prepareDetachedReviewTab(binding);
    if (tab.bindingStatus !== "ROOT_READY" || tab.conversationUrl !== root) {
      throw Object.assign(new Error("Invalid reviewer root."), {code:"PLAIN_START_TAB_NOT_VERIFIED"});
    }
    const target = {tabId:tab.tabId, documentId:tab.documentId, conversationUrl:root};
    return waitForFocusedPlainStartTab(async () => {
      const snapshot = await collect(target);
      const delivery = await readPlainTabOwnership(web);
      if (plainDeliveryOwnershipFingerprint({delivery}) !== fingerprint) {
        throw Object.assign(new Error("Delivery ownership changed during tab preparation."),
          {code:"PLAIN_START_TAB_OWNERSHIP_CHANGED"});
      }
      const verified = {...snapshot,delivery};
      verifyPlainStartTabs(verified,{[role]:target},role);
      const owner = snapshot.preparationTabs.find(item => item.tabId === tab.tabId);
      if (owner.sessionId !== binding.sessionId) {
        throw Object.assign(new Error("Reviewer owner changed."),{code:"PLAIN_START_TAB_OWNERSHIP_CHANGED"});
      }
      return verified;
    },target);
  }
  let parkedOwner = null;
  if (before.currentDeliveryId !== null) {
    if (!parkFailedDelivery || before.currentDeliveryId !== parkFailedDelivery.currentDeliveryId
      || before.runId !== parkFailedDelivery.runId || before.sessionId !== parkFailedDelivery.sessionId
      || before.pageReachable !== true || before.pageBusy !== false || before.generating !== false
      || before.activeRequestId != null || before.observedDocumentId !== before.documentId
      || before.frameId !== 0 || !Number.isSafeInteger(before.tabId)
      || before.scopedDeliveries.some(owner => owner.sessionId === before.sessionId)
      || !await parkFailedDelivery.verify(before)) {
      throw Object.assign(new Error("The current delivery could not be verified for parking."), { code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN" });
    }
    const { currentDeliveryId:deliveryId, runId, sessionId, tabId, documentId, frameId, conversationUrl } = before;
    parkedOwner = { deliveryId, runId, sessionId, tabId, documentId, frameId, conversationUrl };
  } else if (parkFailedDelivery) {
    throw Object.assign(new Error("The selected delivery is no longer the current owner."), { code:"PLAIN_START_TAB_OWNERSHIP_CHANGED" });
  }
  const pinnedRoot = !parkedOwner && before.conversationUrl === root && Number.isSafeInteger(before.tabId)
    && /^[a-f0-9-]{36}$/iu.test(before.documentId ?? "");
  const eligible = tab => (tab.url ?? tab.pageUrl) === root
    && Number.isSafeInteger(tab.tabId)
    && /^[a-f0-9-]{36}$/iu.test(tab.documentId ?? "")
    && plainStartTabFailedFields(tab, tab).length === 0
    && !before.scopedDeliveries.some(owner => owner.tabId === tab.tabId);
  const readUnchangedOwnership = async (expectedParked = null) => {
    const after = await readPlainTabOwnership(web);
    const remaining = expectedParked ? after.scopedDeliveries.filter(owner => owner.sessionId !== expectedParked.sessionId) : after.scopedDeliveries;
    const parkedMatches = !expectedParked || (after.scopedDeliveries.length === remaining.length + 1
      && after.scopedDeliveries.some(owner => canonicalJson(owner) === canonicalJson(expectedParked)));
    if (after.currentDeliveryId !== null || !parkedMatches
      || canonicalJson(before.scopedDeliveries) !== canonicalJson(remaining)
      || canonicalJson(before.lastAcknowledgedDelivery ?? null) !== canonicalJson(after.lastAcknowledgedDelivery ?? null)
      || canonicalJson(before.acknowledgedDeliveries ?? []) !== canonicalJson(after.acknowledgedDeliveries ?? [])
      || canonicalJson(before.lastDeliveryDiscard ?? null) !== canonicalJson(after.lastDeliveryDiscard ?? null)) {
      throw Object.assign(new Error("Delivery ownership changed during tab preparation."), { code:"PLAIN_START_TAB_OWNERSHIP_CHANGED" });
    }
    return after;
  };
  const collectVerified = async (target, expectedParked) => ({
    ...await collect(target), delivery:await readUnchangedOwnership(expectedParked),
  });
  const retryableTabError = error => ["TAB_CHANGED", "TAB_DOCUMENT_CHANGED", "TAB_FOCUS_UNCONFIRMED",
    "PLAIN_START_TAB_NOT_VERIFIED", "PLAIN_START_TAB_NOT_FOCUSED",
    "UI_CONTRACT_CHANGED", "CONTENT_SCRIPT_MESSAGE_TIMEOUT"].includes(error.code);
  const tried = new Set();
  const tryExisting = async tabs => {
    for (const tab of tabs.filter(eligible)) {
      if (tried.has(tab.tabId)) continue;
      tried.add(tab.tabId);
      const target = {tabId:tab.tabId, documentId:tab.documentId, conversationUrl:root};
      try {
        return await preflightPlainStartTab({ target, role, collect:() => collectVerified(target),
          focus:() => web.focusCandidateTab({ ...target, url:root, expiresAt:Date.now() + 10_000 }) });
      } catch (error) {
        if (error.code !== "PLAIN_START_TAB_OWNERSHIP_NOT_READY" && !retryableTabError(error)) throw error;
      }
    }
    return null;
  };
  if (!parkedOwner && !freshOnly) {
    let existing;
    if (pinnedRoot) {
      try { existing = await tryExisting((await collect(before)).tabs); }
      catch (error) { if (!retryableTabError(error)) throw error; }
    }
    existing ??= await tryExisting((await collect()).tabs);
    if (existing) return existing;
  }
  // A failed fresh tab can be left on a loading page. Keep it intact and try one other tab.
  for (let attempt = 0;; attempt++) {
    if (!parkedOwner) await readUnchangedOwnership();
    const binding = newReviewerBinding(role);
    try {
      let freshComposer;
      const tab = await web.resume({ binding, focus:true, createNewConversation:true, clearFreshComposer:!parkedOwner,
        onFreshComposer:outcome=>{ freshComposer = outcome; } });
      if (tab.bindingStatus !== "ROOT_READY" || tab.conversationUrl !== root) {
        throw Object.assign(new Error("The new review tab was not bound to the start page."), { code:"PLAIN_START_TAB_NOT_VERIFIED" });
      }
      const target = {tabId:tab.tabId, documentId:tab.documentId, conversationUrl:root};
      const verified = await waitForFocusedPlainStartTab(() => collectVerified(target, parkedOwner), target, undefined, role);
      return { ...verified, freshComposer };
    } catch (error) {
      if (parkedOwner || freshOnly || attempt > 0 || !retryableTabError(error)) throw error;
    }
  }
}

export function plainContinuationBlocked({ operationBusy, unsettledDeliveries, safeTargetVerified }) {
  return operationBusy || (unsettledDeliveries && !safeTargetVerified);
}

/** @typedef {ReturnType<typeof loadConfig>} RuntimeConfig */

export function createSequentialQueryTargetPreflight({
  webSession, getSequentialQuery, collectPlainTabDiagnostics, preflightPlainStartTab, verifyPlainStartTab,
  collectSelectorDiagnostics, extensionTransport, plainRunRoot, readAcknowledgedCriticDraftCopy,
  findAcknowledgedPromptDraftCopy, getLiveRuntime, webOperationBusy, clearVerifiedPlainDraftCopy,
  createWebSessionBinding, requestComposerClear, plainDeliveryOwnershipFingerprint, workspace = undefined,
}) {
  const rootUrl = webConversationProvider(webSession.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider).rootUrl;
  return async ({ runId, role, sessionId, priorBinding, target }) => {
        const before = (await webSession.inspect())?.binding;
        if (!before || before.runId !== runId || before.sessionId !== sessionId
          || before.tabId !== priorBinding.tabId || before.documentId !== priorBinding.documentId
          || before.bindingStatus !== priorBinding.bindingStatus) {
          throw Object.assign(new Error("The active Bridge binding changed before same-turn rebind."), { code:"QUERY_BINDING_CHANGED" });
        }
        const candidate = { tabId:target.tabId, documentId:target.documentId,
          conversationUrl:priorBinding.conversationUrl ?? rootUrl };
        const firstSnapshot = await collectPlainTabDiagnostics(candidate);
        const firstTab = firstSnapshot.tabs.find(tab => tab.tabId === candidate.tabId);
        const firstFailures = plainStartTabFailedFields(firstTab, candidate);
        let tab;
        let verifiedSnapshot;
        let clearedDraft;
        if (firstFailures.length === 0) {
          tab = await preflightPlainStartTab({ target:candidate,
            collect:() => collectPlainTabDiagnostics(candidate),
            focus:() => webSession.focusCandidateTab({ tabId:candidate.tabId, url:candidate.conversationUrl,
              documentId:candidate.documentId, expiresAt:Date.now() + 10_000 }) });
          verifiedSnapshot = await collectPlainTabDiagnostics(candidate);
          tab = verifyPlainStartTab(verifiedSnapshot, candidate, true);
        } else if (role === "JUDGE" && candidate.conversationUrl === rootUrl
          && firstTab?.composerEmpty === false && firstFailures.length === 1 && firstFailures[0] === "composerEmpty") {
          const saved = await getSequentialQuery(runId);
          const criticTurnId = saved?.roles?.CRITIC?.turnId;
          const composerFingerprint = await collectSelectorDiagnostics(extensionTransport, { composerTarget:{ tabId:candidate.tabId,
            documentId:candidate.documentId } });
          let expectedDraft = await readAcknowledgedCriticDraftCopy(plainRunRoot, runId, criticTurnId, { ...candidate, workspace }).catch(() => null);
          const editable = composerFingerprint?.composerFingerprint?.metrics?.editable;
          if (!expectedDraft || expectedDraft.sha256 !== editable?.sha256 || expectedDraft.utf8Bytes !== editable?.utf8Bytes) {
            expectedDraft = await findAcknowledgedPromptDraftCopy(plainRunRoot, { ...candidate, workspace }, composerFingerprint, runId).catch(() => null);
          } else expectedDraft = { ...expectedDraft, sourceRunId:runId,
            sourceRole:"CRITIC", sourceTurnId:criticTurnId };
          if (!expectedDraft) throw Object.assign(new Error("The visible prompt is not a verified acknowledged Bridge prompt copy."), {
            code:"COMPOSER_DRAFT_UNVERIFIED", failedChecks:firstFailures,
          });
          const live = await getLiveRuntime();
          const targetResult = await clearVerifiedPlainDraftCopy({ web:webSession, target:candidate, sessionId, expectedDraft,
            collect:() => collectPlainTabDiagnostics(candidate),
            fingerprint:() => collectSelectorDiagnostics(extensionTransport, { composerTarget:{ tabId:candidate.tabId,
              documentId:candidate.documentId } }),
            isBusy:() => webOperationBusy(live, 1),
            rebind:async () => {
              const active = (await webSession.inspect())?.binding;
              if (!active || active.runId !== runId || active.sessionId !== sessionId
                || active.tabId !== priorBinding.tabId || active.documentId !== priorBinding.documentId) {
                throw Object.assign(new Error("The saved query binding changed before clearing its verified prompt copy."), {
                  code:"QUERY_BINDING_CHANGED",
                });
              }
              const requested = createWebSessionBinding({ ...priorBinding, tabId:null, windowId:null, documentId:null,
                frameId:null, conversationUrl:null, conversationId:null, title:null,
                lastObservedUserMessageId:null, lastObservedAssistantMessageId:null, bindingStatus:"NEEDS_REBIND" });
              return webSession.rebind({ binding:requested, tabId:candidate.tabId, focus:false });
            },
            clear:args => requestComposerClear({ ...args, verified:true }),
          });
          clearedDraft = { ...targetResult.clearedDraft };
          verifiedSnapshot = await collectPlainTabDiagnostics(candidate);
          tab = verifyPlainStartTab(verifiedSnapshot, candidate, true);
        } else {
          throw Object.assign(new Error("Replacement document failed Bridge preflight."), {
            code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:firstFailures,
          });
        }
        const after = (await webSession.inspect())?.binding;
        const bindingMatches = clearedDraft
          ? after?.runId === runId && after.sessionId === sessionId && after.tabId === candidate.tabId
            && after.documentId === candidate.documentId && after.bindingStatus === "ROOT_READY"
          : after?.runId === runId && after.sessionId === sessionId && after.tabId === priorBinding.tabId
            && after.documentId === priorBinding.documentId && after.bindingStatus === priorBinding.bindingStatus;
        if (!bindingMatches) {
          throw Object.assign(new Error("The active Bridge binding changed during rebind preflight."), { code:"QUERY_BINDING_CHANGED" });
        }
        return { verified:true, tabId:tab.tabId, documentId:tab.documentId,
          composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent,
          busy:tab.busy, generating:tab.generating, conflictOwnership:false,
          visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true,
          ownershipFingerprint:plainDeliveryOwnershipFingerprint(verifiedSnapshot), ...(clearedDraft ? { clearedDraft } : {}) };
  };
}
