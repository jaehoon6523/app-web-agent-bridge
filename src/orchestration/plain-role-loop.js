import { rejectContaminatedPatch } from "./blind-input.js";
import { CHATGPT_WEB_PROVIDER, webConversationProvider } from "../runtime/web/provider-registry.js";
import { ADVISORY_FORMAT_INSTRUCTIONS } from "./preparation-plain-text.js";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createWebSessionBinding } from "../runtime/web/binding.js";
import { canonicalJson, sha256Text } from "../domain/canonical-json.js";
import { liveTodoReworkIds } from "../domain/plain-todo-ledger.js";
import { verifiedSavedAttachment } from "../plain-run-history.js";
import { responseCaptureProvenance } from "./response-capture-provenance.js";

import { criticScopeCheck, literalReviewPrompt } from "../review-prompt.js";

function browserPersistenceReceipt(response, sync = (_name, work) => work()) {
  const receipt = response.evidence?.decisionEvidence;
  const receivedDiff = receipt?.receivedDiff;
  const matchesWhenPresent = (key, expected) => receipt?.[key] === undefined || receipt[key] === expected;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== response.turnId
    || response.evidence.conversationId !== response.binding.conversationId
    || !matchesWhenPresent("runId", response.binding.runId) || !matchesWhenPresent("turnId", response.turnId)
    || !matchesWhenPresent("conversationId", response.binding.conversationId)
    || !matchesWhenPresent("userMessageId", response.evidence?.userMessageId)
    || !matchesWhenPresent("assistantMessageId", response.evidence?.assistantMessageId)
    || !matchesWhenPresent("documentId", response.evidence?.documentId ?? response.binding.documentId)
    || !/^[a-f0-9-]{36}$/u.test(receipt.captureId ?? "")
    || !Number.isSafeInteger(receipt.persistedAt) || receipt.persistedAt <= 0
    || !/^[a-f0-9]{64}$/u.test(receipt.manifestSha256 ?? "")
    || receipt.response?.utf8Bytes !== Buffer.byteLength(response.rawText)
    || receipt.response.sha256 !== sync("지문생성", () => createHash("sha256").update(response.rawText).digest("hex"))
    || (receivedDiff != null && (!Number.isSafeInteger(receivedDiff.utf8Bytes) || receivedDiff.utf8Bytes <= 0
      || !/^[a-f0-9]{64}$/u.test(receivedDiff.sha256 ?? "")))) return null;
  const { status, phase, deliveryId, captureId, persistedAt, manifestSha256 } = receipt;
  return { status, phase, deliveryId, captureId, persistedAt, manifestSha256,
    response: { utf8Bytes: receipt.response.utf8Bytes, sha256: receipt.response.sha256 },
    ...(receivedDiff ? { receivedDiff } : {}) };
}

function browserReceiptAttempt(response) {
  const receipt = response.evidence?.decisionEvidence;
  if (!receipt) return { status:"MISSING" };
  const keys = ["status","code","captureId","runId","turnId","conversationId","userMessageId","documentId","phase","storagePhase"];
  return Object.fromEntries(keys.filter(key => typeof receipt[key] === "string" && receipt[key].length <= 200)
    .map(key => [key,receipt[key]]));
}


function failureDetails(error) {
  const source = error?.details ?? {};
  const evidence = source.evidence ?? source;
  const fields = ["boundary", "observedAt", "recoveryReason", "lastRecoveryProbe", "stage", "reason", "tabId", "windowId", "requestedRole", "ownerRole", "dispatchStatus", "sendAttempted", "browserDispatchStarted",
    "attachmentExpectedCount", "attachmentConfirmedCount", "attachmentMissingCount", "attachmentAmbiguousCount", "attachmentFormChanged",
    "userMessageId", "observedMessageId", "documentId", "frameId", "triggerTabId",
    "expectedUrl", "observedUrl", "expectedId", "observedId", "expectedTextLength", "observedTextLength",
    "structuredTextLength", "domTextLength", "firstDifferenceOffset",
    "expectedBodySha256", "observedBodySha256", "expectedBodyUtf8Bytes", "observedBodyUtf8Bytes",
    "expectedComposerBodySha256", "observedComposerBodySha256", "expectedComposerBodyUtf8Bytes",
    "observedComposerBodyUtf8Bytes", "composerBodyMatches", "composerBodySource",
    "observedBodySource", "observedDiffSha256", "observedDiffUtf8Bytes", "promptExpanded",
    "sendControlState", "sendControlSelector", "sendControlMatchCount", "sendControlScopedMatchCount",
    "sendControlMatchesComposer", "pageIssueSignal", "pageVisibilityState", "pageHasFocus", "sendControlNativeDisabled",
    "sendControlAriaDisabled", "composerState", "attachmentDiffChipCount", "attachmentInstructionsChipCount",
    "attachmentProgressIndicatorCount", "attachmentBusyIndicatorCount"];
  const details = Object.fromEntries(fields.flatMap(key => {
    const value = source[key] ?? evidence[key];
    if (typeof value === "string" && value.length <= 2048) return [[key, value]];
    return typeof value === "boolean" || Number.isSafeInteger(value) ? [[key, value]] : [];
  }));
  if (["PLAIN_START_TAB_NOT_VERIFIED", "PLAIN_START_TAB_NOT_FOCUSED"].includes(error?.code) && error.diagnostics) {
    const observation = error.diagnostics;
    const fieldNames = new Set(["tabId", "documentId", "pageStatus", "composerPresent", "composerEmpty",
      "attachmentsPresent", "busy", "generating", "frameId", "transport.status", "conversationUrl",
      "conversationId", "visibilityState", "hasFocus"]);
    const identifier = value => typeof value === "string" && /^[a-f0-9-]{36}$/iu.test(value) ? value : null;
    const tabId = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
    const urlType = value => ["START", "CONVERSATION", "OTHER", "UNKNOWN"].includes(value) ? value : null;
    const code = value => typeof value === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(value) ? value : null;
    details.preflight = {
      requestId:identifier(observation.requestId),
      requestedTabId:tabId(observation.requestedTabId),
      requestedDocumentId:identifier(observation.requestedDocumentId),
      requestedUrlType:urlType(observation.requestedUrlType),
      responseTabId:tabId(observation.responseTabId),
      responseDocumentId:identifier(observation.responseDocumentId),
      responseUrlType:urlType(observation.responseUrlType),
      navigationInProgress:typeof observation.navigationInProgress === "boolean" ? observation.navigationInProgress : null,
      transportStatus:code(observation.transportStatus),
      failedChecks:Array.isArray(observation.failedChecks) ? [...new Set(observation.failedChecks.filter(field => fieldNames.has(field)))] : [],
      firstFailureStage:code(observation.firstFailureStage),
    };
  }
  const readiness = source.readiness;
  const tabCleanup = source.tabCleanup ?? evidence.tabCleanup;
  if (tabCleanup && ["CLOSED", "SKIPPED", "UNCONFIRMED"].includes(tabCleanup.status)
    && (Number.isSafeInteger(tabCleanup.tabId) || typeof tabCleanup.reason === "string")) {
    details.tabCleanup = {
      status:tabCleanup.status,
      ...(Number.isSafeInteger(tabCleanup.tabId) ? { tabId:tabCleanup.tabId } : {}),
      ...(typeof tabCleanup.reason === "string" ? { reason:tabCleanup.reason } : {}),
    };
  }
  if (readiness && typeof readiness === "object") {
    const last = readiness.lastReadiness ?? {};
    const inspection = last.inspectionError ?? readiness.lastInspectionError ?? {};
    details.readiness = {
      ...(Number.isSafeInteger(readiness.timeoutMs) ? { timeoutMs:readiness.timeoutMs } : {}),
      ...(typeof readiness.requireComposer === "boolean" ? { requireComposer:readiness.requireComposer } : {}),
      ...(typeof readiness.responded === "boolean" ? { responded:readiness.responded } : {}),
      ...(Number.isSafeInteger(readiness.pingAttempts) ? { pingAttempts:readiness.pingAttempts } : {}),
      ...(typeof last.pageStatus === "string" ? { pageStatus:last.pageStatus } : {}),
      ...(typeof last.composerPresent === "boolean" ? { composerPresent:last.composerPresent } : {}),
      ...(typeof last.selectorVersion === "string" ? { selectorVersion:last.selectorVersion } : {}),
      ...(inspection && typeof inspection.code === "string" ? { inspectionErrorCode:inspection.code } : {}),
    };
  }
  return details;
}

