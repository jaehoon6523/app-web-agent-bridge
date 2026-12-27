// The submitted identity is supplied by the Turn ledger, never by the returned response.
export function matchesQueryRecovery(response, submitted, sha256, bytes) {
  const proof = response?.evidence;
  const observed = proof?.userMessageIdentity;
  const documentId = response?.binding?.documentId;
  if (!submitted?.provider || !submitted.id || !documentId || !observed?.id
    || observed.provider !== submitted.provider || observed.kind !== submitted.kind
    || observed.contentScriptInstanceId !== documentId || observed.id !== proof.userMessageId
    || !proof.assistantMessageId || proof.assistantMessageId === observed.id
    || proof.promptFingerprint?.sha256 !== sha256 || proof.promptFingerprint?.utf8Bytes !== bytes) return false;
  if (submitted.kind === "PROVIDER_STABLE") {
    return observed.id === submitted.id && proof.identityVerifiedBy === "PROVIDER_STABLE_ID_AND_PROMPT";
  }
  if (submitted.kind !== "DOCUMENT_LOCAL" || submitted.matchPolicy !== "EXACT_PROMPT_UNIQUE_PAIR") return false;
  return submitted.contentScriptInstanceId === documentId
    ? observed.id === submitted.id && proof.identityVerifiedBy === "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"
    : proof.identityVerifiedBy === "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT";
}
