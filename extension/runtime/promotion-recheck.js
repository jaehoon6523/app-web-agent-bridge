export function createPromotionRecheckHandler({ store, turnGate, chrome, decisionEvidence,
  deliveryDetails, readDeliveryPage, send, ExtensionOperationError, errorPayload }) {
async function handlePromotionRecheck(message, recordCompleted) {
    let reservation;
    const responseType = recordCompleted ? "web.delivery.promoted-recorded" : "web.delivery.promote-rechecked";
    try {
      reservation = turnGate.reserve(message.requestId);
      const expected = message.payload ?? {};
      const state = await store.read();
      const checks = {
        deliveryId:expected.deliveryId === state.currentDeliveryId,
        sessionId:expected.sessionId === state.lastBoundSessionId,
        runId:expected.runId === state.lastBoundRunId,
        documentId:expected.documentId === state.documentId,
        conversationUrl:expected.conversationUrl === state.conversationUrl,
        conversationId:expected.conversationId === state.conversationId,
        frameId:state.frameId === 0,
        bound:state.bindingStatus === "BOUND",
        messageIdentity:typeof expected.userMessageId === "string" && !!expected.userMessageId
          && typeof expected.assistantMessageId === "string" && !!expected.assistantMessageId,
      };
      const failedChecks = Object.keys(checks).filter(key => !checks[key]);
      if (failedChecks.length) throw new ExtensionOperationError("PROMOTION_OWNER_MISMATCH", "Delivery owner changed.", { failedChecks });
      if (state.completedDelivery && (state.completedDelivery.turnId !== expected.deliveryId
        || state.completedDelivery.evidence?.assistantMessageId !== expected.assistantMessageId
        || state.completedDelivery.evidence?.userMessageId !== expected.userMessageId)) {
        throw new ExtensionOperationError("PROMOTION_OWNER_MISMATCH", "A different completed response is stored.");
      }
      const tab = await chrome.tabs.get(state.tabId);
      const page = await readDeliveryPage(chrome.tabs, state.tabId);
      if (tab.id !== state.tabId || page?.ok !== true || page.documentId !== state.documentId
        || page.url !== state.conversationUrl || page.conversationId !== state.conversationId
        || page.busy !== false || page.generating !== false) {
        throw new ExtensionOperationError("PROMOTION_RESPONSE_INCOMPLETE", "The exact owned page is not idle and reachable.");
      }
      const captureId = crypto.randomUUID();
      const result = await chrome.tabs.sendMessage(state.tabId, { type:"agent.recheck", payload:{
        controllerMessageId:expected.deliveryId, runId:expected.runId,
        expectedConversationUrl:expected.conversationUrl, expectedConversationId:expected.conversationId,
        expectedDocumentId:expected.documentId, expectedFrameId:0,
        userMessageId:expected.userMessageId, assistantMessageId:expected.assistantMessageId,
        captureSavedPlainResponse:true, captureId,
      } });
      const capture = result?.capture;
      const captureChecks = {
        responseOk:result?.ok === true,
        phase:capture?.phase === "COMPLETED",
        captureId:capture?.captureId === captureId,
        documentId:capture?.documentId === state.documentId,
        conversationId:capture?.conversationId === state.conversationId,
        userMessageId:capture?.userMessageId === expected.userMessageId,
        assistantMessageId:capture?.assistantMessageId === expected.assistantMessageId,
        responseText:typeof capture?.extracted === "string" && !!capture.extracted.trim(),
        completionSignal:capture?.observation?.completionSignal === "ASSISTANT_TURN_COMPLETE",
      };
      const captureFailures = Object.keys(captureChecks).filter(key => !captureChecks[key]);
      if (captureFailures.length) throw new ExtensionOperationError(result?.code ?? "PROMOTION_RESPONSE_INCOMPLETE",
        "The exact completed assistant response could not be rechecked.", { failedChecks:captureFailures });
      if (!recordCompleted) {
        send({ type:responseType, requestId:message.requestId, payload:{
          deliveryId:expected.deliveryId, sessionId:state.lastBoundSessionId, runId:state.lastBoundRunId,
          conversationUrl:state.conversationUrl, conversationId:state.conversationId,
          tabId:state.tabId, documentId:state.documentId, frameId:state.frameId,
          userMessageId:capture.userMessageId, assistantMessageId:capture.assistantMessageId,
          responseText:capture.extracted, responseCaptureId:capture.captureId,
          responseSha256:await sha256Hex(capture.extracted), completionSignal:capture.observation.completionSignal,
        } });
        return;
      }
      const expectedSha = message.payload?.responseSha256;
      if (!/^[a-f0-9]{64}$/u.test(expectedSha ?? "") || await sha256Hex(capture.extracted) !== expectedSha) {
        throw new ExtensionOperationError("PROMOTION_RESPONSE_MISMATCH", "The response changed between recheck and persistence.");
      }
      const priorReceipt = state.completedDelivery?.decisionEvidence ?? state.completedDelivery?.evidence?.decisionEvidence;
      if (state.completedDelivery?.turnId === expected.deliveryId
        && state.completedDelivery.evidence?.assistantMessageId === expected.assistantMessageId
        && state.completedDelivery.evidence?.userMessageId === expected.userMessageId
        && state.completedDelivery.rawText === capture.extracted
        && priorReceipt?.status === "PERSISTED" && priorReceipt.phase === "COMPLETED"
        && priorReceipt.deliveryId === expected.deliveryId) {
        send({type:responseType, requestId:message.requestId, payload:await deliveryDetails(state)});
        return;
      }
      const evidence = await decisionEvidence.record({ requestId:expected.deliveryId, payload:capture },
        { tab:{ id:state.tabId }, frameId:0 });
      if (evidence?.status !== "PERSISTED" || evidence.phase !== "COMPLETED"
        || evidence.deliveryId !== expected.deliveryId || evidence.captureId !== capture.captureId) {
        throw new ExtensionOperationError(evidence?.code ?? "EVIDENCE_STORAGE_UNCONFIRMED", "Completed response evidence was not persisted.");
      }
      const binding = { sessionId:state.lastBoundSessionId, runId:state.lastBoundRunId,
        tabId:state.tabId, windowId:state.windowId, documentId:state.documentId, frameId:0,
        conversationUrl:state.conversationUrl, conversationId:state.conversationId, bindingStatus:"BOUND" };
      const completedDelivery = { turnId:expected.deliveryId, binding, rawText:capture.extracted,
        confidence:"CONFIRMED_BY_UI_STATE", confidenceReason:"PROMOTION_RECHECK_CONFIRMED",
        evidence:{ documentId:state.documentId, frameId:0, userMessageId:capture.userMessageId,
          assistantMessageId:capture.assistantMessageId, conversationUrl:state.conversationUrl,
          conversationId:state.conversationId, responseAssociation:"DIRECT_DOM_ORDER",
          completionSignal:capture.observation.completionSignal, savedResponseRecovery:true,
          recoveryCaptureId:capture.captureId, decisionEvidence:evidence }, decisionEvidence:evidence };
      const committed = await store.updateIf({ currentDeliveryId:state.currentDeliveryId,
        lastBoundSessionId:state.lastBoundSessionId, lastBoundRunId:state.lastBoundRunId,
        conversationUrl:state.conversationUrl, conversationId:state.conversationId, tabId:state.tabId,
        documentId:state.documentId, frameId:state.frameId, completedDelivery:state.completedDelivery }, { completedDelivery });
      if (!committed) throw new ExtensionOperationError("PROMOTION_OWNER_MISMATCH", "Delivery owner changed before completion was recorded.");
      send({ type:responseType, requestId:message.requestId, payload:await deliveryDetails(await store.read()) });
    } catch (error) {
      send({ type:"web.session.error", requestId:message.requestId, payload:errorPayload(error) });
    } finally {
      if (reservation) turnGate.release(reservation);
    }
  }
  
  async function sha256Hex(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  }
  return handlePromotionRecheck;
}
