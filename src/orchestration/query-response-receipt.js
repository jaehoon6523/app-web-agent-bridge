import { createHash } from "node:crypto";
import { responseCaptureProvenance } from "./response-capture-provenance.js";

export function sha256(value) { return createHash("sha256").update(value).digest("hex"); }

export function responseReceipt(response) {
  const receipt = response.evidence?.decisionEvidence;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== response.turnId
    || response.evidence.conversationId !== response.binding.conversationId
    || !/^[a-f0-9-]{36}$/u.test(receipt.captureId ?? "") || !Number.isSafeInteger(receipt.persistedAt)
    || receipt.response?.utf8Bytes !== Buffer.byteLength(response.rawText)
    || receipt.response?.sha256 !== sha256(response.rawText)) return null;
  return { ...structuredClone(receipt), responseCapture:responseCaptureProvenance(response.rawText, response.evidence) };
}
export function validResponse(response, role) {
  return response?.turnId && response.turnId === role.turnId
    && response.binding?.runId === role.runId && response.binding?.sessionId === role.sessionId
    && response.binding?.conversationId && response.binding?.bindingStatus === "BOUND"
    && response.confidence === "CONFIRMED_BY_UI_STATE"
    && response.evidence?.responseAssociation === "DIRECT_DOM_ORDER"
    && typeof response.rawText === "string" && response.rawText.trim() && responseReceipt(response) !== null;
}
