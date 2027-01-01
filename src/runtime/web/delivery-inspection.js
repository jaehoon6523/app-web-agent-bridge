import { matchesQueryRecovery } from "../../domain/query-recovery-proof.js";
import { WebProtocolError } from "./protocol.js";
import { createWebSessionBinding } from "./binding.js";

export function markReconcileDiagnostic(diagnostic, failureBoundary, responseType = null, errorCode = null) {
  if (!diagnostic) return;
  diagnostic.failureBoundary = failureBoundary;
  if (responseType) diagnostic.responseType = responseType;
  if (typeof errorCode === "string" && /^[A-Z][A-Z0-9_]{1,79}$/u.test(errorCode)) diagnostic.extensionErrorCode = errorCode;
}

// Only use the saved owner for this inspection. The returned receipt must still
// pass the normal recovery checks before the shared transport acquires a binding.
function restartOwner(query, owner) {
  const saved = owner?.binding, live = owner?.inspected;
  const witness = owner?.witness;
  const cached = live?.completedDelivery;
  const recapture = Boolean(witness && cached && live.hasCompletedDelivery===true
    && cached.turnId===query.turnId && cached.binding?.runId===query.runId
    && cached.binding.sessionId===query.sessionId && cached.binding.documentId===query.priorDocumentId
    && cached.evidence?.decisionEvidence?.status==="FAILED"
    && cached.evidence.decisionEvidence.captureId===witness.captureId
    && witness.identity.id===query.userMessageId && witness.assistantId===cached.evidence.assistantMessageId
    && witness.wire.sha256===query.expectedUserBodySha256 && witness.wire.utf8Bytes===query.expectedUserBodyUtf8Bytes
    && query.recoveryTarget && query.conversationUrl===cached.binding.conversationUrl
    && query.conversationId===cached.binding.conversationId && cached.binding.bindingStatus==="BOUND"
    && ["BOUND","AMBIGUOUS"].includes(live.bindingStatus));
  const heldInspection = query.inspectPromptOnly === true && !query.verifyApproval && query.heldPrompt?.captureId
    && live?.hasCompletedDelivery === true && cached?.turnId === query.turnId
    && cached.binding?.runId === query.runId && cached.binding.sessionId === query.sessionId
    && cached.binding.documentId === query.priorDocumentId && cached.binding.conversationUrl === query.conversationUrl
    && cached.evidence?.decisionEvidence?.status === "PERSISTED"
    && cached.evidence.decisionEvidence.captureId === query.heldPrompt.captureId
    && cached.evidence.userMessageId === query.userMessageId && cached.evidence.assistantMessageId === query.heldPrompt.assistantId
    && cached.evidence.pendingPrompt?.source === "USER_MESSAGE_TEXT";
  const detached = query.recoveryTarget?.detachedRoot === true && query.userMessageIdentity?.kind==="PROVIDER_STABLE"
    && query.userMessageIdentity.provider==="CHATGPT_WEB" && saved?.bindingStatus==="ROOT_READY"
    && live?.bindingStatus==="NEEDS_REBIND" && live.tabId===null && live.documentId===null && live.frameId===null;
  if (!saved || !live || saved.runId !== query.runId || saved.sessionId !== query.sessionId
    || saved.tabId !== query.priorTabId || saved.documentId !== query.priorDocumentId || saved.frameId !== 0
    || !saved.conversationUrl || !["ROOT_READY","BOUND"].includes(saved.bindingStatus)
    || live.currentDeliveryId !== query.turnId || (!heldInspection && !recapture && live.completedDelivery !== null)
    || live.lastAcknowledgedDelivery?.deliveryId === query.turnId || live.lastDeliveryDiscard?.deliveryId === query.turnId
    || live.acknowledgedDeliveries?.some(item => item.deliveryId === query.turnId)
    || live.extensionBusy !== false || (!heldInspection && !recapture && live.hasCompletedDelivery !== false)
    || live.scopedDeliveriesTruncated !== false || !Array.isArray(live.scopedDeliveries) || live.scopedDeliveries.some(slot =>
      slot.deliveryId === query.turnId || slot.sessionId === saved.sessionId || slot.tabId === saved.tabId)
    || (!detached && !["tabId","documentId","frameId"].every(key=>live[key]===saved[key]))
    || !["runId","sessionId"].every(key => live[key] === saved[key])
    || !["conversationUrl","conversationId"].every(key => live[key] === (recapture || heldInspection ? query : saved)[key])) return null;
  return saved;
}

