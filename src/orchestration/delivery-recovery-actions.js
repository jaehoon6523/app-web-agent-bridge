import { createHash } from "node:crypto";
import { isTerminalDiscard, reconcileTerminalDiscard } from "./terminal-delivery-reconciliation.js";
import { inspectDeliveryOwnership } from "./delivery-ownership.js";
import { terminalCodeChangeStages } from "../persistence/code-change-store.js";
import { webBinding } from "./audit-round.js";
import { markWebDeliveryAcknowledged } from "./web-delivery-receipts.js";
import { redactForEvidence } from "../security/redaction.js";

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function exact(owner, expected) {
  return owner?.currentDeliveryId === expected.currentDeliveryId && owner?.sessionId === expected.sessionId
    && owner?.runId === expected.runId && owner?.conversationUrl === expected.conversationUrl;
}
function receiptMatches(observed, name, expected) {
  const receipt = observed[name];
  return observed.currentDeliveryId === null && exact({ ...observed, currentDeliveryId: expected.currentDeliveryId }, expected)
    && exact({ ...receipt, currentDeliveryId: receipt?.deliveryId }, expected);
}
function overlapsDeliveryOwner(slot, target) {
  return slot.deliveryId === target.deliveryId || slot.sessionId === target.sessionId || slot.runId === target.runId
    || !Number.isSafeInteger(target.tabId) || slot.tabId === target.tabId
    || typeof target.documentId !== "string" || slot.documentId === target.documentId
    || typeof target.conversationUrl !== "string" || slot.conversationUrl === target.conversationUrl
    || !slot.deliveryId || !slot.sessionId || !slot.runId || !Number.isSafeInteger(slot.tabId)
    || typeof slot.documentId !== "string" || typeof slot.conversationUrl !== "string";
}
function acknowledgementBlock({ server, extension }) {
  const record = server.records[0];
  if (server.status !== "MATCHED" || !["REVIEW", "PLAIN"].includes(record?.kind) || !record.active
    || record.processingState !== "ACK_PENDING" || !record.responseStored
    || (!extension.exact && !extension.ackConfirmed)) {
    return {code:"DELIVERY_RESPONSE_REQUIRED", message:"Only this durably stored reviewer response can be acknowledged."};
  }
  if (extension.extensionBusy || extension.pageBusy || extension.generating) {
    return {code:"WEB_SESSION_BUSY", message:"A generation is active."};
  }
  if (record.kind === "PLAIN" ? server.otherActive || (!extension.ackConfirmed && extension.overlappingActiveOwner)
    : server.otherActive || extension.otherActive) {
    return {code:"WEB_SESSION_BUSY", message:"Another delivery owns an active session."};
  }
  if (record.kind === "PLAIN") {
    if (record.evidenceVerified !== true) {
      return {code:"DELIVERY_RESPONSE_REQUIRED", message:"The saved response is not backed by verified browser persistence and received Diff evidence."};
    }
    if (record.runStatus === "RUNNING") {
      return {code:"WEB_SESSION_BUSY", message:"The plain Run is still active."};
    }
    const stored = record.responseFingerprint, observed = extension.responseFingerprint;
    if (!stored || extension.conversationId !== record.conversationId
      || (!extension.ackConfirmed && (extension.extensionBusy !== false
        || stored.bytes !== observed?.bytes || stored.sha256 !== observed?.sha256))) {
      return {code:"DELIVERY_RESPONSE_REQUIRED", message:"The exact saved plain response and its receipt must be verified."};
    }
  }
  return null;
}
function reviewerOperationActive(codeChanges, runId) {
  return codeChanges.jobs.has(runId) || codeChanges.workers.has(runId) || codeChanges.reviewerWebBusy();
}

export function assertQueuedPreparationAck({ server, extension }, rawText) {
  const record = server.records[0];
  if (server.status !== "MATCHED" || record?.kind !== "PREPARATION" || !record.active
    || record.processingState !== "ACK_PENDING" || !record.responseStored
    || typeof rawText !== "string" || !rawText.trim()) {
    fail("DELIVERY_RESPONSE_REQUIRED", "The exact preparation response must already be stored.");
  }
  if (server.otherActive || extension.otherActive || extension.extensionBusy !== false
    || extension.pageBusy !== false || extension.generating !== false || extension.activeRequestId) {
    fail("WEB_SESSION_BUSY", "Delivery or browser ownership is unsettled.");
  }
  const hash = createHash("sha256").update(rawText, "utf8").digest("hex");
  if (!extension.ackConfirmed && (!extension.exact || !extension.pageIdentityConfirmed
    || extension.responseFingerprint?.sha256 !== hash)) {
    fail("DELIVERY_RECOVERY_MISMATCH", "The extension must prove this exact delivery and response.");
  }
}