function promptSubmissionEvidence(value, sent, reviewRange) {
  const fingerprint = item => item && Number.isSafeInteger(item.utf8Bytes) && item.utf8Bytes >= 0
    && /^[a-f0-9]{64}$/u.test(item.sha256 ?? "") ? { utf8Bytes:item.utf8Bytes, sha256:item.sha256 } : null;
  const composer = value?.composer, submitted = value?.submitted;
  const expectedComposer = fingerprint({ utf8Bytes:composer?.expectedBodyUtf8Bytes, sha256:composer?.expectedBodySha256 });
  const observedComposer = fingerprint({ utf8Bytes:composer?.composerBodyUtf8Bytes, sha256:composer?.composerBodySha256 });
  const expectedSubmitted = fingerprint({ utf8Bytes:submitted?.expectedBodyUtf8Bytes, sha256:submitted?.expectedBodySha256 });
  const observedSubmitted = fingerprint({ utf8Bytes:submitted?.submittedBodyUtf8Bytes, sha256:submitted?.submittedBodySha256 });
  if (!expectedComposer || !observedComposer || !expectedSubmitted || !observedSubmitted
    || typeof composer.composerBodyMatches !== "boolean" || typeof submitted.submittedBodyMatches !== "boolean"
    || !["COMPOSER_TEXT", "STRUCTURED_TEXT"].includes(composer.composerBodySource)
    || !["MESSAGE_SNAPSHOT", "MESSAGE_DOM_TEXT", "MESSAGE_INNER_TEXT", "MESSAGE_TEXT_BLOCK", "LITERAL_CODE"].includes(submitted.submittedBodySource)) return null;
  const literal = submitted.submittedBodySource === "LITERAL_CODE";
  if (literal && !reviewRange) return null;
  const body = literal ? sent.slice(reviewRange.start, reviewRange.end) : sent;
  const matchesText = (proof, text) => proof.utf8Bytes === Buffer.byteLength(text)
    && proof.sha256 === createHash("sha256").update(text).digest("hex");
  const verified = (expected, observed, text) => matchesText(expected, text)
    && observed.utf8Bytes === expected.utf8Bytes && observed.sha256 === expected.sha256;
  const composerMatches = verified(expectedComposer, observedComposer, sent.replace(/\r\n?/gu, "\n"));
  const submittedMatches = verified(expectedSubmitted, observedSubmitted, body);
  const block = fingerprint(submitted.textBlock);
  const compact = block ? body.replace(/\p{White_Space}+/gu, "") : "";
  const textMatches = submitted.submittedBodySource === "MESSAGE_TEXT_BLOCK" && compact.length > 0
    && submitted.submittedBodyMatches === submittedMatches
    && matchesText(expectedSubmitted, body) && matchesText(block, compact);
  const submittedDiff = submitted.submittedDiffSha256 && /^[a-f0-9]{64}$/u.test(submitted.submittedDiffSha256)
    && Number.isSafeInteger(submitted.submittedDiffUtf8Bytes) && submitted.submittedDiffUtf8Bytes > 0
    ? { sha256:submitted.submittedDiffSha256, utf8Bytes:submitted.submittedDiffUtf8Bytes } : null;
  return { composer:{ expectedBody:expectedComposer, observedBody:observedComposer,
      matches:composerMatches && composer.composerBodyMatches, source:composer.composerBodySource },
    submitted:{ expectedBody:expectedSubmitted, observedBody:observedSubmitted,
      matches:submittedMatches && submitted.submittedBodyMatches, source:submitted.submittedBodySource,
      ...(textMatches ? { textMatches:true, textBlock:block } : {}),
      ...(submittedDiff ? { diff:submittedDiff } : {}) } };
}

async function recoverPlainCompletion(web, error, turnId, binding, diffSha256, attachment, recordBeforeEvidence = false) {
  if (error?.code !== "WEB_TURN_AMBIGUOUS" || typeof web.inspectDelivery !== "function"
    || typeof web.confirmDeliveryAcknowledgement !== "function"
    || typeof binding.documentId !== "string" || binding.frameId !== 0) throw error;
  let lastProbe = "NO_OBSERVATION";
  const stop = reason => {
    error.details = {...error.details,recoveryReason:reason,lastRecoveryProbe:lastProbe};
    throw error;
  };
  const deadline = Date.now() + 120_000;
  do {
    const observed = await web.inspectDelivery().catch(failure => {
      if (["EXTENSION_DISCONNECTED", "EXTENSION_NOT_AUTHENTICATED", "WEB_RESPONSE_TIMEOUT"].includes(failure.code)) {
        lastProbe = failure.code;
        return null;
      }
      return stop("INSPECTION_FAILED");
    });
    if (observed) {
      lastProbe = observed.extensionBusy === true ? "EXTENSION_BUSY" : observed.completedDelivery ? "COMPLETION_OBSERVED"
        : observed.pageIdentityConfirmed === false ? "PAGE_IDENTITY_UNCONFIRMED" : "COMPLETION_ABSENT";
      if (observed.currentDeliveryId !== turnId || observed.runId !== binding.runId || observed.sessionId !== binding.sessionId) stop("OWNER_MISMATCH");
      if (observed.overlappingActiveOwner === true || observed.ackConfirmed === true || observed.discardConfirmed === true) {
        stop("OWNER_CONFLICT");
      }
      if ((observed.tabId != null && observed.tabId !== binding.tabId)
        || (observed.documentId != null && observed.documentId !== binding.documentId)
        || (observed.frameId != null && observed.frameId !== binding.frameId)) stop("DOCUMENT_MISMATCH");
      const stored = observed.completedDelivery;
      const next = stored?.binding;
      if (stored && observed.extensionBusy === false) {
        if (stored.turnId !== turnId || next?.runId !== binding.runId || next.sessionId !== binding.sessionId
          || next.tabId !== binding.tabId || next.documentId !== binding.documentId || next.frameId !== binding.frameId
          || !next.conversationId || next.conversationId !== observed.conversationId || next.conversationUrl !== observed.conversationUrl
          || (binding.conversationId && next.conversationId !== binding.conversationId)
          || stored.evidence?.documentId !== next.documentId || stored.evidence?.frameId !== next.frameId
          || stored.evidence?.conversationUrl !== next.conversationUrl || !stored.evidence?.userMessageId
          || !stored.evidence?.assistantMessageId || typeof stored.rawText !== "string") stop("RESPONSE_IDENTITY_MISMATCH");
        const receipt = browserPersistenceReceipt(stored);
        const receivedAttachment = stored.evidence?.receivedAttachment;
        const attachmentMatches = !attachment || (receivedAttachment?.source === "CHATGPT_MESSAGE_DOWNLOAD"
          && receivedAttachment.status === "BYTES_MATCHED" && receivedAttachment.turnId === turnId
          && receivedAttachment.conversationId === next.conversationId
          && receivedAttachment.userMessageId === stored.evidence?.userMessageId
          && receivedAttachment.fileName === attachment.fileName && receivedAttachment.utf8Bytes === attachment.utf8Bytes
          && receivedAttachment.sha256 === attachment.sha256);
        if (!recordBeforeEvidence && (!receipt || (attachment ? !attachmentMatches
          : diffSha256 && receipt.receivedDiff?.sha256 !== diffSha256.replace(/^sha256:/u, "")))) stop("RECEIPT_MISMATCH");
        return stored;
      }
    }
    await delay(1000);
  } while (Date.now() < deadline);
  stop("NO_CONFIRMED_COMPLETION");
}

