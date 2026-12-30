import { matchesQueryRecovery } from "../domain/query-recovery-proof.js";
import { createHash } from "node:crypto";
import { responseCaptureProvenance } from "./response-capture-provenance.js";

export function sha256(value) { return createHash("sha256").update(value).digest("hex"); }

// Match the ChatGPT editor's pre-dispatch transformation, never normalize
// returned evidence. Older ledgers retained the unmodified role prompt.
export function queryWireText(text, provider = "CHATGPT_WEB") {
  return provider === "CHATGPT_WEB" ? text.replace(/\r\n?/gu, "\n") : text;
}

export function queryFingerprint(text, provider) {
  const wire = queryWireText(text, provider);
  return {sha256:sha256(wire), utf8Bytes:Buffer.byteLength(wire)};
}

export function responseReceipt(response) {
  const receipt = response.evidence?.decisionEvidence;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== response.turnId
    || response.evidence.conversationId !== response.binding.conversationId
    || !/^[a-f0-9-]{36}$/u.test(receipt.captureId ?? "") || !Number.isSafeInteger(receipt.persistedAt)
    || receipt.response?.utf8Bytes !== Buffer.byteLength(response.rawText)
    || receipt.response?.sha256 !== sha256(response.rawText)) return null;
  return { ...structuredClone(receipt), responseCapture:responseCaptureProvenance(response.rawText, response.evidence) };
}
export function isRecoveredQuery(response, role) {
  const proof = response?.evidence;
  return Boolean(role.recoveryAttempt || proof?.savedResponseRecovery || proof?.recoveryCaptureId || proof?.identityVerifiedBy);
}

export function validResponse(response, role, submitted = null, approvals = []) {
  if (response?.evidence?.pendingPrompt || response?.evidence?.promptBodySource === "USER_MESSAGE_PREFIX"
    || response?.evidence?.promptSubmission?.submitted?.submittedBodySource === "USER_MESSAGE_PREFIX") return false;
  if (isRecoveredQuery(response, role)) {
    const wire = queryFingerprint(role.text, submitted?.provider);
    if (!matchesQueryRecovery(response, submitted, wire.sha256, wire.utf8Bytes, approvals)) return false;
  }
  return response?.turnId && response.turnId === role.turnId
    && response.binding?.runId === role.runId && response.binding?.sessionId === role.sessionId
    && response.binding?.conversationId && response.binding?.bindingStatus === "BOUND"
    && response.confidence === "CONFIRMED_BY_UI_STATE"
    && response.evidence?.responseAssociation === "DIRECT_DOM_ORDER"
    && typeof response.rawText === "string" && response.rawText.trim() && responseReceipt(response) !== null;
}

// Both the resume gate and held response must recognize the same review.
export function matchingReviewApproval(review, approvals) {
  if (!review?.observed || !Array.isArray(approvals)) return null;
  return approvals.find(a => a.sha256 === review.observed.sha256 && a.utf8Bytes === review.observed.utf8Bytes
    && (review.status === "APPROVED" ? Boolean(review.id) && a.reviewId === review.id
      : review.status === "PENDING" && a.scope === "PAIR")) ?? null;
}

// Only a verified review of this capture may leave quarantine. Do not consult
// the current DOM, which may already be showing a different conversation.
export function approvedHeldResponse(response,role,inspected,sent,approvals,provider) {
  const e=response?.evidence, b=response?.binding, copy=e?.pendingPrompt;
  const review=role.promptReview, held=role.queryObservation;
  const approval=matchingReviewApproval(review,approvals);
  if (!copy || !approval || provider.provider!=="CHATGPT_WEB" || review.source!==(copy.source ?? "PROVIDER_USER_COPY")
    || review.observed.sha256!==copy.sha256 || review.observed.utf8Bytes!==copy.utf8Bytes
    || held?.status!=="HELD" || held.captureId!==e.decisionEvidence?.captureId
    || sent.length!==1 || !sent[0].sendAttempted || sent[0].observedUserMessageId!==e.userMessageId
    || sent[0].documentId!==role.binding.documentId || e.documentId!==role.binding.documentId || e.frameId!==0
    || e.userMessageIdentity?.kind!=="PROVIDER_STABLE" || e.userMessageIdentity.id!==e.userMessageId
    || !e.assistantMessageId || e.assistantMessageId===e.userMessageId
    || inspected.currentDeliveryId!==role.turnId || inspected.sessionId!==role.sessionId || inspected.runId!==role.runId
    || inspected.lastDeliveryDiscard?.deliveryId===role.turnId || inspected.scopedDeliveriesTruncated!==false
    || !Array.isArray(inspected.scopedDeliveries) || inspected.scopedDeliveries.some(s=>s.deliveryId===role.turnId
      || s.sessionId===role.sessionId || s.tabId===role.binding.tabId || s.conversationUrl===e.conversationUrl)
    || ["tabId","documentId","frameId"].some(k=>inspected[k]!=null && inspected[k]!==role.binding[k])
    || !b || b.documentId!==e.documentId || b.frameId!==0 || b.tabId!==role.binding.tabId
    || b.lastObservedUserMessageId!==e.userMessageId || b.lastObservedAssistantMessageId!==e.assistantMessageId
    || b.conversationUrl!==e.conversationUrl || provider.conversationIdFromUrl(b.conversationUrl)!==b.conversationId
    || inspected.conversationUrl!==b.conversationUrl || inspected.conversationId!==b.conversationId) return null;
  const {pendingPrompt,...evidence}=e;
  return {...response,evidence:{...evidence,promptApproval:approval}};
}
