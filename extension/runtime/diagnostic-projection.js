(function registerDiagnosticProjection(root) {
if (root.WebBridgeDiagnosticProjection) return;
const TEXT = new Set(("name code flow stage provider selectorVersion runtimeVersion extensionVersion extensionId sendControlState sendControlSelector pageIssueSignal pageVisibilityState associationStatus conversationUrlKind "
+ "sessionId runId preparationId deliveryId blockingDeliveryId currentDeliveryId activeRequestId documentId chromeDocumentId contentDocumentId composerState "
+ "expectedSessionId expectedRunId blockingSessionId blockingRunId persistedDocumentId expectedDocumentId observedDocumentId "
+ "userMessageId observedMessageId assistantMessageId originalAssistantMessageId observedAssistantMessageId expectedUrl observedUrl expectedId observedId "
+ "conversationId conversationUrl observedConversationUrl canonicalUrl pageUrl tabUrl url urlType requestedUrlType responseUrlType transportStatus firstFailureStage bindingStatus observedBindingStatus "
+ "state lifecycle processingState status pageStatus originalCode selector tagName display visibility role contentEditable "
+ "reason dispatchStatus expectedBodySha256 observedBodySha256 inlineProjectionSha256 observedBodySource observedDiffSha256 expectedComposerBodySha256 observedComposerBodySha256 composerBodySource fallbackReason authenticationSignal readyState visibilityState causeCode causeName operation result actionId requestId bindingId mode matchStatus persistedUrl persistedConversationId controlLabel testId elementId").split(" "));
const SELECTORS = new Set("composer sendButton stopButton message messageContainer messageContent".split(" "));
const BINDING = new Set("sessionId runId conversationUrl conversationId tabId windowId bindingStatus documentId frameId requestedDocumentId responseDocumentId".split(" "));
const FLAGS = new Set(("ok ready busy generating composerPresent composerEmpty attachmentsPresent responded injectionAttempted missingReceiver requireComposer "
+ "browserDispatchStarted sendAttempted promptExpanded composerBodyMatches inlineProjectionMatches messageSnapshotExact messageSnapshotNewlinesNormalized messageDomExact messageDomTrimmedExact messageInnerTextNewlinesNormalized messageSnapshotDomExact unsent deliveryReserved contentDispatchStarted extensionBusy pageBusy pageReachable reloadRequired "
+ "acceptedByVisibility connected disabled ariaDisabled readOnly editable inForm inMain selected hasFocus pageHasFocus documentMatches excludedAncestor composerVisibleTextPresent composerDomTextPresent attachmentFormChanged navigationInProgress sendControlNativeDisabled sendControlAriaDisabled sendControlMatchesComposer").split(" "));
const NUMBERS = new Set(("tabId windowId frameId persistedTabId storedTabId expectedTabId expectedFrameId observedTabId observedMessageCount observedUserMessageCount observedAssistantMessageCount observedAssistantNonemptyCount associatedAssistantCount assistantSelectorNodeCount assistantSemanticNodeCount messageAuthorRoleNodeCount assistantLikeTestIdNodeCount chatMessageTestIdNodeCount messageTestIdNodeCount messageIdentityNodeCount alertNodeCount sendControlMatchCount sendControlScopedMatchCount attachmentDiffChipCount attachmentInstructionsChipCount attachmentProgressIndicatorCount attachmentBusyIndicatorCount "
+ "stageStartedAt stageEndedAt expectedTextLength observedTextLength expectedBodyUtf8Bytes observedBodyUtf8Bytes inlineProjectionUtf8Bytes inlineCodeCount observedDiffUtf8Bytes expectedComposerBodyUtf8Bytes observedComposerBodyUtf8Bytes structuredTextLength domTextLength firstDifferenceOffset firstDifferenceExpectedCodePoint firstDifferenceObservedCodePoint messageSnapshotLength messageDomLength timeoutMs pingAttempts rootCount count matched visible width height eligible attachmentExpectedCount attachmentConfirmedCount attachmentMissingCount attachmentAmbiguousCount requestedTabId responseTabId").split(" "));
const OBJECTS = new Set(("pageState transport details evidence responseObservation cause causeDetails readiness lastReadiness inspectionError lastInspectionError "
+ "diagnostics composerFallback selectorsUsed originalError expected observed requested persisted page binding copyCheck").split(" "));
const ARRAYS = new Set(("composerSelectors editableCandidates samples rootTabs candidates controls ancestors failedChecks").split(" "));

const FAILED_CHECKS = new Set(["COMPOSER_REPLACED", "COMPOSER_TEXT_CHANGED", "SEND_CONTROL_REPLACED", "SEND_CONTROL_DISABLED"]);

function own(value, key) {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && "value" in descriptor) return descriptor.value;
    return undefined;
  }
  catch { return undefined; }
}

