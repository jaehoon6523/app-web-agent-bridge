import { createHash } from "node:crypto";

// Transport only the bounded beginning of the stored user message.
export function sentPrefix(wire) {
  let prefix = "";
  for (const ch of wire) {
    if (Buffer.byteLength(prefix + ch) > 64) break;
    prefix += ch;
  }
  return prefix;
}

// The submitted identity is supplied by the Turn ledger, never by the returned response.
export function matchesQueryRecovery(response, submitted, sha256, bytes, approvals = []) {
  const proof = response?.evidence;
  // A page locator cannot attest to the full submitted prompt, even for a short message.
  if (proof?.promptBodySource === "USER_MESSAGE_PREFIX") return false;
  const observed = proof?.userMessageIdentity;
  const documentId = response?.binding?.documentId;
  const fp = proof?.promptFingerprint;
  const reused = proof?.promptBodySource === "APPROVED_TURN_DOM";
  if (reused && !approvals.some(a=>a.anchor && a.reviewId===proof.promptApproval?.reviewId
    && a.scope===proof.promptApproval.scope && submitted?.kind==="PROVIDER_STABLE" && submitted.provider==="CHATGPT_WEB"
    && a.anchor.userId===submitted.id && a.anchor.assistantId===proof.assistantMessageId
    && a.anchor.route===createHash("sha256").update(response.binding?.conversationUrl ?? "").digest("hex")
    && a.anchor.body.sha256===fp?.sha256 && a.anchor.body.utf8Bytes===fp?.utf8Bytes)) return false;
  const approved = reused || submitted?.provider === "CHATGPT_WEB" && submitted.kind === "PROVIDER_STABLE"
    && proof?.promptBodySource === "PROVIDER_USER_COPY" && approvals.some(a=>a.reviewId === proof.promptApproval?.reviewId
      && a.sha256 === fp?.sha256 && a.utf8Bytes === fp?.utf8Bytes);
  if (!submitted?.provider || !submitted.id || !documentId || !observed?.id
    || observed.provider !== submitted.provider || observed.kind !== submitted.kind
    || observed.contentScriptInstanceId !== documentId || observed.id !== proof.userMessageId
    || !proof.assistantMessageId || proof.assistantMessageId === observed.id
    || (!approved && (fp?.sha256 !== sha256 || fp?.utf8Bytes !== bytes))) return false;
  if (submitted.kind === "PROVIDER_STABLE") {
    return observed.id === submitted.id && proof.identityVerifiedBy === "PROVIDER_STABLE_ID_AND_PROMPT";
  }
  if (submitted.kind !== "DOCUMENT_LOCAL" || submitted.matchPolicy !== "EXACT_PROMPT_UNIQUE_PAIR") return false;
  return submitted.contentScriptInstanceId === documentId
    ? observed.id === submitted.id && proof.identityVerifiedBy === "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"
    : proof.identityVerifiedBy === "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT";
}
