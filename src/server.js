import { createDeliveryRecoveryAudit } from "./diagnostics/delivery-recovery-audit.js";
import { readPersistedDelivery } from "./diagnostics/persisted-delivery.js";
import { enqueueAgentReport } from "./diagnostics/report-store.js";
import { diagnosticFailure } from "./diagnostics/diagnostic-schema.js";
import { createAutomaticAgentReport } from "./diagnostics/agent-report.js";
import { ResourceClosureError, isResourceClosureFailure } from "./persistence/resource-closure.js";
import { PreparationService } from "./orchestration/preparation-service.js";
import { readSettledRoleAssessments } from "./orchestration/review-response-recovery.js";
import { hasPersistedWorkForAbandonment } from "./persistence/abandonment-safety.js";
import { historyWorkerClosureEvidence } from "./persistence/code-change-history-job.js";
import { installDeliveryOwnershipInspection } from "./orchestration/delivery-ownership.js";
import { assertQueuedPreparationAck, createDeliveryRecoveryActions } from "./orchestration/delivery-recovery-actions.js";
import { createHash, randomUUID } from "node:crypto";
import { readInitialJudgeRecovery } from "./plain-run-history.js";
import { runInitialJudgeRecovery } from "./orchestration/plain-worker-loop.js";
import { createExtensionIdentityPairing } from "./runtime/web/extension-pairing.js";
import { collectSelectorDiagnostics } from "./orchestration/selector-diagnostics.js";
import { handleMessageDomInspection } from "./orchestration/message-dom-inspection.js";
import { GitChangeWorkspace } from "./repository/git-change-workspace.js";
import { chooseProjectFolder } from "./repository/folder-picker.js";
import http from "node:http";
import { createServerObserver, diagnosticErrorCode } from "./diagnostics/server-observer.js";
import { closeSteps } from "./diagnostics/shutdown.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import { WebSocket, WebSocketServer } from "ws";
import { installDecisionEvidenceStorage } from "./evidence/decision-evidence-store.js";
import { loadConfig } from "./config.js";
import { AuditProjectSettings } from "./orchestration/audit-project-settings.js";
import { defaultReviewerConfiguration } from "./orchestration/reviewer-settings.js";
import { isTerminalRunPhase } from "./domain/run-state-machine.js";
import {
  ChatGptWebSessionAdapter,
  createWebSessionBinding,
  createReviewerWebProviderSessions,
  WebExtensionTransport,
} from "./runtime/web/index.js";
import { createLiveDiscussionRuntime } from "./runtime/live-discussion-runtime.js";
import { LocalAuthError, LocalSessionAuthenticator } from "./security/local-auth.js";
import { nowIso } from "./utils.js";
import { DashboardController } from "./orchestration/dashboard-controller.js";
import { redactForEvidence } from "./security/redaction.js";
import { canonicalJson } from "./domain/canonical-json.js";
import { hasUnsettledDeliveries, observeExtensionRelease, reloadExtension } from "./runtime/web/live-update.js";
import { runPlainCriticContinuation, runPlainCrossReview, runPlainJudgeContinuation, runPlainWorkerLoop } from "./orchestration/plain-worker-loop.js";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "./orchestration/plain-sequential-query.js";
import { closeAcknowledgedPlainTab } from "./orchestration/plain-role-loop.js";
import { registerPlainTodoRoutes } from "./orchestration/plain-todo-routes.js";
import { validLiveTodoTasks } from "./domain/plain-todo-ledger.js";
import { inspectPreDispatchLiveTodoRecovery, readPlainTodoLedger, verifyPreDispatchLiveTodoRecovery } from "./persistence/plain-todo-ledger.js";
import { findPlainDelivery, listPlainRuns, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainCrossReviewSource, readPlainRun, readReusablePlainDiff, readReusablePlainDiffSubset, recordPlainAck, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyCopiedPlainDraft, verifyUnsentPlainDraft } from "./plain-run-history.js";
import { appendFile, realpath } from "node:fs/promises";
import { plainStartTabFailedFields, plainStartTabFailureDiagnostics } from "../public/plain-start-tab-checks.js";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);
const publicDir = path.resolve(dirname, "../public");
const MAX_LOCAL_MESSAGE_BYTES = 1024 * 1024;
const LIVE_ORCHESTRATION_UNAVAILABLE =
  "Connect the browser extension and configure the required providers to start a live run.";

export function verifyPlainStartTab(snapshot, startTab, requireFocus = false) {
  const tab = snapshot?.tabs?.find(item => item.tabId === startTab.tabId);
  const failedChecks = plainStartTabFailedFields(tab, startTab);
  if (failedChecks.length) {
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

function plainDeliveryOwnershipFingerprint(snapshot) {
  const delivery = snapshot?.delivery;
  if (!delivery || delivery.extensionBusy !== false || !Array.isArray(delivery.scopedDeliveries)
    || delivery.scopedDeliveriesTruncated === true) {
    throw Object.assign(new Error("Full Bridge delivery ownership is required before reviewer submission."), {
      code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN",
    });
  }
  return createHash("sha256").update(canonicalJson({
    currentDeliveryId:delivery.currentDeliveryId ?? null,
    tabId:delivery.tabId ?? null,
    scopedDeliveries:delivery.scopedDeliveries,
    lastAcknowledgedDelivery:delivery.lastAcknowledgedDelivery ?? null,
    lastDeliveryDiscard:delivery.lastDeliveryDiscard ?? null,
    extensionBusy:delivery.extensionBusy,
    scopedDeliveriesTruncated:delivery.scopedDeliveriesTruncated ?? false,
  })).digest("hex");
}

export function validatePlainStartTabs(value, reviewerOrder) {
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
    tabId:value[role].tabId, documentId:value[role].documentId, conversationUrl:"https://chatgpt.com/",
  }]));
}

export function verifyPlainStartTabs(snapshot, startTabs, firstRole = "CRITIC") {
  if (!startTabs?.[firstRole]) {
    throw Object.assign(new Error(`The ${firstRole} start tab was not preflighted.`), {code:`PLAIN_${firstRole}_START_TAB_REQUIRED`});
  }
  return { [firstRole]:verifyPlainStartTab(snapshot, startTabs[firstRole]) };
}

export function validatePlainCoverageContract(value, reviewerOrder, hasExpectedDiff) {
  if (reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || !hasExpectedDiff) return null;
  if (typeof value !== "string" || value.trim().length < 100 || value.length > 32_000) {
    throw Object.assign(new Error("Independent code review requires the shared file coverage contract."), {code:"PLAIN_COVERAGE_CONTRACT_REQUIRED"});
  }
  return value.trim();
}

async function waitForFocusedPlainStartTab(collect, target, timeoutMs = 2_500) {
  const deadline = performance.now() + timeoutMs;
  while (true) {
    try {
      return verifyPlainStartTab(await collect(), target, true);
    } catch (error) {
      const remaining = deadline - performance.now();
      if (error.code !== "PLAIN_START_TAB_NOT_FOCUSED" || remaining <= 0) throw error;
      await delay(Math.min(200, remaining));
      if (performance.now() >= deadline) throw error;
    }
  }
}

export async function preflightPlainStartTab({ target, collect, focus, focusTimeoutMs = 2_500 }) {
  verifyPlainStartTab(await collect(), target);
  await focus();
  return waitForFocusedPlainStartTab(collect, target, focusTimeoutMs);
}

async function readPlainTabOwnership(web) {
  const state = await web.inspectDelivery();
  if (state?.extensionBusy !== false || !Array.isArray(state.scopedDeliveries)
    || state.scopedDeliveriesTruncated === true
    || state.scopedDeliveries.some(owner => !owner?.deliveryId || !Number.isSafeInteger(owner.tabId))) {
    throw Object.assign(new Error("Review-tab ownership could not be verified."), { code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN" });
  }
  return state;
}

export async function bindVerifiedPlainDraftCopy({ web, target, expectedDraft, collect, fingerprint, isBusy }) {
  const fail = code => { throw Object.assign(new Error("The verified review copy cannot be bound."), { code }); };
  const before = await readPlainTabOwnership(web);
  if (before.currentDeliveryId !== null || before.scopedDeliveries.some(owner => owner.tabId === target.tabId)) {
    fail("COMPOSER_DELIVERY_CONFLICT");
  }
  const tab = (await collect()).tabs.find(candidate => candidate.tabId === target.tabId);
  if (tab?.composerEmpty !== false || plainStartTabFailedFields(tab, target).some(field => field !== "composerEmpty")) {
    fail("COMPOSER_TARGET_CHANGED");
  }
  const editable = (await fingerprint()).composerFingerprint?.metrics?.editable;
  if (editable?.sha256 !== expectedDraft.sha256 || editable?.utf8Bytes !== expectedDraft.utf8Bytes) {
    fail("COMPOSER_DRAFT_CHANGED");
  }
  if (isBusy()) fail("WEB_SESSION_BUSY");
  if (before.tabId === target.tabId && before.documentId === target.documentId
    && (await web.inspect()).sessionReady === true) return;

  const runId = `plain_${randomUUID()}`;
  const binding = createWebSessionBinding({ runId, sessionId:`web_${runId}_CRITIC`,
    bindingStatus:"NEEDS_REBIND", tabId:null, windowId:null, documentId:null, frameId:null,
    conversationUrl:null, conversationId:null, title:null, lastObservedUserMessageId:null, lastObservedAssistantMessageId:null });
  const rebound = await web.rebind({ binding, tabId:target.tabId });
  if (rebound?.tabId !== target.tabId || rebound.documentId !== target.documentId || rebound.frameId !== 0
    || rebound.conversationUrl !== target.conversationUrl || rebound.bindingStatus !== "ROOT_READY") {
    fail("COMPOSER_TARGET_CHANGED");
  }
  const after = await readPlainTabOwnership(web);
  if (isBusy() || after.currentDeliveryId !== null || after.tabId !== target.tabId || after.documentId !== target.documentId
    || canonicalJson(after.scopedDeliveries) !== canonicalJson(before.scopedDeliveries)
    || canonicalJson(after.lastAcknowledgedDelivery ?? null) !== canonicalJson(before.lastAcknowledgedDelivery ?? null)
    || canonicalJson(after.lastDeliveryDiscard ?? null) !== canonicalJson(before.lastDeliveryDiscard ?? null)) {
    fail("COMPOSER_OWNERSHIP_CHANGED");
  }
}

export async function clearVerifiedPlainDraftCopy({ web, target, expectedDraft, collect, fingerprint, isBusy, rebind, clear }) {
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
    lastDeliveryDiscard:state.lastDeliveryDiscard ?? null, extensionBusy:state.extensionBusy,
    scopedDeliveriesTruncated:state.scopedDeliveriesTruncated ?? false });
  const inspectCopy = async () => {
    const snapshot = await collect();
    const tab = snapshot.tabs.find(candidate => candidate.tabId === target.tabId);
    const failed = plainStartTabFailedFields(tab, target);
    if (tab?.composerEmpty !== false || failed.length !== 1 || failed[0] !== "composerEmpty") {
      fail("COMPOSER_TARGET_CHANGED");
    }
    const editable = (await fingerprint())?.composerFingerprint?.metrics?.editable;
    if (editable?.sha256 !== expectedDraft.sha256 || editable?.utf8Bytes !== expectedDraft.utf8Bytes) {
      fail("COMPOSER_DRAFT_CHANGED");
    }
    return { snapshot, tab };
  };
  if (!expectedDraft || !/^[a-f0-9]{64}$/u.test(expectedDraft.sha256 ?? "")
    || !Number.isSafeInteger(expectedDraft.utf8Bytes) || expectedDraft.utf8Bytes <= 0
    || typeof rebind !== "function" || typeof clear !== "function") fail("COMPOSER_DRAFT_UNVERIFIED");
  if (isBusy()) fail("WEB_SESSION_BUSY");
  const before = await ownerState();
  await inspectCopy();
  const binding = await rebind();
  if (binding?.tabId !== target.tabId || binding.documentId !== target.documentId
    || binding.frameId !== 0 || binding.conversationUrl !== target.conversationUrl
    || !["ROOT_READY", "BOUND"].includes(binding.bindingStatus)) fail("COMPOSER_TARGET_CHANGED");
  const afterBind = await ownerState();
  if (ownerProof(afterBind) !== ownerProof(before) || isBusy()) fail("COMPOSER_OWNERSHIP_CHANGED");
  await inspectCopy();
  const cleared = await clear({ tabId:target.tabId, documentId:target.documentId, expectedDraft });
  if (cleared?.empty !== true || cleared.tabId !== target.tabId || cleared.documentId !== target.documentId) {
    fail(cleared?.code ?? "COMPOSER_CLEAR_UNCONFIRMED");
  }
  const snapshot = await collect();
  const tab = verifyPlainStartTab(snapshot, target, true);
  const editable = (await fingerprint())?.composerFingerprint?.metrics?.editable;
  const afterClear = await ownerState();
  const active = (await web.inspect())?.binding;
  if (editable?.utf8Bytes !== 0 || editable.hasNonWhitespace !== false || tab.attachmentsPresent !== false
    || tab.busy !== false || tab.generating !== false || isBusy() || ownerProof(afterClear) !== ownerProof(before)
    || active?.tabId !== target.tabId || active.documentId !== target.documentId
    || active.runId !== binding.runId || active.sessionId !== binding.sessionId) fail("COMPOSER_CLEAR_UNCONFIRMED");
  return { verified:true, tabId:target.tabId, documentId:target.documentId, composerEmpty:true,
    attachmentsPresent:false, busy:false, generating:false, conflictOwnership:false, visible:true, hasFocus:true,
    ownershipFingerprint:plainDeliveryOwnershipFingerprint(snapshot), clearedDraft:expectedDraft };
}

