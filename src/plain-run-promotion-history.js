import { appendFile, readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { extractWebConversationId } from "./runtime/web/provider-registry.js";
import { listPlainRuns, plainRunDirectory, readPlainRun, readDirectory, validVerifiedReceipt } from "./plain-run-history.js";

export async function recordPlainAckFromAcknowledgement(root, owner, acknowledgement) {
  const matchesOwner = acknowledgement?.deliveryId === owner?.currentDeliveryId
    && acknowledgement?.sessionId === owner?.sessionId && acknowledgement?.runId === owner?.runId
    && acknowledgement?.conversationUrl === owner?.conversationUrl
    && acknowledgement?.conversationId === owner?.conversationId;
  if (!matchesOwner) throw new Error("Acknowledgement receipt does not match the Plain delivery owner.");
  const run = await readPlainRun(root, owner.runId);
  const turns = run?.turns ?? [];
  const matches = turn => turn.runId === owner.runId && turn.sessionId === owner.sessionId
    && turn.turnId === owner.currentDeliveryId && turn.role === owner.role;
  const existingAck = turns.find(turn => matches(turn) && turn.receipt === "ACK_CONFIRMED");
  if (existingAck) return { status:"ALREADY_RECORDED", acknowledgement:existingAck };
  const dispatch = turns.find(turn => matches(turn) && turn.receipt === "DISPATCH_PENDING");
  const response = turns.find(turn => matches(turn) && turn.receipt === "RESPONSE_SAVED");
  const persisted = turns.find(turn => matches(turn) && turn.receipt === "BROWSER_RECEIPT_PERSISTED");
  const receipt = response?.browserReceipt ?? persisted?.browserReceipt;
  if (!dispatch || !response || !persisted || !response.received
    || persisted.browserReceipt?.captureId !== receipt?.captureId
    || persisted.browserReceipt?.manifestSha256 !== receipt?.manifestSha256
    || !validVerifiedReceipt({ ...response, browserReceipt:receipt }, dispatch)) {
    throw new Error("Acknowledgement cannot be recorded without linked persisted response evidence.");
  }
  await appendFile(path.join(plainRunDirectory(root, owner.runId), "transcript.jsonl"),
    JSON.stringify({ runId:owner.runId, sessionId:owner.sessionId, turnId:owner.currentDeliveryId,
      conversationUrl:owner.conversationUrl, role:owner.role, receipt:"ACK_CONFIRMED",
      conversationId:owner.conversationId }) + "\n", { flush:true });
  return { status:"RECORDED", deliveryId:owner.currentDeliveryId };
}

export async function findUnconfirmedCaptureByDelivery(root, deliveryId, evidenceRoot = root, expected = {}) {
  let entries;
  try { entries = await readdir(evidenceRoot, { withFileTypes:true }); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
  const matches = [];
  for (const dir of entries) {
    if (!dir.isDirectory() || !dir.name.startsWith("decision-evidence-")) continue;
    const evidenceDir = path.join(evidenceRoot, dir.name);
    for (const cap of await readdir(evidenceDir, { withFileTypes:true })) {
      if (!cap.isDirectory() || !/^[a-f0-9-]{36}$/u.test(cap.name)) continue;
      const directory = path.join(evidenceDir, cap.name);
      let decision;
      try { decision = JSON.parse(await readFile(path.join(directory, "decision.json"), "utf8")); }
      catch (error) { if (error.code === "ENOENT") continue; throw error; }
      if (decision.deliveryId !== deliveryId || decision.phase !== "UNCONFIRMED") continue;
      if (decision.captureId !== cap.name || !decision.files || typeof decision.files !== "object") {
        throw Object.assign(new Error("Unconfirmed capture metadata is invalid."), {code:"PROMOTION_CAPTURE_INVALID"});
      }
      for (const [name, descriptor] of Object.entries(decision.files)) {
        if (path.basename(name) !== name || !Number.isSafeInteger(descriptor?.utf8Bytes)
          || !/^[a-f0-9]{64}$/u.test(descriptor?.sha256 ?? "")) {
          throw Object.assign(new Error("Unconfirmed capture file manifest is invalid."), {code:"PROMOTION_CAPTURE_INVALID"});
        }
        const bytes = await readFile(path.join(directory, name));
        if (bytes.length !== descriptor.utf8Bytes || createHash("sha256").update(bytes).digest("hex") !== descriptor.sha256) {
          throw Object.assign(new Error("Unconfirmed capture file hash mismatch."), {code:"PROMOTION_CAPTURE_INVALID"});
        }
      }
      const metadata = await readFile(path.join(directory, "decision.json"));
      const manifest = await readFile(path.join(directory, "manifest.sha256"), "utf8");
      const manifestEntries = {...decision.files, "decision.json":{sha256:createHash("sha256").update(metadata).digest("hex")}};
      const expectedManifest = Object.entries(manifestEntries).map(([name, file]) => `${file.sha256}  ${name}\n`).join("");
      if (manifest !== expectedManifest || !decision.files["response-extracted.txt"]) {
        throw Object.assign(new Error("Unconfirmed capture manifest is invalid."), {code:"PROMOTION_CAPTURE_INVALID"});
      }
      for (const key of ["runId", "sessionId", "role", "documentId", "conversationId", "userMessageId", "assistantMessageId"]) {
        if (expected[key] != null && decision[key] !== expected[key]) {
          throw Object.assign(new Error("Unconfirmed capture identity mismatch."), {code:"PROMOTION_CAPTURE_IDENTITY_MISMATCH"});
        }
      }
      matches.push({directory, decision, responseText:await readFile(path.join(directory, "response-extracted.txt"), "utf8")});
    }
  }
  if (matches.length > 1) throw Object.assign(new Error("Multiple unconfirmed captures match this delivery."), {code:"PROMOTION_CAPTURE_AMBIGUOUS"});
  return matches[0] ?? null;
}

export async function recordPlainPromotedResponse(root, entry) {
  const {runId, sessionId, role, turnId, conversationUrl, conversationId, documentId,
    responseText, userMessageId, assistantMessageId, browserReceipt, promotion} = entry;
  if (typeof responseText !== "string" || !responseText.trim() || !browserReceipt
    || browserReceipt.status !== "PERSISTED" || browserReceipt.phase !== "COMPLETED"
    || browserReceipt.deliveryId !== turnId || browserReceipt.userMessageId !== userMessageId
    || browserReceipt.assistantMessageId !== assistantMessageId
    || browserReceipt.response?.utf8Bytes !== Buffer.byteLength(responseText)
    || browserReceipt.response?.sha256 !== createHash("sha256").update(responseText).digest("hex")) {
    throw Object.assign(new Error("Promoted response receipt is invalid."), {code:"PROMOTION_RESPONSE_RECEIPT_INVALID"});
  }
  const dir = plainRunDirectory(root, runId);
  const run = await readDirectory(dir, runId);
  if (!run || ["INVALID", "LEGACY"].includes(run.status)) throw new Error("Plain Run unavailable for promotion.");
  const matches = turn => turn.turnId === turnId && turn.sessionId === sessionId && turn.role === role;
  const dispatches = run.turns.filter(turn => matches(turn) && turn.receipt === "DISPATCH_PENDING");
  if (dispatches.length !== 1) throw Object.assign(new Error("Dispatch record is missing or ambiguous."), {code:"PROMOTION_DISPATCH_INVALID"});
  const [dispatch] = dispatches;
  if (dispatch.runId !== runId || dispatch.conversationUrl !== conversationUrl || dispatch.conversationId !== conversationId
    || dispatch.documentId !== documentId) throw Object.assign(new Error("Dispatch identity mismatch."), {code:"PROMOTION_OWNER_MISMATCH"});
  if (dispatch.attachment) throw Object.assign(new Error("Attachment bytes cannot be verified by response recheck."), {code:"PROMOTION_ATTACHMENT_RECHECK_UNSUPPORTED"});
  if (typeof promotion?.operator !== "string" || !promotion.operator.trim()
    || typeof promotion.reason !== "string" || !promotion.reason.trim()
    || !Number.isFinite(Date.parse(promotion.promotedAt))
    || typeof promotion.sourceTimelineRef !== "string" || !/^decision-evidence-[^/]+\/[a-f0-9-]{36}$/u.test(promotion.sourceTimelineRef)) {
    throw Object.assign(new Error("Promotion audit reference is incomplete."), {code:"PROMOTION_AUDIT_INVALID"});
  }
  const existing = run.turns.filter(turn => matches(turn) && turn.receipt === "RESPONSE_SAVED");
  if (existing.length) {
    const saved = existing[0];
    if (existing.length !== 1 || saved.received !== responseText || saved.userMessageId !== userMessageId
      || saved.assistantMessageId !== assistantMessageId || saved.conversationId !== conversationId) {
      throw Object.assign(new Error("Existing promoted response conflicts with the rechecked response."), {code:"PROMOTION_RESPONSE_CONFLICT"});
    }
    return saved;
  }
  const record = {runId, sessionId, turnId, conversationUrl, conversationId, role, receipt:"RESPONSE_SAVED",
    received:responseText, userMessageId, assistantMessageId, documentId, diffMatch:null,
    workerDiffSha256:dispatch.diffSha256 ?? null, browserReceipt,
    promotion:{method:"PROMOTE_UNCONFIRMED_TIMELINE", operator:promotion.operator,
      reason:promotion.reason, promotedAt:promotion.promotedAt, sourceTimelineRef:promotion.sourceTimelineRef}};
  await appendFile(path.join(dir, "transcript.jsonl"), JSON.stringify(record) + "\n", {flush:true});
  return record;
}

/** @param {string} root @param {{documentId?:string, conversationId?:string, excludeDeliveryId?:string}} [scope] */
export async function findActivePlainDeliveryByScope(root, { documentId, conversationId, excludeDeliveryId } = {}) {
  if (typeof documentId !== "string" || !documentId.trim()
    || typeof conversationId !== "string" || !conversationId.trim()) {
    throw new TypeError("Both scope identifiers are required.");
  }
  for (const run of await listPlainRuns(root)) {
    for (const dispatch of run.turns.filter(turn => turn.receipt === "DISPATCH_PENDING")) {
      if (dispatch.turnId === excludeDeliveryId) continue;
      const sameTurn = turn => turn.runId === dispatch.runId && turn.turnId === dispatch.turnId
        && turn.sessionId === dispatch.sessionId && turn.role === dispatch.role;
      const terminal = run.turns.some(turn => sameTurn(turn)
        && ["ACK_CONFIRMED", "RECOVERY_DISCARDED"].includes(turn.receipt));
      if (terminal) continue;
      const response = run.turns.find(turn => sameTurn(turn) && turn.receipt === "RESPONSE_SAVED");
      const observedDocumentId = response?.documentId ?? dispatch.documentId ?? null;
      const observedConversationId = response?.conversationId ?? dispatch.conversationId
        ?? extractWebConversationId(response?.conversationUrl ?? dispatch.conversationUrl) ?? null;
      const matchesDocument = observedDocumentId === documentId;
      const matchesConversation = observedConversationId === conversationId;
      if (matchesDocument || matchesConversation) {
        return { deliveryId:dispatch.turnId, runId:dispatch.runId, sessionId:dispatch.sessionId,
          role:dispatch.role, documentId:observedDocumentId, conversationId:observedConversationId,
          conflictReason:matchesDocument && matchesConversation ? "BOTH_IDENTIFIERS_MATCH"
            : matchesDocument ? "DOCUMENT_ID_MATCH" : "CONVERSATION_ID_MATCH" };
      }
      if (!observedDocumentId || !observedConversationId) {
        return { deliveryId:dispatch.turnId, runId:dispatch.runId, sessionId:dispatch.sessionId,
          role:dispatch.role, documentId:observedDocumentId, conversationId:observedConversationId,
          conflictReason:"SCOPE_IDENTITY_INCOMPLETE" };
      }
    }
  }
  return null;
}
