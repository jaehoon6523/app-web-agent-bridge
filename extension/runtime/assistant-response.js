(function installAssistantWait(root) {
  if (root.ChatGptBridgeAssistantWait) return;
  root.ChatGptBridgeAssistantWait = function createAssistantWait({ selectedSelectorEvidence, contentTrace, DOCUMENT_ID, FRAME_ID, assertExpectedDocument, ContentContractError, requirePageProvider, requirePageContract, canonicalConversationUrl, conversationIdFromUrl, inspectPageState, assertExpectedConversation, messageSnapshot, elementText, captureProviderResponseText, sendButtonState, sleep, isExpectedUser, locateAssociatedAssistant, captureDecision, watchCompletedResponse }) {
    return async function waitForAssistantResponse({ expected, baseline, userMessage, timeoutMs, stableMs, signal, requestId, preparationVersion, settlingRoot = false }) {
  const deadline = Date.now() + timeoutMs;
  const rootReadyDeadline = Math.min(deadline, Date.now() + stableMs);
  const baselineAssistantIds = new Set(
    baseline.filter((message) => message.role === "assistant" && message.id).map((message) => message.id),
  );
  const baselineUserIds = new Set(
    baseline.filter((message) => message.role === "user" && message.id).map((message) => message.id),
  );
  const baselineUserElements = new Set(
    baseline.filter((message) => message.role === "user").map((message) => message.element),
  );
  let assistantId = null;
  let assistantElement = null;
  let lastText = "";
  let lastTextChangeAt = Date.now();
  let lastProgressAt = 0;
  let virtualizedUser = false;
  let virtualizedAssociationConfirmed = false;
  let lastDomMutationAt = Date.now();
  let observation = {};
  let timelineData, anchor;
  async function publishTimeline() {
    if (!timelineData || anchor?.status !== "PERSISTED") return;
    const payload = timelineData;
    timelineData = null;
    const receipt = await chrome.runtime.sendMessage({ type:"agent.decision-evidence", requestId, payload:{
      phase:"TURN_TIMELINE", capturedAt:payload.events.at(-1).capturedAt, ...payload.identity,
      observation:{ previousCaptureId:anchor.captureId },
      timeline:payload,
    } }).catch(() => null);
    if (receipt?.status !== "PERSISTED") contentTrace("turn-timeline-incomplete", {
      requestId, captureId:anchor.captureId, code:receipt?.code ?? "EVIDENCE_DISCONNECTED",
    });
  }
  const targetUrl = location.href;
  const timeline = Number.isSafeInteger(preparationVersion) && requirePageProvider().provider === "CHATGPT_WEB"
    ? root.WebBridgeTurnTimeline?.create({
      read() {
        if (signal.aborted || location.href !== targetUrl) return { stopReason:"DOCUMENT_OR_TURN_CHANGED" };
        const messages = messageSnapshot();
        const users = messages.filter(message => message.id === userMessage.id && message.role === "user" && isExpectedUser(message, expected));
        const match = locateAssociatedAssistant(messages, expected, userMessage.id,
          baselineAssistantIds, baselineUserIds, baselineUserElements);
        if (match.status === "AMBIGUOUS" || match.status === "MANUAL_INTERVENTION_DETECTED" || users.length > 1) {
          return { stopReason:"AMBIGUOUS_TURN" };
        }
        const candidate = match.message;
        if (users.length !== 1 || !candidate?.id) return null;
        if (messages.filter(message => message.id === candidate.id).length !== 1) return { stopReason:"AMBIGUOUS_TURN" };
        const provider = requirePageProvider();
        const element = candidate.element;
        const turn = provider.decisionNodes(element).turn;
        return { identity:{ preparationId:expected.runId, preparationVersion, deliveryId:requestId,
          documentId:DOCUMENT_ID, frameId:FRAME_ID, userMessageId:userMessage.id, assistantMessageId:candidate.id,
          conversationId:conversationIdFromUrl(targetUrl), dataUrl:targetUrl },
          element, raw:element.textContent ?? "", text:elementText(element),
          completionAttribute:turn?.getAttribute("data-talvt-turn-state") ?? null,
          completionSignal:provider.assistantCompletion?.(element) ?? null, stopVisible:provider.detectGeneration() };
      },
      onFinish(data) { timelineData = data; return publishTimeline(); },
    }) : null;
  timeline?.sample();
  const capture = async phase => {
    const receipt = await captureDecision({ phase, requestId, captureId:expected.captureId, assistantElement, assistantId, userMessage,
      extracted:lastText, observation:{ ...observation, lastTextChangeAt, lastDomMutationAt, requiredStableMs:stableMs,
        ...(timeline ? { sameTurnTimelineExpected:true, timelineIdentity:{ preparationId:expected.runId, preparationVersion } } : {}) } });
    anchor = receipt;
    void publishTimeline();
    return receipt;
  };
  const observer = new MutationObserver(() => {
    lastDomMutationAt = Date.now();
  });
  observer.observe(requirePageContract().mutationRoot(), {
    childList: true,
    subtree: true,
    characterData: true,
  });

  try {
    while (Date.now() < deadline) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      assertExpectedDocument(expected);
      assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
      const page = inspectPageState();
      if (page.status !== "READY") {
        if (settlingRoot && page.status === "UI_CONTRACT_CHANGED" && Date.now() < rootReadyDeadline) {
          lastDomMutationAt = Date.now();
          await sleep(Math.min(250, rootReadyDeadline - Date.now()), signal);
          continue;
        }
        throw new ContentContractError(page.status, `Web provider page is not ready (${page.status}).`);
      }
      settlingRoot = false;
      const messages = messageSnapshot();
      const association = locateAssociatedAssistant(
        messages,
        expected,
        userMessage.id,
        baselineAssistantIds,
        baselineUserIds,
        baselineUserElements,
      );
      if (association.status === "MANUAL_INTERVENTION_DETECTED") {
        contentTrace("manual-intervention", { requestId: expected?.requestId ?? null, observedMessageId: association.observedMessageId ?? null, expectedConversationId: expected?.expectedConversationId ?? null });
        throw new ContentContractError(
          "MANUAL_INTERVENTION_DETECTED",
          "A manual user message appeared in the bound conversation.",
          { reason: "UNEXPECTED_USER_MESSAGE_DURING_RESPONSE", observedMessageId: association.observedMessageId },
        );
      }
      if (association.status === "AMBIGUOUS") {
        throw new ContentContractError(
          "AMBIGUOUS_COMPLETION",
          "More than one assistant message could be associated with the controlled prompt.",
        );
      }
      if (association.status === "MATCHED") {
        const candidate = association.message;
        if (!candidate.id) {
          throw new ContentContractError("AMBIGUOUS_COMPLETION", "Assistant response has no stable DOM message ID.");
        }
// Allow ID reconciliation during streaming DOM updates
        if (assistantId && assistantId !== candidate.id) {
          console.log("[Bridge] Assistant message ID updated:", assistantId, "->", candidate.id);
        }
        assistantId = candidate.id;
        assistantElement = candidate.element;
        virtualizedUser ||= association.virtualizedUser;
        virtualizedAssociationConfirmed ||= association.virtualizedAssociationConfirmed === true;
        const text = elementText(assistantElement);
        if (text !== lastText) {
          lastText = text;
          lastTextChangeAt = Date.now();
        }
      }

      if (assistantId && lastText && Date.now() - lastProgressAt >= 500) {
        lastProgressAt = Date.now();
        void chrome.runtime.sendMessage({
          type: "agent.progress",
          requestId,
          payload: {
            text: lastText,
            evidence: {
              documentId: DOCUMENT_ID,
              frameId: FRAME_ID,
              userMessageId: userMessage.id,
              assistantMessageId: assistantId,
              conversationUrl: canonicalConversationUrl(location.href),
            },
          },
        }).catch(() => {});
      }

      const stopVisible = requirePageContract().detectGeneration();
      const sendState = sendButtonState();
      // ENABLED: a real, clickable send button is visible -> composer has
      // content and ChatGPT is ready for another turn.
      // CONFIRMED_EMPTY_COMPOSER: no send button because the composer is
      // empty -- ChatGPT's normal post-response state, not ambiguity.
      // DISABLED / UNKNOWN do not confirm completion; UNKNOWN in particular
      // means the composer has content but no send button was found, which
      // is an unexpected selector/UI-contract mismatch (already logged by
      // resolveSendButtonState()) and must keep polling/eventually time out
      // rather than being silently treated as done.
      const sendConfirmed = sendState.state === "ENABLED" || sendState.state === "CONFIRMED_EMPTY_COMPOSER";
      const stable = assistantId
        && lastText
        && Date.now() - lastTextChangeAt >= stableMs
        && Date.now() - lastDomMutationAt >= stableMs;
      const completionSignal = stable && requirePageContract().assistantCompletion?.(assistantElement);
      timeline?.sample();
      observation = { decisionAt:Date.now(), stopButtonVisible:stopVisible, sendButtonState:sendState.state,
        composerPresent:page.composerPresent, completionSignal:completionSignal || null,
        stableForMs:Math.min(Date.now() - lastTextChangeAt, Date.now() - lastDomMutationAt) };
      if (stable && !stopVisible && sendConfirmed
        && (!requirePageContract().assistantCompletion || completionSignal)) {
        const confidence = virtualizedUser && !virtualizedAssociationConfirmed
          ? "HEURISTIC"
          : "CONFIRMED_BY_UI_STATE";
        observation.responseAssociation = virtualizedUser
          ? virtualizedAssociationConfirmed ? "VIRTUALIZED_USER_LAST_ASSISTANT" : "VIRTUALIZED_USER_HEURISTIC"
          : "DIRECT_DOM_ORDER";
        const documentUrl = location.href;
        const providerCopy = await captureProviderResponseText(requestId, expected, assistantId);
        const finalText = providerCopy.text ?? lastText;
        lastText = finalText;
        observation.responseTextSource = providerCopy.source;
        if (providerCopy.fingerprint) observation.responseFingerprint = providerCopy.fingerprint;
        else observation.responseTextUnavailable = providerCopy.unavailable;
        timeline?.freeze(finalText, observation);
        const decisionEvidence = await capture("COMPLETED");
        if (!timeline && decisionEvidence?.status === "PERSISTED") watchCompletedResponse({ requestId, assistantId,
          userMessage, extracted:finalText, documentUrl, previousCaptureId:decisionEvidence.captureId });
        if (decisionEvidence?.status === "FAILED") contentTrace("decision-evidence-failed", { requestId, code:decisionEvidence.code });
        return {
          text: finalText,
          confidence,
          confidenceReason: virtualizedUser
            ? (virtualizedAssociationConfirmed
              ? "VIRTUALIZED_USER_RECOVERED_BY_LAST_ASSISTANT"
              : "VIRTUALIZED_USER_DOM_UNCERTAIN")
            : "DIRECT_DOM_ORDER_CONFIRMED",
          evidence: {
            documentId: DOCUMENT_ID,
            frameId: FRAME_ID,
            userMessageId: userMessage.id,
            assistantMessageId: assistantId,
            conversationUrl: canonicalConversationUrl(location.href),
            conversationId: conversationIdFromUrl(location.href),
            responseAssociation: virtualizedUser
              ? (virtualizedAssociationConfirmed
                ? "VIRTUALIZED_USER_LAST_ASSISTANT"
                : "VIRTUALIZED_USER_HEURISTIC")
              : "DIRECT_DOM_ORDER",
            stopButtonVisible: stopVisible,
            ...(completionSignal ? { completionSignal } : {}),
            ...(decisionEvidence ? { decisionEvidence } : {}),
            responseTextSource:providerCopy.source,
            ...(providerCopy.fingerprint ? { responseFingerprint:providerCopy.fingerprint } : {}),
            ...(providerCopy.unavailable ? { responseTextUnavailable:providerCopy.unavailable } : {}),
            ...(expected.receivedAttachment ? { receivedAttachment:expected.receivedAttachment } : {}),
            ...(expected.receivedInstructions ? { receivedInstructions:expected.receivedInstructions } : {}),
            ...(userMessage.submissionEvidence && expected.composerEvidence ? { promptSubmission:{
              composer:expected.composerEvidence, submitted:userMessage.submissionEvidence,
            } } : {}),
            sendButtonState: sendState.state,
            sendButtonEnabled: sendState.state === "ENABLED" ? true : sendState.state === "DISABLED" ? false : null,
            stableForMs: observation.stableForMs,
            ...selectedSelectorEvidence(),
          },
        };
      }
      await sleep(250, signal);
    }
  } catch (error) {
    observation.errorCode = error?.code ?? error?.name ?? "RESPONSE_FAILED";
    timeline?.finish(observation.errorCode);
    const receipt = await capture("UNCONFIRMED");
    if (receipt) contentTrace("decision-evidence-unconfirmed", { requestId, code:receipt.code ?? receipt.status });
    throw error;
  } finally {
    observer.disconnect();
  }

  observation.errorCode = settlingRoot ? "UI_CONTRACT_CHANGED" : assistantId ? "AMBIGUOUS_COMPLETION" : "RESPONSE_TIMEOUT";
  timeline?.finish(observation.errorCode);
  const receipt = await capture("UNCONFIRMED");
  if (receipt) contentTrace("decision-evidence-unconfirmed", { requestId, code:receipt.code ?? receipt.status });
  if (settlingRoot) {
    throw new ContentContractError("UI_CONTRACT_CHANGED", "Web provider page did not become ready after the first prompt.");
  }
  throw new ContentContractError(
    assistantId ? "AMBIGUOUS_COMPLETION" : "RESPONSE_TIMEOUT",
    assistantId
      ? "Assistant output was observed, but completion could not be confirmed."
      : `Web provider response did not appear within ${timeoutMs} ms.`,
    {
      userMessageId: userMessage.id,
      assistantMessageId: assistantId,
      conversationUrl: canonicalConversationUrl(location.href),
      ...selectedSelectorEvidence(),
    },
  );
};
  };
})(globalThis);