export async function closeAcknowledgedPlainTab(web, record, role, target) {
  if (typeof web.closePreparationTab !== "function") return;
  let cleanup;
  try { cleanup = await web.closePreparationTab(target); }
  catch (error) { cleanup = { status:"UNCONFIRMED", reason:error.code ?? "CLOSE_UNCONFIRMED" }; }
  try {
    await record({ runId:target.runId, role, turnId:target.deliveryId, tabId:target.tabId, receipt:"TAB_CLEANUP",
      status:cleanup?.status ?? "UNCONFIRMED", reason:cleanup?.reason });
  } catch { /* Cleanup cannot invalidate an acknowledged review. */ }
}

async function closeUnsentPlainTab(web, record, role, target) {
  if (typeof web.closePreparationTab !== "function") return;
  let cleanup;
  try { cleanup = await web.closePreparationTab({ ...target, unsent:true }); }
  catch (error) { cleanup = { status:"UNCONFIRMED", reason:error.code ?? "CLOSE_UNCONFIRMED" }; }
  try {
    await record({ runId:target.runId, role, turnId:target.deliveryId, tabId:target.tabId,
      receipt:"TAB_CLEANUP", status:cleanup?.status ?? "UNCONFIRMED", reason:cleanup?.reason });
  } catch { /* A safe cleanup attempt must not replace the original turn error. */ }
}

export async function runPlainRoleLoop(web, objective, record, workerTurn, runId = `plain_${randomUUID()}`, options = {}) {
  if (options.todoExecution && (options.todoExecution.runId !== runId || options.todoExecution.objectiveSha256 !== sha256Text(objective)
    || !workerTurn || options.resumeCritic || options.resumeJudge || options.resumePending
    || options.independentOnly || options.reviewerOrder === "CRITIC_INDEPENDENT_FIRST")) {
    throw Object.assign(new Error("Live TODO execution requires a fresh local Worker and the standard role loop."), {code:"TODO_LIVE_RUN_INVALID"});
  }
  const acknowledgedTabs = new Map();
  try {
    return await executePlainRoleLoop(web, objective, record, workerTurn, runId, options, acknowledgedTabs);
  } finally {
    for (const [role, target] of acknowledgedTabs) {
      await closeAcknowledgedPlainTab(web, record, role, target);
    }
  }
}