export async function inspectDeliveryRequest(state, { queryOwner = null, refreshCompleted = false, adoptManualFollowup = false, recoverSubmitted = null, recoverQuery = null } = {},
  diagnosticRequestId = null) {
  const requestType = recoverSubmitted?.documentId ? "web.delivery.inspect-pinned-root" : "web.delivery.inspect";
  const diagnostic = diagnosticRequestId ? { httpRequestId:diagnosticRequestId, extensionRequestId:null,
    extensionRequestType:requestType, sendOutcome:"NOT_ATTEMPTED", failureBoundary:"UNKNOWN",
    responseType:null, extensionErrorCode:null } : null;
  if (diagnostic) {
    const request = state.request, messageError = state.messageError;
    state = { ...state,
      request:(message, types, timeoutMs, explicitRequestId = null) => request(message, types, timeoutMs, explicitRequestId, diagnostic)
        .then(response => { diagnostic.responseType = response.type; return response; }),
      messageError:message => {
        markReconcileDiagnostic(diagnostic, "EXTENSION_ERROR_RESPONSE", message.type, message.payload?.code);
        return messageError(message);
      },
    };
  }
  try {
  if (recoverSubmitted && state.binding && (state.binding.sessionId !== recoverSubmitted.sessionId
    || state.binding.runId !== recoverSubmitted.runId
    || (state.binding.tabId !== recoverSubmitted.tabId && recoverSubmitted.allowTabRelocation !== true))) {
    throw new WebProtocolError("Recovery belongs to a different session", "DELIVERY_RECOVERY_MISMATCH");
  }
  if (recoverSubmitted && (state.activeTurnId !== null || state.sessionOperation !== null || state.pendingCount > 0
    || (state.ambiguousTurnId !== null && state.ambiguousTurnId !== recoverSubmitted.currentDeliveryId))) {
    throw new WebProtocolError("Another Web operation owns the session", "WEB_SESSION_BUSY");
  }
  if (recoverQuery) {
    const identity = recoverQuery.userMessageIdentity;
    const validMessageIdentity = identity && identity.id === recoverQuery.userMessageId
      && identity.provider === state.runtimeIdentity?.provider
      && identity.contentScriptInstanceId === recoverQuery.priorDocumentId
      && ["PROVIDER_STABLE", "DOCUMENT_LOCAL"].includes(identity.kind)
      && (identity.kind !== "DOCUMENT_LOCAL" || identity.matchPolicy === "EXACT_PROMPT_UNIQUE_PAIR")
      && /^[a-f0-9]{64}$/u.test(recoverQuery.expectedUserBodySha256 ?? "")
      && Number.isSafeInteger(recoverQuery.expectedUserBodyUtf8Bytes) && recoverQuery.expectedUserBodyUtf8Bytes > 0;
    const binding = state.binding === null && !recoverSubmitted && (state.ambiguousTurnId == null || state.ambiguousTurnId===recoverQuery.turnId)
      ? restartOwner(recoverQuery,queryOwner) : state.binding;
    const preflightChecks = {
      noActiveTurn:state.activeTurnId === null,
      noSessionOperation:state.sessionOperation === null,
      noPendingRequests:state.pendingCount === 0,
      validRunId:/^query_[a-f0-9-]{36}$/u.test(recoverQuery.runId ?? ""),
      validTurnId:/^plain_turn_[a-f0-9-]{36}$/u.test(recoverQuery.turnId ?? ""),
      validUserMessageIdentity:Boolean(validMessageIdentity),
      validPriorTabId:Number.isSafeInteger(recoverQuery.priorTabId),
      validPriorDocumentId:/^[a-f0-9-]{36}$/u.test(recoverQuery.priorDocumentId ?? ""),
      bindingPresent:Boolean(binding),
      bindingRunId:binding?.runId === recoverQuery.runId,
      bindingSessionId:binding?.sessionId === recoverQuery.sessionId,
      detachedOwner:!recoverQuery.recoveryTarget?.detachedRoot || Boolean(restartOwner(recoverQuery,queryOwner)),
    };
    const failedChecks = Object.keys(preflightChecks).filter(key => !preflightChecks[key]);
    if (failedChecks.length) {
      if (diagnostic) Object.assign(diagnostic, { failureBoundary:"INSPECTION_PRE_DISPATCH", failedChecks });
      throw new WebProtocolError("Query response recovery identity is invalid", "DELIVERY_RECOVERY_MISMATCH");
    }
  }
  const payload = recoverSubmitted ? { recoverSubmitted } : recoverQuery ? { recoverQuery } : refreshCompleted
    ? { refreshCompleted:true, ...(adoptManualFollowup ? { adoptManualFollowup:true } : {}) }
    : null;
  const message = await state.request({ type:requestType, ...(payload ? { payload } : {}) },
    new Set(["web.delivery.inspected", "web.session.error"]), refreshCompleted || recoverSubmitted || recoverQuery ? 30_000 : 10_000);
  if (message.type === "web.session.error") throw state.messageError(message);
  if (recoverQuery) {
    if (recoverQuery.inspectPromptOnly === true) {
      if (recoverQuery.verifyApproval) return {verifiedReview:message.payload?.verifiedReview};
      if (!message.payload?.queryCopy) throw new WebProtocolError("No copy returned","QUERY_PROMPT_COPY_UNCONFIRMED");
      return {queryCopy:message.payload.queryCopy};
    }
    if (recoverQuery.reviewMismatch && message.payload?.queryCopy) {
      const error = new WebProtocolError("Query prompt requires review","QUERY_PROMPT_REVIEW_REQUIRED");
      Object.assign(error,{queryCopy:message.payload.queryCopy});
      throw error;
    }
    const response = message.payload?.completedDelivery, next = response?.binding;
    const checks = {
      turnId:response?.turnId === recoverQuery.turnId,
      sessionId:next?.sessionId === recoverQuery.sessionId,
      runId:next?.runId === recoverQuery.runId,
      conversationUrl:next?.conversationUrl === recoverQuery.conversationUrl,
      conversationId:next?.conversationId === recoverQuery.conversationId,
      bindingStatus:next?.bindingStatus === "BOUND",
      selectedDocument:!recoverQuery.recoveryTarget || ["tabId","windowId","documentId","frameId"]
        .every(key=>next?.[key]===recoverQuery.recoveryTarget[key]),
      tabId:Number.isSafeInteger(next?.tabId), documentId:typeof next?.documentId === "string" && !!next.documentId,
      rawText:typeof response?.rawText === "string" && !!response.rawText.trim(),
      responseAssociation:response?.evidence?.responseAssociation === "DIRECT_DOM_ORDER",
      exactUser:matchesQueryRecovery(response, recoverQuery.userMessageIdentity,
        recoverQuery.expectedUserBodySha256, recoverQuery.expectedUserBodyUtf8Bytes, recoverQuery.promptApprovals),
      assistant:typeof response?.evidence?.assistantMessageId === "string",
      receipt:response?.evidence?.decisionEvidence?.status === "PERSISTED"
        && response.evidence.decisionEvidence.phase === "COMPLETED"
        && response.evidence.decisionEvidence.deliveryId === recoverQuery.turnId,
    };
    const failedChecks = Object.keys(checks).filter(key => !checks[key]);
    if (failedChecks.length) {
      if (diagnostic) Object.assign(diagnostic, { failedChecks });
      throw new WebProtocolError("Recovered query response identity or receipt mismatch", "DELIVERY_RECOVERY_MISMATCH");
    }
    state.acceptReturnedBinding(next, { expectedBinding:createWebSessionBinding({ ...next,
      tabId:null, windowId:null, documentId:null, frameId:null, bindingStatus:"NEEDS_REBIND" }), allowTabRelocation:true });
    state.setAmbiguousTurnId(recoverQuery.turnId);
    state.setReady(true);
  }
  if (recoverSubmitted) {
    const response = message.payload?.completedDelivery, next = response?.binding;
    const destination = recoverSubmitted.replacement ?? recoverSubmitted;
    const checks = {
      turnId: response?.turnId === recoverSubmitted.currentDeliveryId,
      sessionId: next?.sessionId === recoverSubmitted.sessionId,
      runId: next?.runId === recoverSubmitted.runId,
      tabIdRelocation: next?.tabId === recoverSubmitted.tabId || recoverSubmitted.allowTabRelocation === true,
      conversationUrl: next?.conversationUrl === recoverSubmitted.conversationUrl,
      conversationId: next?.conversationId === recoverSubmitted.conversationId,
      payloadCurrentDeliveryId: message.payload.currentDeliveryId === response?.turnId,
      confidence: response?.confidence === "CONFIRMED_BY_UI_STATE",
      payloadSessionId: message.payload.sessionId === next?.sessionId,
      payloadRunId: message.payload.runId === next?.runId,
      payloadTabId: message.payload.tabId === next?.tabId,
      payloadDocumentId: message.payload.documentId === next?.documentId,
      payloadObservedDocumentId: message.payload.observedDocumentId === next?.documentId,
      payloadFrameId: message.payload.frameId === next?.frameId,
      payloadObservedConversationUrl: message.payload.observedConversationUrl === next?.conversationUrl,
      payloadConversationId: message.payload.conversationId === next?.conversationId,
      payloadPageReachable: message.payload.pageReachable === true,
      payloadGenerating: message.payload.generating === false,
      payloadPageBusy: message.payload.pageBusy === false,
      payloadExtensionBusy: message.payload.extensionBusy === false,
      rawTextString: typeof response?.rawText === "string",
      rawTextNonEmpty: typeof response?.rawText === "string" && response.rawText.trim().length > 0,
      evidenceUserMessageId: !!response?.evidence?.userMessageId,
      evidenceAssistantMessageId: !!response?.evidence?.assistantMessageId,
      evidenceConversationUrl: response?.evidence?.conversationUrl === next?.conversationUrl,
      evidenceConversationId: response?.evidence?.conversationId === next?.conversationId,
      evidenceDocumentId: response?.evidence?.documentId === next?.documentId,
      evidenceFrameId: response?.evidence?.frameId === next?.frameId,
      evidenceResponseAssociation: response?.evidence?.responseAssociation === "DIRECT_DOM_ORDER",
      bindingPresent:Boolean(next),
      pinnedIdentity: !recoverSubmitted.documentId || (next?.tabId === destination.tabId
        && next?.documentId === destination.documentId && next?.windowId === destination.windowId && next?.frameId === destination.frameId
        && response?.evidence?.userMessageId === recoverSubmitted.userMessageId
        && response?.evidence?.assistantMessageId === recoverSubmitted.assistantMessageId),
    };
    const failedChecks = Object.keys(checks).filter(key => !checks[key]);
    if (failedChecks.length) {
      markReconcileDiagnostic(diagnostic, "INSPECTION_VALIDATION", message.type, "DELIVERY_RECOVERY_MISMATCH");
      if (diagnostic) Object.assign(diagnostic, { failedChecks });
      throw new WebProtocolError("Recovered response identity mismatch", "DELIVERY_RECOVERY_MISMATCH");
    }
    state.acceptReturnedBinding(next, { expectedBinding:createWebSessionBinding({ ...next,
      conversationUrl:null, conversationId:null, bindingStatus:"NEEDS_REBIND" }),
      allowConversationBootstrap:true, allowTabRelocation:recoverSubmitted.allowTabRelocation === true });
    state.setAmbiguousTurnId(response.turnId);
    state.setReady(true);
  }
  return message.payload;
  } catch (error) {
    if (diagnostic) {
      if (diagnostic.failureBoundary === "UNKNOWN") {
        diagnostic.failureBoundary = diagnostic.responseType ? "INSPECTION_VALIDATION" : "INSPECTION_PRE_DISPATCH";
      }
      try { error.receiptDiagnostics = { ...diagnostic }; } catch {}
    }
    throw error;
  }
}