// Copy bounded data while ignoring application-defined accessors and toJSON.
const SUMMARY = Object.freeze({
  UI_CONTRACT_CHANGED: "Web page controls are unavailable or changed. Inspect structured page diagnostics.",
  ROOT_TAB_QUERY_FAILED: "Chrome could not list tabs in the connected profile.",
  ROOT_TAB_NOT_FOUND: "Open a provider start tab in the connected Chrome profile.",
  ROOT_WINDOW_SELECTION_REQUIRED: "Select the Chrome window in which to open the start tab.",
  BROWSER_SCOPE_UNCONFIRMED: "The extension could not verify the requested Chrome window or conversation.",
  WEB_TAB_INVENTORY_CHANGED: "Chrome tabs changed during verification. Check the intended tab again.",
  CONTENT_SCRIPT_UNAVAILABLE: "The content script did not respond on the selected tab.",
  WEB_DOCUMENT_CHANGED: "The bound Web document changed. Prepare the session again.",
  AMBIGUOUS: "The matching Web conversation cannot be uniquely identified.",
  WEB_TAB_SELECTION_REQUIRED: "Select the matching Web conversation tab; no prompt has been sent.",
  EXTENSION_RUNTIME_STALE: "Reload the extension; another delivery owner was preserved.",
  CONTENT_SCRIPT_TIMEOUT: "Content readiness timed out. Inspect structured readiness diagnostics.",
  DELIVERY_RECOVERY_UNCONFIRMED: "The original delivery conversation could not be confirmed.",
  TURN_INTERRUPTED: "The Web operation was interrupted.",
});
function diagnosticSummary(code) {
  return typeof code === "string" && Object.hasOwn(SUMMARY, code) ? SUMMARY[code] : "Web operation failed. Inspect the error code and structured diagnostics.";
}
function projectDiagnostics(value) {
  let nodes = 256, chars = 16000;
  const ancestors = new WeakSet();
  function string(value) {
    const clipped = value.slice(0, Math.min(2048, chars)); chars -= clipped.length; return clipped;
  }
  function copy(value, depth, schema = null) {
    if (depth > 10 || --nodes < 0 || !value || typeof value !== "object" || ancestors.has(value)) return null;
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        const result = [];
        const length = Math.min(32, own(value, "length") ?? 0);
        for (let i = 0; i < length && nodes > 0; i++) {
          const item = own(value, String(i));
          if (schema === "failedChecks") {
            --nodes;
            if (typeof item === "string" && FAILED_CHECKS.has(item) && item.length <= chars) result.push(string(item));
          } else result.push(copy(item, depth + 1));
        }
        return result;
      }
      const result = {};
      for (const key of schema === "selectorsUsed" ? SELECTORS : ["requested", "persisted"].includes(schema) ? BINDING : new Set([...TEXT, ...FLAGS, ...NUMBERS, ...OBJECTS, ...ARRAYS, "message"])) {
        if (nodes <= 0) break;
        const item = own(value, key);
        if (item === undefined) continue;
        --nodes;
        if (item === null) result[key] = null;
        else if (key === "copyCheck") {
          const stage = own(item, "stage"), reason = own(item, "reason");
          if ([stage, reason].every(code => typeof code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(code))) result[key] = {stage, reason};
        }
        else if (schema !== "selectorsUsed" && key === "message") result[key] = string(diagnosticSummary(own(value, "code")));
        else if ((schema === "selectorsUsed" || TEXT.has(key)) && typeof item === "string") result[key] = string(item);
        else if (FLAGS.has(key) && typeof item === "boolean") result[key] = item;
        else if (NUMBERS.has(key) && typeof item === "number" && Number.isFinite(item)) result[key] = item;
        else if (OBJECTS.has(key) && typeof item === "object" && !Array.isArray(item)) result[key] = copy(item, depth + 1, key);
        else if (ARRAYS.has(key) && Array.isArray(item)) result[key] = copy(item, depth + 1, key);
      }
      return result;
    } catch { return null; }
    finally { ancestors.delete(value); }
  }
  return copy(value, 0);
}

function projectedError(error, fallback = "WEB_FAILED") {
  const result = projectDiagnostics(error) ?? {};
  return { code:result.code || fallback, message:diagnosticSummary(result.code || fallback),
    details:result.details ?? result.evidence ?? null };
}


// Never store browser exception messages or untrusted string codes.
function copyExceptionReason(error) {
  switch (error?.name) {
    case "AbortError": return "ABORTED";
    case "TimeoutError": return "TIMEOUT";
    case "NotAllowedError": return "NOT_ALLOWED";
    case "SecurityError": return "SECURITY_ERROR";
    case "TypeError": return "TYPE_ERROR";
    case "InvalidStateError": return "INVALID_STATE";
  }
  return "THREW";
}
root.WebBridgeDiagnosticProjection = Object.freeze({ copyExceptionReason, projectDiagnostics, projectedError, diagnosticSummary });
})(globalThis);