async function executePlainRoleLoop(web, objective, record, workerTurn, runId, options, acknowledgedTabs) {
  const conversations = new Map();
  const usedConversations = new Set();
  const outcome = options.outcome ?? (typeof options.observe === "function" ? options : undefined);
  const step = outcome?.step ?? ((_name, work) => work());
  const sync = outcome?.sync ?? ((_name, work) => work());
  let worker = null;

  async function send(role, text, diffSha256 = null, attachment = null, sendOptions = {}) {
    const { reviewRange } = sendOptions;
    const instructionMetadata = attachment?.instructions
      && { fileName:attachment.instructions.fileName, utf8Bytes:attachment.instructions.utf8Bytes,
        sha256:attachment.instructions.sha256 };
    const attachmentMetadata = attachment && { fileName:attachment.fileName, utf8Bytes:attachment.utf8Bytes,
      sha256:attachment.sha256, ...(instructionMetadata ? { instructions:instructionMetadata } : {}) };
    const previous = conversations.get(role);
    const pending = sendOptions.pending ?? options.resumePending?.[role] ?? null;
    const requestedStartTab = sendOptions.startTab ?? (previous ? null : options.startTabs?.[role]) ?? null;
    const startTab = pending ? null : requestedStartTab;
    const sessionId = pending?.sessionId ?? previous?.sessionId ?? `web_${runId}_${role}`;
    const turnId = pending?.turnId ?? sendOptions.turnId ?? options.turnIds?.[role] ?? `plain_turn_${randomUUID()}`;
    const owner = {runId, role, turnId, sessionId, deliveryId:turnId};
    const identity = { runId, role, turnId, sessionId, diffSha256 };
    let stage = "BINDING";
    let todoIntent = "NOT_REQUESTED";
    let dispatchAttempted = false;
    let firstFailure;
    const recoverExistingJudge = Boolean(pending && options.judgeOnly && role === "JUDGE");
    const recordBeforeEvidence = Boolean(attachment && (options.independentOnly || options.judgeOnly || options.independentCritic));
    let binding = recoverExistingJudge ? { ...pending, runId } : null;
    const target = recoverExistingJudge ? null : {
      binding: pending ? createWebSessionBinding({ sessionId, runId, bindingStatus:"BOUND", tabId:pending.tabId,
        windowId:pending.windowId ?? null, conversationId:pending.conversationId, conversationUrl:pending.conversationUrl,
        title:pending.title ?? null, documentId:pending.documentId, frameId:pending.frameId,
        lastObservedUserMessageId:null, lastObservedAssistantMessageId:null }) : previous ?? createWebSessionBinding({
        sessionId, runId, bindingStatus: "NEEDS_REBIND", tabId: null, windowId: null,
        conversationId: null, conversationUrl: null, title: null,
        lastObservedUserMessageId: null, lastObservedAssistantMessageId: null,
      }),
      createNewConversation: pending ? false : !previous,
    };
    try {
      const waitUntil = Date.now() + 30_000;
      try {
        while (!binding) {
          try {
            binding = startTab
              ? await web.rebind({ binding:target.binding, tabId:startTab.tabId, focus:true })
              : await web.resume(target.createNewConversation
                ? { ...target, focus:true, clearFreshComposer:true }
                // A saved role conversation can be in a background tab after another role runs.
                // Ask the extension to focus that exact binding before the strict preflight.
                : { ...target, focus:true });
          }
          catch (error) {
            if (previous || error.code !== "WEB_SESSION_BUSY" || Date.now() >= waitUntil) throw error;
            await delay(1000);
          }
        }
      } catch (error) {
        if (previous || error.code !== "CONTENT_SCRIPT_MESSAGE_TIMEOUT" || error.details?.stage !== "LOAD") throw error;
        // The new tab exists, but no prompt has been submitted.
        outcome?.event("LOAD_TIMEOUT",{role},"WARN");
        binding = await web.resume({ ...target, createNewConversation: false });
      }
      const startTabConversationMatches = startTab?.conversationUrl && startTab?.conversationId
        ? binding.conversationUrl === startTab.conversationUrl && binding.conversationId === startTab.conversationId
        : binding.conversationUrl === webConversationProvider(web.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider).rootUrl && binding.conversationId === null;
      outcome?.event("RESUME",{role,sessionId});
      if (binding.sessionId !== sessionId || binding.runId !== runId
        || (startTab && (binding.tabId !== startTab.tabId || binding.documentId !== startTab.documentId
          || !startTabConversationMatches))
        || (pending && (binding.tabId !== pending.tabId || binding.documentId !== pending.documentId
          || binding.frameId !== pending.frameId || binding.conversationId !== pending.conversationId
          || binding.conversationUrl !== pending.conversationUrl))) {
        throw new Error(`${role} conversation changed before sending.`);
      }
      if (!previous && !pending && binding.conversationId && usedConversations.has(binding.conversationId)) {
        throw Object.assign(new Error(`${role} must use a new independent conversation.`), {code:"PLAIN_REVIEW_CONVERSATION_REUSED"});
      }
      if (previous && (binding.tabId !== previous.tabId || binding.documentId !== previous.documentId
        || binding.frameId !== previous.frameId || binding.conversationUrl !== previous.conversationUrl
        || binding.conversationId !== previous.conversationId)) {
        const failedChecks = [];
        if (binding.tabId !== previous.tabId) failedChecks.push("tabId");
        if (binding.documentId !== previous.documentId) failedChecks.push("documentId");
        if (binding.frameId !== previous.frameId) failedChecks.push("frameId");
        if (binding.conversationUrl !== previous.conversationUrl) failedChecks.push("conversationUrl");
        if (binding.conversationId !== previous.conversationId) failedChecks.push("conversationId");
        throw Object.assign(new Error(`${role} existing conversation binding changed before re-review.`), {
          code:"PLAIN_START_TAB_NOT_VERIFIED",
          diagnostics:{
            requestedTabId:previous.tabId, requestedDocumentId:previous.documentId,
            requestedUrlType:previous.conversationId ? "CONVERSATION" : "START",
            responseTabId:binding.tabId, responseDocumentId:binding.documentId,
            responseUrlType:binding.conversationId ? "CONVERSATION" : "START",
            navigationInProgress:false, transportStatus:"RESPONDED", failedChecks,
            firstFailureStage:"BINDING",
          },
        });
      }
      if (!pending && options.verifyStartTab) {
        const verificationTarget = startTab ?? (previous ? {
          tabId:previous.tabId, documentId:previous.documentId,
          conversationUrl:previous.conversationUrl, conversationId:previous.conversationId,
        } : { tabId:binding.tabId, documentId:binding.documentId, conversationUrl:binding.conversationUrl });
        try {
          await options.verifyStartTab(verificationTarget, binding);
        } catch (error) {
          const existingDiagnostics = error?.diagnostics && typeof error.diagnostics === "object" ? error.diagnostics : {};
          const observedChecks = Array.isArray(error?.failedChecks) ? error.failedChecks : existingDiagnostics.failedChecks;
          const diagnostics = {
            ...existingDiagnostics,
            requestedTabId:verificationTarget.tabId,
            requestedDocumentId:verificationTarget.documentId,
            requestedUrlType:verificationTarget.conversationId ? "CONVERSATION" : "START",
            responseTabId:binding.tabId,
            responseDocumentId:binding.documentId,
            responseUrlType:binding.conversationId ? "CONVERSATION" : "START",
            navigationInProgress:existingDiagnostics.navigationInProgress ?? false,
            transportStatus:existingDiagnostics.transportStatus ?? "RESPONDED",
            failedChecks:Array.isArray(observedChecks) ? observedChecks : [],
            firstFailureStage:existingDiagnostics.firstFailureStage ?? "PREFLIGHT",
          };
          throw Object.assign(error, { diagnostics });
        }
      }
      stage = "DISPATCH_RECORD";
      const sentBodySha256 = createHash("sha256").update(text).digest("hex");
      if (attachment && (attachment.sha256 !== diffSha256?.replace(/^sha256:/u, "")
        || attachment.utf8Bytes !== Buffer.byteLength(attachment.bytes)
        || createHash("sha256").update(attachment.bytes).digest("hex") !== attachment.sha256)) {
        throw Object.assign(new Error("Review attachment does not match the Worker Diff."), { code:"PLAIN_ATTACHMENT_SOURCE_MISMATCH" });
      }
      // Binding, preflight and attachment validation do not start a TODO role.
      // Publish the intent only after they succeed, and before recording/submitting the dispatch.
      if (options.todoExecution) {
        stage = "TODO_EXECUTION_INTENT";
        todoIntent = "PERSISTENCE_UNCONFIRMED";
        await options.todoExecution.before(role, text, turnId, attachmentMetadata ?? null);
        todoIntent = "RECORDED";
        stage = "DISPATCH_RECORD";
      }
      if (pending) {
        if (pending.sentBodySha256 !== sentBodySha256 || pending.diffSha256?.replace(/^sha256:/u, "") !== diffSha256?.replace(/^sha256:/u, "")
          || (attachmentMetadata && canonicalJson(pending.attachment ?? null) !== canonicalJson(attachmentMetadata))) {
          throw Object.assign(new Error("The persisted pending turn does not match its continuation checkpoint."), { code:"PLAIN_PENDING_TURN_MISMATCH" });
        }
      } else {
        await record({ ...identity, receipt: options.initialJudge?.turnId === turnId
          ? "REBOUND_DISPATCH_PENDING" : "DISPATCH_PENDING", conversationId: binding.conversationId,
          conversationUrl: binding.conversationUrl, tabId: binding.tabId, windowId:binding.windowId, documentId: binding.documentId,
          ...(reviewRange ? { reviewRange } : {}),
          frameId: binding.frameId, sent: text, sentBodyUtf8Bytes:Buffer.byteLength(text), sentBodySha256,
          ...(attachmentMetadata ? { attachment:attachmentMetadata } : {}) });
      }
      stage = "RESPONSE_COMPLETION";
      let recovered = Boolean(pending);
      dispatchAttempted = !pending;
      const completion = pending
        ? recoverPlainCompletion(web, Object.assign(new Error("Resuming an existing Plain turn."), { code:"WEB_TURN_AMBIGUOUS" }),
          turnId, binding, diffSha256, attachment, recordBeforeEvidence)
        : step("요청전송", async () => {
          try { return await web.submitTurn({
          runId, turnId, controllerMessageId: turnId, text, plainText: true, ...(reviewRange ? { reviewRange } : {}),
          ...(attachment ? { attachment:{ fileName:attachment.fileName, mimeType:"text/x-diff", utf8Bytes:attachment.utf8Bytes,
            sha256:attachment.sha256, base64:attachment.bytes.toString("base64"),
            ...(instructionMetadata ? { instructions:{ ...instructionMetadata, mimeType:"text/plain",
              base64:attachment.instructions.bytes.toString("base64") } } : {}) } } : {}),
          parseResponse: raw => ({ body: raw, packetText: raw, packet: {} }),
          }); } catch (error) {
            outcome?.event("REMOTE_UNKNOWN",owner,"PENDING");
            throw error;
          }
        }).then(handle => step("응답수집", async () => {
          try { return await handle.completion; }
          catch (error) {
            if (!["WEB_TURN_AMBIGUOUS","WEB_TURN_TIMEOUT"].includes(error.code)) outcome?.event("REMOTE_UNKNOWN",owner,"PENDING");
            throw error;
          }
        }));
      const response = await completion.catch(async error => {
        if (error.code === "WEB_TURN_AMBIGUOUS" && !pending) {
          firstFailure = { ...identity, ...failureDetails(error), code:error.code, stage:"RESPONSE_COMPLETION",
            observedAt:error.details?.observedAt ?? new Date().toISOString(), dispatchStatus:"REMOTE_UNKNOWN" };
          try { await options.onAmbiguity?.(firstFailure); }
          catch { firstFailure.traceWriteFailed = true; }
        }
        if (pending) throw error;
        const result = await recoverPlainCompletion(web, error, turnId, binding, diffSha256, attachment, recordBeforeEvidence)
          .catch(async failure => {
            if (firstFailure) {
              try {
                await options.onAmbiguity?.({...identity,stage:"RECOVERY",observedAt:new Date().toISOString(),
                  code:failure.code,reason:failure.details?.recoveryReason ?? "RECOVERY_UNAVAILABLE",
                  lastRecoveryProbe:failure.details?.lastRecoveryProbe ?? "NO_OBSERVATION"});
              } catch { firstFailure.traceWriteFailed = true; }
            }
            throw failure;
          });
        recovered = true;
        return result;
      });
      stage = "RESPONSE_ATTRIBUTION";
      const returned = sync("응답계약검증", () => {
      const returned = response.binding;
      if (response.turnId !== turnId || returned?.runId !== runId || returned.sessionId !== sessionId
        || !returned.conversationId || (previous && returned.conversationId !== previous.conversationId)
        || (!previous && usedConversations.has(returned.conversationId))
        || response.confidence !== "CONFIRMED_BY_UI_STATE"
        || response.evidence?.responseAssociation !== "DIRECT_DOM_ORDER"
        || typeof response.rawText !== "string" || !response.rawText.trim()) {
        if (typeof response.rawText !== "string") outcome?.defect(typeof response.rawText);
        else outcome?.event(response.rawText.trim() ? "OWNER_REJECTED" : "EMPTY_RESPONSE",owner,"PENDING");
        throw new Error(`${role} response could not be attributed to its conversation.`);
      }
      outcome?.event("COLLECTED",owner);
      return returned;
      });
      const browserReceipt = sync("브라우저영수증검증", () => browserPersistenceReceipt(response,sync));
      if (!browserReceipt) outcome?.event("BROWSER_RECEIPT_MISSING",owner,"WARN");
      const capturedResponse = responseCaptureProvenance(response.rawText, response.evidence);
      const promptSubmission = promptSubmissionEvidence(response.evidence?.promptSubmission, text, reviewRange);
      const promptEvidenceInvalid = response.evidence?.promptSubmission !== undefined
        && (!promptSubmission?.composer.matches || (!promptSubmission.submitted.matches && !promptSubmission.submitted.textMatches));
      const browserReceivedDiffSha256 = browserReceipt?.receivedDiff?.sha256 ?? null;
      const browserReceivedDiffUtf8Bytes = browserReceipt?.receivedDiff?.utf8Bytes ?? null;
      const receivedAttachment = response.evidence?.receivedAttachment ?? null;
      const diffMatch = diffSha256 === null ? null : attachment
        ? receivedAttachment?.status === "BYTES_MATCHED" && receivedAttachment.sha256 === diffSha256.replace(/^sha256:/u, "")
          && receivedAttachment.utf8Bytes === attachment.utf8Bytes
        : browserReceivedDiffSha256 === diffSha256.replace(/^sha256:/u, "");
      stage = "RESPONSE_RECORD";
      const savedResponse = { ...identity, conversationId: returned.conversationId, conversationUrl: returned.conversationUrl,
        userMessageId:response.evidence?.userMessageId ?? null, assistantMessageId:response.evidence?.assistantMessageId ?? null,
        sent: text, sentBodyUtf8Bytes:Buffer.byteLength(text),
        sentBodySha256:createHash("sha256").update(text).digest("hex"),
        ...(attachmentMetadata ? { attachment:attachmentMetadata } : {}),
        received: response.rawText, workerDiffSha256: diffSha256,
        browserReceivedDiffSha256, browserReceivedDiffUtf8Bytes, diffMatch, receipt: "RESPONSE_SAVED",
        responseCapture:capturedResponse,
        browserReceipt,
        browserReceiptAttempt:browserReceiptAttempt(response),
        ...(receivedAttachment ? { receivedAttachment } : {}),
        ...(response.evidence?.receivedInstructions ? { receivedInstructions:response.evidence.receivedInstructions } : {}),
        ...(recovered ? { recoveredAfterDisconnect: true } : {}),
        ...(firstFailure ? {firstFailure} : {}),
        ...(promptEvidenceInvalid ? { promptEvidenceInvalid } : {}),
        ...(promptSubmission ? { promptSubmission } : {}) };
      await step("응답저장", () => record(savedResponse));
      outcome?.event(role+"_SAVED",{...owner,conversationId:returned.conversationId});
      const verificationError = !browserReceipt
        ? Object.assign(new Error(`${role} browser persistence receipt is missing or invalid.`), { code: "PLAIN_BROWSER_RECEIPT_INVALID" })
        : promptEvidenceInvalid
          ? Object.assign(new Error("Prompt fingerprints do not match the dispatched text."), { code:"PLAIN_PROMPT_MISMATCH" })
        : attachmentMetadata && !verifiedSavedAttachment(savedResponse, { attachment:attachmentMetadata })
          ? Object.assign(new Error(`${role} downloaded attachment does not match the Worker Diff.`), { code:"PLAIN_ATTACHMENT_RECEIVED_MISMATCH" })
        : diffSha256 !== null && !diffMatch
          ? Object.assign(new Error(`${role} browser-received Diff does not match the Worker Diff.`), { code: "PLAIN_BROWSER_DIFF_MISMATCH" })
          : null;
      if (verificationError) {
        stage = "RESPONSE_EVIDENCE";
        throw verificationError;
      }
      stage = "ACK";
      await step("ACK확인", async () => {
        try {
          const ack = await web.acknowledgeDelivery({ turnId, ...(recovered ? { expected:returned } : {}) });
          if (ack?.currentDeliveryId !== null || ack.runId !== runId || ack.sessionId !== sessionId
            || ack.conversationUrl !== returned.conversationUrl) {
            throw new Error(`${role} delivery acknowledgement was not confirmed.`);
          }
          if (recovered) await web.confirmDeliveryAcknowledgement({ turnId, sessionId, runId, conversationUrl:returned.conversationUrl });
          await record({ ...identity, conversationId: returned.conversationId, conversationUrl: returned.conversationUrl,
            receipt: "ACK_CONFIRMED" });
        } catch (error) {
          outcome?.event("ACK_UNCONFIRMED",owner,"PENDING");
          throw error;
        }
        outcome?.event(role+"_ACK",owner);
      });
      acknowledgedTabs.set(role, { ...returned, deliveryId:turnId });
      conversations.set(role, returned);
      usedConversations.add(returned.conversationId);
      if (options.todoExecution) {
        stage = "TODO_EXECUTION_RECORD";
        await options.todoExecution.after(role, turnId, response.rawText);
      }
      return response.rawText;
    } catch (error) {
      try {
        if (stage === "RESPONSE_RECORD" || stage === "DISPATCH_RECORD") outcome?.event("SAVE_FAILED",owner,"FAIL");
        const diagnostics = failureDetails(error);
        if (!dispatchAttempted && (stage === "OWNERSHIP_BIND" || diagnostics.stage === "OWNERSHIP_BIND")) {
          Object.assign(diagnostics, { dispatchStatus:"NOT_DISPATCHED", sendAttempted:false, browserDispatchStarted:false });
        }
        if (options.todoExecution) {
          // Local observation only: not proof of the remote submission outcome.
          Object.assign(diagnostics, { todoIntent, localSubmitInvoked:dispatchAttempted });
        }
        await record({ ...identity, receipt: "TURN_FAILED", stage:diagnostics.stage ?? stage,
          code: error.code ?? "PLAIN_TURN_FAILED", diagnostics, ...(firstFailure ? {firstFailure} : {}) });
        const bootstrapCleanup = error?.details?.tabCleanup;
        if (bootstrapCleanup && ["CLOSED", "SKIPPED", "UNCONFIRMED"].includes(bootstrapCleanup.status)) {
          await record({ ...identity, ...(Number.isSafeInteger(bootstrapCleanup.tabId) ? {tabId:bootstrapCleanup.tabId} : {}),
            receipt:"TAB_CLEANUP", status:bootstrapCleanup.status, reason:bootstrapCleanup.reason ?? "BOOTSTRAP_CLEANUP" });
        }
        const explicitUnsent = !dispatchAttempted || (error?.details?.browserDispatchStarted === false
          && error?.details?.sendAttempted === false);
        if (binding && explicitUnsent && !pending) await closeUnsentPlainTab(web, record, role, {
          ...binding, runId, sessionId, deliveryId:turnId,
        });
      } catch (recordError) {
        if (recordError === error) throw error;
        throw Object.assign(new AggregateError([error, recordError],
          "Plain turn failed and its diagnostics could not be recorded.", { cause: error }),
          { code: error.code ?? "PLAIN_TURN_FAILED" });
      }
      throw error;
    }
  }

  function review(role, opening) {
    return step(role === "JUDGE" ? "Judge검토" : "Critic검토", () => reviewTurn(role, opening), role.toLowerCase());
  }
  async function reviewTurn(role, opening) {
    const coverage = typeof options.coverageContract === "string" && options.coverageContract.trim()
      ? `\n\n공통 파일별 검토 범위와 호출부·테스트 기준 (양 역할에 동일 제공):\n${options.coverageContract.trim()}` : "";
    const scope = role === "CRITIC" ? "\n\n" + criticScopeCheck : "";
    const explicitTodo = options.todoExecution?.snapshot().verdictProtocol === 2;
    const firstReview = explicitTodo && !options.todoExecution.snapshot().execution.some(item => item.phase === role);
    const verdictTurnId = explicitTodo ? (options.resumePending?.[role]?.turnId
      ?? (firstReview ? options.turnIds?.[role] : null) ?? `plain_turn_${randomUUID()}`) : null;
    const compose = extra => options.todoExecution
      ? options.todoExecution.decorate(role, opening + extra + coverage, verdictTurnId) : opening + extra + coverage;
    const prompt = compose(scope);
    let answer;
    if (worker.diffSha256 != null && worker.diffBytes !== undefined) {
      const attachment = worker.diffBytes ? Buffer.from(worker.diffBytes) : Buffer.from(worker.diff ?? "", "utf8");
      if (!attachment.length || createHash("sha256").update(attachment).digest("hex") !== worker.diffSha256.replace(/^sha256:/u, "")) {
        throw Object.assign(new Error("The Worker Diff bytes are unavailable or changed."), { code:"PLAIN_ATTACHMENT_SOURCE_MISMATCH" });
      }
      const rawBody = `${prompt}\n\n첨부된 review.diff 파일만을 코드 변경 원본으로 검토하세요. 첨부를 읽을 수 없으면 그렇게 보고하고 추측하지 마세요.`;
      const pending = options.resumePending?.[role];
      // Browser composers can normalize CR/CRLF. Use the existing byte-verified instruction attachment for fresh CR-bearing prompts.
      // For already-dispatched turns only, reconstruct the historical bytes when their persisted fingerprints match.
      const digest = value => createHash("sha256").update(value).digest("hex");
      let body = rawBody;
      if (pending) {
        // Older dispatches must still match the original persisted digest.
        const variants = (scope ? [prompt, compose("")] : [prompt])
          .flatMap(p => [p, p + "\n\n" + ADVISORY_FORMAT_INSTRUCTIONS])
          .map(p => p + rawBody.slice(prompt.length))
          .flatMap(value=>[value,value.replace(/\r\n?/gu,"\n")]);
        body = variants.find(value=>pending.attachment?.instructions
          ? pending.attachment.instructions.sha256 === digest(value)
          : [value,literalReviewPrompt(value).text].some(candidate=>digest(candidate)===pending.sentBodySha256)) ?? rawBody;
      }
      const instructionBytes = (pending ? Boolean(pending.attachment?.instructions) : Boolean(coverage) || rawBody.includes("\r"))
        ? Buffer.from(body, "utf8") : null;
      const { text, reviewRange } = instructionBytes ? { text:"첨부된 review-instructions.txt의 전체 지시를 따르고 review.diff의 코드를 검토하세요." }
        : pending?.sentBodySha256 === createHash("sha256").update(body).digest("hex") ? { text:body } : literalReviewPrompt(body);
      answer = await send(role, text, worker.diffSha256, { fileName:"review.diff", bytes:attachment,
        utf8Bytes:attachment.length, sha256:createHash("sha256").update(attachment).digest("hex"),
        ...(instructionBytes ? { instructions:{ fileName:"review-instructions.txt", bytes:instructionBytes,
          utf8Bytes:instructionBytes.length, sha256:createHash("sha256").update(instructionBytes).digest("hex") } } : {}) },
      { reviewRange, turnId:verdictTurnId ?? options.turnIds?.[role], pending,
        ...(options.resumeJudge || options.resumeCritic || options.acknowledgedJudge ? {startTab:options.startTabs?.[role]} : {}) });
    } else {
      const { text, reviewRange } = worker.diffSha256 == null ? { text:prompt }
        : literalReviewPrompt(`${prompt}\n${worker.diff}`);
      answer = await send(role, text, worker.diffSha256 ?? null, null,
        { reviewRange, turnId:verdictTurnId ?? options.turnIds?.[role], pending:options.resumePending?.[role],
          ...(options.resumeJudge || options.resumeCritic || options.acknowledgedJudge ? {startTab:options.startTabs?.[role]} : {}) });
    }
    return answer;
  }

  async function acknowledgeSavedResponse(saved) {
    const { dispatch, response } = saved ?? {};
    const observed = (await web.inspect?.())?.binding;
    const exact = observed?.runId === runId && observed.sessionId === response?.sessionId
      && observed.conversationId === response?.conversationId && observed.conversationUrl === response?.conversationUrl;
    const binding = createWebSessionBinding({ sessionId:response?.sessionId, runId,
      bindingStatus:"BOUND", tabId:exact ? observed.tabId : dispatch?.tabId ?? null,
      windowId:exact ? observed.windowId : dispatch?.windowId ?? null,
      conversationId:response?.conversationId ?? null, conversationUrl:response?.conversationUrl ?? null,
      title:dispatch?.title ?? null, documentId:exact ? observed.documentId : dispatch?.documentId ?? null,
      frameId:exact ? observed.frameId : dispatch?.frameId ?? null,
      lastObservedUserMessageId:response?.userMessageId ?? null,
      lastObservedAssistantMessageId:response?.assistantMessageId ?? null });
    const ack = await web.acknowledgeDelivery({ turnId:response.turnId, expected:binding });
    if (ack?.currentDeliveryId !== null || ack.runId !== runId || ack.sessionId !== binding.sessionId
      || ack.conversationUrl !== binding.conversationUrl) {
      throw Object.assign(new Error("The persisted Plain response could not be acknowledged for its saved owner."), {
        code:"PLAIN_SAVED_RESPONSE_ACK_UNCONFIRMED",
      });
    }
    await web.confirmDeliveryAcknowledgement({ turnId:response.turnId, sessionId:binding.sessionId,
      runId, conversationUrl:binding.conversationUrl });
    conversations.set(response.role, binding);
    await record({ runId, role:response.role, turnId:response.turnId, sessionId:response.sessionId,
      conversationId:response.conversationId, conversationUrl:response.conversationUrl, receipt:"ACK_CONFIRMED" });
    acknowledgedTabs.set(response.role, { ...binding, deliveryId:response.turnId });
    return response.received;
  }

  if (options.resumeCritic) {
    const checkpoint = options.resumeCritic;
    if (checkpoint.runId !== runId || typeof checkpoint.judgeAnswer !== "string" || !checkpoint.judgeAnswer.trim()
      || typeof checkpoint.workerAnswer !== "string" || !checkpoint.workerAnswer.trim()
      || !Buffer.isBuffer(checkpoint.diffBytes) || !checkpoint.diffBytes.length
      || createHash("sha256").update(checkpoint.diffBytes).digest("hex") !== checkpoint.diffSha256) {
      throw Object.assign(new Error("The acknowledged Judge checkpoint is invalid."), { code:"PLAIN_JUDGE_CHECKPOINT_INVALID" });
    }
    worker = { received:checkpoint.workerAnswer, diffBytes:Buffer.from(checkpoint.diffBytes),
      diff:checkpoint.diffBytes.toString("utf8"), diffSha256:checkpoint.diffSha256 };
    if (options.independentCritic) {
      usedConversations.add(checkpoint.judgeConversationId);
      const critic = await review("CRITIC", `넌 독립 코드 검토 담당이야.
사용자 목표:
${objective}

첨부 코드에 근거해 파일별 결함과 확인한 범위를 적어. 다른 검토자 답변 없이 판정하고, 실행하지 않은 검증은 미검증으로 표시해.`);
      return { runId, critic };
    }
    const implementation = `${worker.received}\n\n실제 Git Diff야.\n--- Git Diff 시작 ---\n${worker.diff}--- Git Diff 끝 ---`;
    const critic = await review("CRITIC", `넌 이 작업의 비판 담당이야.\n${objective} 라는 명령을 받았고, 구현부는 이렇게 답했어.\n\n${implementation}\n\n그걸 보고 의견부는 이렇게 답했어.\n\n${checkpoint.judgeAnswer}\n\n둘 다 보고 놓친 점이나 근거가 부족한 부분이 있는지 봐줘. 구현부가 다시 확인하거나 바꿔야 할 게 있으면 이유랑 같이 말해줘.`);
    return { runId, critic };
  }
  if (options.resumeJudge) {
    const checkpoint = options.resumeJudge;
    if (checkpoint.runId !== runId || typeof checkpoint.criticAnswer !== "string" || !checkpoint.criticAnswer.trim()
      || typeof checkpoint.workerAnswer !== "string" || !checkpoint.workerAnswer.trim()
      || !Buffer.isBuffer(checkpoint.diffBytes) || !checkpoint.diffBytes.length
      || createHash("sha256").update(checkpoint.diffBytes).digest("hex") !== checkpoint.diffSha256) {
      throw Object.assign(new Error("The acknowledged Critic checkpoint is invalid."), { code:"PLAIN_CRITIC_CHECKPOINT_INVALID" });
    }
    worker = { received:checkpoint.workerAnswer, diffBytes:Buffer.from(checkpoint.diffBytes),
      diff:checkpoint.diffBytes.toString("utf8"), diffSha256:checkpoint.diffSha256 };
    if (checkpoint.criticBinding) conversations.set("CRITIC", checkpoint.criticBinding);
    const independentOpening = `넌 이 작업의 의견 담당이야.\n${objective}\n\n첨부된 코드만 직접 읽고 독립적으로 검토해. Worker와 다른 검토자의 답변은 검토 근거로 사용하지 마.`;
    const judge = checkpoint.judgeAnswer ?? (checkpoint.judgeSavedResponse
      ? await acknowledgeSavedResponse(checkpoint.judgeSavedResponse) : await review("JUDGE", independentOpening));
    if (options.judgeOnly) return { runId, judge };
    if (checkpoint.crossReviewAnswer) return { runId, judge, critic:checkpoint.crossReviewAnswer };
    if (checkpoint.crossReviewSavedResponse) return { runId, judge, critic:await acknowledgeSavedResponse(checkpoint.crossReviewSavedResponse) };
    const critic = await review("CRITIC", `두 검토자의 독립 판정이 각각 저장되고 확인됐어. 이제 아래 두 의견을 함께 검토해서 반례, 오탐, 누락, 영향 범위를 대조해. 두 독립 판정의 내용을 바꾸지 말고 교차 검토 결과를 별도로 밝혀.\n\nCritic 독립 판정:\n${checkpoint.criticAnswer}\n\nJudge 독립 판정:\n${judge}`);
    return { runId, judge, critic };
  }
  async function callLocalWorker(text, initial) {
    const phase = initial ? "WORKER_INITIAL" : "WORKER_FOLLOWUP";
    const prompt = options.todoExecution ? options.todoExecution.decorate(phase, text) : text;
    if (options.todoExecution) await options.todoExecution.before(phase, prompt);
    if (!initial) outcome?.event("FOLLOW_UP");
    const result = await step(initial ? "Worker구현" : "후속Worker작업", () => workerTurn({runId, text:prompt, initial}));
    if (typeof result.diff === "string") outcome?.event("DIFF", {bytes:Buffer.byteLength(result.diff),diffSha256:result.diffSha256});
    if (options.todoExecution && phase === "WORKER_FOLLOWUP" && !Buffer.isBuffer(result.diffBytes)) {
      await options.todoExecution.terminate("EXECUTION_FAILED");
      return {...result, todoBlocked:true};
    }
    if (options.todoExecution) await options.todoExecution.after(phase, result.turnId, result.received, result.diffBytes);
    if (options.todoExecution && phase === "WORKER_FOLLOWUP" && !result.diffBytes.length) {
      await options.todoExecution.terminate("NO_REWORK_DIFF");
      return {...result, todoBlocked:true};
    }
    return result;
  }
  const opening = options.blindInput
    ? `${objective} 작업 공간의 review.diff만 읽고 결과를 답변으로 반환하라. 파일 변경·외부 탐색·기존 감사 자료 사용은 금지한다.`
    : `넌 이 작업의 구현 담당이야.\n사용자 요구사항 원문:\n${objective}\n\n이 요구사항을 할당된 작업 공간에서 직접 수행해. 실제 변경 결과와 검증 결과를 자연어로 보고하고, 계획이나 방법만 설명하고 멈추지 마. 커밋, 푸시, Apply는 하지 마.`;
  worker = options.savedWorker ?? (workerTurn ? await callLocalWorker(opening, true)
    : { received: await send("WORKER", opening) });
  if (options.reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && !options.blindInput && worker.diffBytes
    && !options.resumePending && !options.savedWorker) rejectContaminatedPatch(worker.diffBytes);
  if (options.blindInput) {
    const {bytes,manifest} = options.blindInput;
    if (!workerTurn || options.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || options.savedWorker
      || options.coverageContract || options.todoExecution || bytes.length !== manifest.utf8Bytes
      || createHash("sha256").update(bytes).digest("hex") !== manifest.sha256) {
      throw Object.assign(new Error("Blind reviewer input changed."),{code:"BLIND_INPUT_MISMATCH"});
    }
    worker = { ...worker, diffBytes:Buffer.from(bytes), diffSha256:manifest.sha256 };
  }
  if (options.expectedDiff && (!Buffer.isBuffer(worker.diffBytes)
    || worker.diffBytes.length !== options.expectedDiff.utf8Bytes
    || createHash("sha256").update(worker.diffBytes).digest("hex") !== options.expectedDiff.sha256)) {
    throw Object.assign(new Error("The Worker Diff did not match its required manifest; no reviewer message was sent."), {
      code:"PLAIN_DIFF_MANIFEST_MISMATCH",
      evidence:{ expectedBytes:options.expectedDiff.utf8Bytes, expectedSha256:options.expectedDiff.sha256,
        actualBytes:Buffer.isBuffer(worker.diffBytes) ? worker.diffBytes.length : null,
        actualSha256:Buffer.isBuffer(worker.diffBytes) ? createHash("sha256").update(worker.diffBytes).digest("hex") : null },
    });
  }
  if (options.todoExecution) {
    while (true) {
      if (!Buffer.isBuffer(worker.diffBytes) || !worker.diffBytes.length
        || createHash("sha256").update(worker.diffBytes).digest("hex") !== worker.diffSha256?.replace(/^sha256:/u, "")) {
        throw Object.assign(new Error("The current TODO round has no verified Worker Diff."), {code:"TODO_DIFF_UNAVAILABLE"});
      }
      const implementation = `${worker.received}\n\n실제 Git Diff야.\n--- Git Diff 시작 ---\n${worker.diffBytes.toString("utf8")}\n--- Git Diff 끝 ---`;
      const explicitTodo = options.todoExecution.snapshot().verdictProtocol === 2;
      const judge = await review("JUDGE", explicitTodo
        ? `넌 이 작업의 의견 담당이야.\n사용자 목표:\n${objective}\n\n현재 라운드의 구현과 Diff를 완료 기준에 대조하고 코드 근거를 설명해.\n\n${implementation}`
        : `넌 이 작업의 의견 담당이야.\n사용자 목표:\n${objective}\n\n현재 라운드의 구현과 Diff가 아래 할당 TODO의 완료 기준을 충족하는지 직접 검토해. 각 항목을 현재 Diff와 대조하고, 확인한 코드 근거를 들어 자연어로 완료 여부를 분명히 말해.\n\n${implementation}`);
      const critic = await review("CRITIC", explicitTodo
        ? `넌 이 작업의 비판 담당이야.\n사용자 목표:\n${objective}\n\n현재 라운드의 구현과 Diff를 독립적으로 비판하고 Judge 의견도 참고해.\n\n${implementation}\n\nJudge 의견 원문:\n${judge}`
        : `넌 이 작업의 비판 담당이야.\n사용자 목표:\n${objective}\n\n현재 라운드의 구현과 Diff가 아래 할당 TODO를 충족하는지 독립적으로 비판해. Judge 의견도 참고하되, 각 항목에 대한 네 판단과 근거를 자연어로 분명히 말해.\n\n${implementation}\n\nJudge 의견 원문:\n${judge}`);
      let state = await options.todoExecution.decideRound(judge, critic,
        data => outcome?.event("TODO_VERDICT_DIAGNOSTIC", data));
      if (state.terminal?.status === "RESOLVED") return {runId, todoStatus:"RESOLVED",
        todoReasonCode:state.terminal.reasonCode, todoRound:state.round, todoLedger:state};
      if (state.round >= state.maxRounds) {
        state = await options.todoExecution.terminate("ROUND_LIMIT_REACHED");
        return {runId, todoStatus:"BLOCKED", todoReasonCode:state.terminal.reasonCode,
          todoRound:state.round, todoLedger:state};
      }
      if (explicitTodo && !liveTodoReworkIds(state).length) {
        state = await options.todoExecution.terminate("REVIEW_EVIDENCE_INSUFFICIENT");
        return {runId, todoStatus:"BLOCKED", todoReasonCode:state.terminal.reasonCode,
          todoRound:state.round, todoLedger:state};
      }
      const previousDiffSha256 = worker.diffSha256;
      const followUp = `같은 Run의 ${state.round}라운드 구현에 대한 Judge와 Critic의 자연어 의견 원문이야. 각 의견의 근거를 실제 작업 공간에서 확인하고, Controller가 아래에 다시 할당한 미해결 TODO만 수행해. 해결된 항목과 다른 파일은 수정하지 마. 변경이 있으면 실제로 적용하고 새 Git Diff를 반환해.${explicitTodo ? " 명시적으로 반려되어 재할당된 항목만 수정하고 다른 미해결 항목은 참고만 해." : ""}\n\n--- Judge 의견 원문 시작 ---\n${judge}\n--- Judge 의견 원문 끝 ---\n\n--- Critic 의견 원문 시작 ---\n${critic}\n--- Critic 의견 원문 끝 ---`;
      worker = await callLocalWorker(followUp, false);
      if (worker.todoBlocked) {
        state = options.todoExecution.snapshot();
        return {runId, todoStatus:"BLOCKED", todoReasonCode:state.terminal?.reasonCode ?? "NO_REWORK_DIFF",
          todoRound:state.round, todoLedger:state};
      }
      if (worker.diffSha256 === previousDiffSha256) {
        state = await options.todoExecution.terminate("NO_DIFF_PROGRESS");
        return {runId, todoStatus:"BLOCKED", todoReasonCode:state.terminal.reasonCode,
          todoRound:state.round, todoLedger:state};
      }
    }
  }
  const implementation = worker.diff === undefined || worker.diffBytes !== undefined ? worker.received
    : `${worker.received}\n\n실제 Git Diff야.\n--- Git Diff 시작 ---\n${worker.diff}--- Git Diff 끝 ---`;
  const judgeOpening = `넌 이 작업의 의견 담당이야.\n${objective} 라는 명령을 받았고, 구현부는 이렇게 답했어.\n\n${implementation}\n\n구현부가 말한 방식으로 해도 괜찮을까? 네 의견이랑 그 이유를 말해줘.`;
  const criticIndependentFirst = options.reviewerOrder === "CRITIC_INDEPENDENT_FIRST";
  if (criticIndependentFirst) {
    const independentOpening = role => `넌 이 작업의 ${role === "CRITIC" ? "비판" : "의견"} 담당이야.\n${objective}\n\n첨부된 코드만 직접 읽고 독립적으로 검토해. Worker와 다른 검토자의 답변은 검토 근거로 사용하지 마.`;
    const criticIndependent = await review("CRITIC", independentOpening("CRITIC"));
    const judgeIndependent = await review("JUDGE", independentOpening("JUDGE"));
    if (options.independentOnly) return runId;
    await review("CRITIC", `두 검토자의 독립 판정이 각각 저장되고 확인됐어. 이제 아래 두 의견을 함께 검토해서 반례, 오탐, 누락, 영향 범위를 대조해. 두 독립 판정의 내용을 바꾸지 말고 교차 검토 결과를 별도로 밝혀.\n\nCritic 독립 판정:\n${criticIndependent}\n\nJudge 독립 판정:\n${judgeIndependent}`);
    return runId;
  }
  if (options.acknowledgedJudge) {
    const checkpoint = options.acknowledgedJudge;
    if (checkpoint.runId !== runId || typeof checkpoint.judgeAnswer !== "string" || !checkpoint.judgeAnswer.trim()
      || typeof checkpoint.workerAnswer !== "string" || !checkpoint.workerAnswer.trim()
      || !Buffer.isBuffer(checkpoint.diffBytes) || !checkpoint.diffBytes.length
      || createHash("sha256").update(checkpoint.diffBytes).digest("hex") !== checkpoint.diffSha256) {
      throw Object.assign(new Error("The acknowledged Judge checkpoint is invalid."), { code:"PLAIN_JUDGE_CHECKPOINT_INVALID" });
    }
    usedConversations.add(checkpoint.judgeConversationId);
  }
  const judge = options.acknowledgedJudge ? options.acknowledgedJudge.judgeAnswer : options.initialJudge
    ? await send("JUDGE", options.initialJudge.sent, worker.diffSha256,
      { ...options.initialJudge.attachment, bytes:worker.diffBytes }, { turnId:options.initialJudge.turnId })
    : await review("JUDGE", judgeOpening);
  const criticOpening = `넌 이 작업의 비판 담당이야.\n${objective} 라는 명령을 받았고, 구현부는 이렇게 답했어.\n\n${implementation}\n\n그걸 보고 의견부는 이렇게 답했어.\n\n${judge}\n\n둘 다 보고 놓친 점이나 근거가 부족한 부분이 있는지 봐줘. 구현부가 다시 확인하거나 바꿔야 할 게 있으면 이유랑 같이 말해줘.`;
  const critic = await review("CRITIC", criticOpening);
  const followUp = `같은 구현 결과에 대한 두 검토자의 의견 원문이야. 각각 따로 읽고 검토해.\n\n--- Judge 의견 시작 ---\n${judge}\n--- Judge 의견 끝 ---\n\n--- Critic 의견 시작 ---\n${critic}\n--- Critic 의견 끝 ---\n\n두 의견의 근거를 할당된 작업 공간에서 직접 확인해. 필요한 수정은 실제로 적용하고, 의견이 충돌하면 근거를 대조해 결정해. 수정이 불필요하면 확인 결과와 이유를 자연어로 보고해.`;
  if (workerTurn) await callLocalWorker(followUp, false);
  else await send("WORKER", followUp);
  if (options.acknowledgedJudge) return { runId, judge, critic };
  return runId;
}
