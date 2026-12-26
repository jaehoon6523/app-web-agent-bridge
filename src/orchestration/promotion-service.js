import { appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { extractWebConversationId } from "../runtime/web/provider-registry.js";
import { findPlainDelivery, plainRunDirectory } from "../plain-run-history.js";
import { recordPlainAckFromAcknowledgement, findUnconfirmedCaptureByDelivery, recordPlainPromotedResponse, findActivePlainDeliveryByScope } from "../plain-run-promotion-history.js";

function reject(code) { throw Object.assign(new Error(code), {code}); }
function sameAck(entry, owner) {
  return entry?.deliveryId === owner.currentDeliveryId && entry.sessionId === owner.sessionId
    && entry.runId === owner.runId && entry.conversationUrl === owner.conversationUrl
    && (entry.conversationId ?? extractWebConversationId(entry.conversationUrl)) === owner.conversationId;
}

export function createPlainDeliveryPromotionService({root, evidenceRoot = root, web, deliveryRecovery, recordEvidence,
  withEvidenceRecovery = (_record, action) => action(),
  now = () => new Date().toISOString()}) {
  if (!root || !web || !deliveryRecovery || typeof recordEvidence !== "function") {
    throw new TypeError("Plain delivery promotion dependencies are incomplete.");
  }
  return Object.freeze({
    async promote(input) {
      const owner = {currentDeliveryId:input.deliveryId, runId:input.runId, sessionId:input.sessionId,
        conversationUrl:input.conversationUrl, conversationId:input.conversationId};
      const record = await findPlainDelivery(root, owner);
      if (!record || !["UNRESOLVED", "ACK_PENDING", "ACKNOWLEDGED"].includes(record.state)
        || record.role !== input.role
        || (record.state !== "UNRESOLVED" && (record.userMessageId !== input.userMessageId
          || record.assistantMessageId !== input.assistantMessageId)) || record.conversationId !== input.conversationId
        || record.conversationUrl !== input.conversationUrl) reject("PROMOTION_OWNER_MISMATCH");
      let unconfirmedCapture = null;
      if (record.state === "UNRESOLVED") {
        unconfirmedCapture = await findUnconfirmedCaptureByDelivery(root, input.deliveryId, evidenceRoot, {
          runId:input.runId, sessionId:input.sessionId, role:input.role, documentId:input.documentId,
          conversationId:input.conversationId, userMessageId:input.userMessageId,
          assistantMessageId:input.assistantMessageId,
        });
        if (!unconfirmedCapture) reject("PROMOTION_NO_UNCONFIRMED_TIMELINE");
      }
      if (record.state === "ACKNOWLEDGED") {
        const observed = await web.inspectDelivery();
        const acknowledged = (observed.acknowledgedDeliveries ?? []).find(item => item.deliveryId === input.deliveryId)
          ?? (observed.lastAcknowledgedDelivery?.deliveryId === input.deliveryId ? observed.lastAcknowledgedDelivery : null);
        if (observed.currentDeliveryId !== null || !sameAck(acknowledged, owner)) reject("PROMOTION_ACK_IDENTITY_MISMATCH");
        await web.confirmDeliveryAcknowledgement({turnId:input.deliveryId, sessionId:input.sessionId,
          runId:input.runId, conversationUrl:input.conversationUrl});
        return {promoted:true, deliveryId:input.deliveryId, ackConfirmed:true};
      }
      const conflict = await findActivePlainDeliveryByScope(root, {documentId:input.documentId,
        conversationId:input.conversationId, excludeDeliveryId:input.deliveryId});
      if (conflict) reject("PROMOTION_SCOPE_CONFLICT");
      const auditFile = path.join(plainRunDirectory(root, input.runId), "transcript.jsonl");
      const audit = (phase, fields = {}) => appendFile(auditFile, JSON.stringify({runId:input.runId,
        sessionId:input.sessionId, turnId:input.deliveryId, conversationUrl:input.conversationUrl,
        conversationId:input.conversationId, role:input.role, receipt:`PROMOTION_${phase}`, operator:input.operator,
        reason:input.reason, at:now(), ...fields}) + "\n", {flush:true});
      await audit("STARTED", {documentId:input.documentId, userMessageId:input.userMessageId,
        assistantMessageId:input.assistantMessageId});
      try {
        const observed = await web.inspectDelivery();
        const acknowledged = (observed.acknowledgedDeliveries ?? []).find(item => item.deliveryId === input.deliveryId)
          ?? (observed.lastAcknowledgedDelivery?.deliveryId === input.deliveryId ? observed.lastAcknowledgedDelivery : null);
        if (observed.currentDeliveryId === null && sameAck(acknowledged, owner)) {
          const ack = {...acknowledged, conversationId:acknowledged.conversationId
            ?? extractWebConversationId(acknowledged.conversationUrl)};
          const result = await recordPlainAckFromAcknowledgement(root, owner, ack);
          await web.confirmDeliveryAcknowledgement({turnId:input.deliveryId, sessionId:input.sessionId,
            runId:input.runId, conversationUrl:input.conversationUrl});
          await audit("ACK_RESTORED", {status:result.status, source:"ACKNOWLEDGED_DELIVERY_HISTORY"});
          return {promoted:true, deliveryId:input.deliveryId, ackRestored:true};
        }
        if (observed.currentDeliveryId !== input.deliveryId || observed.sessionId !== input.sessionId
          || observed.runId !== input.runId || observed.conversationUrl !== input.conversationUrl
          || observed.conversationId !== input.conversationId || observed.documentId !== input.documentId) {
          reject("PROMOTION_OWNER_MISMATCH");
        }
        const expected = {...owner, deliveryId:input.deliveryId, documentId:observed.documentId, tabId:observed.tabId, frameId:observed.frameId,
          userMessageId:input.userMessageId, assistantMessageId:input.assistantMessageId};
        const completedReceipt = observed.completedDelivery?.decisionEvidence
          ?? observed.completedDelivery?.evidence?.decisionEvidence;
        const completedHash = typeof observed.completedDelivery?.rawText === "string"
          ? createHash("sha256").update(observed.completedDelivery.rawText, "utf8").digest("hex") : null;
        const existingCompleted = observed.completedDelivery?.turnId === input.deliveryId
          && observed.completedDelivery?.evidence?.userMessageId === input.userMessageId
          && observed.completedDelivery?.evidence?.assistantMessageId === input.assistantMessageId
          && completedReceipt?.status === "PERSISTED" && completedReceipt.phase === "COMPLETED"
          && completedReceipt.deliveryId === input.deliveryId
          && completedReceipt.response?.sha256 === completedHash
          && completedReceipt.response?.utf8Bytes === Buffer.byteLength(observed.completedDelivery.rawText)
          && completedHash === record.storedResponseFingerprint?.sha256
          ? observed.completedDelivery : null;
        let receipt = existingCompleted?.decisionEvidence ?? existingCompleted?.evidence?.decisionEvidence;
        if (!existingCompleted) {
          const capture = await web.recheckTabResponse(expected);
          const sha256 = createHash("sha256").update(capture.responseText, "utf8").digest("hex");
          if (capture.deliveryId !== input.deliveryId || capture.sessionId !== input.sessionId || capture.runId !== input.runId
            || capture.conversationUrl !== input.conversationUrl || capture.conversationId !== input.conversationId
            || capture.documentId !== input.documentId || capture.userMessageId !== input.userMessageId
            || capture.assistantMessageId !== input.assistantMessageId
            || capture.completionSignal !== "ASSISTANT_TURN_COMPLETE" || capture.responseSha256 !== sha256
            || (record.storedResponseFingerprint && capture.responseSha256 !== record.storedResponseFingerprint.sha256)
            || (record.storedResponseFingerprint && Buffer.byteLength(capture.responseText) !== record.storedResponseFingerprint.bytes)) {
            reject("PROMOTION_RESPONSE_MISMATCH");
          }
          const completed = await withEvidenceRecovery({runId:input.runId, deliveryId:input.deliveryId,
            conversationId:input.conversationId, documentId:input.documentId, userMessageId:input.userMessageId},
          () => web.recordCompletedDelivery({...expected, responseSha256:capture.responseSha256}));
          receipt = completed.decisionEvidence ?? completed.evidence?.decisionEvidence;
          if (record.state === "UNRESOLVED") {
            await recordPlainPromotedResponse(root, {runId:input.runId, sessionId:input.sessionId,
              role:input.role, turnId:input.deliveryId, conversationUrl:input.conversationUrl,
              conversationId:input.conversationId, documentId:input.documentId, responseText:capture.responseText,
              userMessageId:input.userMessageId, assistantMessageId:input.assistantMessageId,
              browserReceipt:{...receipt, userMessageId:input.userMessageId, assistantMessageId:input.assistantMessageId},
              promotion:{operator:input.operator, reason:input.reason, promotedAt:now(),
                sourceTimelineRef:path.relative(evidenceRoot, unconfirmedCapture.directory).replaceAll("\\", "/")}});
          }
          await audit("COMPLETED_DELIVERY_RECORDED", {responseSha256:capture.responseSha256,
            captureId:receipt?.captureId ?? null});
        }
        if (!record.evidenceVerified || !record.browserReceiptPersisted) {
          if (!receipt) reject("PROMOTION_COMPLETED_RECEIPT_MISSING");
          await recordEvidence(owner, record.role, {...receipt, userMessageId:input.userMessageId,
            assistantMessageId:input.assistantMessageId});
        }
        const result = await deliveryRecovery.acknowledge({...owner, role:record.role, tabId:observed.tabId,
          documentId:observed.documentId, frameId:observed.frameId});
        if (!result.acknowledged) reject("ACK_UNCONFIRMED");
        await audit("COMPLETED", {status:"ACK_CONFIRMED"});
        return {promoted:true, deliveryId:input.deliveryId, ackConfirmed:true};
      } catch (error) {
        await audit("FAILED", {code:/^[A-Z0-9_]{1,80}$/u.test(error.code ?? "") ? error.code : "PROMOTION_FAILED"});
        throw error;
      }
    },
  });
}
