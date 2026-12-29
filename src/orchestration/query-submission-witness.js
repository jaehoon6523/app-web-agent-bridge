import { queryFingerprint, sha256 } from "./query-response-receipt.js";

// A late result can outlive the server's transport deadline. The composer and
// submitted-user snapshots precede assistant observation. Neither an answer
// nor a request acceptance by itself establishes that the prompt was sent.
export function submissionWitness(run, name, turns, inspected) {
  const role = run.roles[name], initial = role.binding;
  const cached = inspected.completedDelivery, bound = cached?.binding;
  const proof = cached?.evidence, failure = proof?.decisionEvidence;
  const identity = proof?.userMessageIdentity;
  if (run.provider !== "CHATGPT_WEB" || role.state !== "SUBMITTING"
    || initial?.bindingStatus !== "ROOT_READY" || initial.frameId !== 0
    || !bound || bound.bindingStatus !== "BOUND" || !bound.conversationId
    || !bound.conversationUrl || bound.windowId !== initial.windowId
    || ![bound, inspected, initial].every(x=>x.runId===run.runId && x.sessionId===role.sessionId
      && x.tabId===initial.tabId && x.documentId===initial.documentId && x.frameId===0)
    || inspected.currentDeliveryId!==role.turnId || inspected.extensionBusy!==false
    || inspected.hasCompletedDelivery!==true || !["BOUND","AMBIGUOUS"].includes(inspected.bindingStatus)
    || inspected.scopedDeliveriesTruncated!==false || !Array.isArray(inspected.scopedDeliveries)
    || inspected.scopedDeliveries.some(x=>x.sessionId===role.sessionId || x.deliveryId===role.turnId
      || x.tabId===initial.tabId || x.conversationUrl===bound.conversationUrl)
    || inspected.lastDeliveryDiscard?.deliveryId===role.turnId
    || inspected.lastAcknowledgedDelivery?.deliveryId===role.turnId
    || inspected.acknowledgedDeliveries?.some(x=>x.deliveryId===role.turnId)
    || cached.turnId!==role.turnId || cached.confidence!=="CONFIRMED_BY_UI_STATE"
    || typeof cached.rawText!=="string" || !cached.rawText.trim()
    || proof?.pendingPrompt || proof?.responseAssociation!=="DIRECT_DOM_ORDER"
    || proof.documentId!==initial.documentId || proof.frameId!==0
    || ![proof,inspected].every(x=>x.conversationId===bound.conversationId && x.conversationUrl===bound.conversationUrl)
    || failure?.status!=="FAILED" || failure.code!=="EVIDENCE_INVALID_RECORD" || failure.phase!=="COMPLETED"
    || failure.turnId!==role.turnId || failure.runId!==run.runId || failure.documentId!==initial.documentId
    || failure.conversationId!==bound.conversationId || !failure.userMessageId
    || identity?.kind!=="PROVIDER_STABLE" || identity.provider!==run.provider
    || identity.contentScriptInstanceId!==initial.documentId || identity.id!==failure.userMessageId
    || proof.userMessageId!==identity.id || !proof.assistantMessageId || proof.assistantMessageId===identity.id
    || bound.lastObservedUserMessageId!==identity.id || bound.lastObservedAssistantMessageId!==proof.assistantMessageId) return null;
  const history = turns.filter(t=>t.turnId===role.turnId);
  const dispatch = history.filter(t=>["TURN_CALL_STARTED","BROWSER_PROMPT_REQUEST_ACCEPTED",
    "TURN_OUTCOME_UNCERTAIN","UI_SEND_ATTEMPT_CONFIRMED","TURN_NOT_DISPATCHED","PERSISTED","ACK_CONFIRMED"].includes(t.event));
  if (dispatch.length!==3 || !dispatch.every(t=>t.runId===run.runId && t.role===name && t.documentId===initial.documentId)
    || dispatch[0].event!=="TURN_CALL_STARTED" || dispatch[1].event!=="BROWSER_PROMPT_REQUEST_ACCEPTED"
    || dispatch[1].tabId!==initial.tabId || dispatch[2].event!=="TURN_OUTCOME_UNCERTAIN"
    || dispatch[2].code!=="WEB_TURN_AMBIGUOUS" || dispatch[2].dispatchStatus!=="REMOTE_UNKNOWN"
    || dispatch[2].sendAttempted!=null || dispatch[2].observedUserMessageId!=null) return null;
  const wire = queryFingerprint(role.text,run.provider);
  for (const key of ["composer","submitted"]) {
    const snapshot = proof.promptSubmission?.[key];
    if (snapshot?.expectedBodySha256!==wire.sha256 || snapshot.expectedBodyUtf8Bytes!==wire.utf8Bytes
      || snapshot[key+"BodyMatches"]!==true || snapshot[key+"BodySha256"]!==wire.sha256
      || snapshot[key+"BodyUtf8Bytes"]!==wire.utf8Bytes) return null;
  }
  return {identity,route:sha256(bound.conversationUrl),wire,assistantId:proof.assistantMessageId,
    responseSha256:sha256(cached.rawText),captureId:failure.captureId};
}
