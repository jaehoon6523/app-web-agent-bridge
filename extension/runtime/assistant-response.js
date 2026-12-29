(function installAssistantWait(root) {
  if (root.ChatGptBridgeAssistantWait) return;
  const FAILURE_RECORD_WAIT_MS = 1000;
  root.ChatGptBridgeAssistantWait = function createAssistantWait({ selectedSelectorEvidence, contentTrace, DOCUMENT_ID, FRAME_ID, assertExpectedDocument, ContentContractError, requirePageProvider, requirePageContract, canonicalConversationUrl, conversationIdFromUrl, inspectPageState, assertExpectedConversation, messageSnapshot, elementText, captureProviderResponseText, captureObservedResponse, sendButtonState, sleep, isExpectedUser, locateAssociatedAssistant, captureDecision, watchCompletedResponse }) {
    return async function waitForAssistantResponse({ expected, baseline, userMessage, timeoutMs, stableMs, signal, requestId, preparationVersion, settlingRoot = false }) {
  let deadline = Date.now() + timeoutMs;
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
  let observedGeneration = false;
  let wasGenerating = false;
  let lastText = "";
  let lastProgressDigest = null;
  let lastTextChangeAt = Date.now();
  let lastProgressAt = 0;
  let virtualizedUser = false;
  let virtualizedAssociationConfirmed = false;
  let lastDomMutationAt = Date.now();
  let observation = {};
  let stage = "PAGE_READY";
  const startedAt = Date.now();
  const STAGE_ORDER = { PAGE_READY:0, ASSOCIATION:1, COMPLETION:2, COPY:3, RESPONSE_ACCESS:3, EVIDENCE:4 };
  let lastSafeStage = null;
  const stageHistory = [];
  function gateSnapshot() {
    return { associationStatus:observation.associationStatus ?? null, assistantIdPresent:Boolean(assistantId),
      lastTextLength:lastText.length, lastTextChangeAgeMs:Math.max(0,Date.now()-lastTextChangeAt),
      lastDomMutationAgeMs:Math.max(0,Date.now()-lastDomMutationAt),
      stableForMs:Number.isSafeInteger(observation.stableForMs) ? observation.stableForMs : null,
      sendButtonState:observation.sendButtonState ?? null,
      stopVisible:typeof observation.stopButtonVisible === "boolean" ? observation.stopButtonVisible : null,
      completionSignal:observation.completionSignal ?? null, observedGeneration };
  }
  function recordStage(nextStage) {
    const order = STAGE_ORDER[nextStage] ?? -1;
    if (order <= (lastSafeStage ? STAGE_ORDER[lastSafeStage] : -1)) return;
    lastSafeStage = nextStage;
    const elapsedMs = Date.now() - startedAt;
    const stageEvent = { stage:nextStage, elapsedMs, gateSnapshot:gateSnapshot() };
    stageHistory.push(stageEvent);
    if (stageHistory.length > 32) stageHistory.splice(0,stageHistory.length-32);
    contentTrace("turn-stage", { requestId, ...stageEvent });
    void chrome.runtime.sendMessage({ type:"agent.progress", requestId, payload:{ stage:stageEvent,
      evidence:{ documentId:DOCUMENT_ID, conversationUrl:canonicalConversationUrl(location.href) } } }).catch(() => {});
  }
  function computeBlockedBy() {
    const blocked = [];
    try {
      if (observation.associationStatus !== "MATCHED") blocked.push("associationStatus");
      if (!assistantId) blocked.push("assistantId");
      if (!lastText) blocked.push("lastText");
      if (observation.stopButtonVisible === true) blocked.push("stopVisible");
      if (!(observation.sendButtonState === "ENABLED" || observation.sendButtonState === "CONFIRMED_EMPTY_COMPOSER")) blocked.push("sendConfirmed");
      if (requirePageContract().assistantCompletion
        && (!observation.completionSignal || observation.completionSignal === "AWAIT_COPY_CONFIRMATION")) blocked.push("completionSignal");
      if (Date.now()-lastTextChangeAt < stableMs) blocked.push("textStability");
      if (Date.now()-lastDomMutationAt < stableMs) blocked.push("domStability");
    } catch { blocked.push("BLOCKED_BY_COMPUTATION_FAILED"); }
    return blocked;
  }
  function responseObservation() {
    try {
      const messages = messageSnapshot();
      const users = messages.filter(message => message.role === "user");
      const assistants = messages.filter(message => message.role === "assistant");
      const association = locateAssociatedAssistant(messages, expected, userMessage.id,
        baselineAssistantIds, baselineUserIds, baselineUserElements);
      const status = ["MATCHED", "UNKNOWN", "AMBIGUOUS", "MANUAL_INTERVENTION_DETECTED"].includes(association?.status)
        ? association.status : "UNKNOWN";
      const provider = requirePageProvider();
      const page = provider.inspectPageState?.() ?? {};
      const path = new URL(location.href).pathname;
      const conversationUrlKind = path === "/new" ? "NEW" : /^\/chat\/[^/]+$/u.test(path) ? "CONVERSATION" : "OTHER";
      const pageStatus = ["READY", "SESSION_AUTH_REQUIRED", "CAPTCHA_REQUIRED", "SECURITY_CHECK_REQUIRED",
        "RATE_LIMITED", "CLAUDE_ERROR_PAGE", "UI_CONTRACT_CHANGED"].includes(page.status) ? page.status : "UNKNOWN";
      const providerDiagnostics = provider.responseDiagnostics?.() ?? {};
      const bounded = value => Number.isSafeInteger(value) && value >= 0 ? Math.min(value,10_000) : null;
      return { observedMessageCount:messages.length, observedUserMessageCount:users.length,
        observedAssistantMessageCount:assistants.length,
        observedAssistantNonemptyCount:assistants.filter(message => typeof message.text === "string" && message.text.trim()).length,
        associatedAssistantCount:association?.message ? 1 : 0, associationStatus:status,
        generating:provider.detectGeneration?.() === true, conversationUrlKind, pageStatus,
        sendButtonState:observation.sendButtonState ?? null,
        stableForMs:Number.isSafeInteger(observation.stableForMs) ? observation.stableForMs : null,
        observedGeneration:typeof observedGeneration === "boolean" ? observedGeneration : null,
        lastDomMutationAgeMs:Number.isSafeInteger(lastDomMutationAt) ? Math.max(0,Date.now()-lastDomMutationAt) : null,
        lastTextChangeAgeMs:Number.isSafeInteger(lastTextChangeAt) ? Math.max(0,Date.now()-lastTextChangeAt) : null,
        completionSignal:typeof observation.completionSignal === "string" ? observation.completionSignal : null,
        composerPresent:typeof page.composerPresent === "boolean" ? page.composerPresent : null,
        composerEmpty:typeof page.composerEmpty === "boolean" ? page.composerEmpty : null,
        attachmentsPresent:typeof page.attachmentsPresent === "boolean" ? page.attachmentsPresent : null,
        assistantSelectorNodeCount:bounded(providerDiagnostics.assistantSelectorNodeCount),
        assistantSemanticNodeCount:bounded(providerDiagnostics.assistantSemanticNodeCount),
        messageAuthorRoleNodeCount:bounded(providerDiagnostics.messageAuthorRoleNodeCount),
        assistantLikeTestIdNodeCount:bounded(providerDiagnostics.assistantLikeTestIdNodeCount),
        chatMessageTestIdNodeCount:bounded(providerDiagnostics.chatMessageTestIdNodeCount),
        messageTestIdNodeCount:bounded(providerDiagnostics.messageTestIdNodeCount),
        messageIdentityNodeCount:bounded(providerDiagnostics.messageIdentityNodeCount),
        alertNodeCount:bounded(providerDiagnostics.alertNodeCount) };
    } catch {
      return { observedMessageCount:null, observedUserMessageCount:null, observedAssistantMessageCount:null,
        observedAssistantNonemptyCount:null, associatedAssistantCount:null, associationStatus:"UNAVAILABLE", generating:null,
        conversationUrlKind:"UNKNOWN", pageStatus:"UNKNOWN", composerPresent:null, composerEmpty:null, attachmentsPresent:null,
        assistantSelectorNodeCount:null,assistantSemanticNodeCount:null,messageAuthorRoleNodeCount:null,
        assistantLikeTestIdNodeCount:null,chatMessageTestIdNodeCount:null,messageTestIdNodeCount:null,
        messageIdentityNodeCount:null,alertNodeCount:null };
    }
  }
  async function recordFailure(receipt, stage, code) {
    let timer, onAbort;
    try {
      const writer = root.WebBridgeResponseText?.recordResponseFailure;
      if (!writer) throw new Error("RECOVERY_ATTEMPT_WRITER_UNAVAILABLE");
      const write = Promise.resolve().then(() =>
        writer(requirePageProvider().provider, requestId, stage, code, receipt));
      const stopWaiting = new Promise((_, reject) => {
        onAbort = () => reject(new Error("RECOVERY_ATTEMPT_WAIT_CANCELLED"));
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, {once:true});
        timer = setTimeout(() => reject(new Error("RECOVERY_ATTEMPT_WRITE_TIMEOUT")), FAILURE_RECORD_WAIT_MS);
      });
      const result = await Promise.race([write, stopWaiting]);
      if (result?.status === "UNCONFIRMED") {
        contentTrace("response-attempt-write-unconfirmed",{requestId,stage,code,recordStatus:"UNCONFIRMED"});
      }
    } catch (error) {
      const recordCode = typeof error?.message === "string" && /^RECOVERY_ATTEMPT_[A-Z_]+$/u.test(error.message)
        ? error.message : "RECOVERY_ATTEMPT_TRANSPORT_FAILED";
      const recordStatus = ["RECOVERY_ATTEMPT_WRITER_UNAVAILABLE","RECOVERY_ATTEMPT_WRITE_FAILED"].includes(recordCode)
        ? "FAILED" : "UNCONFIRMED";
      // The existing event also reports transport errors; status describes persistence certainty.
      contentTrace("response-attempt-write-failed",{requestId,stage,code,recordCode,recordStatus});
    } finally {
      clearTimeout(timer);
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
  }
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
      stage = "PAGE_READY";
      if (expected.pendingUser) {
        const issue = requirePageContract().pageIssue?.();
        if (issue) throw new ContentContractError(issue,"Provider error visible while observing the submitted message.");
      }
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
      recordStage("PAGE_READY");
      const messages = messageSnapshot();
      stage = "ASSOCIATION";
      recordStage("ASSOCIATION");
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
        if (assistantElement !== candidate.element || assistantId !== candidate.id) {
          lastTextChangeAt = Date.now();
          observedGeneration = false;
        }
        assistantId = candidate.id;
        stage = "COMPLETION";
        assistantElement = candidate.element;
        virtualizedUser ||= association.virtualizedUser;
        virtualizedAssociationConfirmed ||= association.virtualizedAssociationConfirmed === true;
        const text = elementText(assistantElement);
        if (text !== lastText) {
          lastText = text;
          lastTextChangeAt = Date.now();
        }
      }

      const stopVisible = requirePageContract().detectGeneration();
      if (stopVisible && association.status === "MATCHED") observedGeneration = true;
      if (wasGenerating && !stopVisible) lastTextChangeAt = Date.now();
      wasGenerating = stopVisible;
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
      if (stopVisible || !sendConfirmed || association.status !== "MATCHED") lastTextChangeAt = Date.now();
      const stable = association.status === "MATCHED" && assistantElement?.isConnected !== false && assistantId
        && lastText
        && Date.now() - lastTextChangeAt >= stableMs
        && Date.now() - lastDomMutationAt >= stableMs;
      let completionSignal = stable && requirePageContract().assistantCompletion?.(assistantElement);
      if (completionSignal === "AWAIT_COPY_CONFIRMATION" && observedGeneration) completionSignal = "GENERATION_ENDED";
      timeline?.sample();
      observation = { decisionAt:Date.now(), stopButtonVisible:stopVisible, sendButtonState:sendState.state,
        composerPresent:page.composerPresent, completionSignal:completionSignal || null,
        stableForMs:Math.min(Date.now() - lastTextChangeAt, Date.now() - lastDomMutationAt),
        associationStatus:association.status };
      if (assistantId) recordStage("COMPLETION");
      // stableForMs is elapsed stall age, not progress. Keep it diagnostic-only.
      const progressState = JSON.stringify({ text:lastText, generating:stopVisible,
        sendButtonState:sendState.state,
        completionSignal:completionSignal || null });
      if (association.status === "MATCHED" && assistantId && lastText && progressState !== lastProgressDigest) {
        lastProgressDigest = progressState;
        deadline = Date.now() + timeoutMs;
      }
      if (!expected.pendingUser && association.status === "MATCHED" && assistantId && lastText && Date.now() - lastProgressAt >= 500) {
        lastProgressAt = Date.now();
        void chrome.runtime.sendMessage({ type:"agent.progress", requestId, payload:{ text:lastText,
          evidence:{ documentId:DOCUMENT_ID, frameId:FRAME_ID, userMessageId:userMessage.id,
            assistantMessageId:assistantId, conversationUrl:canonicalConversationUrl(location.href) },
          completion:{ generating:stopVisible, sendButtonState:sendState.state,
            stableForMs:observation.stableForMs, completionSignal:completionSignal || null } } }).catch(() => {});
      }
      if (stable && !stopVisible && sendConfirmed
        && (!requirePageContract().assistantCompletion || (completionSignal && completionSignal !== "AWAIT_COPY_CONFIRMATION"))) {
        const confidence = virtualizedUser && !virtualizedAssociationConfirmed
          ? "HEURISTIC"
          : "CONFIRMED_BY_UI_STATE";
        observation.responseAssociation = virtualizedUser
          ? virtualizedAssociationConfirmed ? "VIRTUALIZED_USER_LAST_ASSISTANT" : "VIRTUALIZED_USER_HEURISTIC"
          : "DIRECT_DOM_ORDER";
        const documentUrl = location.href;
        const rules = requirePageContract().bodyRules;
        const usedVersion = rules?.version();
        stage = captureObservedResponse ? "RESPONSE_ACCESS" : "COPY";
        recordStage(stage);
        const access = captureObservedResponse ?? captureProviderResponseText;
        const providerCopy = await access(requestId, expected, assistantId, assistantElement);
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        if (location.href !== documentUrl) throw new ContentContractError("WEB_DOCUMENT_CHANGED", "Conversation changed during copy.");
        const latest = locateAssociatedAssistant(messageSnapshot(), expected, userMessage.id,
          baselineAssistantIds, baselineUserIds, baselineUserElements);
        if (latest.status !== "MATCHED" || latest.message.id !== assistantId || latest.message.element !== assistantElement
          || assistantElement.isConnected === false || elementText(assistantElement) !== lastText
          || requirePageContract().detectGeneration()
          || (requirePageContract().assistantCompletion && !requirePageContract().assistantCompletion(assistantElement))) {
          lastTextChangeAt = Date.now();
          await sleep(250, signal);
          continue;
        }
        const finalText = providerCopy.text ?? lastText;
        if (!captureObservedResponse && rules && !virtualizedUser && providerCopy.source === "PROVIDER_COPY_BUTTON" && providerCopy.text) {
          void rules.observe(assistantElement, providerCopy, requestId, usedVersion)
            .then(result => {
              if (result?.status === "UNCONFIRMED") contentTrace("response-rule-observation-unconfirmed", { requestId });
            }).catch(() => contentTrace("response-rule-observation-failed", { requestId }));
        }
        lastText = finalText;
        observation.responseTextSource = providerCopy.source;
        if (providerCopy.accessMethod) observation.responseTextAccess = providerCopy.accessMethod;
        if (providerCopy.fingerprint) observation.responseFingerprint = providerCopy.fingerprint;
        else observation.responseTextUnavailable = providerCopy.unavailable;
        timeline?.freeze(finalText, observation);
        stage = "EVIDENCE";
        recordStage("EVIDENCE");
        const decisionEvidence = await capture("COMPLETED");
        const verification = {
          association:virtualizedUser ? "HEURISTIC" : "EXACT",
          completion:"CONFIRMED",
          source:providerCopy.source === "PROVIDER_COPY_BUTTON" ? "PROVIDER_COPY"
            : providerCopy.source === "DOM_TEXT_ONLY" ? "DOM_ONLY" : "OBSERVED",
          persistence:decisionEvidence?.status ?? "UNAVAILABLE",
        };
        const sameObservedBody = captureObservedResponse
          ? !requirePageContract().readResponseAccess : providerCopy.text == null;
        if (!timeline && sameObservedBody && decisionEvidence?.status === "PERSISTED") watchCompletedResponse({ requestId, assistantId,
          userMessage, extracted:finalText, documentUrl, previousCaptureId:decisionEvidence.captureId });
        if (decisionEvidence?.status === "FAILED") await recordFailure(decisionEvidence,"EVIDENCE",
          decisionEvidence.code ?? "EVIDENCE_CAPTURE_UNAVAILABLE");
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
            userMessageIdentity:userMessage.identity ?? null,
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
            verification,
            ...(decisionEvidence ? { decisionEvidence } : {}),
            responseTextSource:providerCopy.source,
            ...(providerCopy.accessMethod ? {responseTextAccess:providerCopy.accessMethod} : {}),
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
    const blockedBy = computeBlockedBy();
    try { error.details = { ...(error.details ?? {}), stageHistory:stageHistory.slice(), lastSafeStage,
      blockedBy, currentStage:stage }; } catch { /* Keep immutable errors intact. */ }
    contentTrace("turn-failure", { requestId, code:observation.errorCode, currentStage:stage, lastSafeStage, blockedBy });
    const receipt = await capture("UNCONFIRMED");
    if (receipt) contentTrace("decision-evidence-unconfirmed", { requestId, code:receipt.code ?? receipt.status });
    await recordFailure(receipt,stage,String(observation.errorCode));
    throw error;
  } finally {
    observer.disconnect();
  }

  observation.errorCode = settlingRoot ? "UI_CONTRACT_CHANGED" : assistantId ? "AMBIGUOUS_COMPLETION" : "RESPONSE_TIMEOUT";
  const blockedBy = computeBlockedBy();
  contentTrace("turn-failure", { requestId, code:observation.errorCode, currentStage:stage, lastSafeStage, blockedBy });
  timeline?.finish(observation.errorCode);
  const receipt = await capture("UNCONFIRMED");
  if (receipt) contentTrace("decision-evidence-unconfirmed", { requestId, code:receipt.code ?? receipt.status });
  await recordFailure(receipt,settlingRoot ? "PAGE_READY" : assistantId ? "COMPLETION" : "ASSOCIATION",observation.errorCode);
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
      responseObservation:responseObservation(),
      stageHistory:stageHistory.slice(), lastSafeStage, blockedBy:computeBlockedBy(),
      currentStage:stage,
      ...selectedSelectorEvidence(),
    },
  );
};
  };
})(globalThis);