/** @param {{outcome?:any,getSources:any,getServices:any,web:any,recordQueryDiscard?:any,recordPlainDiscard?:any,recordPlainAck?:any,recordPlainEvidence?:any,cleanupRecoveredPlainTab?:any,refreshPlainEvidence?:(record:any)=>Promise<any>,audit?:(event:any)=>any}} options */
export function createDeliveryRecoveryActions({ outcome = undefined, getSources, getServices, web, recordQueryDiscard = undefined, recordPlainDiscard, recordPlainAck, recordPlainEvidence, cleanupRecoveredPlainTab,
  refreshPlainEvidence = () => web.inspectDelivery({ refreshCompleted:true }),
  audit = async event => { void event; } }) {
  let mutation = false;
  async function inspect(expected) {
    let observed;
    try { observed = await web.inspectDelivery(); }
    catch {
      return { server:await inspectDeliveryOwnership(expected, getSources), canAcknowledge:false,
        extension:{ available:false, exact:false, pageReachable:false, pageIdentityConfirmed:false,
          extensionBusy:null, pageBusy:null, generating:null, hasCompletedDelivery:null } };
    }
    const exactOwner = exact(observed, expected);
    const matchingBinding = exact({ ...observed, currentDeliveryId: expected.currentDeliveryId }, expected);
    const server = await inspectDeliveryOwnership(matchingBinding && expected.runId?.startsWith?.("plain_")
      ? { ...expected, tabId: observed.tabId, documentId: observed.documentId, frameId: observed.frameId }
      : expected, getSources);
    // Page identity is still required for ACK and other page-bound actions.
    const pageIdentityConfirmed = observed.pageReachable === true
      && typeof observed.documentId === "string" && observed.observedDocumentId === observed.documentId
      && (observed.observedFrameId === undefined || (Number.isSafeInteger(observed.frameId) && observed.observedFrameId === observed.frameId))
      && typeof expected.conversationUrl === "string" && observed.observedConversationUrl === expected.conversationUrl;
    const activeScopes = (observed.scopedDeliveries ?? []).filter(slot => slot.deliveryId);
    const otherActive = activeScopes.length > 0;
    const { binding, rawText } = observed.completedDelivery ?? {};
    const completed = exactOwner && exact({ ...binding, currentDeliveryId:observed.completedDelivery?.turnId }, expected);
    const record = server.status === "MATCHED" ? server.records[0] : null;
    const rawFingerprint = typeof rawText === "string" && rawText.length > 0
      ? { bytes:Buffer.byteLength(rawText,"utf8"), sha256:createHash("sha256").update(rawText,"utf8").digest("hex") } : null;
    const targetBinding = { deliveryId:observed.completedDelivery?.turnId, sessionId:binding?.sessionId,
      runId:binding?.runId, tabId:binding?.tabId, documentId:binding?.documentId, conversationUrl:binding?.conversationUrl };
    const overlappingActiveOwner = activeScopes.some(slot => overlapsDeliveryOwner(slot, targetBinding));
    const parked = activeScopes.find(slot => exact({ ...slot, currentDeliveryId:slot.deliveryId }, expected));
    const canRestoreParkedResponse = Boolean(record?.kind === "PLAIN" && record.active && record.processingState === "ACK_PENDING"
      && record.runStatus !== "RUNNING" && ((record.evidenceVerified === true && record.responseFingerprint)
        || (record.attachmentExpected === true && record.attachmentVerified === true
          && record.browserReceiptPresent === false && record.storedResponseFingerprint && recordPlainEvidence))
      && record.userMessageId && record.assistantMessageId && recordPlainAck && typeof web.recoverDelivery === "function"
      && !server.otherActive && observed.currentDeliveryId === null && observed.extensionBusy === false
      && observed.parkedResponseRecoveryProtocol === 1 && parked && Number.isSafeInteger(parked.tabId)
      && typeof parked.documentId === "string" && !activeScopes.some(slot => slot !== parked && overlapsDeliveryOwner(slot, parked)));
    const storedPlainFingerprint = record?.storedResponseFingerprint ?? record?.responseFingerprint;
    const plainResponseMatches = record?.kind === "PLAIN" && record.responseStored && completed
      && binding.conversationId === record.conversationId
      && observed.completedDelivery?.evidence?.userMessageId === record.userMessageId
      && observed.completedDelivery?.evidence?.assistantMessageId === record.assistantMessageId
      && rawFingerprint?.bytes === storedPlainFingerprint?.bytes
      && rawFingerprint?.sha256 === storedPlainFingerprint?.sha256;
    const responseFingerprint = plainResponseMatches ? rawFingerprint
      : ["PREPARATION", "REVIEW"].includes(record?.kind) && record.active && record.responseStored
        && !server.otherActive && !otherActive && completed && rawFingerprint ? rawFingerprint : null;
    const durableAck = server.status === "MATCHED" && server.records[0]?.processingState === "ACK_PENDING"
      && server.records[0]?.responseStored === true;
    const settled = record?.active === false;
    const discardConfirmed = receiptMatches(observed, "lastDeliveryDiscard", expected);
    const closed = isTerminalDiscard(record) && record.responseStored === false && discardConfirmed
      && !["ACK_PENDING", "ACKNOWLEDGED"].includes(record.processingState);
    const extension = { currentDeliveryId: observed.currentDeliveryId,
      sessionId: observed.sessionId, runId: observed.runId, conversationUrl: observed.conversationUrl,
      conversationId: observed.conversationId,
      terminalDiscardProtocol: observed.terminalDiscardProtocol,
      tabId: observed.tabId, documentId: observed.documentId, frameId: observed.frameId,
      pageReachable: observed.pageReachable,
      pageIdentityConfirmed, pageBusy: observed.pageBusy, generating: observed.generating,
      activeRequestId: observed.activeRequestId,
      activeRequestMatches: exactOwner && pageIdentityConfirmed && observed.activeRequestId === expected.currentDeliveryId,
      otherActive, otherActiveDeliveries:activeScopes.map(({ sessionId, deliveryId, runId, tabId, documentId, frameId, conversationUrl }) =>
        ({ sessionId, deliveryId, runId, tabId, documentId, frameId, conversationUrl })),
      overlappingActiveOwner,
      responseFingerprint,
      hasCompletedDelivery: observed.hasCompletedDelivery,
      resultStatus: record?.responseStored ? "RESPONSE_STORED" : closed ? "COMPLETION_RESPONSE_UNCONFIRMED" : "UNKNOWN",
      extensionBusy: observed.extensionBusy, exact: exactOwner,
      discardConfirmed,
      ackConfirmed: record?.state !== "NOT_DISPATCHED"
        && receiptMatches(observed, "lastAcknowledgedDelivery", expected),
      recordMissing: observed.currentDeliveryId === null && exact({ ...observed, currentDeliveryId: expected.currentDeliveryId }, expected)
        && !(observed.scopedDeliveries ?? []).some(slot => slot.deliveryId === expected.currentDeliveryId || slot.sessionId === expected.sessionId)
        && !receiptMatches(observed, "lastDeliveryDiscard", expected) && !receiptMatches(observed, "lastAcknowledgedDelivery", expected),
      phase: closed ? "DISCARDED"
        : settled && record.state === "ACKNOWLEDGED" && receiptMatches(observed, "lastAcknowledgedDelivery", expected) ? "ACKNOWLEDGED"
          : durableAck ? "ACK_PENDING" : completed ? "RESPONSE_OBSERVED" : "UNRESOLVED" };
    const canRecoverPlainEvidence = record?.kind === "PLAIN" && server.status === "MATCHED"
      && record.active && record.processingState === "ACK_PENDING" && record.responseStored
      && record.evidenceVerified !== true && record.browserReceiptPresent !== true
      && record.runStatus !== "RUNNING" && Boolean(recordPlainEvidence)
      && (record.attachmentExpected !== true || record.attachmentVerified === true)
      && extension.exact && extension.hasCompletedDelivery === true && extension.extensionBusy === false
      && extension.pageBusy !== true && extension.generating !== true && !server.otherActive
      && !overlappingActiveOwner && plainResponseMatches;
    let canAcknowledge = false;
    if (!mutation && (canRecoverPlainEvidence || canRestoreParkedResponse)) canAcknowledge = true;
    if (!mutation && !acknowledgementBlock({ server, extension })) {
      if (record.kind === "PLAIN") canAcknowledge = Boolean(recordPlainAck);
      else {
        const { codeChanges } = await getServices();
        canAcknowledge = !mutation && Boolean(codeChanges) && !reviewerOperationActive(codeChanges, expected.runId);
      }
    }
    return { server, extension, canAcknowledge, canRecoverPlainEvidence, canRestoreParkedResponse };
  }

  async function confirmDiscard(input) {
    await web.discardDelivery(input);
    if (!receiptMatches(await web.inspectDelivery(), "lastDeliveryDiscard", input)) {
      fail("DISCARD_UNCONFIRMED", "The extension's persisted discard receipt was not confirmed.");
    }
  }

  async function discard(input) {
    if (mutation) fail("WEB_SESSION_BUSY", "Another delivery recovery action is active.");
    if (input.reason == null) input = { ...input, reason:"USER_DISCARDED" };
    if (input.unresolvedResultConfirmed !== true || input.noAutomaticResendConfirmed !== true
      || typeof input.reason !== "string" || input.reason.trim().length < 3) {
      fail("DISCARD_CONFIRMATION_REQUIRED", "Confirm the unresolved result, no automatic resend and a discard reason.");
    }
    mutation = true;
    let auditStarted = false;
    try {
      const inspected = await inspect(input), record = inspected.server.records[0];
      if (inspected.server.status === "MATCHED" && (record?.responseStored === true
        || ["ACK_PENDING", "ACKNOWLEDGED"].includes(record?.processingState)
        || ["ACK_PENDING", "ACKNOWLEDGED"].includes(record?.state))) {
        fail("DELIVERY_RESPONSE_REQUIRED", "A stored response or ACK state requires response review, not delivery discard.");
      }
      if (inspected.extension.phase === "RESPONSE_OBSERVED") {
        fail("DELIVERY_RESPONSE_REQUIRED", "A response remains in the extension. Review it before discarding ownership.");
      }
      if (inspected.extension.hasCompletedDelivery !== false) {
        fail(inspected.extension.hasCompletedDelivery === true ? "DELIVERY_RESPONSE_REQUIRED" : "EXTENSION_UPDATE_REQUIRED",
          "The extension must confirm that no completed response is held before a discard intent is recorded.");
      }
      if (inspected.server.otherActive === true || inspected.extension.otherActive === true) {
        fail("WEB_SESSION_BUSY", "Another delivery owns an active server or extension session.");
      }
      if ((record?.kind === "QUERY" || input.terminalDiscardConfirmed !== true) && inspected.server.status === "MATCHED"
        && isTerminalDiscard(record) && inspected.extension.discardConfirmed) {
        return { discarded:true, deliveryId:input.currentDeliveryId,
          resultStatus:"COMPLETION_RESPONSE_UNCONFIRMED", disposalStatus:"BOTH_DISCARDED" };
      }
      if (inspected.server.status === "MATCHED" && isTerminalDiscard(record) && record.kind !== "QUERY") {
        return await reconcileTerminalDiscard({ input, inspect, getServices, web, audit });
      }
      const query = record?.kind === "QUERY";
      if (query && (inspected.extension.ackConfirmed || (!inspected.extension.exact && !inspected.extension.discardConfirmed))) {
        fail("DELIVERY_RECOVERY_MISMATCH", "Query requires exact ownership or a discard receipt.");
      }
      if (inspected.server.status !== "MATCHED" || (!record?.active && !(query && isTerminalDiscard(record)))
        || (!inspected.extension.exact && !inspected.extension.discardConfirmed
          && !(inspected.extension.recordMissing && input.extensionRecordMissingConfirmed === true))) {
        fail("DELIVERY_RECOVERY_MISMATCH", "Server and extension do not own this exact pending delivery.");
      }
      if (inspected.extension.extensionBusy || inspected.extension.pageBusy || inspected.extension.generating) {
        fail("WEB_SESSION_BUSY", "Stop the active generation and inspect it before discarding.");
      }
      if (!(query && inspected.extension.discardConfirmed)
        && (!inspected.extension.pageReachable || inspected.extension.pageBusy !== false || inspected.extension.generating !== false)
        && input.pageStateUnconfirmedConfirmed !== true) fail("PAGE_STATE_CONFIRMATION_REQUIRED", "Confirm the unobserved page state.");
      const { preparationService, codeChanges } = await getServices();
      const at = new Date().toISOString(), reason = input.reason.trim();
      const { tabId, documentId, frameId } = inspected.extension;
      const ownerSnapshot = Number.isSafeInteger(tabId) && typeof documentId === "string" && frameId === 0
        ? { tabId, documentId, frameId } : undefined;
      if (record.kind === "QUERY" && recordQueryDiscard) {
        if (!ownerSnapshot || ["tabId", "documentId", "frameId"].some(key => ownerSnapshot[key] !== record[key])) {
          fail("DELIVERY_RECOVERY_MISMATCH", "Query delivery document does not match the saved owner.");
        }
        await audit({ phase:"STARTED", input }); auditStarted = true;
        await recordQueryDiscard({ ...input, reason, ownerSnapshot }, false);
        if (!inspected.extension.discardConfirmed) await confirmDiscard({ ...input, reason,
          terminalDiscardConfirmed:true, ownerSnapshot });
        await recordQueryDiscard({ ...input, reason, ownerSnapshot }, true);
      } else if (record.kind === "PLAIN" && recordPlainDiscard) {
        if (record.runStatus === "RUNNING" || (!inspected.extension.exact && !inspected.extension.discardConfirmed)) {
          fail("DELIVERY_RECOVERY_MISMATCH", "The plain Run must be stopped and the exact extension ownership must be confirmed.");
        }
        await audit({ phase:"STARTED", input }); auditStarted = true;
        if (!inspected.extension.discardConfirmed) await confirmDiscard({ ...input, reason,
          terminalDiscardConfirmed: true, ownerSnapshot: { tabId: inspected.extension.tabId,
            documentId: inspected.extension.documentId, frameId: inspected.extension.frameId } });
        await recordPlainDiscard(input, record.role);
      } else if (record.kind === "PREPARATION") {
        if (preparationService.jobs.size) fail("WEB_SESSION_BUSY", "A preparation operation is active.");
        const context = preparationService.data.contexts[input.runId];
        const delivery = context?.deliveries.find(item => item.deliveryId === input.currentDeliveryId);
        const ownsPreparation = () => preparationService.data.contexts[input.runId] === context
          && exact({ ...context?.webSession, currentDeliveryId:context?.webSession.activeDeliveryId,
            runId:context?.preparationId }, input);
        if (!delivery || !ownsPreparation()) fail("DELIVERY_RECOVERY_MISMATCH", "Preparation owner changed.");
        await audit({ phase:"STARTED", input }); auditStarted = true;
        if (preparationService.jobs.size) fail("WEB_SESSION_BUSY", "A preparation operation is active.");
        if (!ownsPreparation()) {
          fail("DELIVERY_RECOVERY_MISMATCH", "Preparation owner changed during audit recording.");
        }
        delivery.discardIntent = { at, reason, status: "PENDING_VERIFICATION" };
        await preparationService.touch(context);
        try { await confirmDiscard({ ...input, reason, ownerSnapshot }); }
        catch (error) {
          // The extension may have persisted the receipt despite a lost reply.
          delivery.discardIntent = { ...delivery.discardIntent, status: "VERIFY_REQUIRED", lastErrorCode: error.code ?? "DISCARD_UNCONFIRMED" };
          try { await preparationService.touch(context); } catch { /* Keep the durable pending intent and original failure. */ }
          throw error;
        }
        if (!ownsPreparation()) fail("DELIVERY_RECOVERY_MISMATCH", "Preparation owner changed during discard.");
        delivery.state = "RECOVERY_DISCARDED"; delivery.discardedAt = at; delivery.discardReason = reason;
        delivery.discardIntent = { ...delivery.discardIntent, status: "CONFIRMED" };
        context.webSession.activeDeliveryId = null; context.lifecycle = "ABANDONED";
        context.state = "RECOVERY_REQUIRED"; context.error = { code: "RECOVERY_DISCARDED", message: "The operator discarded this exact delivery." };
        await preparationService.touch(context);
      } else if (record.kind === "REVIEW") {
        if (codeChanges.jobs.has(input.runId) || codeChanges.workers.has(input.runId) || codeChanges.reviewerWebBusy()) {
          fail("WEB_SESSION_BUSY", "A reviewer or worker operation is active.");
        }
        const run = codeChanges.get(input.runId);
        const ownsReview = current => current?.conversationBindings.some(item =>
          exact({ ...item, runId:current.runId, currentDeliveryId:item.activeDeliveryId }, input));
        if (!ownsReview(run)) fail("DELIVERY_RECOVERY_MISMATCH", "Reviewer owner changed.");
        await audit({ phase:"STARTED", input }); auditStarted = true;
        if (reviewerOperationActive(codeChanges, input.runId)) fail("WEB_SESSION_BUSY", "A reviewer or worker operation is active.");
        if (!ownsReview(codeChanges.get(input.runId))) {
          fail("DELIVERY_RECOVERY_MISMATCH", "Reviewer owner changed during audit recording.");
        }
        codeChanges.update(input.runId, { webDeliveryDiscardIntent: { ...input, reason, at, status: "PENDING_VERIFICATION" } });
        try { await confirmDiscard({ ...input, reason, ownerSnapshot }); }
        catch (error) {
          // Preserve uncertainty: an extension write may have succeeded before the reply failed.
          try { codeChanges.update(input.runId, { webDeliveryDiscardIntent: {
            ...input, reason, at, status: "VERIFY_REQUIRED", lastErrorCode: error.code ?? "DISCARD_UNCONFIRMED" } }); }
          catch { /* Keep the durable pending intent and original failure. */ }
          throw error;
        }
        const latest = codeChanges.get(input.runId);
        if (!ownsReview(latest)) {
          fail("DELIVERY_RECOVERY_MISMATCH", "Reviewer owner changed during discard.");
        }
        const nextStage = terminalCodeChangeStages.has(latest.stage) ? {} : {
          stage: "HOLD", terminationReason: "WEB_DELIVERY_DISCARDED",
          error: "The operator discarded an unresolved reviewer delivery. Inspect the run before continuing.",
        };
        codeChanges.update(input.runId, { ...nextStage,
          conversationBindings: latest.conversationBindings.map(item => item.sessionId === input.sessionId
            ? { ...item, activeDeliveryId: null, bindingStatus: "NEEDS_REBIND" } : item),
          webDeliveryDiscardIntent: { ...input, reason, at, status: "CONFIRMED", confirmed: true,
            resultStatus:"COMPLETION_RESPONSE_UNCONFIRMED" },
          webDeliveryReceipts: (latest.webDeliveryReceipts ?? []).map(item => item.deliveryId === input.currentDeliveryId
            ? { ...item, state: "DISCARDED" } : item) });
      } else fail("DELIVERY_RECOVERY_UNAVAILABLE", "Use the existing discussion recovery controls for this delivery.");
      await audit({ phase:"COMPLETED", input });
      return { discarded:true, deliveryId:input.currentDeliveryId,
        resultStatus:"COMPLETION_RESPONSE_UNCONFIRMED", disposalStatus:"BOTH_DISCARDED" };
    } catch (error) {
      if (auditStarted) {
        try { await audit({ phase:"FAILED", input, code:error.code ?? "DISCARD_UNCONFIRMED" }); }
        catch { /* Preserve the original recovery error. */ }
      }
      throw error;
    } finally { mutation = false; }
  }
  async function acknowledge(input, { automatic = false } = {}) {
    if (mutation) fail("WEB_SESSION_BUSY", "Another delivery recovery action is active.");
    mutation = true;
    try {
      let inspected = await inspect(input), record = inspected.server.records[0];
      if (inspected.server.status === "MATCHED" && !record?.active && record?.state === "ACKNOWLEDGED"
        && inspected.extension.ackConfirmed) return { acknowledged: true, deliveryId: input.currentDeliveryId };
      if (!automatic && inspected.canRestoreParkedResponse) {
        const { conversationId, userMessageId, assistantMessageId } = record;
        const fingerprint = record.responseFingerprint ?? record.storedResponseFingerprint;
        await web.recoverDelivery({ ...input, savedResponse:{ conversationId, userMessageId, assistantMessageId, fingerprint } });
        inspected = await inspect(input);
        record = inspected.server.records[0];
      }
      if (record?.kind === "PLAIN" && record.responseStored && !record.evidenceVerified) {
        if (!recordPlainEvidence) fail("DELIVERY_RECOVERY_UNAVAILABLE", "Plain evidence recovery is unavailable.");
        if (!inspected.canRecoverPlainEvidence) {
          fail("DELIVERY_RESPONSE_REQUIRED", "The exact saved Plain response and its independent owner scope must be verified before evidence recovery.");
        }
        const retained = await web.inspectDelivery();
        const retainedReceipt = retained.completedDelivery?.decisionEvidence
          ?? retained.completedDelivery?.evidence?.decisionEvidence;
        if (retainedReceipt?.status !== "PERSISTED" && !automatic && !inspected.extension.pageReachable
          && typeof web.focusDelivery === "function") {
          await web.focusDelivery(input);
        }
        const refreshed = retainedReceipt?.status === "PERSISTED"
          ? retained : await refreshPlainEvidence(record);
        const completed = refreshed.completedDelivery;
        const receipt = completed?.decisionEvidence ?? completed?.evidence?.decisionEvidence;
        const responseHash = typeof completed?.rawText === "string"
          ? createHash("sha256").update(completed.rawText,"utf8").digest("hex") : null;
        if (refreshed.currentDeliveryId !== record.deliveryId || refreshed.runId !== record.runId
          || refreshed.sessionId !== record.sessionId || refreshed.conversationUrl !== record.conversationUrl
          || refreshed.conversationId !== record.conversationId || completed?.turnId !== record.deliveryId
          || completed?.binding?.runId !== record.runId || completed?.binding?.sessionId !== record.sessionId
          || completed?.binding?.conversationId !== record.conversationId
          || completed?.evidence?.userMessageId !== record.userMessageId
          || completed?.evidence?.assistantMessageId !== record.assistantMessageId
          || receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== record.deliveryId
          || receipt.response?.utf8Bytes !== Buffer.byteLength(completed?.rawText ?? "")
          || receipt.response?.sha256 !== responseHash) {
          fail("DELIVERY_RESPONSE_REQUIRED", "The exact saved Plain response has no verified browser receipt.");
        }
        await recordPlainEvidence({...input,conversationId:record.conversationId},record.role,{...receipt,userMessageId:completed.evidence.userMessageId,
          assistantMessageId:completed.evidence.assistantMessageId});
        inspected = await inspect(input);
        record = inspected.server.records[0];
      }
      const blocker = acknowledgementBlock(inspected);
      if (blocker) fail(blocker.code, blocker.message);
      if (record.kind === "PLAIN") {
        if (!recordPlainAck) fail("DELIVERY_RECOVERY_UNAVAILABLE", "Plain ACK recovery is unavailable.");
        const turnId = input.currentDeliveryId, { sessionId, runId, conversationUrl, conversationId } = record;
        if (!inspected.extension.ackConfirmed) {
          await web.acknowledgeDelivery({ turnId, expected: { sessionId, runId, conversationUrl, conversationId } });
        }
        const latest = await inspect(input);
        const confirmed = latest.server.records[0];
        if (acknowledgementBlock(latest) || !latest.extension.ackConfirmed
          || confirmed.responseFingerprint?.sha256 !== record.responseFingerprint.sha256) {
          fail("ACK_UNCONFIRMED", "The exact stored plain response and extension ACK were not confirmed.");
        }
        await web.confirmDeliveryAcknowledgement({ turnId, sessionId, runId, conversationUrl });
        await recordPlainAck(input, record.role, conversationId);
        if (record.runStatus !== "RUNNING") {
          try { await cleanupRecoveredPlainTab?.(record); }
          catch { /* The verified ACK is already durable. */ }
        }
        return { acknowledged: true, deliveryId: turnId };
      }
      const { codeChanges } = await getServices(), run = codeChanges.get(input.runId);
      const receipt = run.webDeliveryReceipts.find(item => item.deliveryId === input.currentDeliveryId);
      if (reviewerOperationActive(codeChanges, input.runId)) fail("WEB_SESSION_BUSY", "A reviewer operation is active.");
      if (!receipt || !codeChanges.artifactStore.verify(receipt.responseRef.sha256)
        || !codeChanges.artifactStore.verify(receipt.packetRef.sha256)) fail("DELIVERY_RESPONSE_REQUIRED", "Durable response evidence is unavailable.");
      const owner = run.conversationBindings.find(item => item.sessionId === input.sessionId);
      if (!owner || owner.activeDeliveryId !== input.currentDeliveryId || owner.conversationUrl !== input.conversationUrl) fail("DELIVERY_RECOVERY_MISMATCH", "The reviewer owner changed before ACK.");
      const discussion = run.reviewDiscussions?.find(item => item.discussionId === input.currentDeliveryId);
      let advisoryText = discussion?.response;
      if (automatic || (discussion && advisoryText == null)) {
        const raw = codeChanges.artifactStore.readPrivateResponse(receipt.privateResponseRef);
        if (!discussion || raw.version !== 1 || raw.runId !== input.runId || raw.deliveryId !== input.currentDeliveryId
          || raw.sessionId !== input.sessionId || raw.role !== owner.role || raw.packet?.type !== "REVIEW_DISCUSSION_TEXT"
          || typeof raw.rawText !== "string" || !raw.rawText.trim()) fail("DELIVERY_RESPONSE_REQUIRED", "The stored advisory response identity is unverified.");
        if (automatic && !inspected.extension.ackConfirmed) {
          const live = inspected.extension;
          const hash = createHash("sha256").update(raw.rawText, "utf8").digest("hex");
          if (!live.exact || !live.pageIdentityConfirmed || live.extensionBusy !== false || live.pageBusy !== false
            || live.generating !== false || live.activeRequestId || live.responseFingerprint?.sha256 !== hash) {
            fail("DELIVERY_RECOVERY_MISMATCH", "The extension's completed response does not match the stored advisory response.");
          }
        }
        advisoryText = redactForEvidence(raw.rawText.trim());
      }
      const reviewer = codeChanges.reviewerWeb?.(record.role, owner.provider ?? null) ?? web;
      let binding = (await reviewer.inspect()).binding;
      // Process restart loses the adapter binding, not the durable delivery.
      if (binding === null) {
        await reviewer.resume({ binding: webBinding(owner) });
        binding = (await reviewer.inspect()).binding;
        const restored = await inspect(input);
        if (restored.server.otherActive || restored.extension.otherActive) fail("WEB_SESSION_BUSY", "Another delivery owns an active session.");
      }
      if (!exact({ ...binding, currentDeliveryId: input.currentDeliveryId }, input)) fail("DELIVERY_RECOVERY_MISMATCH", "The adapter binding differs from this receipt.");
      if (!codeChanges.get(input.runId).conversationBindings.some(item => item.sessionId === input.sessionId
        && item.activeDeliveryId === input.currentDeliveryId)) fail("DELIVERY_RECOVERY_MISMATCH", "The reviewer owner changed while restoring ACK.");
      const settle = outcome?.pendingAck(input,owner,receipt);
      const ack = await reviewer.acknowledgeDelivery({ turnId: input.currentDeliveryId });
      if (ack.currentDeliveryId !== null || !exact({ ...ack, currentDeliveryId: input.currentDeliveryId }, input)) fail("ACK_UNCONFIRMED", "The exact acknowledgement was not confirmed.");
      await reviewer.confirmDeliveryAcknowledgement?.({ turnId: input.currentDeliveryId,
        sessionId: input.sessionId, runId: input.runId, conversationUrl: input.conversationUrl });
      const latest = codeChanges.get(input.runId);
      if (!latest.conversationBindings.some(item => item.sessionId === input.sessionId && item.activeDeliveryId === input.currentDeliveryId)) fail("DELIVERY_RECOVERY_MISMATCH", "The reviewer owner changed during ACK.");
      const saved = codeChanges.update(input.runId, {
        ...(discussion ? {
          reviewDiscussions:latest.reviewDiscussions.map(item => item.discussionId === input.currentDeliveryId
            ? { ...item, status:"DELIVERED", error:null, updatedAt:new Date().toISOString(),
                response:advisoryText }
            : item),
        } : { stage:"HOLD", terminationReason:"WEB_DELIVERY_ACK_RECOVERED",
          error:"The stored response was acknowledged. Inspect its review evidence before continuing the run." }),
        conversationBindings: latest.conversationBindings.map(item => item.sessionId === input.sessionId ? { ...item, activeDeliveryId: null } : item),
        ...markWebDeliveryAcknowledged(codeChanges, input.runId, input.currentDeliveryId, ack) });
      settle?.(saved);
      return { acknowledged: true, deliveryId: input.currentDeliveryId };
    } finally { mutation = false; }
  }
  if (!outcome) return { inspect, discard, acknowledge };
  const observed = (fn,name) => (input,...args) => {
    const work=()=>outcome.step(name,async()=>{
      const value=await fn(input,...args);
      outcome.event(name,input);
      return value;
    });
    return name==="DELIVERY_ACK" ? outcome.recoverAck(input,work)
      : outcome.observe(input?.runId ?? input?.currentDeliveryId,work);
  };
  return { inspect, discard:observed(discard,"DISCARDED"), acknowledge:observed(acknowledge,"DELIVERY_ACK") };
}