export async function preparePlainReviewTab({ web, collect, role, parkFailedDelivery, freshOnly = false }) {
  const root = "https://chatgpt.com/";
  const before = await readPlainTabOwnership(web);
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
        return await preflightPlainStartTab({ target, collect:() => collectVerified(target),
          focus:() => web.focusCandidateTab({ ...target, url:root, expiresAt:Date.now() + 10_000 }) });
      } catch (error) {
        if (!retryableTabError(error)) throw error;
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
    const runId = `plain_${randomUUID()}`;
    const binding = createWebSessionBinding({
      sessionId:`web_${runId}_${role}`, runId, bindingStatus:"NEEDS_REBIND",
      tabId:null, windowId:null, conversationId:null, conversationUrl:null, title:null,
      lastObservedUserMessageId:null, lastObservedAssistantMessageId:null,
    });
    try {
      let freshComposer;
      const tab = await web.resume({ binding, focus:true, createNewConversation:true, clearFreshComposer:!parkedOwner,
        onFreshComposer:outcome=>{ freshComposer = outcome; } });
      if (tab.bindingStatus !== "ROOT_READY" || tab.conversationUrl !== root) {
        throw Object.assign(new Error("The new review tab was not bound to the start page."), { code:"PLAIN_START_TAB_NOT_VERIFIED" });
      }
      const target = {tabId:tab.tabId, documentId:tab.documentId, conversationUrl:root};
      const verified = await waitForFocusedPlainStartTab(() => collectVerified(target, parkedOwner), target);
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

function writeUpgradeRejection(socket, statusLine, message = "") {
  const body = message ? `${message}\n` : "";
  socket.write([
    `HTTP/1.1 ${statusLine}`,
    "Connection: close",
    "Content-Type: text/plain; charset=utf-8",
    `Content-Length: ${Buffer.byteLength(body)}`,
    "",
    body,
  ].join("\r\n"));
  socket.destroy();
}

export function createSequentialQueryTargetPreflight({
  webSession, getSequentialQuery, collectPlainTabDiagnostics, preflightPlainStartTab, verifyPlainStartTab,
  collectSelectorDiagnostics, extensionTransport, plainRunRoot, readAcknowledgedCriticDraftCopy,
  findAcknowledgedPromptDraftCopy, getLiveRuntime, webOperationBusy, clearVerifiedPlainDraftCopy,
  createWebSessionBinding, requestComposerClear, plainDeliveryOwnershipFingerprint,
}) {
  return async ({ runId, role, sessionId, priorBinding, target }) => {
        const before = (await webSession.inspect())?.binding;
        if (!before || before.runId !== runId || before.sessionId !== sessionId
          || before.tabId !== priorBinding.tabId || before.documentId !== priorBinding.documentId
          || before.bindingStatus !== priorBinding.bindingStatus) {
          throw Object.assign(new Error("The active Bridge binding changed before same-turn rebind."), { code:"QUERY_BINDING_CHANGED" });
        }
        const candidate = { tabId:target.tabId, documentId:target.documentId,
          conversationUrl:priorBinding.conversationUrl ?? "https://chatgpt.com/" };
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
        } else if (role === "JUDGE" && candidate.conversationUrl === "https://chatgpt.com/"
          && firstTab?.composerEmpty === false && firstFailures.length === 1 && firstFailures[0] === "composerEmpty") {
          const saved = await getSequentialQuery(runId);
          const criticTurnId = saved?.roles?.CRITIC?.turnId;
          const composerFingerprint = await collectSelectorDiagnostics(extensionTransport, { composerTarget:{ tabId:candidate.tabId,
            documentId:candidate.documentId } });
          let expectedDraft = await readAcknowledgedCriticDraftCopy(plainRunRoot, runId, criticTurnId, candidate).catch(() => null);
          const editable = composerFingerprint?.composerFingerprint?.metrics?.editable;
          if (!expectedDraft || expectedDraft.sha256 !== editable?.sha256 || expectedDraft.utf8Bytes !== editable?.utf8Bytes) {
            expectedDraft = await findAcknowledgedPromptDraftCopy(plainRunRoot, candidate, composerFingerprint).catch(() => null);
          } else expectedDraft = { ...expectedDraft, sourceRunId:runId,
            sourceRole:"CRITIC", sourceTurnId:criticTurnId };
          if (!expectedDraft) throw Object.assign(new Error("The visible prompt is not a verified acknowledged Bridge prompt copy."), {
            code:"COMPOSER_DRAFT_UNVERIFIED", failedChecks:firstFailures,
          });
          const live = await getLiveRuntime();
          const targetResult = await clearVerifiedPlainDraftCopy({ web:webSession, target:candidate, expectedDraft,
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

/** @param {{runtimeConfig?: RuntimeConfig, createLiveRuntime?: typeof createLiveDiscussionRuntime, onDiagnostic?: (event:any) => void, preservePendingDeliveries?: boolean, plainReviewFixture?: any}} [options] */
export function createBridgeServer({
  runtimeConfig,
  createLiveRuntime = createLiveDiscussionRuntime,
  onDiagnostic,
  preservePendingDeliveries = false,
  plainReviewFixture,
} = {}) {
  if (!runtimeConfig || typeof runtimeConfig !== "object") {
    throw new TypeError("createBridgeServer requires runtimeConfig.");
  }
  let agentReport;
  const diagnostics = createServerObserver(event => {
    try {onDiagnostic?.(event);} catch { /* Diagnostic callbacks cannot alter operation results. */ }
    if (["runtime.initialization.failed","preparation.initialization.failed","preparation.mutation.failed"].includes(event.type))
      void agentReport?.incident({code:event.code ?? "SERVER_STAGE_FAILED",details:{stage:event.type === "runtime.initialization.failed"
        ? "RUNTIME_INITIALIZATION" : event.type === "preparation.initialization.failed" ? "PREPARATION_INITIALIZATION" : "PREPARATION_MUTATION"}},"CONTROLLER");
    if (event.type === "request.completed" && event.status >= 400) void agentReport?.incident({code:"HTTP_REQUEST_FAILED",httpStatus:event.status,route:event.route,at:event.at,
      details:{stage:"HTTP"}},"CONTROLLER_HTTP","HTTP");
  });
  const projectSettings = new AuditProjectSettings({
    filename: path.join(runtimeConfig.persistence?.databasePath
      ? path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")) : path.join(runtimeConfig.workspace || process.cwd(), ".agent-controller"), "audit-project.json"),
    fallbackFile: runtimeConfig.auditProjectFile,
  });
  let auditSettings = projectSettings.snapshot();

  const extensionConfigured = runtimeConfig.demoMode === false
    && runtimeConfig.webExtension?.enabled === true;
  const extensionPairing = extensionConfigured ? createExtensionIdentityPairing({
    directory: path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")),
    configuredIdentity: runtimeConfig.webExtension.expectedExtensionIdentity,
    sharedSecret: runtimeConfig.webExtension.sharedSecret,
  }) : null;
  const extensionTransport = extensionConfigured
    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,
        expectedExtensionIdentity: extensionPairing.identity })
    : null;
  const webSession = extensionTransport
    ? new ChatGptWebSessionAdapter({
        transport: extensionTransport,
        responseTimeoutMs: runtimeConfig.relay.webResponseTimeoutMs,
      })
    : null;
  const plainWorkerMode = process.env.BRIDGE_ISOLATED_PLAIN_WORKER === "1";
  const plainRunRoot = path.dirname(runtimeConfig.persistence?.databasePath
    ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite"));
  let plainWorkerRun = null;
  const plainTodoStartsInFlight = new Set();
  const plainTodoRecoveryStartsInFlight = new Set();
  let plainSequentialRun = null;
  let freshPlainRun = null;
  let plainEvidenceRecovery = null;
  if (extensionTransport) installDecisionEvidenceStorage(extensionTransport,
    path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller"),
    receipt => console.info("[bridge:decision-evidence]", receipt),
    { allowPrepare: context => !preservePendingDeliveries
      || (freshPlainRun?.status === "RUNNING" && context?.runId === freshPlainRun.runId)
      || (plainWorkerRun?.judgeTurnId && context?.runId === plainWorkerRun.runId && context.turnId === plainWorkerRun.judgeTurnId)
      || (plainWorkerRun?.criticTurnId && context?.runId === plainWorkerRun.runId && context.turnId === plainWorkerRun.criticTurnId)
      || (["RUNNING", "RECOVERY_REQUIRED"].includes(plainSequentialRun?.status)
        && plainSequentialRun?.runId && context?.runId === plainSequentialRun.runId
        && [plainSequentialRun.criticTurnId, plainSequentialRun.judgeTurnId].includes(context.turnId))
      || (plainEvidenceRecovery && context?.runId === plainEvidenceRecovery.runId
        && context.turnId === plainEvidenceRecovery.deliveryId && context.conversationId === plainEvidenceRecovery.conversationId
        && context.userMessageId === plainEvidenceRecovery.userMessageId && context.phase === "COMPLETED") });
let plainContinuationStarting = false;
  const reviewerWebProviders = extensionTransport && webSession
    ? createReviewerWebProviderSessions({
        transport:extensionTransport,
        chatGptSession:webSession,
        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,
      })
    : null;
  const dashboardAuth = runtimeConfig.dashboard?.token
    ? new LocalSessionAuthenticator({
        token: runtimeConfig.dashboard.token,
        allowedOrigins: [runtimeConfig.baseUrl],
      })
    : null;
  // Browser sessions use a separate, process-lifetime token, never the .env secret.
  // DASHBOARD_TOKEN is optional and only adds a stable credential for explicit
  // local API/automation clients.
  const browserSession = LocalSessionAuthenticator.issue({ allowedOrigins: [runtimeConfig.baseUrl] });
  function verifyDashboardAuthorization(authorization) {
    if (dashboardAuth !== null) {
      try {
        dashboardAuth.verifyAuthorizationHeader(authorization);
        return;
      } catch (error) {
        if (!(error instanceof LocalAuthError)) throw error;
      }
    }
    browserSession.authenticator.verifyAuthorizationHeader(authorization);
  }

  function verifyDashboardOrigin(origin) {
    browserSession.authenticator.verifyOrigin(origin);
  }

  function verifyLocalBrowser(req) {
    const peer = req.socket.remoteAddress;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer)
        || req.get("host") !== new URL(runtimeConfig.baseUrl).host
        || req.get("sec-fetch-site") !== "same-origin") {
      throw new LocalAuthError("Open the dashboard at the configured local server address.", "LOCAL_BROWSER_REQUIRED", 403);
    }
    browserSession.authenticator.verifyOrigin(req.get("origin"));
  }
  function sendDashboardAuthFailure(res, error, fallbackStatus) {
    const localAuthError = error instanceof LocalAuthError;
    res.status(localAuthError ? error.statusCode : fallbackStatus).json({
      code:localAuthError ? error.code : "DASHBOARD_AUTH_FAILED",
      error:error.message,
    });
  }
  let liveRuntime = null;
  let liveRuntimePromise = null;
  const runtimeClosureFailures = [];
  let runtimeAttempt = 0;
  let closing = false;
  let updating = false;
  let autoAckInFlight = false;
  let lastAutoAckAttempt = null;
  let preparationAckEvidence = null;
  let dashboardMutations = 0;
  const extensionRelease = observeExtensionRelease(extensionTransport);
  const releaseStatus = () => ({
    serverVersion:process.env.BRIDGE_MANAGED_RELEASE ?? null,
    serverProcessId:process.pid,
    extensionVersion:extensionRelease()?.version ?? null,
    extensionBuildId:extensionRelease()?.buildId ?? null,
    extensionBootId:extensionRelease()?.bootId ?? null,
    runtimeReady:liveRuntime !== null && preparationService !== null,
  });
  const runtimeInitialization = new AbortController();

  function retainRuntimeClosureFailure(error, attempt) {
    if (error?.code === "LIVE_RUNTIME_CLEANUP_FAILED" && isResourceClosureFailure(error)
      && !runtimeClosureFailures.includes(error)) {
      runtimeClosureFailures.push(error);
      diagnostics.emit("runtime.initialization.closure", {
        attempt,
        operationCode:diagnosticErrorCode(error.operationError),
        resources:error.resourceFailures.map(failure => ({
          owner:failure.resourceOwner, stage:failure.failureStage, code:diagnosticErrorCode(failure.error),
          closureEvidence:failure.closureEvidence ?? null,
        })),
      });
    }
  }

  async function getLiveRuntime() {
    if (closing) throw new Error("Server is shutting down.");
    if (runtimeConfig.demoMode) {
      throw new Error("Demo mode cannot create a live discussion runtime.");
    }
    if (!webSession) {
      throw new Error("Web extension integration is not configured.");
    }
    if (liveRuntime !== null) {
      await liveRuntime.codeChanges?.store?.prepareForRead?.({signal:runtimeInitialization.signal});
      return liveRuntime;
    }
    if (liveRuntimePromise === null) {
      const attempt = ++runtimeAttempt;
      diagnostics.emit("runtime.initialization.started", {attempt});
      let initialization;
      try {
        initialization = createLiveRuntime({
          runtimeConfig:{ ...runtimeConfig, auditProject:auditSettings.project },
          webSession,
          reviewerWebProviders,
          initializationSignal:runtimeInitialization.signal,
          onDiagnostic:event => diagnostics.emit(event.type, event),
        });
      } catch (error) {
        retainRuntimeClosureFailure(error, attempt);
        diagnostics.emit("runtime.initialization.failed",{attempt, code:diagnosticErrorCode(error)});
        throw error;
      }
      liveRuntimePromise = initialization
        .then((runtime) => {
          liveRuntime = runtime;
          diagnostics.emit("runtime.initialization.completed", {attempt});
          return runtime;
        })
        .catch((error) => {
          // Operation rejection alone does not prove failed resource closure.
          retainRuntimeClosureFailure(error, attempt);
          diagnostics.emit("runtime.initialization.failed",{attempt, code:diagnosticErrorCode(error)});
          throw error;
        })
        .finally(() => {
          liveRuntimePromise = null;
        });
    }
    return liveRuntimePromise;
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(diagnostics.middleware);
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; form-action 'none'",
    );
    next();
  });
  function livePreflight() {
    const audit = auditSettings;
    const provider = runtimeConfig.codeWorker?.provider ?? "codex";
    const codeWorkerExecutableConfigured = provider === "codex"
      ? runtimeConfig.codex?.executablePath != null
      : runtimeConfig.codeWorker?.executablePath != null;
    const checks = {
      demoModeDisabled: runtimeConfig.demoMode === false,
      codeWorkerExecutableConfigured,
      discussionCodexExecutableConfigured: runtimeConfig.codex?.executablePath != null,
      extensionConfigured,
      extensionAuthenticated: Boolean(extensionTransport?.responsive),
      webAdapterAvailable: webSession !== null,
      commandAuthenticationConfigured: true,
      staticDashboardTokenConfigured: dashboardAuth !== null,
      auditProjectConfigured: audit.project !== null,
    };
    const commonKeys = ["demoModeDisabled", "extensionAuthenticated", "webAdapterAvailable", "commandAuthenticationConfigured"];
    const codeChangeKeys = [...commonKeys, "codeWorkerExecutableConfigured", "auditProjectConfigured"];
    const discussionKeys = [...commonKeys, "discussionCodexExecutableConfigured"];
    const missingFor = (keys) => keys.filter((key) => !checks[key]);
    const missing = missingFor(codeChangeKeys);
    const discussionMissing = missingFor(discussionKeys);
    return Object.freeze({
      checks,
      missing,
      discussionMissing,
      readyForProvisioning: missing.length === 0,
      readyForDiscussion: discussionMissing.length === 0,
      lastWebBinding: extensionTransport?.responsive && extensionTransport.snapshot.binding
        ? { bindingStatus:extensionTransport.snapshot.binding.bindingStatus,
            conversationUrl:extensionTransport.snapshot.binding.conversationUrl,
            sessionId:extensionTransport.snapshot.binding.sessionId }
        : null,
      workerProvider: provider,
      project: audit.project ? {
        projectId: audit.project.projectId,
        targetRoot: audit.project.targetRoot,
        requirementsId: audit.project.requirements.requirementsId,
        revision: audit.project.requirements.revision,
        requirements: audit.project.requirements,
        policy: audit.project.policy,
        reviewers: audit.project.reviewers,
        verifications: audit.project.verifications.map(({ verificationId, purpose }) => ({ verificationId, purpose })),
      } : null,
      projectError: audit.error,
    });
  }

  function requireDashboardMutation(req, res, next, { allowPlainRun = false } = {}) {
    try {
      verifyDashboardOrigin(req.get("origin"));
      verifyDashboardAuthorization(req.get("authorization"));
      if (updating || autoAckInFlight || (!allowPlainRun && (plainWorkerRun?.status === "RUNNING"
        || (plainSequentialRun?.status === "RUNNING" && !req.path.startsWith("/api/plain-sequential-query"))))) return res.status(503).json({code:"RUN_BUSY", message:"Bridge가 작업 또는 전송 상태를 확인하고 있습니다."});
      dashboardMutations++;
      let pending = true;
      const finished = () => {
        if (!pending) return;
        pending = false;
        dashboardMutations--;
        if (preparationAckEvidence?.pending && !dashboardMutations) scheduleAutoAck();
      };
      res.once("finish", finished);
      res.once("close", finished);
      next();
    } catch (error) {
      sendDashboardAuthFailure(res, error, 401);
    }
  }
  const requireCriticContinuationMutation = (req, res, next) =>
    requireDashboardMutation(req, res, next, { allowPlainRun:true });

  const dashboard = new DashboardController({
    getRuntime: getLiveRuntime,
    runtimeReadTimeoutMs: runtimeConfig.dashboard?.runtimeReadTimeoutMs,
    preflight: livePreflight,
    webSession,
    transport: extensionTransport,
  });
  const commandReceipts = new Map();
  let invalidAbandonmentInFlight = false;
  let deliveryRecoveryInFlight = 0;
  const runBusy = () => Object.assign(new Error("진행 중인 작업을 먼저 종료하세요."), {code:"RUN_BUSY"});
  let preparationService = null;
  async function prepareManagedRelease() {
    await getLiveRuntime();
    preparations();
  }
  function preparations() {
    if (closing) throw Object.assign(new Error("Server is shutting down."), {code:"SERVER_CLOSING"});
    if (preparationService) return preparationService;
    const started = performance.now();
    diagnostics.emit("preparation.initialization.started");
    try {
      preparationService = new PreparationService({
        filename: path.join(path.dirname(projectSettings.filename), "preparations.sqlite"),
        onFailure:event => {void agentReport.incident(event,"PREPARATION_SERVICE","PREPARE");},
        web: webSession,
        available: () => Boolean(extensionTransport?.authenticated),
        checkTarget: GitChangeWorkspace.checkTarget,
        /** @param {string | null} conversationUrl
         * @param {{preparationOnly?: boolean, targetRoot?: string}} [options]
         */
        assertStart: async (conversationUrl, { preparationOnly = false, targetRoot } = {}) => {
          const live = await getLiveRuntime();
          if (live.codeChanges?.pendingReviewFor(conversationUrl)) {
            throw Object.assign(new Error("이 대화에 미확인 검토 전송이 있습니다. 기존 전송 상태를 확인하거나 다른 대화를 선택하세요."),
              { code:"REVIEW_DELIVERY_PENDING" });
          }
          if (dashboard.preparationBlocked(live, { preparationOnly, targetRoot })) throw runBusy();
        },
        assertInvalidAbandonment: () => {
          if (liveRuntimePromise || runtimeClosureFailures.some(error => error.resourceFailures.length === 0
            || error.resourceFailures.some(failure => !historyWorkerClosureEvidence(failure.error)))) {
            throw Object.assign(new Error("Runtime initialization or resource closure has an unconfirmed owner."),
              {code:"ABANDONMENT_OWNER_UNCONFIRMED"});
          }
          if (closing || dashboard.isDispatching() || deliveryRecoveryInFlight
            || [...commandReceipts.values()].some(receipt => !receipt.completed)
            || liveRuntime?.codeChanges?.jobs?.size || liveRuntime?.codeChanges?.workers?.size
            || liveRuntime?.codeChanges?.reviewerWebBusy?.() || webSession?.activeTurnId
            || hasPersistedWorkForAbandonment(runtimeConfig.persistence.databasePath)) throw runBusy();
        },
        findRun: async (id) => (await getLiveRuntime()).codeChanges?.get(id) ?? null,
        approve: async (context) => {
          const live = await getLiveRuntime();
          if (!live.codeChanges || !livePreflight().readyForDiscussion) throw new Error("CLI와 웹 연결 상태를 확인하세요.");
          if (dashboard.preparationBlocked(live, { targetRoot:context.targetRoot })) throw runBusy();
          const repository = GitChangeWorkspace.prepareTarget(context.targetRoot);
          const projectId = context.preparationId;
          const project = {
            projectId, targetRoot: context.targetRoot,
            requirements: { requirementsId: projectId + "-requirements", revision: String(context.version),
              authority: "REQUIREMENTS_JSON", sourceRoles: [], unresolvedQuestions: [],
              items: context.agreement.requirements.map((item, index) => ({
                requirementId: "R" + (index + 1), statement: item.statement, acceptanceCriteria: item.acceptanceCriteria,
                required: true, sourceRefs: [],
                verificationMethod: { kinds: ["CODE_SNAPSHOT"], description: "코드 스냅샷 검토 (실행 검증 없음)" },
              })) },
            policy: { maxIterations: 3, maxEvidenceRounds: 3, maxFormatRepairs: 2, totalTimeoutMs: 1800000, turnTimeoutMs: 600000 },
            reviewers: structuredClone(context.reviewers ?? auditSettings.project?.reviewers ?? defaultReviewerConfiguration()),
            verifications: [],
          };
          auditSettings = projectSettings.save(project, projectSettings.snapshot().version);
          live.codeChanges.project = structuredClone(auditSettings.project);
          const result = await live.codeChanges.startPrepared({ objective: context.objective, conversationUrl: context.conversationUrl }, context);
          return { ...result, repository };
        },
      });
      diagnostics.emit("preparation.initialization.completed",{elapsedMs:performance.now()-started});
    } catch (error) {
      diagnostics.emit("preparation.initialization.failed",{code:diagnosticErrorCode(error),elapsedMs:performance.now()-started});
      throw error;
    }
    return preparationService;
  }


  const readDeliverySources = (live) => {
    const contexts = Object.values(preparations().data.contexts);
    return { contexts, runs: live.codeChanges?.list() ?? [], discussionStore: live.store };
  };
  function webOperationBusy(live, ownMutations = 0, ownSequentialRun = false) {
    return closing || updating || autoAckInFlight || dashboardMutations > ownMutations
      || plainWorkerRun?.status === "RUNNING" || (!ownSequentialRun && plainSequentialRun?.status === "RUNNING") || dashboard.isDispatching() || deliveryRecoveryInFlight
      || invalidAbandonmentInFlight || pairingMutation || [...commandReceipts.values()].some(receipt => !receipt.completed)
      || preparations().jobs.size || live.codeChanges?.jobs.size || live.codeChanges?.workers.size
      || live.codeChanges?.reviewerWebBusy() || webSession?.activeTurnId;
  }
  async function recoverStoredAck(live) {
    if (preservePendingDeliveries) return;
    const peer = extensionRelease();
    if (!peer?.bootId || !extensionTransport.responsive || webOperationBusy(live)) return;
    const candidates = readDeliverySources(live).runs.flatMap(run => (run.conversationBindings ?? []).flatMap(binding => {
      const id = binding.activeDeliveryId;
      return id && run.reviewDiscussions?.some(item => item.discussionId === id && item.status === "UNCONFIRMED")
        && run.webDeliveryReceipts?.some(item => item.deliveryId === id && item.state === "ACK_PENDING")
        ? [{ currentDeliveryId:id, runId:run.runId, sessionId:binding.sessionId, conversationUrl:binding.conversationUrl }]
        : [];
    }));
    const service = preparations(), preparation = service.current, session = preparation?.webSession;
    const delivery = preparation?.lifecycle === "ACTIVE"
      ? preparation.deliveries.find(item => item.deliveryId === session.activeDeliveryId
        && item.cancelRequestedAt && item.processingState === "ACK_PENDING" && item.response?.rawText)
      : null;
    const queued = delivery && session.conversationUrl
      ? { currentDeliveryId:delivery.deliveryId, runId:preparation.preparationId,
        sessionId:session.sessionId, conversationUrl:session.conversationUrl }
      : null;
    if (candidates.length + Number(Boolean(queued)) !== 1) return;
    const target = queued ?? candidates[0];
    const evidence = preparationAckEvidence;
    const revision = queued && evidence?.deliveryId === queued.currentDeliveryId ? evidence.revision : 0;
    const attempt = queued ? `preparation:${queued.currentDeliveryId}:${peer.bootId}:${revision}`
      : `advisory:${target.currentDeliveryId}:${peer.bootId}`;
    if (attempt === lastAutoAckAttempt) return;
    if (revision) evidence.pending = false;
    autoAckInFlight = true;
    lastAutoAckAttempt = attempt;
    try {
      if (queued) {
        const snapshot = await deliveryRecovery.inspect(queued);
        assertQueuedPreparationAck(snapshot, delivery.response.rawText);
        if (extensionRelease()?.bootId !== peer.bootId) {
          throw Object.assign(new Error("The extension reconnected during ACK verification."), {code:"EXTENSION_CHANGED"});
        }
        await service.execute("web.reconcile", {
          requestId:randomUUID(), preparationId:queued.runId, expectedVersion:preparation.version,
          sessionId:queued.sessionId, conversationId:session.conversationId,
          conversationUrl:queued.conversationUrl, deliveryId:queued.currentDeliveryId,
        });
      } else {
        await deliveryRecovery.acknowledge(target, {automatic:true});
      }
      console.info("[bridge.ack]", JSON.stringify({status:"RECOVERED", deliveryId:target.currentDeliveryId}));
    } catch (error) {
      console.info("[bridge.ack]", JSON.stringify({status:"DEFERRED", deliveryId:target.currentDeliveryId,
        code:error.code ?? "ACK_UNCONFIRMED"}));
    } finally {
      autoAckInFlight = false;
      if (preparationAckEvidence && preparationAckEvidence !== evidence) scheduleAutoAck();
    }
  }
  async function prepareUpdate(version, { expectedParkedBuildId = null, keepServing = false } = {}) {
    if (preservePendingDeliveries && !/^build-[a-f0-9]{64}$/u.test(expectedParkedBuildId ?? "")) {
      return {status:"BUSY", reason:"DELIVERY_PRESERVATION_ENABLED"};
    }
    if (!preservePendingDeliveries && expectedParkedBuildId) return {status:"BUSY", reason:"DELIVERY_PRESERVATION_REQUIRED"};
    const live = await getLiveRuntime();
    const peer = extensionRelease();
    if (!peer || peer.reloadProtocol !== 1 || !peer.bootId || !extensionTransport.responsive) {
      return {status:"BUSY", reason:"EXTENSION_NOT_READY"};
    }
    if (preservePendingDeliveries && (peer.parkedReloadProtocol !== 1 || !peer.extensionIdentity)) {
      return {status:"BUSY", reason:"PARKED_RELOAD_PROTOCOL_UNSUPPORTED"};
    }
    if (!preservePendingDeliveries && !webOperationBusy(live) && hasUnsettledDeliveries(readDeliverySources(live))) {
      await recoverStoredAck(live);
    }
    if (webOperationBusy(live) || hasUnsettledDeliveries(readDeliverySources(live))) {
      return {status:"BUSY", reason:"ACTIVE_WORK_OR_DELIVERY"};
    }
    if (extensionRelease()?.bootId !== peer.bootId) return {status:"BUSY", reason:"EXTENSION_NOT_READY"};
    updating = true;
    try {
      const result = await reloadExtension(extensionTransport, peer, version, { expectedParkedBuildId });
      if (keepServing || result.status !== "RELOADED") updating = false;
      return result;
    } catch (error) {
      updating = false;
      throw error;
    }
  }
  const deliverySources = async expected => {
    const sources = readDeliverySources(await getLiveRuntime());
    const plainDelivery = expected ? await findPlainDelivery(plainRunRoot, expected) : null;
    if (plainDelivery?.runStatus === "RUNNING" && plainDelivery.runId !== plainWorkerRun?.runId) {
      plainDelivery.runStatus = "INTERRUPTED";
    }
    return { ...sources, plainDelivery };
  };
  let pairingMutation = false;
  async function pairingOwnerBusy() {
    if (extensionTransport.authenticated || dashboard.isDispatching()) return true;
    const live = await getLiveRuntime();
    const { contexts, runs, discussionStore } = readDeliverySources(live);
    return extensionTransport.authenticated || dashboard.isDispatching()
      || preparations().busy || contexts.some(context => context.webSession?.activeDeliveryId
        || (context.deliveries ?? []).some(delivery => delivery.processingState === "ACK_PENDING"))
      || runs.some(run => (run.conversationBindings ?? []).some(binding => binding.activeDeliveryId)
        || (run.webDeliveryReceipts ?? []).some(receipt => receipt.state === "ACK_PENDING"))
      || (discussionStore?.listRuns?.() ?? []).some(run => !isTerminalRunPhase(run.phase)
        || discussionStore.listAgentSessions(run.runId).some(session => session.activeTurnId))
      || preparations().jobs.size || live.codeChanges?.jobs.size || live.codeChanges?.workers.size
      || live.codeChanges?.busy() || live.codeChanges?.reviewerWebBusy();
  }
  app.get("/api/extension-pairing", requireDashboardRead, async (_req, res) => {
    if (!extensionPairing || !extensionTransport) return res.status(503).json({ code: "PAIRING_UNAVAILABLE" });
    const candidate = extensionTransport.pendingPairing;
    let approvalAvailable = false;
    if (candidate && !pairingMutation) {
      try {
        approvalAvailable = !(await pairingOwnerBusy()) && !pairingMutation
          && extensionTransport.pendingPairing?.identity === candidate.identity;
      } catch { /* Approval requires a readable ownership state. */ }
    }
    res.json({ status: extensionTransport.authenticated ? "CONNECTED" : extensionTransport.pendingPairing ? "PENDING" : "NONE",
      currentIdentity: extensionPairing.identity, candidate: extensionTransport.pendingPairing,
      authenticated: extensionTransport.authenticated, approvalAvailable });
  });
  app.post("/api/extension-pairing", requireDashboardMutation, async (req, res) => {
    if (!extensionPairing || !extensionTransport) return res.status(503).json({ code: "PAIRING_UNAVAILABLE" });
    if (pairingMutation) return res.status(409).json({ code: "PAIRING_BUSY" });
    pairingMutation = true;
    try {
      const candidate = extensionTransport.pendingPairing;
      if (!candidate || req.body?.candidateIdentity !== candidate.identity
        || req.body?.expectedCurrentIdentity !== extensionPairing.identity
        || req.body?.unresolvedStateConfirmed !== true) {
        throw Object.assign(new Error("The verified candidate or operator confirmation changed."), { code: "PAIRING_CHANGED" });
      }
      if (await pairingOwnerBusy()) {
        throw Object.assign(new Error("An active delivery or operation prevents extension pairing."), { code: "WEB_SESSION_BUSY" });
      }
      if (extensionTransport.pendingPairing?.identity !== candidate.identity) {
        throw Object.assign(new Error("The verified candidate expired or changed."), { code: "PAIRING_CHANGED" });
      }
      const result = extensionPairing.approve(candidate.identity, req.body.expectedCurrentIdentity);
      extensionTransport.acceptPairedIdentity(result.identity);
      res.json({ status: result.auditConfirmed === false ? "APPROVED_AUDIT_UNCONFIRMED" : "APPROVED",
        identity: result.identity, authenticated: extensionTransport.authenticated });
    } catch (error) {
      res.status(409).json({ code: error.code ?? "PAIRING_UNAVAILABLE", error: "연결 후보를 승인하지 못했습니다. 상태를 다시 확인하세요." });
    } finally { pairingMutation = false; }
  });
  installDeliveryOwnershipInspection({ transport: extensionTransport, getSources: deliverySources, preservePendingDeliveries });
  const deliveryRecovery = createDeliveryRecoveryActions({ getSources: deliverySources, web: webSession,
    recordPlainDiscard: (owner, role) => recordPlainDiscard(plainRunRoot, owner, role),
    recordPlainAck: (owner, role, conversationId) => recordPlainAck(plainRunRoot, owner, role, conversationId),
    cleanupRecoveredPlainTab: async record => {
      const { binding } = await webSession.inspect();
      const write = turn => appendFile(path.join(plainRunDirectory(plainRunRoot, record.runId), "transcript.jsonl"),
        JSON.stringify(turn) + "\n", { flush:true });
      if (binding?.runId !== record.runId || binding.sessionId !== record.sessionId
        || binding.conversationId !== record.conversationId || binding.conversationUrl !== record.conversationUrl) {
        await write({ runId:record.runId, role:record.role, turnId:record.deliveryId, receipt:"TAB_CLEANUP",
          status:"SKIPPED", reason:"RECOVERED_BINDING_UNCONFIRMED" });
        return;
      }
      await closeAcknowledgedPlainTab(webSession, write, record.role, { ...binding, deliveryId:record.deliveryId });
    },
    recordPlainEvidence: (owner, role, evidence) => recordPlainEvidence(plainRunRoot, owner, role, evidence),
    refreshPlainEvidence: async record => {
      plainEvidenceRecovery = record;
      try { return await webSession.inspectDelivery({ refreshCompleted:true }); }
      finally { plainEvidenceRecovery = null; }
    },
    audit: createDeliveryRecoveryAudit({
      directory: path.join(path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")), "delivery-recovery"),
      observe: record => agentReport?.observeRecovery(record),
    }),
    getServices: async () => ({ preparationService: preparations(), codeChanges: (await getLiveRuntime()).codeChanges }) });
  function scheduleAutoAck() {
    if (preservePendingDeliveries) return;
    setImmediate(() => {
      if (closing) return;
      void getLiveRuntime().then(recoverStoredAck).catch(() => {});
    });
  }
  extensionTransport?.on("state", state => {
    if (!state.authenticated) {
      preparationAckEvidence = null;
      if (lastAutoAckAttempt?.startsWith("preparation:")) lastAutoAckAttempt = null;
    }
  });
  extensionTransport?.on("message", message => {
    if (message.type === "extension.hello") {
      const peer = extensionRelease();
      console.info("[bridge:extension:hello]", JSON.stringify({ version:peer?.version ?? null,
        buildId:peer?.buildId ?? null, bootId:peer?.bootId ?? null }));
      scheduleAutoAck();
      return;
    }
    if (message.type === "extension.delivery.reconcile-decision") {
      const value = message.payload ?? {};
      const deliveryId = typeof value.deliveryId === "string" && /^plain_turn_[a-f0-9-]{36}$/u.test(value.deliveryId)
        ? value.deliveryId : null;
      const runId = typeof value.runId === "string" && /^plain_[a-f0-9-]{36}$/u.test(value.runId) ? value.runId : null;
      const sessionId = typeof value.sessionId === "string" && value.sessionId.length <= 128 ? value.sessionId : null;
      if (deliveryId && runId && sessionId && ["HELD", "ELIGIBLE_TO_RELEASE", "RELEASED", "RELEASE_FAILED"].includes(value.decision)
        && typeof value.reason === "string" && value.reason.length <= 64) {
        const peer = extensionRelease();
        console.info("[bridge:delivery:unsent-reconcile-decision]", JSON.stringify({ runId, sessionId,
          deliveryId, decision:value.decision, reason:value.reason, scope:value.scope ?? null,
          legacy:value.legacy === true, serverStatus:value.serverStatus ?? null,
          recordCount:value.recordCount ?? null, recordKind:value.recordKind ?? null,
          recordState:value.recordState ?? null, recordActive:value.recordActive ?? null,
          unsentOwnerVerified:value.unsentOwnerVerified ?? null, runStatus:value.runStatus ?? null,
          responseStored:value.responseStored ?? null, errorCode:value.errorCode ?? null,
          extensionVersion:peer?.version ?? null, extensionBuildId:peer?.buildId ?? null,
          extensionBootId:peer?.bootId ?? null }));
      }
      return;
    }
    if (message.type !== "extension.delivery.evidence-changed") return;
    const { deliveryId, runId, sessionId, revision } = message.payload ?? {};
    const current = preparationService?.current;
    if (!deliveryId || !sessionId || current?.lifecycle !== "ACTIVE"
      || runId !== current.preparationId || sessionId !== current.webSession.sessionId
      || deliveryId !== current.webSession.activeDeliveryId
      || !current.deliveries.some(delivery => delivery.deliveryId === deliveryId && delivery.cancelRequestedAt)
      || !Number.isSafeInteger(revision) || revision <= (preparationAckEvidence?.revision ?? 0)) return;
    preparationAckEvidence = { deliveryId, revision, pending:true };
    scheduleAutoAck();
  });

  function requireDashboardRead(req, res, next) {
    try {
      verifyDashboardAuthorization(req.get("authorization"));
      next();
    } catch (error) {
      sendDashboardAuthFailure(res, error, 401);
    }
  }

  app.post("/api/dashboard/session", (req, res) => {
    try {
      verifyLocalBrowser(req);
      res.json({
        token: browserSession.token,
        staticTokenConfigured: dashboardAuth !== null,
      });
    } catch (error) {
      sendDashboardAuthFailure(res, error, 403);
    }
  });

  agentReport = createAutomaticAgentReport({ transport:extensionTransport,
    collectDelivery:observed => readPersistedDelivery({databasePath:runtimeConfig.persistence.databasePath,
      preparationPath:path.join(path.dirname(projectSettings.filename),"preparations.sqlite")},observed),
    directory:path.join(path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")), "diagnostics"),
    root:runtimeConfig.workspace ?? process.cwd(), onFailure:event => diagnostics.emit("agent.report.failed", event),
    onDiagnostic:event => diagnostics.emit(event.type,event) });

  app.get("/api/agent-diagnostics",requireDashboardRead,async (_req,res) => {
    try {await agentReport.refresh("EXPORT");res.json(await agentReport.export());}
    catch {res.status(503).json({code:"DIAGNOSTIC_EXPORT_UNAVAILABLE"});}
  });

  async function inspectStoredPlainPrompt(req, res, owner, { openMissing = false, copyProbe = false, assistantOnly = false, downloadProbe = false, editProbe = false, inspectControls = false, recoverInstructions = false, recoverDiff = false } = {}) {
    const delivery = await findPlainDelivery(plainRunRoot, owner, { compareCopy:copyProbe });
    const observed = recoverInstructions || recoverDiff ? delivery?.savedConversation
      : delivery?.observedConversation ?? (downloadProbe || openMissing ? delivery?.savedConversation : null);
    // The original dispatch can still be recorded at the start page. For this
    // read-only probe, use the conversation verified on the submitted document.
    if (!observed || delivery.conversationUrl !== owner.conversationUrl
      || (delivery.conversationUrl !== observed.conversationUrl && delivery.conversationUrl !== "https://chatgpt.com/")) {
      return res.status(404).json({ code:"PLAIN_OBSERVATION_UNAVAILABLE" });
    }
    const attachment = owner.fileName === "review-instructions.txt" ? delivery.expectedAttachment?.instructions : delivery.expectedAttachment;
    if (downloadProbe && !attachment) return res.status(404).json({ code:"PLAIN_ATTACHMENT_UNAVAILABLE" });
    return handleMessageDomInspection(extensionTransport, req, res, { ...observed, runId:delivery.runId,
      controllerMessageId:delivery.deliveryId, expectedBodySha256:delivery.expectedBodySha256,
      expectedDiffSha256:delivery.expectedDiffSha256, openMissing, copyProbe, assistantOnly, editProbe, inspectControls,
      ...(copyProbe ? { expectedCopyBody:delivery.expectedCopyBody } : {}),
      ...(downloadProbe ? { attachment } : {}),
      extensionVersion:extensionRelease()?.version }, recoverInstructions
      ? observation => recordPlainInstructionsDownload(plainRunRoot, delivery, observation)
      : recoverDiff ? observation => recordPlainDiffDownload(plainRunRoot, delivery, observation) : undefined);
  }
  app.get("/api/message-dom-inspection", requireDashboardRead, async (req, res) => {
    // For Plain runs, derive the probe target exclusively from the stored failed delivery.
    if (req.query.currentDeliveryId !== undefined) return inspectStoredPlainPrompt(req, res, req.query, {
      inspectControls:req.query.inspectControls === "1",
    });
    if (req.query.userMessageId !== undefined) return res.status(400).json({ code:"INVALID_DOM_INSPECTION_REQUEST" });
    return handleMessageDomInspection(extensionTransport, req, res);
  });
  app.post("/api/message-dom-inspection/open-plain-tab", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { openMissing:true });
  });
  app.post("/api/message-dom-inspection/copy-plain-prompt", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { copyProbe:true, assistantOnly:req.body?.assistantOnly === true });
  });
  app.post("/api/message-dom-inspection/download-plain-attachment", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { downloadProbe:true });
  });
  app.post("/api/message-dom-inspection/recover-plain-diff", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, { ...req.body, fileName:"review.diff" }, { downloadProbe:true, recoverDiff:true });
  });
  app.post("/api/message-dom-inspection/recover-plain-instructions", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, { ...req.body, fileName:"review-instructions.txt" }, { downloadProbe:true, recoverInstructions:true });
  });
  app.post("/api/message-dom-inspection/edit-plain-prompt-probe", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { editProbe:true });
  });

  app.get("/api/selector-diagnostics", requireDashboardRead, async (req, res) => {
    const { tabId, documentId, protectedRead } = req.query;
    if (tabId !== undefined || documentId !== undefined || protectedRead !== undefined) {
      const readProtected = protectedRead === "1";
      if (typeof tabId !== "string" || !/^\d+$/u.test(tabId) || !Number.isSafeInteger(Number(tabId))
        || (!(readProtected && documentId === undefined)
          && (typeof documentId !== "string" || !/^[a-f0-9-]{36}$/iu.test(documentId)))) {
        return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
      }
      res.set("Cache-Control", "no-store");
      try {
        return res.json(await collectSelectorDiagnostics(extensionTransport, { composerTarget:{
          tabId:Number(tabId), documentId:documentId ?? null, ...(readProtected ? { protectedRead:true } : {}),
        } }));
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" });
      }
    }
    try { const snapshot = await collectSelectorDiagnostics(extensionTransport);
      await agentReport.observe(snapshot); res.json(snapshot); }
    catch (error) { await agentReport.failure(error); res.status(503).json({ code:error.code ?? "TAB_INSPECTION_FAILED", error:"탭 진단을 수집하지 못했습니다." }); }
  });
  const collectPlainTabDiagnostics = async (target, options = {}) => {
    const snapshot = await collectSelectorDiagnostics(extensionTransport, { ...options, ...(target ? { inspectTabId:target.tabId } : {}) });
    return target || preservePendingDeliveries
      ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) }
      : snapshot;
  };
  app.post("/api/plain-worker-loop/tab-preflight", requireDashboardMutation, async (req, res) => {
    const { tabId, documentId } = req.body ?? {};
    if (!Number.isSafeInteger(tabId) || tabId < 0 || !/^[a-f0-9-]{36}$/iu.test(documentId ?? "")) {
      return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
    }
    const requestId = randomUUID();
    try {
      const target = { tabId, documentId, conversationUrl:"https://chatgpt.com/" };
      const tab = await preflightPlainStartTab({ target,
        collect:() => collectPlainTabDiagnostics(target, { requestId }),
        focus:() => webSession.focusCandidateTab({ tabId, url:target.conversationUrl, documentId, expiresAt:Date.now() + 10_000 }) });
      res.json({ verified:true, tab:{ tabId:tab.tabId, documentId:tab.documentId, url:tab.url ?? tab.pageUrl,
        composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent, busy:tab.busy,
        generating:tab.generating, pageState:tab.pageState } });
    } catch (error) {
      res.status(409).json({ requestId, code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED",
        failedChecks:error.failedChecks, diagnostics:error.diagnostics
          ?? plainStartTabFailureDiagnostics(null, { tabId, documentId, conversationUrl:"https://chatgpt.com/" },
            error.code === "TAB_INSPECTION_TIMEOUT" ? "EXTENSION_RESPONSE_TIMEOUT" : "EXTENSION_REQUEST") });
    }
  });
  app.post("/api/plain-worker-loop/prepare-review-tab", requireDashboardMutation, async (req, res) => {
    const { role, parkDelivery, freshOnly = false } = req.body ?? {};
    if (!["CRITIC", "JUDGE"].includes(role)) return res.status(400).json({ code:"INVALID_PLAIN_ROLE" });
    if (typeof freshOnly !== "boolean" || (freshOnly && parkDelivery !== undefined)) {
      return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
    }
    if (!plainWorkerMode || !preservePendingDeliveries) {
      return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
    }
    try {
      if (!extensionTransport?.authenticated || !webSession) {
        return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
      }
      const live = await getLiveRuntime();
      if (webOperationBusy(live, 1)) return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const parkFailedDelivery = parkDelivery === undefined ? undefined : {
        runId:parkDelivery?.runId, sessionId:parkDelivery?.sessionId, currentDeliveryId:parkDelivery?.currentDeliveryId,
        verify:async owner => {
          const record = await findPlainDelivery(plainRunRoot, owner);
          const diagnostics = record?.failure?.diagnostics;
          if (record?.runStatus !== "FAILED") return false;
          if (record.state === "ACK_PENDING" && record.evidenceVerified === false) {
            return owner.hasCompletedDelivery === true && record.savedConversation?.tabId === owner.tabId
              && record.savedConversation?.conversationUrl === owner.observedConversationUrl
              && record.savedConversation?.userMessageId === owner.lastObservedUserMessageId;
          }
          if (diagnostics?.documentId !== owner.documentId) return false;
          if (record.state === "NOT_DISPATCHED") {
            return record.unsentOwnerVerified === true && diagnostics.sendAttempted === false
              && diagnostics.browserDispatchStarted === false && owner.observedConversationUrl === owner.conversationUrl;
          }
          return record.state === "UNRESOLVED" && record.observedConversation?.tabId === owner.tabId
            && record.observedConversation?.conversationUrl === owner.observedConversationUrl;
        },
      };
      const tab = await preparePlainReviewTab({ web:webSession, collect:target => collectSelectorDiagnostics(extensionTransport,
        target ? { inspectTabId:target.tabId } : { reviewRoots:true }),
        role, parkFailedDelivery, freshOnly });
      res.json({ verified:true, tab:{ tabId:tab.tabId, documentId:tab.documentId,
        composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent, busy:tab.busy, generating:tab.generating,
        freshComposer:tab.freshComposer } });
    } catch (error) {
      const stage = error.details?.stage;
      res.status(409).json({ code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks,
        ...(typeof stage === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(stage) ? { stage } : {}) });
    }
  });
  app.post("/api/selector-diagnostics/restore-receiver", requireDashboardMutation, async (_req, res) => {
    try {
      const snapshot = await collectSelectorDiagnostics(extensionTransport, { restoreBoundReceiver:true, timeoutMs:16000 });
      await agentReport.observe(snapshot);
      res.json(snapshot);
    } catch (error) { res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" }); }
  });
  app.post("/api/selector-diagnostics/restore-review-tab-receiver", requireDashboardMutation, async (req, res) => {
    const { tabId } = req.body ?? {};
    if (!Number.isSafeInteger(tabId) || tabId < 0) return res.status(400).json({ code:"INVALID_RECEIVER_TARGET" });
    try {
      res.set("Cache-Control", "no-store");
      res.json(await collectSelectorDiagnostics(extensionTransport, { receiverTabId:tabId, timeoutMs:20000 }));
    } catch (error) { res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" }); }
  });
  async function requestComposerClear({ tabId, documentId, expectedDraft = null, verified = false }) {
    const requestId = randomUUID();
    return new Promise(resolve => {
      const finish = payload => {
        clearTimeout(timer);
        extensionTransport.off("message", receive);
        resolve(payload);
      };
      const receive = message => {
        if (message.type === "extension.composer.cleared" && message.requestId === requestId) finish(message.payload);
      };
      const timer = setTimeout(() => finish(null), 10_000);
      extensionTransport.on("message", receive);
      try {
        extensionTransport.send({ type:verified ? "controller.composer.clear-verified" : "controller.composer.clear",
          requestId, payload:{ tabId, documentId, expiresAt:Date.now() + 9000, ...(expectedDraft ? { expectedDraft } : {}) } });
      } catch { finish(null); }
    });
  }
  function requestExtensionTabOperation(type, responseType, payload) {
    const requestId = randomUUID();
    return new Promise(resolve => {
      const finish = result => { clearTimeout(timer); extensionTransport.off("message", receive); resolve(result); };
      const receive = message => { if (message.type === responseType && message.requestId === requestId) finish(message.payload); };
      const timer = setTimeout(() => finish({ status:"UNCONFIRMED", reason:"EXTENSION_RESPONSE_TIMEOUT" }), 20_000);
      extensionTransport.on("message", receive);
      try { extensionTransport.send({ type, requestId, payload }); }
      catch { finish({ status:"UNCONFIRMED", reason:"EXTENSION_SEND_FAILED" }); }
    });
  }
  app.post("/api/selector-diagnostics/cleanup-eligible-tabs", requireDashboardMutation, async (req, res) => {
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    const targets = req.body?.targets;
    if (!Array.isArray(targets) || targets.length === 0 || targets.length > 200 || targets.some(item =>
      !Number.isSafeInteger(item?.tabId) || !Number.isSafeInteger(item?.windowId)
      || !/^[a-f0-9-]{36}$/iu.test(item?.documentId ?? "")
      || typeof item?.conversationUrl !== "string" || typeof item?.sessionId !== "string"
      || typeof item?.runId !== "string" || typeof item?.deliveryId !== "string")) {
      return res.status(400).json({ code:"CONFIRMED_TAB_TARGETS_REQUIRED" });
    }
    const result = await requestExtensionTabOperation("controller.tabs.cleanup-eligible", "extension.tabs.cleanup-result", { targets });
    if (result?.status === "FAILED" || result?.status === "UNCONFIRMED") return res.status(409).json(result);
    res.json(result);
  });
  app.post("/api/selector-diagnostics/close-unowned-tab", requireDashboardMutation, async (req, res) => {
    const { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed } = req.body ?? {};
    if (userConfirmed !== true || !Number.isSafeInteger(tabId) || !Number.isSafeInteger(windowId)
      || !/^[a-f0-9-]{36}$/iu.test(documentId ?? "")
      || typeof conversationUrl !== "string" || !/^https:\/\/(?:chatgpt\.com|claude\.ai)\//u.test(conversationUrl)
      || (conversationId !== null && typeof conversationId !== "string")) {
      return res.status(400).json({ code:"INVALID_CONFIRMED_TAB_TARGET" });
    }
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    const result = await requestExtensionTabOperation("controller.tabs.close-unowned-confirmed",
      "extension.tabs.close-result", { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed:true });
    if (result?.status !== "CLOSED") return res.status(409).json(result);
    res.json(result);
  });
  async function clearComposer(req, res, verified = null) {
    const { tabId, documentId, runId, turnId, verifyOnly } = req.body ?? {};
    if (verifyOnly !== undefined && (verified !== "copy" || typeof verifyOnly !== "boolean")) {
      return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
    }
    if (!Number.isSafeInteger(tabId) || tabId < 0 || !/^[a-f0-9-]{36}$/u.test(documentId ?? "")) {
      return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
    }
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    let expectedDraft;
    if (verified) {
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
      const queryCopy = verified === "copy" && /^query_[a-f0-9-]{36}$/u.test(runId ?? "");
      if ((!queryCopy && !/^plain_[a-f0-9-]{36}$/u.test(runId ?? "")) || !/^plain_turn_[a-f0-9-]{36}$/u.test(turnId ?? "")) {
        return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
      }
      if (queryCopy) {
        expectedDraft = await readAcknowledgedCriticDraftCopy(plainRunRoot, runId, turnId, { tabId, documentId }).catch(() => null);
      } else {
        const run = await readPlainRun(plainRunRoot, runId).catch(() => null);
        expectedDraft = verified === "copy"
          ? verifyCopiedPlainDraft(run, turnId, { tabId, documentId }) : verifyUnsentPlainDraft(run, turnId);
      }
      if (!expectedDraft) return res.status(409).json({ code:"UNSENT_DRAFT_NOT_VERIFIED" });
    }
    if (verified === "copy") {
      try {
        const live = await getLiveRuntime();
        const isBusy = () => webOperationBusy(live, 1);
        if (isBusy()) return res.status(409).json({ code:"WEB_SESSION_BUSY" });
        await bindVerifiedPlainDraftCopy({ web:webSession,
          target:{ tabId, documentId, conversationUrl:"https://chatgpt.com/" }, expectedDraft, isBusy,
          collect:() => collectSelectorDiagnostics(extensionTransport, { inspectTabId:tabId }),
          fingerprint:() => collectSelectorDiagnostics(extensionTransport, { composerTarget:{ tabId, documentId } }),
        });
        const ready = await webSession.inspect();
        if (ready.sessionReady !== true || ready.binding?.tabId !== tabId || ready.binding.documentId !== documentId
          || ready.binding.bindingStatus !== "ROOT_READY" || isBusy()) {
          return res.status(409).json({ code:"COMPOSER_BIND_UNCONFIRMED" });
        }
        if (verifyOnly) return res.json({ verified:true, sessionReady:true, tabId, documentId });
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "COMPOSER_BIND_UNCONFIRMED" });
      }
    }
    const result = await requestComposerClear({ tabId, documentId, expectedDraft, verified:Boolean(verified) });
    if (result?.empty === true && result.tabId === tabId && result.documentId === documentId) {
      return res.json({ tabId, documentId, empty:true });
    }
    const code = /^[A-Z_]{1,80}$/u.test(result?.code ?? "") ? result.code : "COMPOSER_CLEAR_UNCONFIRMED";
    return res.status(409).json({ code });
  }
  app.post("/api/composer/clear", requireDashboardMutation, (req, res) => clearComposer(req, res));
  app.post("/api/composer/clear-verified-unsent", requireDashboardMutation, (req, res) => clearComposer(req, res, "unsent"));
  app.post("/api/composer/clear-verified-review-copy", requireDashboardMutation, (req, res) => clearComposer(req, res, "copy"));

  app.get("/api/delivery-review", requireDashboardRead, async (req, res) => {
    try { const result = await deliveryRecovery.inspect(req.query); await agentReport.observeDelivery(result); res.json(result); }
    catch (error) { await agentReport.deliveryFailure(error); res.status(503).json({ code: "DELIVERY_INSPECTION_UNAVAILABLE", error: "전송 기록을 확인할 수 없습니다. 기록을 보존했습니다." }); }
  });
  app.post("/api/delivery-review/discard", requireDashboardMutation, async (req, res) => {
    if (invalidAbandonmentInFlight) { res.status(409).json({code:"RUN_BUSY"}); return; }
    deliveryRecoveryInFlight++;
    try { res.json(await deliveryRecovery.discard(req.body)); }
    catch (error) { res.status(409).json({ code: error.code ?? "DELIVERY_RECOVERY_FAILED", error: redactForEvidence(error.message) }); }
    finally { deliveryRecoveryInFlight--; }
  });
  app.post("/api/delivery-review/ack", requireDashboardMutation, async (req, res) => {
    if (invalidAbandonmentInFlight) { res.status(409).json({code:"RUN_BUSY"}); return; }
    deliveryRecoveryInFlight++;
    try { res.json(await deliveryRecovery.acknowledge(req.body)); }
    catch (error) { res.status(409).json({ code: error.code ?? "ACK_UNCONFIRMED", error: redactForEvidence(error.message) }); }
    finally { deliveryRecoveryInFlight--; }
  });

  app.post("/api/project/folder", requireDashboardMutation, async (_req, res) => {
    try { res.json(await chooseProjectFolder()); }
    catch (error) { res.status(400).json({ error: redactForEvidence(error.message) }); }
  });
  for (const legacy of ["/api/project/prepare", "/api/project/proposal", "/api/project/proposal/session"]) {
    app.all(legacy, requireDashboardMutation, (_req, res) => res.status(410).json({
      code: "PREPARATION_API_REQUIRED", message: "Use the canonical preparation API.",
    }));
  }
  const preparationRoute = (type) => async (req, res) => {
    let ownsAbandonment = false;
    try {
      const input = { ...req.body, ...(req.params.id ? { preparationId: req.params.id } : {}) };
      const command = type === "web" ? input.command : type;
      if (typeof command !== "string" || (type === "web" && !["web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"].includes(command))) {
        throw Object.assign(new Error("Invalid Web command."), { code: "INVALID_COMMAND" });
      }
      if (type === "preparation.discard" && input.abandonInvalidResponseConfirmed === true) {
        if (invalidAbandonmentInFlight) throw runBusy();
        ownsAbandonment = invalidAbandonmentInFlight = true;
      }
      diagnostics.stage(req, "preparation.mutation.started");
      const result = await preparations().execute(command, input);
      if (type === "preparation.cancel" && result.lifecycle === "ACTIVE") res.once("finish", scheduleAutoAck);
      diagnostics.stage(req, "preparation.mutation.completed");
      res.status(type === "preparation.start" || type === "preparation.reply" ? 202 : 200).json(result);
    } catch (error) {
      diagnostics.stage(req, "preparation.mutation.failed",{code:diagnosticErrorCode(error)});
      res.status(error.code === "INVALID_INPUT" || error.code === "INVALID_COMMAND" ? 400 : 409).json({
        code: error.code ?? "PREPARATION_FAILED", message: redactForEvidence(error.message),
        retryable: false, workflowStage: preparationService?.current?.stage ?? "START",
        preparationId: preparationService?.current?.preparationId ?? null,
        runId: preparationService?.current?.resultingRunId ?? null, details: error.details ?? null,
      });
    } finally {
      if (ownsAbandonment) invalidAbandonmentInFlight = false;
    }
  };
  if (webSession) {
    const sequentialQueries = createPlainSequentialQuery({ root:plainRunRoot, web:webSession,
      preflightReadOnly:async ({ runId, role, turnId, sessionId, binding, replacementTarget }) => {
        const matchesSaved = active => active?.runId === runId && active.sessionId === sessionId
          && active.tabId === binding.tabId && active.documentId === binding.documentId
          && active.bindingStatus === binding.bindingStatus;
        const bindingChanged = () => Object.assign(new Error("The saved Bridge binding changed before read-only preflight."),
          { code:"QUERY_BINDING_CHANGED" });
        const target = { tabId:binding.tabId, documentId:binding.documentId,
          conversationUrl:binding.conversationUrl ?? "https://chatgpt.com/" };
        const before = (await webSession.inspect())?.binding;
        if (!matchesSaved(before)) {
          if (role !== "JUDGE" || binding.bindingStatus !== "ROOT_READY"
            || target.conversationUrl !== "https://chatgpt.com/" || binding.conversationId !== null) throw bindingChanged();
          const observed = await collectPlainTabDiagnostics(target);
          const original = observed.tabs.find(tab => tab.tabId === target.tabId);
          const activeTarget = before?.tabId == null && before?.documentId == null ? observed.delivery : before;
          if (activeTarget?.tabId !== replacementTarget?.tabId || activeTarget?.documentId !== replacementTarget?.documentId
            || activeTarget?.bindingStatus !== "ROOT_READY" || original?.composerEmpty !== false
            || plainStartTabFailedFields(original,target).some(field => field !== "composerEmpty")
            || observed.delivery.currentDeliveryId !== null
            || observed.delivery.scopedDeliveries.some(owner => [target.tabId,replacementTarget.tabId].includes(owner.tabId))) {
            throw bindingChanged();
          }
          const requested = createWebSessionBinding({ ...binding, tabId:null, windowId:null, documentId:null,
            frameId:null, conversationUrl:null, conversationId:null, bindingStatus:"NEEDS_REBIND" });
          const restored = await webSession.rebind({ binding:requested, tabId:target.tabId, focus:false });
          if (!matchesSaved(restored) || (await webSession.inspect()).sessionReady !== true) throw bindingChanged();
        }
        const snapshot = await collectPlainTabDiagnostics(target);
        let result;
        try {
          const tab = verifyPlainStartTab(snapshot, target, true);
          result = { verified:true, tabId:tab.tabId, documentId:tab.documentId, composerEmpty:tab.composerEmpty,
            attachmentsPresent:tab.attachmentsPresent, conflictOwnership:false,
            visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true };
        } catch (error) {
          result = { verified:false, tabId:binding.tabId, documentId:binding.documentId,
            code:error.code ?? "QUERY_REBIND_PROOF_UNVERIFIED", failedChecks:error.failedChecks ?? null };
        }
        const after = (await webSession.inspect())?.binding;
        if (!matchesSaved(after)) {
          throw Object.assign(new Error("The saved Bridge binding changed during read-only preflight."), { code:"QUERY_BINDING_CHANGED" });
        }
        return { ...result, runId, role, turnId, sessionId };
      },
      preflightTarget:createSequentialQueryTargetPreflight({
        webSession, getSequentialQuery:runId => sequentialQueries.get(runId), collectPlainTabDiagnostics, preflightPlainStartTab, verifyPlainStartTab,
        collectSelectorDiagnostics, extensionTransport, plainRunRoot, readAcknowledgedCriticDraftCopy,
        findAcknowledgedPromptDraftCopy, getLiveRuntime, webOperationBusy, clearVerifiedPlainDraftCopy,
        createWebSessionBinding, requestComposerClear, plainDeliveryOwnershipFingerprint,
      }),
      preflight:async ({ runId, role, sessionId, binding }) => {
        const before = (await webSession.inspect())?.binding;
        if (!before || before.runId !== runId || before.sessionId !== sessionId
          || before.tabId !== binding.tabId || before.documentId !== binding.documentId
          || before.bindingStatus !== binding.bindingStatus
          || !["ROOT_READY", "BOUND"].includes(before.bindingStatus)) {
          throw Object.assign(new Error("The active browser binding changed before reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
        }
        const target = { tabId:binding.tabId, documentId:binding.documentId,
          conversationUrl:binding.conversationUrl ?? "https://chatgpt.com/" };
        const tab = await preflightPlainStartTab({ target,
          collect:() => collectPlainTabDiagnostics(target),
          focus:() => webSession.focusCandidateTab({ tabId:target.tabId, url:target.conversationUrl,
            documentId:target.documentId, expiresAt:Date.now() + 10_000 }) });
        const verifiedSnapshot = await collectPlainTabDiagnostics(target);
        verifyPlainStartTab(verifiedSnapshot, target, true);
        const after = (await webSession.inspect())?.binding;
        if (!after || after.runId !== runId || after.sessionId !== sessionId
          || after.tabId !== binding.tabId || after.documentId !== binding.documentId
          || after.bindingStatus !== binding.bindingStatus) {
          throw Object.assign(new Error("The browser binding changed during reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
        }
        return { verified:true, role, tabId:tab.tabId, documentId:tab.documentId,
          composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent,
          busy:tab.busy, generating:tab.generating, conflictOwnership:false,
          visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true,
          ownershipFingerprint:plainDeliveryOwnershipFingerprint(verifiedSnapshot) };
      },
      finalPreflight:async ({ runId, sessionId, binding }) => {
        const active = (await webSession.inspect())?.binding;
        if (!active || active.runId !== runId || active.sessionId !== sessionId
          || active.tabId !== binding.tabId || active.documentId !== binding.documentId
          || active.bindingStatus !== binding.bindingStatus) {
          throw Object.assign(new Error("The Bridge binding changed before reviewer submission."), { code:"QUERY_BINDING_CHANGED" });
        }
        const target = { tabId:binding.tabId, documentId:binding.documentId,
          conversationUrl:binding.conversationUrl ?? "https://chatgpt.com/" };
        const snapshot = await collectPlainTabDiagnostics(target);
        const tab = verifyPlainStartTab(snapshot, target, true);
        const after = (await webSession.inspect())?.binding;
        if (!after || after.runId !== runId || after.sessionId !== sessionId
          || after.tabId !== binding.tabId || after.documentId !== binding.documentId
          || after.bindingStatus !== binding.bindingStatus) {
          throw Object.assign(new Error("The Bridge binding changed during final reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
        }
        return { verified:true, tabId:tab.tabId, documentId:tab.documentId,
          visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true,
          composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent,
          busy:tab.busy, generating:tab.generating, conflictOwnership:false,
          ownershipFingerprint:plainDeliveryOwnershipFingerprint(snapshot) };
      },
      onTurn:(runId, role, turnId) => {
        if (plainSequentialRun?.runId === runId) plainSequentialRun[role === "CRITIC" ? "criticTurnId" : "judgeTurnId"] = turnId;
      } });
    app.get("/api/plain-sequential-query", requireDashboardRead, async (req, res) => {
      try {
        if (typeof req.query.runId !== "string") return res.status(400).json({ code:"QUERY_RUN_ID_REQUIRED" });
        const run = await sequentialQueries.get(req.query.runId);
        return run ? res.json({ run }) : res.status(404).json({ code:"QUERY_RUN_NOT_FOUND" });
      } catch (error) { return res.status(400).json({ code:error.code ?? "QUERY_READ_FAILED" }); }
    });
    app.post("/api/plain-sequential-query", requireDashboardMutation, async (req, res) => {
      if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
      if (plainWorkerRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const input = req.body ?? {};
      let prior;
      try { prior = await sequentialQueries.findByRequestId(input.requestId, input.question, input.evidence); }
      catch (error) { return res.status(409).json({ code:error.code ?? "QUERY_REQUEST_CONFLICT" }); }
      if (prior) {
        if (plainSequentialRun?.status === "RUNNING") return res.status(202).json({ run:await sequentialQueries.get(prior.runId), duplicate:true });
        plainSequentialRun = { runId:prior.runId, status:"RUNNING" };
        void sequentialQueries.resume(prior.runId).then(run => { plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId }; },
          () => { plainSequentialRun = { runId:prior.runId, status:"RECOVERY_REQUIRED" }; });
        return res.status(202).json({ run:prior, duplicate:true });
      }
      if (plainSequentialRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_QUERY_BUSY" });
      plainSequentialRun = { runId:null, status:"RUNNING" };
      try {
        const live = await getLiveRuntime();
        if (webOperationBusy(live, 1, true) || hasUnsettledDeliveries(readDeliverySources(live))) {
          plainSequentialRun = null;
          return res.status(409).json({ code:"PLAIN_QUERY_BUSY", message:"기존 작업 또는 전송이 진행 중입니다." });
        }
      } catch (error) {
        plainSequentialRun = null;
        return res.status(503).json({ code:error.code ?? "PLAIN_QUERY_PREFLIGHT_FAILED" });
      }
      let created;
      try { created = await sequentialQueries.create(input); }
      catch (error) { plainSequentialRun = null; return res.status(400).json({ code:error.code ?? "QUERY_CREATE_FAILED" }); }
      plainSequentialRun = { runId:created.run.runId, status:"RUNNING" };
      void sequentialQueries.resume(created.run.runId).then(run => {
        plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId };
      }, () => { plainSequentialRun = { runId:created.run.runId, status:"RECOVERY_REQUIRED" }; });
      return res.status(202).json({ run:created.run, duplicate:created.duplicate });
    });
    app.post("/api/plain-sequential-query/:runId/resume", requireDashboardMutation, async (req, res) => {
      if (!/^query_[0-9a-f-]{36}$/u.test(req.params.runId)) return res.status(400).json({ code:"INVALID_QUERY_RUN_ID" });
      if (plainWorkerRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const prior = await sequentialQueries.get(req.params.runId);
      if (!prior) return res.status(404).json({ code:"QUERY_RUN_NOT_FOUND" });
      if (plainSequentialRun?.status === "RUNNING") return res.status(202).json({ run:prior, duplicate:true });
      const request = req.body?.rebind;
      if (request !== undefined && (request?.requestId !== prior.requestId || !["CRITIC", "JUDGE"].includes(request?.role)
        || !/^plain_turn_[0-9a-f-]{36}$/u.test(request?.turnId ?? "")
        || !Number.isSafeInteger(request?.target?.tabId) || !/^[a-f0-9-]{36}$/iu.test(request?.target?.documentId ?? ""))) {
        return res.status(400).json({ code:"QUERY_REBIND_REQUEST_INVALID" });
      }
      plainSequentialRun = { runId:prior.runId, status:"RUNNING" };
      void sequentialQueries.resume(prior.runId, request ?? null).then(run => {
        plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId };
      }, () => { plainSequentialRun = { runId:prior.runId, status:"RECOVERY_REQUIRED" }; });
      return res.status(202).json({ run:prior, resumed:true });
    });
    registerPlainTodoRoutes({ app, root:plainRunRoot, requireDashboardRead, requireDashboardMutation });
    app.get("/api/plain-worker-loop", requireDashboardRead, async (req, res) => {
      try {
        if (req.query.runId !== undefined && (typeof req.query.runId !== "string" || !/^plain_[0-9a-f-]{36}$/u.test(req.query.runId))) {
          return res.status(400).json({ code: "INVALID_PLAIN_RUN_ID" });
        }
        const runs = await listPlainRuns(plainRunRoot);
        const selected = req.query.runId ? runs.find(item => item.runId === req.query.runId) : runs[0];
        if (req.query.runId && !selected) return res.status(404).json({ code: "PLAIN_RUN_NOT_FOUND" });
        const run = selected?.status === "RUNNING" && selected.runId !== plainWorkerRun?.runId
          ? { ...selected, status: "INTERRUPTED" } : selected ?? null;
        const todoLedger = selected ? await readPlainTodoLedger(plainRunRoot, selected.runId) : null;
        const canResumeSeedOnlyTodoRun = selected
          ? Boolean(await inspectPreDispatchLiveTodoRecovery(plainRunRoot, selected.runId)) : false;
        return res.json({ run, todoLedger, canPrepareReviewTab:plainWorkerMode && preservePendingDeliveries, canInspectComposerFingerprint:true,
          canResumeSeedOnlyTodoRun,
          runs: runs.map(({ runId, status, evidenceStatus, startedAt }) => ({ runId,
          status: status === "RUNNING" && runId !== plainWorkerRun?.runId ? "INTERRUPTED" : status, evidenceStatus, startedAt })) });
      } catch (error) {
        console.error("[bridge:plain-worker-read]", error);
        return res.status(500).json({ code: "PLAIN_RUN_READ_FAILED" });
      }
    });
    app.post("/api/plain-worker-loop", requireDashboardMutation, async (req, res) => {
      const { objective, targetRoot, reviewerOrder = "JUDGE_THEN_CRITIC", expectedDiffBytes, expectedDiffSha256,
        coverageContract, diffMode, sourceRunId, sourceFiles, independentOnly = false, todoTasks, requestId } = req.body ?? {};
      if (todoTasks !== undefined && (!validLiveTodoTasks(todoTasks) || reviewerOrder !== "JUDGE_THEN_CRITIC"
        || independentOnly || sourceRunId !== undefined || diffMode !== undefined || sourceFiles !== undefined
        || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(requestId ?? ""))) {
        return res.status(400).json({code:"TODO_LIVE_INPUT_INVALID"});
      }
      if (todoTasks === undefined && requestId !== undefined) return res.status(400).json({code:"INVALID_PLAIN_REQUEST_ID"});
      if (todoTasks !== undefined) {
        if (plainTodoStartsInFlight.has(requestId)) return res.status(409).json({code:"PLAIN_REQUEST_START_IN_PROGRESS"});
        plainTodoStartsInFlight.add(requestId);
        const releaseRequestId = () => plainTodoStartsInFlight.delete(requestId);
        res.once("finish", releaseRequestId);
        res.once("close", releaseRequestId);
      }
      if (req.body?.taggedReview === true) return res.status(400).json({ code:"PLAIN_FORMAT_ENFORCEMENT_REMOVED" });
      let startTabs;
      try { startTabs = validatePlainStartTabs(req.body?.startTabs, reviewerOrder); }
      catch (error) { return res.status(400).json({ code:error.code }); }
      const hasExpectedDiffBytes = expectedDiffBytes !== undefined && expectedDiffBytes !== null && expectedDiffBytes !== "";
      const hasExpectedDiffSha256 = expectedDiffSha256 !== undefined && expectedDiffSha256 !== null && expectedDiffSha256 !== "";
      if (diffMode !== undefined && (diffMode !== "reuse" || typeof sourceRunId !== "string"
        || !Array.isArray(sourceFiles) || !sourceFiles.length || !hasExpectedDiffBytes || !hasExpectedDiffSha256)) {
        return res.status(400).json({ code:"INVALID_PLAIN_DIFF_SOURCE" });
      }
      let sharedCoverageContract;
      try { sharedCoverageContract = validatePlainCoverageContract(coverageContract, reviewerOrder, hasExpectedDiffBytes); }
      catch (error) { return res.status(400).json({ code:error.code }); }
      if (typeof objective !== "string" || !objective.trim() || objective.length > 16_000
        || typeof targetRoot !== "string" || !path.isAbsolute(targetRoot)
        || !["JUDGE_THEN_CRITIC", "CRITIC_INDEPENDENT_FIRST"].includes(reviewerOrder)
        || typeof independentOnly !== "boolean" || (independentOnly && reviewerOrder !== "CRITIC_INDEPENDENT_FIRST")
        || (sourceFiles !== undefined && (!independentOnly || typeof sourceRunId !== "string"))
        || hasExpectedDiffBytes !== hasExpectedDiffSha256
        || (hasExpectedDiffBytes && (!Number.isSafeInteger(expectedDiffBytes) || expectedDiffBytes < 1 || expectedDiffBytes > 1_048_576
          || typeof expectedDiffSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(expectedDiffSha256)))) {
        return res.status(400).json({ code: "INVALID_PLAIN_WORKER_INPUT" });
      }
      const expectedDiff = hasExpectedDiffBytes ? { utf8Bytes:expectedDiffBytes, sha256:expectedDiffSha256 } : null;
      const fixture = plainWorkerMode && preservePendingDeliveries && independentOnly && sourceRunId === undefined
        ? plainReviewFixture?.(objective.trim(), expectedDiff) : null;
      const coverageContractSha256 = sharedCoverageContract ? createHash("sha256").update(sharedCoverageContract).digest("hex") : null;
      const workspace = await realpath(targetRoot).catch(() => null);
      if (!workspace) return res.status(400).json({ code: "INVALID_PLAIN_WORKER_PROJECT" });
      if (plainWorkerMode && workspace !== await realpath(runtimeConfig.workspace)) {
        return res.status(400).json({ code: "ISOLATED_PROJECT_MISMATCH" });
      }
      const requestFingerprint = todoTasks === undefined ? null : createHash("sha256").update(canonicalJson({
        objective:objective.trim(), targetRoot:workspace, reviewerOrder, todoTasks,
      })).digest("hex");
      if (requestId) {
        const prior = (await listPlainRuns(plainRunRoot)).find(item => item.clientRequestId === requestId);
        if (prior) return prior.clientRequestSha256 === requestFingerprint
          ? res.status(202).json({run:prior, existing:true})
          : res.status(409).json({code:"PLAIN_REQUEST_ID_CONFLICT"});
        if (plainWorkerRun?.status === "RUNNING" && plainWorkerRun.clientRequestId === requestId) {
          return plainWorkerRun.clientRequestSha256 === requestFingerprint
            ? res.status(202).json({run:plainWorkerRun, existing:true})
            : res.status(409).json({code:"PLAIN_REQUEST_ID_CONFLICT"});
        }
      }
      let reusedDiff = fixture?.source;
      if (sourceRunId !== undefined) {
        if (!plainWorkerMode || reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || typeof sourceRunId !== "string") {
          return res.status(400).json({ code:"INVALID_PLAIN_DIFF_SOURCE" });
        }
        reusedDiff = sourceFiles === undefined
          ? await readReusablePlainDiff(plainRunRoot, sourceRunId, expectedDiff, coverageContractSha256)
          : await readReusablePlainDiffSubset(plainRunRoot, sourceRunId, expectedDiff, sourceFiles);
        if (!reusedDiff) return res.status(409).json({ code:"PLAIN_DIFF_SOURCE_UNVERIFIED" });
      }
      if (!extensionTransport?.authenticated || !webSession) {
        return res.status(409).json({ code: "EXTENSION_NOT_AUTHENTICATED" });
      }
      let verifiedStartTabs = null;
      const firstRole = reviewerOrder === "CRITIC_INDEPENDENT_FIRST" ? "CRITIC" : "JUDGE";
      if (startTabs) {
        try {
          const snapshot = await collectPlainTabDiagnostics(startTabs[firstRole]);
          verifiedStartTabs = verifyPlainStartTabs(snapshot, startTabs, firstRole);
        } catch (error) {
          return res.status(409).json({ code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks });
        }
      }
      const live = await getLiveRuntime();
      if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1) || plainTodoRecoveryStartsInFlight.size > 0,
        unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
        safeTargetVerified:Boolean(verifiedStartTabs?.[firstRole]) || plainTodoRecoveryStartsInFlight.size > 0 })) {
        return res.status(409).json({ code: "PLAIN_WORKER_BUSY", message: "기존 작업 또는 전송이 진행 중입니다." });
      }
      /** @type {any} */
      const run = { status: "RUNNING", evidenceStatus: "PENDING", runId: `plain_${randomUUID()}`,
        ...(requestId ? {clientRequestId:requestId, clientRequestSha256:requestFingerprint} : {}),
        reviewerOrder, ...(todoTasks !== undefined ? { todoExecutionMode:"LIVE_V1" } : {}), ...(expectedDiff ? { expectedDiff } : {}),
        ...(independentOnly ? { independentOnly } : {}),
        ...(coverageContractSha256 ? { coverageContractSha256 } : {}),
        ...(reusedDiff ? { sourceRunId } : {}),
        ...(startTabs ? { startTabs } : {}),
        startedAt: new Date().toISOString() };
      const directory = plainRunDirectory(plainRunRoot, run.runId);
      plainWorkerRun = run;
      try {
        await savePlainRun(plainRunRoot, run);
      } catch (error) {
        plainWorkerRun = null;
        console.error("[bridge:plain-worker-save]", error);
        return res.status(500).json({ code: "PLAIN_RUN_SAVE_FAILED" });
      }
      freshPlainRun = run;
      runPlainWorkerLoop({ web: webSession, config: { ...runtimeConfig, workspace }, objective: objective.trim(), reviewerOrder,
        onTurn:fixture?.onTurn,
        expectedDiff: expectedDiff ?? undefined, startTabs: startTabs ?? undefined,
        coverageContract:sharedCoverageContract ?? undefined, reusedDiff, independentOnly, todoTasks,
        verifyStartTab:async (selected, binding) => {
          const target = { ...(selected ?? {}), tabId:binding.tabId, documentId:binding.documentId,
            conversationUrl:binding.conversationUrl };
          if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
            throw Object.assign(new Error("Selected review tab binding changed."), { code:"PLAIN_START_TAB_CHANGED" });
          }
          await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
        }, directory, runId: run.runId }).then(async result => {
        if (result?.todoStatus === "BLOCKED") {
          run.status = "FAILED";
          run.evidenceStatus = "INCOMPLETE";
          run.error = `TODO_${result.todoReasonCode}`;
        } else {
          run.status = "COMPLETED";
          run.evidenceStatus = "VERIFIED";
        }
        run.todoTerminalReason = result?.todoReasonCode ?? null;
        await savePlainRun(plainRunRoot, run);
      }, async error => {
        console.error("[bridge:plain-worker]", error);
        run.status = "FAILED";
        run.evidenceStatus = "INCOMPLETE";
        run.error = error.code ?? "PLAIN_WORKER_FAILED";
        await savePlainRun(plainRunRoot, run);
      }).catch(error => console.error("[bridge:plain-worker-save]", error));
      return res.status(202).json({ run: { ...run, turns: [] } });
    });
    app.post("/api/plain-worker-loop/:runId/retry-seed-only-todo", requireDashboardMutation, async (req, res) => {
      const runId = req.params.runId;
      if (!/^plain_[a-f0-9-]{36}$/u.test(runId)) return res.status(400).json({code:"INVALID_PLAIN_RUN_ID"});
      if (plainWorkerRun?.status === "RUNNING" || plainContinuationStarting) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
      if (plainTodoRecoveryStartsInFlight.has(runId)) return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_IN_PROGRESS"});
      plainTodoRecoveryStartsInFlight.add(runId);
      try {
        const previous = await readPlainRun(plainRunRoot, runId);
        const objective = typeof req.body?.objective === "string" ? req.body.objective.trim() : "";
        const recoveryFingerprint = createHash("sha256").update(canonicalJson({
          objectiveSha256:createHash("sha256").update(objective).digest("hex"), startTab:req.body?.startTab ?? null,
        })).digest("hex");
        if (previous?.todoPreDispatchRecovery) {
          if (previous.todoPreDispatchRecovery.requestFingerprint === recoveryFingerprint) {
            return res.status(202).json({run:previous, resumed:true, existing:true});
          }
          return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_ALREADY_USED"});
        }
        if (!plainWorkerMode || !preservePendingDeliveries || !objective || objective.length > 16_000
          || !req.body?.startTab || !Number.isSafeInteger(req.body.startTab.tabId)
          || !/^[a-f0-9-]{36}$/iu.test(req.body.startTab.documentId ?? "")) {
          return res.status(400).json({code:"TODO_PRE_DISPATCH_RECOVERY_INPUT_INVALID"});
        }
        const candidate = await verifyPreDispatchLiveTodoRecovery(plainRunRoot, runId, {
          objective, tasks:(await inspectPreDispatchLiveTodoRecovery(plainRunRoot, runId))?.ledger.todos
            ?.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria})),
        });
        if (!candidate || previous?.runId !== runId) return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_NOT_VERIFIED"});
        const workspace = await realpath(runtimeConfig.workspace).catch(() => null);
        if (!workspace) return res.status(409).json({code:"INVALID_PLAIN_WORKER_PROJECT"});
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({code:"EXTENSION_NOT_AUTHENTICATED"});
        let startTabs;
        try { startTabs = validatePlainStartTabs({JUDGE:req.body.startTab}, "JUDGE_THEN_CRITIC"); }
        catch (error) { return res.status(400).json({code:error.code}); }
        let verifiedStartTabs;
        try {
          const snapshot = await collectPlainTabDiagnostics(startTabs.JUDGE);
          verifiedStartTabs = verifyPlainStartTabs(snapshot, startTabs, "JUDGE");
        } catch (error) {
          return res.status(409).json({code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks});
        }
        const live = await getLiveRuntime();
        if (plainWorkerRun?.status === "RUNNING" || plainContinuationStarting || plainContinuationBlocked({
          operationBusy:webOperationBusy(live, 1) || plainTodoRecoveryStartsInFlight.size > 1,
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
          safeTargetVerified:Boolean(verifiedStartTabs),
        })) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
        const run = candidate.run;
        run.status = "RUNNING";
        run.evidenceStatus = "PENDING";
        run.recoveredFromError = run.error;
        delete run.error;
        run.startTabs = {JUDGE:req.body.startTab};
        run.todoPreDispatchRecovery = {attempt:1, status:"STARTED", startedAt:new Date().toISOString(), requestFingerprint:recoveryFingerprint};
        await savePlainRun(plainRunRoot, run);
        plainWorkerRun = run;
        freshPlainRun = run;
        const directory = plainRunDirectory(plainRunRoot, runId);
        const todoTasks = candidate.ledger.todos.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria}));
        runPlainWorkerLoop({web:webSession, config:{...runtimeConfig, workspace}, objective, reviewerOrder:"JUDGE_THEN_CRITIC",
          startTabs:run.startTabs, todoTasks,
          verifyStartTab:async (selected, binding) => {
            const target = {...(selected ?? {}), tabId:binding.tabId, documentId:binding.documentId, conversationUrl:binding.conversationUrl};
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Selected review tab binding changed."), {code:"PLAIN_START_TAB_CHANGED"});
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          }, directory, runId,
        }).then(async result => {
          if (result?.todoStatus === "BLOCKED") {
            run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = `TODO_${result.todoReasonCode}`;
            run.todoPreDispatchRecovery.status = "FAILED";
          } else {
            run.status = "COMPLETED"; run.evidenceStatus = "VERIFIED";
            run.todoPreDispatchRecovery.status = "COMPLETED";
          }
          run.todoTerminalReason = result?.todoReasonCode ?? null;
          await savePlainRun(plainRunRoot, run);
        }, async error => {
          console.error("[bridge:plain-worker-recovery]", error);
          run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = error.code ?? "PLAIN_WORKER_FAILED";
          run.todoPreDispatchRecovery.status = "FAILED";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => console.error("[bridge:plain-worker-recovery-save]", error));
        return res.status(202).json({run:{...run, turns:[]}, resumed:true});
      } catch (error) {
        console.error("[bridge:plain-worker-recovery-preflight]", error);
        return res.status(500).json({code:error.code ?? "TODO_PRE_DISPATCH_RECOVERY_FAILED"});
      } finally {
        plainTodoRecoveryStartsInFlight.delete(runId);
      }
    });
    app.post("/api/plain-worker-loop/:runId/cross-review", requireDashboardMutation, async (req, res) => {
      const sourceRunId = req.params.runId;
      const { startTab, evidence } = req.body ?? {};
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
      if (!/^plain_[a-f0-9-]{36}$/u.test(sourceRunId) || typeof evidence !== "string" || !evidence.trim()
        || Buffer.byteLength(evidence) > 32_000) return res.status(400).json({ code:"INVALID_PLAIN_CROSS_REVIEW" });
      let target;
      try { target = validatePlainStartTabs({ CRITIC:startTab }, "CRITIC_INDEPENDENT_FIRST").CRITIC; }
      catch (error) { return res.status(400).json({ code:error.code }); }
      if (plainContinuationStarting || plainWorkerRun?.status === "RUNNING") {
        return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      }
      plainContinuationStarting = true;
      try {
        const digest = createHash("sha256").update(`cross-review:${sourceRunId}`).digest("hex").slice(0, 32);
        const runId = `plain_${digest.replace(/^(........)(....)(....)(....)(............)$/u, "$1-$2-$3-$4-$5")}`;
        const existing = await readPlainRun(plainRunRoot, runId);
        if (existing) return res.status(200).json({ runId, status:existing.status, evidenceStatus:existing.evidenceStatus });
        const source = await readPlainCrossReviewSource(plainRunRoot, sourceRunId);
        if (!source) return res.status(409).json({ code:"PLAIN_CROSS_REVIEW_SOURCE_UNVERIFIED" });
        if (source.replies.reduce((sum, x) => sum + Buffer.byteLength(x.received), Buffer.byteLength(evidence)) > 125_000) {
          return res.status(400).json({ code:"PLAIN_CROSS_REVIEW_INPUT_TOO_LARGE" });
        }
        if (!extensionTransport?.authenticated) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
        const live = await getLiveRuntime();
        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);
        if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1),
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {
          return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
        }
        const run = { runId, status:"RUNNING", evidenceStatus:"PENDING", crossReviewSourceRunId:sourceRunId,
          expectedDiff:{ utf8Bytes:source.diffBytes.length, sha256:source.worker.diffSha256.replace(/^sha256:/u, "") },
          startedAt:new Date().toISOString() };
        await savePlainRun(plainRunRoot, run);
        plainWorkerRun = freshPlainRun = run;
        runPlainCrossReview({ web:webSession, directory:plainRunDirectory(plainRunRoot, runId), runId, source,
          startTab:target, coverageContract:evidence.trim(),
          verifyStartTab:async (_selected, binding) => {
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Cross-review tab changed."), { code:"PLAIN_START_TAB_CHANGED" });
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          },
        }).then(() => { run.status = "COMPLETED"; run.evidenceStatus = "VERIFIED"; }, error => {
          run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = error.code ?? "PLAIN_CROSS_REVIEW_FAILED";
        }).then(() => savePlainRun(plainRunRoot, run))
          .catch(error => console.error("[bridge:plain-cross-review]", error));
        return res.status(202).json({ runId, status:run.status });
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "PLAIN_CROSS_REVIEW_FAILED" });
      } finally { plainContinuationStarting = false; }
    });
    app.post("/api/plain-worker-loop/:runId/critic-continuation", requireCriticContinuationMutation, async (req, res) => {
      const { runId } = req.params;
      const { judgeTurnId, independent = false, startTab } = req.body ?? {};
      if (typeof independent !== "boolean" || (startTab !== undefined && (!Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
        || !/^[a-f0-9-]{36}$/u.test(startTab.documentId ?? ""))) || (independent && !startTab)) {
        return res.status(400).json({ code:"INVALID_CRITIC_START_TAB" });
      }
      const target = startTab ? { tabId:startTab.tabId, documentId:startTab.documentId, conversationUrl:"https://chatgpt.com/" } : null;
      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || typeof judgeTurnId !== "string"
        || !/^plain_turn_[0-9a-f-]{36}$/u.test(judgeTurnId)) return res.status(400).json({ code:"INVALID_CRITIC_CONTINUATION" });
      let ownsStart = false;
      let launched = false;
      let criticTurnId = null;
      let phase = "READ_RUN";
      const log = (event, code = null) => console.info("[bridge:plain-critic-continuation]", JSON.stringify({
        event, phase, runId, judgeTurnId, criticTurnId, code,
      }));
      const reject = (status, code, detail = {}) => {
        log("REJECTED", code);
        return res.status(status).json({ code, ...detail });
      };
      try {
        const run = await readPlainRun(plainRunRoot, runId);
        if (!run || run.status === "INVALID") return reject(404, "PLAIN_RUN_NOT_FOUND");
        const existing = run.criticContinuation;
        criticTurnId = existing?.criticTurnId ?? null;
        const retryContinuation = retryablePreDispatchCriticContinuation(run, judgeTurnId, independent);
        if (existing) {
          if (existing.judgeTurnId !== judgeTurnId || Boolean(existing.independent) !== independent) {
            return reject(409, "CRITIC_CONTINUATION_CONFLICT");
          }
          if (existing.status === "COMPLETED") {
            log("REUSED_COMPLETION");
            return res.status(200).json({ continuation:existing });
          }
          if (!retryContinuation) return reject(409, "CRITIC_CONTINUATION_UNCERTAIN", { continuation:existing });
        }
        if (plainWorkerRun?.status === "RUNNING" || plainContinuationStarting) {
          return reject(409, "PLAIN_WORKER_BUSY");
        }
        plainContinuationStarting = true;
        ownsStart = true;
        phase = "VERIFY_JUDGE_CHECKPOINT";
        if (run.status !== "FAILED") return reject(409, "PLAIN_RUN_NOT_FAILED");
        const checkpoint = await readAcknowledgedJudgeCheckpoint(plainRunRoot, runId, judgeTurnId);
        if (!checkpoint) return reject(409, "PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE");
        log("VERIFIED");
        phase = "PREFLIGHT";
        if (!extensionTransport?.authenticated || !webSession) return reject(409, "EXTENSION_NOT_AUTHENTICATED");
        const live = await getLiveRuntime();
        if (target) verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);
        if (plainContinuationBlocked({operationBusy:webOperationBusy(live, 1),
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:Boolean(target)})) {
          return reject(409, "PLAIN_WORKER_BUSY", { message:"기존 작업 또는 전송이 진행 중입니다." });
        }
        /** @type {any} */
        const continuation = retryContinuation ?? { judgeTurnId, criticTurnId:`plain_turn_${randomUUID()}` };
        criticTurnId = continuation.criticTurnId;
        continuation.status = "RUNNING";
        delete continuation.error;
        continuation.startedAt = new Date().toISOString();
        if (independent) continuation.startTab = target;
        else if (target) continuation.criticStartTab = target;
        continuation.diffSha256 = checkpoint.diffSha256;
        run.criticContinuation = continuation;
        phase = "SAVE_RUNNING";
        await savePlainRun(plainRunRoot, run);
        const directory = plainRunDirectory(plainRunRoot, runId);
        plainWorkerRun = { runId, status:"RUNNING", judgeTurnId, criticTurnId:continuation.criticTurnId };
        launched = true;
        phase = "EXECUTE";
        log(retryContinuation ? "RESUMED" : "STARTED");
        runPlainCriticContinuation({ web:webSession, config:runtimeConfig, checkpoint,
          directory, runId, judgeTurnId, independent, startTab:target, criticTurnId:continuation.criticTurnId,
          onTurn:turn => {
            console.info("[bridge:plain-critic-continuation-turn]", JSON.stringify({
              runId, judgeTurnId, criticTurnId, role:turn.role, turnId:turn.turnId, sessionId:turn.sessionId,
              receipt:turn.receipt ?? "WORKER_RESPONSE_SAVED", stage:turn.stage, code:turn.code,
              status:turn.status, reason:turn.reason, diffSha256:turn.diffSha256,
            }));
          },
          verifyStartTab:target ? async selected => {
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(selected), selected);
          } : undefined }).then(async result => {
          continuation.status = "COMPLETED";
          continuation.completedAt = new Date().toISOString();
          continuation.criticAnswerSha256 = createHash("sha256").update(result.critic).digest("hex");
          if (!independent) {
            run.status = "COMPLETED";
            run.evidenceStatus = "VERIFIED";
            delete run.error;
          }
          run.evidenceStatus = "VERIFIED";
          phase = "SAVE_COMPLETION";
          await savePlainRun(plainRunRoot, run);
          log("COMPLETED");
        }, async error => {
          continuation.status = "UNCONFIRMED";
          continuation.error = error.code ?? "CRITIC_CONTINUATION_UNCONFIRMED";
          log("FAILED", continuation.error);
          phase = "SAVE_FAILURE";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => log("FAILED", error.code ?? "CRITIC_CONTINUATION_SAVE_FAILED"))
          .finally(() => { plainWorkerRun = null; });
        return res.status(202).json({ continuation });
      } catch (error) {
        return reject(500, error.code ?? "CRITIC_CONTINUATION_FAILED");
      } finally {
        if (ownsStart) plainContinuationStarting = false;
        if (ownsStart && !launched) plainWorkerRun = null;
      }
    });
    app.post("/api/plain-worker-loop/:runId/initial-judge-recovery", requireCriticContinuationMutation, async (req, res) => {
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({code:"DELIVERY_PRESERVATION_REQUIRED"});
      const { runId } = req.params;
      const { turnId, startTab } = req.body ?? {};
      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || !/^plain_turn_[0-9a-f-]{36}$/u.test(turnId ?? "")
        || !Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
        || !/^[a-f0-9-]{36}$/u.test(startTab.documentId ?? "")) {
        return res.status(400).json({code:"INVALID_INITIAL_JUDGE_RECOVERY"});
      }
      if (plainContinuationStarting || plainWorkerRun?.status === "RUNNING") {
        return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
      }
      plainContinuationStarting = true;
      try {
        const saved = await readPlainRun(plainRunRoot, runId);
        const previousRecovery = saved?.firstJudgeRecovery;
        const retryingSafeBindFailure = previousRecovery?.turnId === turnId
          && previousRecovery.status === "RECOVERY_REQUIRED"
          && previousRecovery.error === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
          && (previousRecovery.attempt ?? 1) === 1;
        if (previousRecovery?.turnId === turnId && !retryingSafeBindFailure) {
          return res.status(200).json({recovery:saved.firstJudgeRecovery});
        }
        const checkpoint = await readInitialJudgeRecovery(plainRunRoot, runId, turnId);
        if (!checkpoint) return res.status(409).json({code:"INITIAL_JUDGE_NOT_DISPATCHED_UNVERIFIED"});
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({code:"EXTENSION_NOT_AUTHENTICATED"});
        const target = {tabId:startTab.tabId, documentId:startTab.documentId, conversationUrl:"https://chatgpt.com/"};
        const { dispatch, run } = checkpoint;
        if (target.tabId === dispatch.tabId || target.documentId === dispatch.documentId) {
          return res.status(409).json({code:"INITIAL_JUDGE_FRESH_DOCUMENT_REQUIRED"});
        }
        if (webOperationBusy(await getLiveRuntime(), 1)) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
        const collect = async candidate => {
          const snapshot = await collectPlainTabDiagnostics(candidate);
          const delivery = snapshot.delivery;
          if (delivery?.scopedDeliveriesTruncated !== false || delivery?.currentDeliveryId !== null
            || delivery.lastAcknowledgedDelivery?.deliveryId === turnId || delivery.lastDeliveryDiscard?.deliveryId === turnId
            || delivery.scopedDeliveries?.some(owner => owner?.deliveryId === turnId || owner?.runId === runId
              || owner?.sessionId === dispatch.sessionId || owner?.tabId === dispatch.tabId)) {
            throw Object.assign(new Error("The original Judge ownership could not be excluded."), {code:"INITIAL_JUDGE_OWNERSHIP_UNVERIFIED"});
          }
          return snapshot;
        };
        verifyPlainStartTab(await collect(target), target);
        const recovery = { turnId, startTab:target, status:"RUNNING", attempt:retryingSafeBindFailure ? 2 : 1,
          ...(retryingSafeBindFailure ? { previousAttempt:{ startTab:previousRecovery.startTab,
            startedAt:previousRecovery.startedAt, error:previousRecovery.error } } : {}),
          startedAt:new Date().toISOString() };
        const { turns, ...metadata } = run;
        const state = { ...metadata, firstJudgeRecovery:recovery };
        await savePlainRun(plainRunRoot, state);
        plainWorkerRun = {runId, status:"RUNNING", judgeTurnId:turnId};
        runInitialJudgeRecovery({web:webSession, config:runtimeConfig, directory:plainRunDirectory(plainRunRoot, runId),
          checkpoint, startTab:target, verifyStartTab:async candidate => {
            await waitForFocusedPlainStartTab(() => candidate.tabId === target.tabId
              ? collect(candidate) : collectPlainTabDiagnostics(candidate), candidate);
          }, onTurn:turn => {
            if (plainWorkerRun?.runId !== runId || !["DISPATCH_PENDING", "REBOUND_DISPATCH_PENDING"].includes(turn.receipt)) return;
            if (turn.role === "JUDGE") plainWorkerRun.judgeTurnId = turn.turnId;
            if (turn.role === "CRITIC") plainWorkerRun.criticTurnId = turn.turnId;
          } }).then(async () => {
            recovery.status = "COMPLETED";
            state.status = "COMPLETED";
            state.evidenceStatus = "VERIFIED";
            delete state.error;
            await savePlainRun(plainRunRoot, state);
          }, async error => {
            recovery.status = "RECOVERY_REQUIRED";
            recovery.error = error.code ?? "INITIAL_JUDGE_RECOVERY_FAILED";
            await savePlainRun(plainRunRoot, state);
          }).catch(error => console.error("[bridge:initial-judge-recovery-save]", error))
          .finally(() => { plainWorkerRun = null; });
        return res.status(202).json({recovery});
      } catch (error) {
        return res.status(409).json({code:error.code ?? "INITIAL_JUDGE_RECOVERY_UNAVAILABLE", failedChecks:error.failedChecks});
      } finally {
        plainContinuationStarting = false;
      }
    });
    app.post("/api/plain-worker-loop/:runId/judge-continuation", requireCriticContinuationMutation, async (req, res) => {
      const { runId } = req.params;
      const { failedJudgeTurnId, startTab, coverageContract } = req.body ?? {};
      const judgeOnly = failedJudgeTurnId === null;
      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || (!judgeOnly
        && (typeof failedJudgeTurnId !== "string" || !/^plain_turn_[0-9a-f-]{36}$/u.test(failedJudgeTurnId)))
        || (startTab !== undefined && (!Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
          || !/^[a-f0-9-]{36}$/iu.test(startTab?.documentId ?? "")))) return res.status(400).json({ code:"INVALID_JUDGE_CONTINUATION" });
      let ownsStart = false;
      let launched = false;
      try {
        const run = await readPlainRun(plainRunRoot, runId);
        if (!run || run.status === "INVALID") return res.status(404).json({ code:"PLAIN_RUN_NOT_FOUND" });
        let sharedCoverage;
        if (judgeOnly) {
          try { sharedCoverage = validatePlainCoverageContract(coverageContract, run.reviewerOrder, Boolean(run.expectedDiff)); }
          catch (error) { return res.status(400).json({ code:error.code ?? "PLAIN_COVERAGE_INVALID" }); }
          const coverageHash = sharedCoverage ? createHash("sha256").update(sharedCoverage).digest("hex") : null;
          if (coverageHash !== (run.coverageContractSha256 ?? null)) {
            return res.status(409).json({ code:"PLAIN_COVERAGE_MISMATCH" });
          }
        }
        const existing = run.judgeContinuation;
        if (existing) {
          if (existing.failedJudgeTurnId !== failedJudgeTurnId) return res.status(409).json({ code:"JUDGE_CONTINUATION_CONFLICT" });
          if (startTab && existing.startTab && (startTab.tabId !== existing.startTab.tabId
            || startTab.documentId !== existing.startTab.documentId)) return res.status(409).json({ code:"JUDGE_CONTINUATION_TAB_CONFLICT" });
          if (judgeOnly && run.reconciledFromJournal && run.status === "COMPLETED" && run.evidenceStatus === "VERIFIED") {
            return res.status(200).json({ continuation:existing });
          }
          if (plainWorkerRun?.runId === runId && plainWorkerRun.status === "RUNNING") {
            return res.status(202).json({ continuation:existing });
          }
        }
        if (plainWorkerRun?.status === "RUNNING" || plainContinuationStarting) return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
        plainContinuationStarting = true;
        ownsStart = true;
        if (run.status !== "FAILED") return res.status(409).json({ code:"PLAIN_RUN_NOT_FAILED" });
        let continuation = existing ?? null;
        let checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        if (!checkpoint) return res.status(409).json({ code:"PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE" });
        if (existing?.status === "COMPLETED") {
          const validCompletion = checkpoint.judgeMode === "ACKNOWLEDGED"
            && existing.judgeAnswerSha256 === createHash("sha256").update(checkpoint.judgeAnswer).digest("hex")
            && (judgeOnly || (run.evidenceStatus === "VERIFIED" && checkpoint.crossMode === "ACKNOWLEDGED"
              && existing.crossReviewAnswerSha256 === createHash("sha256").update(checkpoint.crossReviewAnswer).digest("hex")));
          if (!validCompletion) return res.status(409).json({ code:"JUDGE_CONTINUATION_EVIDENCE_UNVERIFIED" });
          return res.status(200).json({ continuation:existing });
        }
        if (!judgeOnly && checkpoint.judgeMode === "NOT_DISPATCHED" && continuation) {
          continuation.priorJudgeTurnIds = [...(continuation.priorJudgeTurnIds ?? []), continuation.judgeTurnId];
          continuation.judgeTurnId = `plain_turn_${randomUUID()}`;
          checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        }
        if (checkpoint.crossMode === "NOT_DISPATCHED" && continuation) {
          continuation.priorCrossReviewTurnIds = [...(continuation.priorCrossReviewTurnIds ?? []), continuation.crossReviewTurnId];
          continuation.crossReviewTurnId = `plain_turn_${randomUUID()}`;
          checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        }
        if (!checkpoint) return res.status(409).json({ code:"PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE" });
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
        const live = await getLiveRuntime();
        const criticStartTab = checkpoint.criticBinding.tabId !== null && checkpoint.criticBinding.documentId
          ? { tabId:checkpoint.criticBinding.tabId, documentId:checkpoint.criticBinding.documentId,
            conversationUrl:checkpoint.criticBinding.conversationUrl, conversationId:checkpoint.criticBinding.conversationId }
          : null;
        if (existing?.criticStartTab && criticStartTab && (existing.criticStartTab.tabId !== criticStartTab.tabId
          || existing.criticStartTab.documentId !== criticStartTab.documentId
          || existing.criticStartTab.conversationUrl !== criticStartTab.conversationUrl
          || existing.criticStartTab.conversationId !== criticStartTab.conversationId)) {
          return res.status(409).json({ code:"JUDGE_CONTINUATION_CRITIC_TAB_CONFLICT" });
        }
        const verifyJudgeTarget = Boolean(startTab && (checkpoint.judgeMode === "NOT_DISPATCHED" || (judgeOnly && checkpoint.judgeMode === "READY"))
          && verifyPlainStartTab(await collectPlainTabDiagnostics(startTab), startTab));
        const verifyCriticTarget = Boolean(!judgeOnly && checkpoint.judgeMode === "ACKNOWLEDGED"
          && ["READY", "NOT_DISPATCHED"].includes(checkpoint.crossMode) && criticStartTab
          && verifyPlainStartTab(await collectPlainTabDiagnostics(criticStartTab), criticStartTab));
        if (judgeOnly && checkpoint.judgeMode === "READY" && !verifyJudgeTarget) {
          return res.status(409).json({ code:"PLAIN_START_TAB_NOT_VERIFIED" });
        }
        const operationBusy = webOperationBusy(live, 1);
        const pendingJudge = judgeOnly && checkpoint.pendingJudge;
        let verifyJudgeRecovery = false;
        if (!operationBusy && pendingJudge) {
          const observed = await webSession.inspectDelivery();
          const completed = observed.completedDelivery;
          const bound = completed?.binding;
          verifyJudgeRecovery = observed.currentDeliveryId === pendingJudge.turnId
            && observed.runId === runId && observed.sessionId === pendingJudge.sessionId
            && observed.extensionBusy === false && observed.pageBusy === false && observed.generating === false
            && completed?.turnId === pendingJudge.turnId && bound?.runId === runId
            && bound.sessionId === pendingJudge.sessionId && bound.tabId === pendingJudge.tabId
            && bound.documentId === pendingJudge.documentId && bound.frameId === pendingJudge.frameId
            && Boolean(bound.conversationId) && bound.conversationUrl === observed.conversationUrl
            && !observed.scopedDeliveries?.some(owner => owner.runId === runId || owner.sessionId === pendingJudge.sessionId
              || owner.tabId === pendingJudge.tabId || owner.documentId === pendingJudge.documentId);
        }
        if (plainContinuationBlocked({ operationBusy,
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
          safeTargetVerified:verifyJudgeTarget || verifyCriticTarget || verifyJudgeRecovery || (judgeOnly && checkpoint.judgeMode === "ACKNOWLEDGED") })) {
          return res.status(409).json({ code:"PLAIN_WORKER_BUSY", message:"기존 작업 또는 전송이 진행 중입니다." });
        }
        continuation ??= { status:"RUNNING", phase:"JUDGE", failedJudgeTurnId,
          judgeTurnId:`plain_turn_${randomUUID()}`, crossReviewTurnId:`plain_turn_${randomUUID()}`,
          diffSha256:checkpoint.diffSha256, startedAt:new Date().toISOString() };
        if (startTab) continuation.startTab = startTab;
        if (criticStartTab) continuation.criticStartTab = criticStartTab;
        continuation.status = "RUNNING";
        continuation.phase = checkpoint.crossMode === "ACKNOWLEDGED" ? "COMPLETED"
          : checkpoint.crossMode === "UNCERTAIN" || checkpoint.crossMode === "RESPONSE_SAVED" ? "CROSS_REVIEW_RECOVERY"
          : checkpoint.judgeMode === "ACKNOWLEDGED" ? "CROSS_REVIEW"
          : checkpoint.judgeMode === "UNCERTAIN" || checkpoint.judgeMode === "RESPONSE_SAVED" ? "JUDGE_RECOVERY" : "JUDGE";
        continuation.updatedAt = new Date().toISOString();
        continuation.error = undefined;
        run.judgeContinuation = continuation;
        await savePlainRun(plainRunRoot, run);
        if (checkpoint.judgeMode === "ACKNOWLEDGED" && (judgeOnly || checkpoint.crossMode === "ACKNOWLEDGED")) {
          continuation.status = "COMPLETED";
          continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "COMPLETED";
          continuation.judgeAnswerSha256 = createHash("sha256").update(checkpoint.judgeAnswer).digest("hex");
          if (!judgeOnly) run.evidenceStatus = "VERIFIED";
          await savePlainRun(plainRunRoot, run);
          return res.status(200).json({ continuation });
        }
        const directory = plainRunDirectory(plainRunRoot, runId);
        plainWorkerRun = { runId, status:"RUNNING", ...(judgeOnly ? {judgeTurnId:continuation.judgeTurnId} : {}) };
        launched = true;
        runPlainJudgeContinuation({ web:webSession, directory, runId, continuation, coverageContract:sharedCoverage,
          verifyStartTab:async (target, binding) => {
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Selected review tab binding changed."), { code:"PLAIN_START_TAB_CHANGED" });
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          }, onTurn:async turn => {
          if (turn.role === "JUDGE" && turn.receipt === "DISPATCH_PENDING") continuation.phase = "JUDGE_DISPATCHED";
          else if (turn.role === "JUDGE" && turn.receipt === "ACK_CONFIRMED") continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "CROSS_REVIEW";
          else if (turn.role === "CRITIC" && turn.turnId === continuation.crossReviewTurnId
            && turn.receipt === "DISPATCH_PENDING") continuation.phase = "CROSS_REVIEW_DISPATCHED";
          else if (turn.role === "CRITIC" && turn.turnId === continuation.crossReviewTurnId
            && turn.receipt === "ACK_CONFIRMED") continuation.phase = "COMPLETED";
          continuation.updatedAt = new Date().toISOString();
          await savePlainRun(plainRunRoot, run);
        } }).then(async result => {
          continuation.status = "COMPLETED";
          continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "COMPLETED";
          continuation.completedAt = new Date().toISOString();
          continuation.judgeAnswerSha256 = createHash("sha256").update(result.judge).digest("hex");
          if (!judgeOnly) {
            continuation.crossReviewAnswerSha256 = createHash("sha256").update(result.critic).digest("hex");
            run.evidenceStatus = "VERIFIED";
          }
          await savePlainRun(plainRunRoot, run);
        }, async error => {
          continuation.status = "UNCONFIRMED";
          continuation.error = error.code ?? "JUDGE_CONTINUATION_UNCONFIRMED";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => console.error("[bridge:plain-judge-continuation-save]", error))
          .finally(() => { plainWorkerRun = null; });
        return res.status(202).json({ continuation });
      } catch (error) {
        console.error("[bridge:plain-judge-continuation]", error);
        const status = error.code?.startsWith("PLAIN_START_TAB_") ? 409 : 500;
        return res.status(status).json({ code:error.code ?? "JUDGE_CONTINUATION_FAILED" });
      } finally {
        if (ownsStart) plainContinuationStarting = false;
        if (ownsStart && !launched) plainWorkerRun = null;
      }
    });
  }
  if (plainWorkerMode) {
    app.post(["/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"],
      requireDashboardMutation, (_req, res) => res.status(409).json({ code: "ISOLATED_PLAIN_WORKER_ONLY" }));
  }
  app.post("/api/preparations", requireDashboardMutation, preparationRoute("preparation.start"));
  app.post("/api/preparations/tab-focus", requireDashboardMutation, async (req, res) => {
    diagnostics.stage(req, "tab-focus.started");
    try {
      const result = await preparations().focusCandidateTab(req.body ?? {});
      diagnostics.stage(req, "tab-focus.completed"); res.json(result);
    } catch (error) {
      diagnostics.stage(req, "tab-focus.failed", {code:diagnosticErrorCode(error)});
      res.status(409).json({ code:error.code ?? "TAB_FOCUS_FAILED", message:redactForEvidence(error.message),
        ...(error.code === "TAB_FOCUS_STALE" && error.details?.executionOutcome === "SUCCEEDED"
          ? {executionOutcome:"SUCCEEDED", applicable:false} : {}) });
    }
  });
  app.post("/api/preparations/web", requireDashboardMutation, preparationRoute("web"));
  for (const action of ["reply", "approve", "cancel", "discard"]) {
    app.post("/api/preparations/:id/" + action, requireDashboardMutation, preparationRoute("preparation." + action));
  }

  app.get("/api/project", requireDashboardRead, (_req, res) => {
    res.json({ ...projectSettings.snapshot(), defaults: { targetRoot: runtimeConfig.workspace || process.cwd(), executable: process.execPath } });
  });
  app.put("/api/project", requireDashboardMutation, (_req, res) => res.status(410).json({
    code: "PREPARATION_API_REQUIRED", message: "Project settings are saved by preparation approval.",
  }));

  app.post("/api/commands", requireDashboardMutation, async (req, res) => {
    try {
      if (invalidAbandonmentInFlight) throw runBusy();
      if (!req.body || typeof req.body.type !== "string" || typeof req.body.requestId !== "string") {
        res.status(400).json({ error: "Command type and requestId are required." });
        return;
      }
      if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(req.body.requestId)) {
        diagnostics.stage(req, "command.request.correlated", {commandRequestId:req.body.requestId});
      }
      if (req.body.type === "run.start") throw new Error("작업 시작은 준비 합의 승인으로만 가능합니다.");
      const requestHash = canonicalJson(req.body);
      let receipt = commandReceipts.get(req.body.requestId);
      if (receipt && receipt.requestHash !== requestHash) {
        res.status(409).json({ error: "requestId was already used for a different command." });
        return;
      }
      if (!receipt) {
        if (commandReceipts.size >= 256) {
          const completed = [...commandReceipts.entries()].find(([, item]) => item.completed);
          if (!completed) {
            res.status(429).json({ error: "Too many commands in progress." });
            return;
          }
          commandReceipts.delete(completed[0]);
        }
        receipt = { requestHash, completed: false, result: null };
        receipt.result = dashboard.executeDurable(req.body).finally(() => { receipt.completed = true; });
        commandReceipts.set(req.body.requestId, receipt);
      }
      const payload = await receipt.result;
      res.json({ type: "command.result", requestId: req.body.requestId, payload });
    } catch (error) {
      if (error.code === "REVIEW_DISCUSSION_UNCONFIRMED") res.once("finish", scheduleAutoAck);
      res.status(error.code === "RUN_VERSION_CONFLICT" || error.code === "RUN_BUSY" ? 409 : 400)
        .json({ type: "command.error", requestId: req.body?.requestId,
          payload: { message: redactForEvidence(error.message), code: error.code || "COMMAND_FAILED" } });
    }
  });

  app.get("/api/health", async (_req, res) => {
    const preflight = livePreflight();
    const web = await webSession?.inspect();
    const codexReady = liveRuntime?.manager?.status === "READY";
    const webReady = preflight.checks.extensionAuthenticated && web?.sessionReady === true;
    const bound = webReady && web?.binding?.bindingStatus === "BOUND";
    const discussionRuntimeReady = Boolean(codexReady && bound);
    const preparation = preparationService?.current;
    const activePreparation = preparation?.lifecycle === "ACTIVE" ? preparation : null;
    const preparationBinding = webReady && activePreparation
      && web?.binding?.runId === activePreparation.preparationId
      && web.binding.sessionId === activePreparation.webSession.sessionId
      && ["ROOT_READY", "BOUND"].includes(web.binding.bindingStatus)
      ? web.binding.bindingStatus : null;
    res.json({
      ok: true,
      at: nowIso(),
      demoMode: runtimeConfig.demoMode,
      preservePendingDeliveries,
      coreOrchestrationReady: liveRuntime !== null,
      fakeVerticalSliceVerified: null,
      codexRuntimeReady: codexReady,
      codeWorkerProvider: preflight.workerProvider,
      codeWorkerConfigured: preflight.checks.codeWorkerExecutableConfigured,
      codeChangeProvisioningReady: preflight.readyForProvisioning,
      webRuntimeReady: webReady,
      liveSessionBindingReady: Boolean(bound),
      discussionRuntimeReady,
      liveOrchestrationReady: discussionRuntimeReady,
      discussionCodexStatus:liveRuntime?.manager?.status ?? "ON_DEMAND",
      preparation: {
        dependenciesReady:liveRuntime !== null && preparationService !== null && preflight.checks.extensionAuthenticated,
        tabStatus:!preflight.checks.extensionAuthenticated ? "EXTENSION_DISCONNECTED"
          : preparationBinding ?? (activePreparation ? "BINDING_UNCONFIRMED" : "BINDS_ON_START"),
      },
      webConnected: preflight.checks.extensionAuthenticated,
      release:releaseStatus(),
      liveCompositionConfigured: preflight.checks.discussionCodexExecutableConfigured,
    });
  });
  app.get("/api/preflight", (_req, res) => {
    res.json(livePreflight());
  });
  app.post("/api/runs/start", requireDashboardMutation, (_req, res) => res.status(410).json({
    code: "PREPARATION_API_REQUIRED", message: "Start a run by approving a preparation.",
  }));
  app.get("/api/review-assessments", requireDashboardRead, async (req, res) => {
    const {runId, candidateId, reviewId} = req.query;
    if (![runId, candidateId, reviewId].every(value => typeof value === "string" && value.length > 0 && value.length <= 200)) {
      return res.status(400).json({error:"A run, candidate and review must be specified."});
    }
    res.set("Cache-Control", "no-store");
    try {
      const service = (await getLiveRuntime()).codeChanges;
      const run = service?.get(runId);
      const review = run?.reviews?.at(-1);
      if (!run || run.candidate?.candidateId !== candidateId || review?.reviewId !== reviewId
        || review.candidateId !== candidateId) return res.status(404).json({error:"Review not found for the current candidate."});
      const result = readSettledRoleAssessments(service, run, review);
      return res.json({runId, candidateId, reviewId, auditManifestHash:review.auditManifestHash, ...result});
    } catch {
      return res.status(503).json({error:"Review assessments are unavailable."});
    }
  });
  app.get("/api/state", requireDashboardRead, async (req, res) => {
    try {
      if (req.query.runId !== undefined && typeof req.query.runId !== "string") {
        res.status(400).json({ error: "runId must be a string." });
        return;
      }
      const service = preparations();
      diagnostics.emit("state.snapshot.started");
      const baseSnapshot = await dashboard.snapshot(req.query.runId || null,
        event => diagnostics.stage(req, event.type, event),
        service.current?.lifecycle === "ACTIVE" ? service.current.targetRoot : undefined);
      diagnostics.emit("state.snapshot.completed");
      diagnostics.emit("state.projection.started");
      const snapshot = await service.project(baseSnapshot,
        { runId: req.query.runId || null, start: req.query.view === "start" });
      diagnostics.emit("state.projection.completed");
      if (typeof req.query.requestId === "string") {
        snapshot.requestResult = service.receipt(req.query.requestId);
        if (snapshot.requestResult.status === "NOT_FOUND") {
          if (baseSnapshot.runtimeAvailability?.ready === false) {
            snapshot.requestResult = { requestId:req.query.requestId, status:"UNAVAILABLE" };
          } else {
            const live = await getLiveRuntime();
            const receipt = live.codeChanges?.store?.receipt(req.query.requestId);
            if (receipt) {
              const result = receipt.status === "COMPLETED" ? JSON.parse(String(receipt.result_json)) : null;
              snapshot.requestResult = {
                requestId:req.query.requestId,
                status:result?.error ? "FAILED" : receipt.status === "COMPLETED" ? "COMPLETED" : "PROCESSING",
                ...(result?.error ? { error:result.error } : {}),
              };
            }
          }
        }
      }
      res.json(snapshot);
    } catch (error) {
      diagnostics.emit("state.read.failed");
      res.status(503).json({ error: redactForEvidence(error.message) });
    }
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Unknown API route." });
  });
  app.use(["/runs", "/approvals"], (_req, res) => {
    res.status(503).json({ error: LIVE_ORCHESTRATION_UNAVAILABLE });
  });
  app.get("/favicon.ico", (_req, res) => res.status(204).end());
  app.use(express.static(publicDir));
  app.use((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.status(404).json({ error: "Unknown route." });
      return;
    }
    res.sendFile(path.join(publicDir, "index.html"));
  });

  const server = http.createServer(app);
  server.prependListener("request", diagnostics.received);
  server.on("connection", diagnostics.connected);
  // Own accepted TCP connections that have not reached an HTTP request or
  // upgrade. Node's HTTP idle-connection close does not reap every such peer.
  // This ownership is independent of diagnostic instrumentation.
  const unrequestedSockets = new Set();
  let httpClosing = false;
  server.on("connection", socket => {
    unrequestedSockets.add(socket);
    socket.once("close", () => unrequestedSockets.delete(socket));
    if (httpClosing && socket.bytesRead === 0) socket.destroy();
  });
  server.prependListener("request", req => unrequestedSockets.delete(req.socket));
  server.prependListener("upgrade", req => unrequestedSockets.delete(req.socket));
  const extensionWss = new WebSocketServer({
    noServer: true,
    clientTracking: true,
    maxPayload: MAX_LOCAL_MESSAGE_BYTES,
  });

  server.on("upgrade", (req, socket, head) => {
    diagnostics.upgrade(req);
    const rejectUpgrade = (statusLine, message = "") => {
      diagnostics.upgrade(req, "REJECTED", Number(statusLine.slice(0, 3)));
      writeUpgradeRejection(socket, statusLine, message);
    };
    if (closing) {
      rejectUpgrade("503 Service Unavailable", "Server is shutting down.");
      return;
    }
    let url;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      rejectUpgrade("400 Bad Request");
      return;
    }

    if (url.pathname === "/ws/dashboard") {
      rejectUpgrade("503 Service Unavailable", LIVE_ORCHESTRATION_UNAVAILABLE);
      return;
    }

    if (url.pathname === "/ws/extension") {
      if (url.search !== "") {
        rejectUpgrade(
          "400 Bad Request",
          "The extension WebSocket URL must not contain a query string.",
        );
        return;
      }
      if (runtimeConfig.demoMode) {
        rejectUpgrade(
          "409 Conflict",
          "Demo mode does not accept extension connections.",
        );
        return;
      }
      if (!extensionTransport) {
        rejectUpgrade(
          "503 Service Unavailable",
          "Web extension integration is not configured.",
        );
        return;
      }
      extensionWss.handleUpgrade(req, socket, head, (ws) => {
        diagnostics.upgrade(req, "ACCEPTED", 101, ws);
        extensionWss.emit("connection", ws, req);
      });
      return;
    }

    rejectUpgrade("404 Not Found");
  });

  extensionWss.on("connection", (ws) => {
    extensionTransport?.attach(ws);
  });

  let closePromise = null;
  async function close() {
    if (closePromise) return closePromise;
    closing = true;
    const diagnosticClose = agentReport.close();
    runtimeInitialization.abort(Object.assign(new Error("Server is shutting down."), {code:"SERVER_CLOSING"}));
    diagnostics.beginShutdown();
    closePromise = closeSteps([
      ["agentReport.close", () => diagnosticClose],
      ["dashboard.close", () => dashboard.close()],
      ["preparationService.close", () => preparationService?.close()],
      ["extension websocket terminate", () => { for (const ws of extensionWss.clients) {
        // CLOSING peers may never finish their TCP half-close. Shutdown owns
        // these upgraded sockets too; do not wait for the peer close timeout.
        if (ws.readyState !== WebSocket.CLOSED) {
          ws.terminate();
        }
      } }],
      ["webSession.close", () => webSession?.close()],
      ["runtime initialization", async () => {
        if (liveRuntimePromise) await liveRuntimePromise.catch(() => {});
        if (runtimeClosureFailures.length === 1) throw runtimeClosureFailures[0];
        if (runtimeClosureFailures.length > 1) {
          const failures = [...runtimeClosureFailures];
          const resourceFailures = failures.flatMap(error => error.resourceFailures);
          // Keep each attempt as its own cause graph, in observation order.
          throw new ResourceClosureError({resourceOwner:"BridgeServer", failureStage:"runtime.initialization",
            operationError:failures[0].operationError, cause:failures[0], errors:failures,
            cleanupErrors:resourceFailures.map(failure => failure.error), resourceFailures,
            code:"LIVE_RUNTIME_CLEANUP_FAILED"});
        }
      }],
      ["runtime.close", () => liveRuntime?.close()],
      ["extension websocket close", () => new Promise(resolve => extensionWss.close(error => {
        diagnostics.emit("shutdown.websocket.close.callback", {errorCode:diagnosticErrorCode(error)});
        // Preserve the existing close policy; expose callback errors as evidence.
        resolve(undefined);
      }))],
      ["HTTP server close", () => {
        diagnostics.emit("shutdown.http.inventory", diagnostics.socketInventory("http-close-start"));
        if (!server.listening) return;
        httpClosing = true;
        const closed = new Promise((resolve, reject) => server.close(error => {
          diagnostics.emit("shutdown.http.close.callback", {errorCode:diagnosticErrorCode(error)});
          diagnostics.emit("shutdown.http.inventory", diagnostics.socketInventory("http-close-callback"));
          if (error) reject(error);
          else resolve(undefined);
        }));
        // Stop accepting before reclaiming silent connections. A partial HTTP
        // header has bytesRead > 0 and must retain the existing drain policy;
        // parsed requests and upgraded sockets already have their own owner.
        for (const socket of unrequestedSockets) {
          if (socket.bytesRead === 0) socket.destroy();
        }
        return closed;
      }],
    ], diagnostics.emit);
    return closePromise;
  }

  function listen() {
    return new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        diagnostics.emit("server.listening");
        resolve(server.address());
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(runtimeConfig.port, runtimeConfig.host);
    });
  }

  return Object.freeze({
    app,
    close,
    extensionTransport,
    extensionWss,
    listen,
    getLiveRuntime,
    server,
    webSession,
    socketInventory:diagnostics.socketInventory,
    prepareUpdate,
    releaseStatus,
    prepareManagedRelease,
  });
}

/** @param {RuntimeConfig} [runtimeConfig] @param {{onDiagnostic?: (event:any) => void}} [options] */
export async function main(runtimeConfig = undefined, { onDiagnostic } = {}) {
  if (!runtimeConfig) {
    try {runtimeConfig = loadConfig();}
    catch (error) {
      try {await enqueueAgentReport(path.join(process.cwd(),".agent-controller","diagnostics"),"startup",
        {source:"CONTROLLER_BOOTSTRAP",stage:"CONFIG",status:"UNAVAILABLE",failure:diagnosticFailure(error,"CONFIG_FAILED")});}
      catch (loggingError) {console.error(JSON.stringify({loggingFailure:diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")}));}
      throw error;
    }
  }
  const pendingStages = new Set(), failedStages = new Set();
  const report = event => {
    if (event.type === "runtime.initialization.closure") console.error(`[bridge.runtime] ${JSON.stringify(event)}`);
    if (event.type.startsWith("shutdown.")) {
      if (event.type === "shutdown.stage.start") pendingStages.add(event.stage);
      if (event.type === "shutdown.stage.done" || event.type === "shutdown.stage.error") pendingStages.delete(event.stage);
      if (event.type === "shutdown.stage.error") failedStages.add(event.stage);
      console.error(`[bridge.shutdown] ${JSON.stringify(event)}`);
    }
    try { onDiagnostic?.(event); } catch { /* Diagnostics are observational. */ }
  };
  const bridge = createBridgeServer({ runtimeConfig, onDiagnostic:report,
    preservePendingDeliveries:process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES === "1" });
  const diagnosticDirectory = path.join(path.dirname(runtimeConfig.persistence.databasePath),"diagnostics");
  try {
    await bridge.listen();
    try {await enqueueAgentReport(diagnosticDirectory,"startup",{source:"CONTROLLER_BOOTSTRAP",stage:"LISTENING",status:"OBSERVED"});}
    catch (loggingError) {report({type:"agent.report.failed",...diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")});}
  } catch (error) {
    try {await enqueueAgentReport(diagnosticDirectory,"startup",{source:"CONTROLLER_BOOTSTRAP",stage:"HTTP_LISTEN",status:"UNAVAILABLE",
      failure:diagnosticFailure(error,"SERVER_LISTEN_FAILED")});}
    catch (loggingError) {report({type:"agent.report.failed",...diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")});}
    throw error;
  }

  console.log(`\nHTTP server listening at ${runtimeConfig.baseUrl}`);
  console.log("Dashboard API responsiveness: not yet verified");
  console.log("Runtime initialization: not started (lazy)");
  console.log(`Mode: ${runtimeConfig.demoMode ? "DEMO (transport disabled)" : "LIVE"}`);
  console.log(`Extension connection: ${bridge.extensionTransport?.authenticated ? "connected" : "disconnected"}`);
  console.log("Reviewer readiness: not yet verified");
  console.log(`Extension integration: ${bridge.extensionTransport ? "configured" : "not configured"}`);
  console.log("");

  let shutdownPromise;
  function gracefulShutdown(reason) {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
      console.log(`\nReceived ${reason}; shutting down.`);
      // Preserve bounded production shutdown; only the failure path forces exit.
      const failsafe = setTimeout(() => {
        console.error("Graceful shutdown deadline exceeded.");
        report({type:"shutdown.http.inventory", ...bridge.socketInventory("deadline")});
        report({type:"shutdown.deadline", pendingStages:[...pendingStages], failedStages:[...failedStages],
          activeResources:process.getActiveResourcesInfo().reduce((counts, type) => {
            counts[type] = (counts[type] ?? 0) + 1; return counts;
          }, {})});
        process.exit(1);
      }, 5000);
      failsafe.unref();
      try {
        await bridge.close();
        report({type:"shutdown.bridge.done"});
        process.exitCode = 0;
      } catch (error) {
        console.error("Shutdown error:", error);
        process.exitCode = 1;
      } finally {
        // Keep the unrefed deadline armed through rejection or leaked handles.
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
        process.off("message", onProcessMessage);
        // Release the IPC channel after resources close; let Node drain naturally.
        report({type:"shutdown.ipc.start", connected:process.connected ?? false});
        if (process.connected) process.disconnect();
        report({type:"shutdown.ipc.done"});
      }
    })();
    return shutdownPromise;
  }
  const onSigint = () => void gracefulShutdown("SIGINT");
  const onSigterm = () => void gracefulShutdown("SIGTERM");
  const onProcessMessage = message => {
    if (message && typeof message === "object" && "type" in message && message.type === "bridge.shutdown") void gracefulShutdown("IPC");
    if (!process.env.BRIDGE_MANAGED_RELEASE || !message || typeof message !== "object") return;
    if (message.type === "bridge.update" && typeof message.version === "string"
      && /^\d+(?:\.\d+){1,3}$/u.test(message.version)) {
      void bridge.prepareUpdate(message.version, { expectedParkedBuildId:message.expectedParkedBuildId }).then(result => {
        process.send?.({type:"bridge.update.result", version:message.version, ...result});
        if (result.status === "RELOADED") void gracefulShutdown("UPDATE");
      }).catch(error => process.send?.({type:"bridge.update.result", version:message.version, status:"FAILED", reason:error.message}));
    }
    if (message.type === "bridge.release") {
      void bridge.prepareManagedRelease().then(() => process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()}))
        .catch(() => process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()}));
    }
  };
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  if (process.connected) process.on("message", onProcessMessage);
  return bridge;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === filename;
if (isMain) {
  void main().catch((error) => {
    console.error("Bridge startup failed:", error.message);
    process.exitCode = 1;
  });
}
