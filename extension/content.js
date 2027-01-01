(function initializeContentRuntime(root) {
// Reinjection shares the listener, document token and active job in this world.
if (root.ChatGptBridgeContentRuntime) return;
const manualFollowup = globalThis.ChatGptBridgeManualFollowup;
const pageProviders = globalThis.WebBridgePageProviders;
let currentJob = null;
function contentTrace(event, details = {}) {
  console.info(`[bridge:trace:content:${event}]`, { at: new Date().toISOString(), ...details });
}
// A content-script document token, not a Chrome navigation documentId.
const DOCUMENT_ID = crypto.randomUUID();
const RUNTIME_VERSION = chrome.runtime.getManifest?.().version ?? null;
const FRAME_ID = window === window.top ? 0 : null;

function assertExpectedDocument(payload) {
  if (payload?.expectedDocumentId !== DOCUMENT_ID || payload?.expectedFrameId !== 0 || FRAME_ID !== 0) {
    throw new ContentContractError("WEB_DOCUMENT_CHANGED", "The bound Web provider document changed; prepare the session again.");
  }
}

class ContentContractError extends Error {
  constructor(code, message, evidence = null) {
    super(message);
    this.name = "ContentContractError";
    this.code = code;
    this.evidence = evidence;
  }
}

function requirePageProvider() {
  const provider = pageProviders?.resolve?.(location.href) ?? null;
  if (!provider) {
    throw new ContentContractError("UI_CONTRACT_CHANGED", "No registered Web page provider matches this document.");
  }
  return provider;
}

function requirePageContract() {
  const provider = requirePageProvider();
  provider.assertContract();
  return provider;
}

function selectedSelectorEvidence() {
  try {
    return requirePageProvider().evidence();
  } catch {
    return { selectorVersion:null, selectorsUsed:{} };
  }
}

function canonicalConversationUrl(value) {
  return requirePageProvider().canonicalizeUrl(value);
}

function conversationIdFromUrl(value) {
  return requirePageProvider().conversationIdFromUrl(value);
}

function inspectPageState() {
  return requirePageContract().inspectPageState();
}

function assertExpectedConversation(expectedUrl, expectedId) {
  const observed = requirePageProvider().readConversationIdentity();
  if (observed.conversationUrl !== expectedUrl || observed.conversationId !== expectedId) {
    throw new ContentContractError(
      "MANUAL_INTERVENTION_DETECTED",
      "The bound Web provider tab changed to a different conversation.",
      {
        reason: "CONVERSATION_CHANGED",
        expectedUrl,
        observedUrl: observed.conversationUrl,
        expectedId,
        observedId: observed.conversationId,
      },
    );
  }
}

function messageSnapshot() {
  const provider = requirePageContract();
  return provider.readMessages().map(message => ({...message,
    identity:{ ...(message.identity ?? provider.identifyMessage?.(message.container ?? message.element)
      ?? {id:message.id, kind:"UNAVAILABLE", source:null}),
      provider:provider.provider, contentScriptInstanceId:DOCUMENT_ID }}));
}

// Count adapter rows, not repeated search tokens inside a node.
function selectQueryPair(messages, expectedId) {
  if (!expectedId) return null;
  const matches = messages.filter(m => m.id === expectedId);
  if (matches.length !== 1) return null;
  const user = matches[0], index = messages.indexOf(user), assistant = messages[index + 1];
  if (user.role !== "user" || assistant?.role !== "assistant" || assistant.id === expectedId
    || ![user,assistant].every(m => m.id && m.identity?.kind === "PROVIDER_STABLE" && m.identity.id === m.id)
    || messages.filter(m => m.id === assistant.id).length !== 1) return null;
  const turn = m => m.element?.closest?.("[data-content-search-turn-key]");
  const owner = turn(user);
  if (owner || turn(assistant) || messages.length > 2) {
    if (!owner || owner !== turn(assistant) || owner.dataset.contentSearchTurnKey !== expectedId
      || messages.filter(m => turn(m)?.dataset.contentSearchTurnKey === expectedId).length !== 2) return null;
  }
  return {user, assistant, index};
}

function elementText(element) {
  return requirePageContract().extractAssistantResponse(element);
}

// Execution contract: the associated assistant identity must still be the same.
// The page adapter decides how to access its observable body.
async function captureObservedResponse(requestId, expected, assistantMessageId, element) {
  const matches = messageSnapshot().filter(message => message.role === "assistant" && message.id === assistantMessageId);
  if (matches.length !== 1 || matches[0].element !== element || element.isConnected === false) {
    throw new ContentContractError("AMBIGUOUS_COMPLETION", "The associated response is no longer accessible.");
  }
  const provider = requirePageContract();
  const pageUrl = location.href;
  const result = provider.readResponseAccess
    ? await provider.readResponseAccess(matches[0], {requestId,expected})
    : {text:elementText(matches[0].element),source:"DOM_TEXT_ONLY",accessMethod:"OBSERVED_BODY"};
  if (typeof result?.text !== "string" || !result.text.trim()) {
    throw new ContentContractError("RESPONSE_BODY_UNAVAILABLE", "The associated response body is unavailable.");
  }
  if (typeof result.accessMethod !== "string" || !result.accessMethod.trim()) {
    throw new ContentContractError("RESPONSE_ACCESS_UNIDENTIFIED", "The response access method is unavailable.");
  }
  const latest = messageSnapshot().filter(message => message.role === "assistant" && message.id === assistantMessageId);
  if (location.href !== pageUrl || latest.length !== 1 || latest[0].element !== element || element.isConnected === false) {
    throw new ContentContractError("AMBIGUOUS_COMPLETION", "The response identity changed during access.");
  }
  return {...result,source:result.source ?? "UNKNOWN"};
}

async function captureProviderResponseText(requestId, expected, assistantMessageId, element) {
  const pageUrl = location.href;
  try {
    const provider = requirePageContract();
    const target = await provider.copyTarget?.(element);
    if (provider.copyTarget && !target) throw new ContentContractError("AMBIGUOUS_COMPLETION", "Response target disappeared.");
    let captured;
    try {
      captured = await chrome.runtime.sendMessage({ type:"agent.captureAssistantResponse", requestId,
      payload:{ turnId:requestId, runId:expected.runId, documentId:DOCUMENT_ID, pageUrl, assistantMessageId, ...(target ? { target } : {}) } });
    } catch (error) {
      if (location.href !== pageUrl) throw new ContentContractError("WEB_DOCUMENT_CHANGED", "Document changed during copy.");
      return { text:null, source:"DOM_TEXT_ONLY", unavailable:error?.code ?? "COPY_TRANSPORT_UNAVAILABLE" };
    }
    const latestTarget = target && await provider.copyTarget(element);
    if (target && (!element.isConnected || latestTarget?.sha256 !== target.sha256
        || JSON.stringify(latestTarget.path) !== JSON.stringify(target.path)
        || JSON.stringify(latestTarget.identity) !== JSON.stringify(target.identity))) {
      throw new ContentContractError("AMBIGUOUS_COMPLETION", "Message changed while copying.", {reason:"ASSISTANT_MESSAGE_CHANGED"});
    }
    if (location.href !== pageUrl || captured?.status === "TAB_CHANGED") {
      throw new ContentContractError("WEB_DOCUMENT_CHANGED", "The response document changed during provider-copy capture.");
    }
    if (captured?.status === "CAPTURED" && typeof captured.body === "string") {
      if (!captured.body.trim()) return { text:null, source:"DOM_TEXT_ONLY", unavailable:"COPY_OUTPUT_EMPTY" };
      const fingerprint = await root.WebBridgeResponseText.utf8Fingerprint(captured.body);
      if (fingerprint.utf8Bytes !== captured.utf8Bytes || fingerprint.sha256 !== captured.sha256) {
        throw new ContentContractError("RESPONSE_COPY_FINGERPRINT_MISMATCH", "Provider copy output did not match its fingerprint.");
      }
      return { text:captured.body, source:captured.source, fingerprint };
    }
    if (["GENERATION_IN_PROGRESS","ASSISTANT_MESSAGE_CHANGED","DOCUMENT_MISMATCH"].includes(captured?.status)) {
      throw new ContentContractError("AMBIGUOUS_COMPLETION", "Copy target changed during capture.", {reason:captured.status});
    }
    return { text:null, source:"DOM_TEXT_ONLY", unavailable:captured?.code ?? captured?.status ?? "COPY_CAPTURE_UNAVAILABLE" };
  } catch (error) {
    if (error instanceof ContentContractError) throw error;
    throw new ContentContractError("RESPONSE_COPY_FAILED", "Response copy or fingerprint failed.",
      { reason:error?.code ?? error?.name ?? "COPY_CAPTURE_UNAVAILABLE" });
  }
}

function sendButtonState() {
  return requirePageContract().findSendControl();
}

async function submitPrompt(text, signal, expected, observe, attachment) {
  const provider = requirePageContract();
  if (attachment && provider.supportsReviewAttachments !== true) {
    throw new ContentContractError("WEB_ATTACHMENT_PROVIDER_UNSUPPORTED", "The selected page provider does not support review file attachments.");
  }
  const assertCanMutate = () => {
    assertExpectedDocument(expected);
    assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
  };
  await provider.submitPrompt(text, signal, { assertCanMutate, observe, attachment,
    attemptId:expected?.controllerMessageId, reuseDraft:expected?.reuseDraft });
}

async function inspectDownloadedAttachment(message, attachment, expected) {
  const deadline = Date.now() + 4_000;
  const unavailable = code => ({ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"UNAVAILABLE", code,
    turnId:expected.controllerMessageId, conversationId:conversationIdFromUrl(location.href),
    userMessageId:message.id, fileName:attachment.fileName });
  let lastError = "ATTACHMENT_DOWNLOAD_LINK_NOT_FOUND";
  do {
    // Scope every lookup to this exact user-message container. Never borrow a same-name file from another turn.
    const links = [...(message.container?.querySelectorAll?.("a[href]") ?? [])].filter(anchor => {
      const label = [anchor.download, anchor.getAttribute("aria-label"), anchor.title, anchor.textContent]
        .filter(Boolean).join(" ");
      let urlName = "";
      try { urlName = decodeURIComponent(new URL(anchor.href, location.href).pathname.split("/").at(-1)); } catch {}
      return label.includes(attachment.fileName) || urlName === attachment.fileName;
    });
    if (links.length > 1) return unavailable("ATTACHMENT_DOWNLOAD_LINK_AMBIGUOUS");
    if (links.length === 1) {
      try {
        const response = await fetch(links[0].href, { credentials:"include", cache:"no-store", signal:AbortSignal.timeout(2_000) });
        if (response.ok) {
          const bytes = new Uint8Array(await response.arrayBuffer());
          const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          const sha256 = [...digest].map(value => value.toString(16).padStart(2, "0")).join("");
          return { source:"CHATGPT_MESSAGE_DOWNLOAD", status:bytes.length === attachment.utf8Bytes && sha256 === attachment.sha256
              ? "BYTES_MATCHED" : "BYTES_MISMATCHED",
            code:null, turnId:expected.controllerMessageId, conversationId:conversationIdFromUrl(location.href),
            userMessageId:message.id, fileName:attachment.fileName, utf8Bytes:bytes.length, sha256 };
        }
        lastError = "ATTACHMENT_DOWNLOAD_HTTP_FAILED";
      } catch { lastError = "ATTACHMENT_DOWNLOAD_FAILED"; }
    }
    if (Date.now() < deadline) await sleep(200);
  } while (Date.now() < deadline);
  const download = await chrome.runtime.sendMessage({ type:"agent.captureChatGPTAttachment",
    requestId:expected.controllerMessageId, payload:{
      runId:expected.runId, turnId:expected.controllerMessageId, documentId:expected.expectedDocumentId,
      conversationUrl:expected.expectedConversationUrl ?? canonicalConversationUrl(location.href),
      conversationId:expected.expectedConversationId ?? conversationIdFromUrl(location.href),
      userMessageId:message.id, fileName:attachment.fileName, utf8Bytes:attachment.utf8Bytes, sha256:attachment.sha256,
    } }).catch(() => null);
  if (download?.source === "CHATGPT_MESSAGE_DOWNLOAD") return download;
  return unavailable(lastError);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const finish = () => { signal?.removeEventListener("abort", abort); resolve(); };
    const timer = setTimeout(finish, ms);
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function parseMarkers(text) {
  const value = String(text);
  const controller = [...value.matchAll(/^\[controller_message_id:([^\]\r\n]+)\]$/gm)];
  const run = [...value.matchAll(/^\[run_id:([^\]\r\n]+)\]$/gm)];
  return controller.length === 1 && run.length === 1
    ? { controllerMessageId: controller[0][1], runId: run[0][1] }
    : null;
}

function literalUserText(message) {
  const code = message.element?.querySelectorAll?.("pre code");
  const blocks = code?.length ? code : message.element?.querySelectorAll?.("pre");
  if (blocks?.length !== 1) return undefined;
  // Remove only the LF separating the body from its closing fence.
  return blocks[0].textContent?.replace(/\n$/u, "");
}

function reviewBody(text, range) {
  if (range === undefined) return undefined;
  const { start, end } = range ?? {};
  if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start > 0 && end > start && end < text.length) {
    const fence = text.slice(end).match(/^\n(`{3,})$/u)?.[1];
    if (fence && text.slice(0, start).endsWith("\n" + fence + "text\n")) return text.slice(start, end);
  }
  throw new ContentContractError("INVALID_DELIVERY", "Invalid review body range.");
}

async function plainMismatchEvidence(message, expected, expanded) {
  const literal = expected.literalReview === undefined ? undefined : literalUserText(message),
    expectedText = literal === undefined ? expected.plainText : expected.literalReview;
  const observedText = literal ?? message.element?.innerText ?? message.element?.textContent ?? message.text ?? "";
  const comparison = await root.WebBridgeResponseText.mismatchComparison(message, expected, expanded,
    requirePageContract(), expectedText, observedText, literal);
  contentTrace("plain-prompt-comparison", {messageId:message.id, ...comparison});
  return comparison;
}

function matchedPlainUserText(message, expected) {
  for (const [source,text] of root.WebBridgeResponseText.promptBodies(message)) {
    if (expected.attachment && source === "MESSAGE_SNAPSHOT") continue;
    if (source === "MESSAGE_STRUCTURED" && !expected.runId?.startsWith("query_")) continue;
    if (text === expected.plainText) return {text,source};
  }
  if (expected.runId?.startsWith("query_")) return root.WebBridgeResponseText.copiedPrompt(message, expected);
  if (expected.literalReview !== undefined) {
    const text = literalUserText(message);
    if (text === expected.literalReview) return { text, source:"LITERAL_CODE" };
  }
  const { messageBodyText, textBlock, diffText } = root.WebBridgeResponseText;
  const text = messageBodyText(message.element) || message.text;
  const block = textBlock(text);
  if (block && block === textBlock(expected.plainText) && diffText(text) === diffText(expected.plainText)) {
    return { text, source:"MESSAGE_TEXT_BLOCK", block };
  }
  return null;
}

function isExpectedUser(message, expected) {
  if (message.role !== "user") return false;
  if (expected.plainText !== undefined) {
    return matchedPlainUserText(message, expected) !== null;
  }
  const markers = parseMarkers(message.text);
  return markers?.controllerMessageId === expected.controllerMessageId
    && markers?.runId === expected.runId;
}

async function waitForControlledUserMessage(expected, baseline, signal) {
  const deadline = Date.now() + 15_000;
  let lastMessages = baseline;
  let expandedUserId = null;
  let pendingMismatch;
  let mismatchDeadline, copyAttempted = false;
  const baselineUserIds = new Set(baseline.filter((message) => message.role === "user").map((message) => message.id));
  const baselineUserElements = new Set(
    baseline.filter((message) => message.role === "user").map((message) => message.element),
  );
  while (Date.now() < deadline) {
    assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
    const messages = messageSnapshot();
    lastMessages = messages;
    const matches = messages.filter((message) => isExpectedUser(message, expected)
      && (expected.plainText === undefined || (!baselineUserElements.has(message.element)
        && (!message.id || !baselineUserIds.has(message.id)))));
    if (matches.length > 1) {
      throw new ContentContractError("AMBIGUOUS_PROMPT_BINDING", "The controlled prompt appears more than once.");
    }
    const unexpectedUsers = messages.filter((message) => (
      message.role === "user"
      && !baselineUserElements.has(message.element)
      && (!message.id || !baselineUserIds.has(message.id))
      && !isExpectedUser(message, expected)
    ));
    const unexpected = unexpectedUsers[0];
    if (unexpected) {
      const plainTextMismatch = expected.plainText !== undefined;
      const singlePlainUser = plainTextMismatch && unexpected.id && unexpectedUsers.length === 1 && !matches.length;
      if (singlePlainUser && (!pendingMismatch || pendingMismatch.id === unexpected.id)) {
        mismatchDeadline ??= Date.now() + 1500;
        pendingMismatch = unexpected;
        if (expandedUserId === null && requirePageProvider().expandUserMessage?.(unexpected)) {
          expandedUserId = unexpected.id;
        }
        if (Date.now() >= mismatchDeadline && !copyAttempted && !baseline.length) {
          copyAttempted = true;
          if (await root.WebBridgeResponseText.confirmSubmittedCopy(unexpected, expected, requirePageContract(), DOCUMENT_ID)) continue;
          // Observe only this stable submission. It remains a mismatch even if
          // the assistant finishes. Never relax isExpectedUser for other jobs.
          if (expected.observeMismatch && unexpected.identity?.kind === "PROVIDER_STABLE"
            && unexpected.identity.id === unexpected.id && unexpected.element?.isConnected !== false) {
            expected.pendingUser = {id:unexpected.id,element:unexpected.element,text:unexpected.text,
              body:unexpected.element.textContent,inner:unexpected.element.innerText};
            expected.mismatch = {reason:"PLAIN_PROMPT_BODY_MISMATCH",observedMessageId:unexpected.id,
              ...(expected.copyCheck ? {copyCheck:expected.copyCheck} : {}),
              ...await plainMismatchEvidence(unexpected,expected,expandedUserId === unexpected.id)};
            // Record the boundary before waiting for the page. Only comparison
            // metadata goes to diagnostics, never the draft or the response.
            void chrome.runtime.sendMessage({type:"agent.queryMismatch",requestId:expected.controllerMessageId,
              payload:{runId:expected.runId,documentId:DOCUMENT_ID,comparison:expected.mismatch}}).catch(()=>{});
            if (!expected.unreviewedCopy && expected.mismatch.observedBodySource === "USER_MESSAGE_TEXT") {
              const {inner,body,text} = expected.pendingUser;
              expected.domReview = {source:"USER_MESSAGE_TEXT",text:inner ?? body ?? text,
                userMessageId:unexpected.id,turnId:expected.controllerMessageId,runId:expected.runId,
                sha256:expected.mismatch.observedBodySha256,utf8Bytes:expected.mismatch.observedBodyUtf8Bytes};
            }
            return unexpected;
          }
        }
        if (expandedUserId === unexpected.id || Date.now() < mismatchDeadline) {
          await sleep(200, signal);
          continue;
        }
      }
      throw new ContentContractError(
        plainTextMismatch ? "PLAIN_PROMPT_MISMATCH" : "MANUAL_INTERVENTION_DETECTED",
        plainTextMismatch
          ? "A new user message appeared, but its text does not match the requested plain-text prompt."
          : "A manual user message appeared while the controlled prompt was being submitted.",
        { reason: plainTextMismatch ? "PLAIN_PROMPT_BODY_MISMATCH" : "UNEXPECTED_USER_MESSAGE_DURING_SUBMIT",
          observedMessageId: unexpected.id,
          ...(expected.copyCheck ? {copyCheck:expected.copyCheck} : {}),
          ...(expected.expectedConversationId ? {
            observedId:expected.expectedConversationId, observedUrl:expected.expectedConversationUrl,
          } : {}),
          ...(plainTextMismatch ? await plainMismatchEvidence(unexpected, expected, expandedUserId === unexpected.id) : {}) },
      );
    }
    if (matches.length === 1) {
      if (!matches[0].id || (pendingMismatch && matches[0].id !== pendingMismatch.id)) {
        throw new ContentContractError(
          "AMBIGUOUS_PROMPT_BINDING",
          "The controlled user message has no consistent DOM message ID.",
        );
      }
      const [match] = matches;
      if (expected.plainText === undefined) return match;
      const observed = matchedPlainUserText(match, expected);
      if (!observed) throw new ContentContractError("PLAIN_PROMPT_MISMATCH", "The submitted message changed.");
      const { text, source } = observed;
      const expectedText = source === "LITERAL_CODE" ? expected.literalReview : expected.plainText;
      const [expectedBody, submittedBody, submittedDiff] = await Promise.all([
        requirePageContract().utf8Fingerprint(expectedText),
        observed.approval ?? requirePageContract().utf8Fingerprint(text),
        observed.approval ? null : requirePageContract().receivedDiff(text),
      ]);
      const block = observed.block ? await requirePageContract().utf8Fingerprint(observed.block) : null;
      return { ...match, text, submissionEvidence:{
        ...(block ? { textBlock:block } : {}),
        expectedBodySha256:expectedBody.sha256, expectedBodyUtf8Bytes:expectedBody.utf8Bytes,
        submittedBodySha256:submittedBody.sha256, submittedBodyUtf8Bytes:submittedBody.utf8Bytes,
        submittedBodyMatches:expectedBody.sha256 === submittedBody.sha256 && expectedBody.utf8Bytes === submittedBody.utf8Bytes,
        submittedBodySource:source,
        ...(observed.approval ? {promptApproval:observed.approval} : {}),
        ...(submittedDiff ? { submittedDiffSha256:submittedDiff.sha256, submittedDiffUtf8Bytes:submittedDiff.utf8Bytes } : {}),
      } };
    }
    await sleep(200, signal);
  }
  if (pendingMismatch) {
    throw new ContentContractError("PLAIN_PROMPT_MISMATCH",
      "The observed user message did not match the requested plain-text prompt.",
      { reason:"PLAIN_PROMPT_BODY_MISMATCH", observedMessageId:pendingMismatch.id,
        ...(expected.copyCheck ? {copyCheck:expected.copyCheck} : {}),
        observedId:expected.expectedConversationId, observedUrl:expected.expectedConversationUrl,
        ...await plainMismatchEvidence(pendingMismatch, expected, expandedUserId !== null) });
  }
  throw new ContentContractError(
    "MESSAGE_SEND_FAILED",
    "The controlled user message was not observed after send.",
    {
      conversationUrl: canonicalConversationUrl(location.href),
      observedMessageCount: lastMessages.length,
      observedUserCount: lastMessages.filter((message) => message.role === "user").length,
      observedAssistantCount: lastMessages.filter((message) => message.role === "assistant").length,
      ...selectedSelectorEvidence(),
    },
  );
}

function locateAssociatedAssistant(
  messages,
  expected,
  userMessageId,
  baselineAssistantIds,
  baselineUserIds,
  baselineUserElements,
) {
  if (expected.pendingUser) {
    const p = expected.pendingUser, [u,a] = messages;
    if (!u || u.role !== "user" || u.id !== p.id || u.identity?.kind !== "PROVIDER_STABLE"
      || u.identity.id !== p.id || u.element !== p.element || u.element.isConnected === false
      || u.text !== p.text || u.element.textContent !== p.body || u.element.innerText !== p.inner
      || messages.length > 2 || (a && (a.role !== "assistant" || !a.id || a.id === p.id))) {
      return {status:"AMBIGUOUS"};
    }
    return a ? {status:"MATCHED",message:a,virtualizedUser:false} : {status:"WAITING"};
  }
  const userIndex = messages.findIndex((message) => (
    message.id === userMessageId && isExpectedUser(message, expected)
  ));
  const unexpectedUser = messages.find((message) => (
    message.role === "user"
    && message.id !== userMessageId
    && (expected.plainText !== undefined || !isExpectedUser(message, expected))
    && !baselineUserElements.has(message.element)
    && (!message.id || !baselineUserIds.has(message.id))
    && (userIndex < 0 || message.index > userIndex)
  ));
  if (unexpectedUser) {
    return {
      status: "MANUAL_INTERVENTION_DETECTED",
      observedMessageId: unexpectedUser.id,
    };
  }
  if (userIndex >= 0) {
    const candidates = messages.filter((message) => message.role === "assistant" && message.index > userIndex);
    if (candidates.length > 1) return { status: "AMBIGUOUS" };
    if (candidates.length === 1) return { status: "MATCHED", message: candidates[0], virtualizedUser: false };
    return { status: "WAITING" };
  }

  // Virtualized histories may remove the user turn. Recover the association only
  // when the submitted turn produced exactly one new assistant and that
  // assistant is the last visible message. This keeps the fallback tied to the
  // current turn instead of treating an arbitrary new assistant as a match.
  const candidates = messages.filter((message) => (
    message.role === "assistant" && message.id && !baselineAssistantIds.has(message.id)
  ));
  if (candidates.length > 1) return { status: "AMBIGUOUS" };
  if (candidates.length === 1) {
    const candidate = candidates[0];
    const isLastVisibleMessage = messages.at(-1) === candidate;
    const hasLaterUserMessage = messages.some((message) => (
      message.role === "user" && message.index > candidate.index
    ));
    if (isLastVisibleMessage && !hasLaterUserMessage) {
      return {
        status: "MATCHED",
        message: candidate,
        virtualizedUser: true,
        virtualizedAssociationConfirmed: true,
      };
    }
  }
  return { status: "WAITING" };
}

// Delegates to the selectors module's resolveSendButtonState(), which treats
// "no send button because the composer is empty" as a confirmable state
// (ChatGPT shows dictation/voice controls instead of a send button in that
// case) rather than an ambiguous one. Any other missing-button case is an
// unexpected selector/UI-contract mismatch and is reported there via
// console.warn.
async function captureDecision({ phase, requestId, captureId, assistantElement, assistantId, userMessage, extracted, observation, localOnly = false }) {
  const unavailable = { status:"FAILED", code:"EVIDENCE_CAPTURE_UNAVAILABLE" };
  try {
    const provider = requirePageContract();
    const nodes = provider.decisionNodes?.(assistantElement);
    if (!provider.decisionNodes) {
      const payload = { phase, capturedAt:Date.now(), documentId:DOCUMENT_ID,
        conversationId:conversationIdFromUrl(location.href), assistantMessageId:assistantId,
        userMessageId:userMessage?.id ?? null, userMessageIdentity:userMessage?.identity ?? null, extracted, observation,
        evidenceMode:"RESPONSE_ONLY", bodyHtml:[], ...(captureId ? { captureId } : {}) };
      if (phase === "COMPLETED" && (!payload.conversationId || !payload.userMessageId
          || !assistantId || !assistantElement?.isConnected || !extracted?.trim())) {
        return {status:"FAILED", code:"RESPONSE_IDENTITY_UNCONFIRMED"};
      }
      if (localOnly) return payload;
      return await chrome.runtime.sendMessage({type:"agent.decision-evidence",requestId,payload}) ?? unavailable;
    }
    const { turn, composer, send, stop, bodies } = nodes;
    const html = element => element?.isConnected ? element.outerHTML : null;
    const at = Date.now();
    const receivedDiff = await provider.receivedDiff?.(userMessage?.text)
      ?? (userMessage?.submissionEvidence ? null : await provider.receivedDiff?.(userMessage?.element?.textContent));
    const payload = { phase, capturedAt:at, dataUrl:location.href, documentId:DOCUMENT_ID,
      conversationId:conversationIdFromUrl(location.href), assistantMessageId:assistantId, userMessageId:userMessage?.id ?? null,
      userMessageIdentity:userMessage?.identity ?? null,
      pageHtml:document.documentElement.outerHTML, assistantHtml:html(assistantElement), userHtml:html(userMessage?.element),
      turnHtml:html(turn), turnAttributes:turn ? [...turn.attributes].map(({name,value})=>[name,value]) : [],
      composerHtml:html(composer), sendHtml:html(send), stopHtml:html(stop), bodyHtml:bodies.map(html),
      assistantRawText:assistantElement?.isConnected ? assistantElement.textContent : null, extracted,
      observation:{ ...observation, ...selectedSelectorEvidence() }, ...(captureId ? { captureId } : {}),
      ...(receivedDiff ? { receivedDiff } : {}) };
    if (localOnly) return payload;
    return chrome.runtime.sendMessage({ type:"agent.decision-evidence", requestId, payload })
      .then(receipt => receipt ?? unavailable, () => unavailable);
  } catch {
    return Promise.resolve(unavailable);
  }
}

function watchCompletedResponse({ requestId, assistantId, userMessage, extracted, documentUrl, previousCaptureId }) {
  if (!assistantId) return;
  let timer;
  const check = () => {
    if (location.href !== documentUrl) return stop();
    let matches;
    try { matches = messageSnapshot().filter(message => message.role === "assistant" && message.id === assistantId); }
    catch { return stop(); }
    if (matches.length !== 1 || matches[0].text === extracted) return;
    stop();
    const current = matches[0];
    void captureDecision({ phase:"AFTER_CHANGE", requestId, assistantElement:current.element, assistantId,
      userMessage, extracted:current.text, observation:{ previousCaptureId } })
      .then(receipt => { if (receipt?.status === "FAILED") contentTrace("decision-evidence-failed", { requestId, code:receipt.code }); });
  };
  const observer = new MutationObserver(check);
  function stop() { observer.disconnect(); clearTimeout(timer); }
  observer.observe(document.documentElement, { childList:true, subtree:true, characterData:true });
  timer = setTimeout(stop, 10000);
  check();
}

const waitForAssistantResponse = root.ChatGptBridgeAssistantWait({ selectedSelectorEvidence, contentTrace, DOCUMENT_ID, FRAME_ID, assertExpectedDocument, ContentContractError, requirePageProvider, requirePageContract, canonicalConversationUrl, conversationIdFromUrl, inspectPageState, assertExpectedConversation, messageSnapshot, elementText, captureProviderResponseText, captureObservedResponse, sendButtonState, sleep, isExpectedUser, locateAssociatedAssistant, captureDecision, watchCompletedResponse });
async function executePrompt(requestId, payload) {
  assertExpectedDocument(payload);
  if (currentJob) throw new ContentContractError("WEB_SESSION_BUSY", "Another Web provider prompt is active in this tab.");
  requirePageContract();
  const text = String(payload?.text || "");
  const expected = {
    promptApprovals:payload.promptApprovals, reuseDraft:payload.reuseDraft, ...(payload.plainText === true ? { plainText:text, literalReview:reviewBody(text, payload.reviewRange) } : {}),
    ...(payload.attachment && payload.plainText === true ? { attachment:{ fileName:payload.attachment.fileName,
      mimeType:payload.attachment.mimeType, utf8Bytes:payload.attachment.utf8Bytes, sha256:payload.attachment.sha256,
      instructions:payload.attachment.instructions } } : {}),
    controllerMessageId: String(payload?.controllerMessageId || ""),
    runId: String(payload?.runId || ""),
    expectedConversationUrl: canonicalConversationUrl(payload?.expectedConversationUrl),
    expectedConversationId: payload?.expectedConversationId || null,
    expectedDocumentId: payload.expectedDocumentId,
    expectedFrameId: payload.expectedFrameId,
  };
  const bootstrap = expected.expectedConversationUrl === requirePageProvider().rootUrl && expected.expectedConversationId === null;
  if (!text.trim() || !expected.controllerMessageId || !expected.runId || !expected.expectedConversationUrl || (!expected.expectedConversationId && !bootstrap)) {
    throw new ContentContractError("INVALID_DELIVERY", "Prompt and exact delivery binding are required.");
  }
  const markers = parseMarkers(text);
  if (
    expected.plainText === undefined
    && (markers?.controllerMessageId !== expected.controllerMessageId
      || markers?.runId !== expected.runId)
  ) {
    throw new ContentContractError("DELIVERY_MARKER_MISMATCH", "Prompt markers do not match the delivery identity.");
  }
  assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
  const page = inspectPageState();
  if (page.status !== "READY") {
    throw new ContentContractError(page.status, `Web provider page is not ready (${page.status}).`);
  }

  const abortController = new AbortController();
  currentJob = { requestId, abortController, expected };
  requirePageProvider().resetEvidence();
  let stageStartedAt = Date.now(), stage = "BASELINE_CAPTURE", sendAttempted = false, userMessageId = null, userMessageIdentity = null;
  let pageLocator;
  const enter = next => { stage = next; stageStartedAt = Date.now(); };
  try {
    const baseline = messageSnapshot();
    if (bootstrap && expected.plainText !== undefined && baseline.length) {
      throw new ContentContractError("INVALID_DELIVERY", "A new plain-text conversation requires an empty history.");
    }
    enter("COMPOSER_INPUT");
    await submitPrompt(text, abortController.signal, expected, event => {
      if (event === "SEND_ATTEMPTED") sendAttempted = true;
      else if (event?.type === "COMPOSER_INSPECTED") expected.composerEvidence = event.evidence;
      else enter(event);
    }, payload.attachment);
    enter("SUBMISSION_CONFIRMATION");
    expected.observeMismatch = bootstrap && !baseline.length && sendAttempted && !expected.attachment
      && expected.composerEvidence?.composerBodyMatches === true && expected.runId.startsWith("query_")
      && requirePageProvider().provider === "CHATGPT_WEB";
    if (bootstrap) {
      const deadline = Date.now() + 30_000;
      while (!conversationIdFromUrl(location.href) && Date.now() < deadline) {
        if (abortController.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const id = conversationIdFromUrl(location.href);
      if (!id) throw new ContentContractError("NEW_CONVERSATION_TIMEOUT", "첫 메시지 전송 후 대화 주소가 생성되지 않았습니다. 자동 재전송하지 않습니다.");
      expected.expectedConversationUrl = canonicalConversationUrl(location.href);
      expected.expectedConversationId = id;
    }
    const userMessage = await waitForControlledUserMessage(expected, baseline, abortController.signal);
    userMessageId = userMessage.id;
    userMessageIdentity = userMessage.identity;
    if (expected.observeMismatch && !expected.mismatch && expected.plainText !== undefined) {
      pageLocator = root.WebBridgeResponseText.renderedLocator(userMessage);
    }
    if (expected.attachment) {
      expected.receivedAttachment = await inspectDownloadedAttachment(userMessage, expected.attachment, expected);
      if (expected.attachment.instructions) {
        expected.receivedInstructions = await inspectDownloadedAttachment(userMessage, expected.attachment.instructions, expected);
      }
    }
    enter("RESPONSE_COMPLETION");
    const result = await waitForAssistantResponse({
      expected,
      baseline,
      userMessage,
      timeoutMs: Number.isSafeInteger(payload.timeoutMs) ? payload.timeoutMs : 300_000,
      stableMs: Number.isSafeInteger(payload.stableMs) ? Math.max(payload.stableMs, 1000) : 3500,
      signal: abortController.signal,
      requestId,
      preparationVersion: payload.preparationVersion,
      settlingRoot: bootstrap && requirePageProvider().provider === "CHATGPT_WEB",
    });
    if (expected.mismatch) {
      expected.heldResponse = result;
      throw new ContentContractError("PLAIN_PROMPT_MISMATCH","Submitted prompt requires review.");
    }
    return result;
  } catch (error) {
    if (expected.mismatch) {
      const failure = new ContentContractError("PLAIN_PROMPT_MISMATCH","Submitted prompt requires review.", {
        ...expected.mismatch, stage:"SUBMISSION_CONFIRMATION",sendAttempted,userMessageId,userMessageIdentity,
        documentId:DOCUMENT_ID,frameId:FRAME_ID,
      });
      failure.observation = expected.heldResponse
        ? {status:"CAPTURED",response:expected.heldResponse}
        : {status:"FAILED",code:error.name === "AbortError" ? "TURN_INTERRUPTED" : error.code ?? "RESPONSE_FAILED"};
      // A failed answer capture must not drop the independently verified prompt comparison.
      if (expected.unreviewedCopy) failure.observation.copy = expected.unreviewedCopy;
      else if (expected.domReview) failure.observation.domReview = expected.domReview;
      throw failure;
    }
    if (error?.code === "MANUAL_INTERVENTION_DETECTED") {
      const safe = root.WebBridgeDiagnosticProjection.projectedError(error);
      void chrome.runtime.sendMessage({
        type: "agent.manualIntervention",
        requestId,
        payload: {
          documentId: DOCUMENT_ID,
          frameId: FRAME_ID,
          code: safe.code,
          message: safe.message,
          stage,
          sendAttempted,
          userMessageId,
          evidence: safe.details,
        },
      }).catch(() => {});
    }
    if (error?.name === "AbortError") throw error;
    const composer = expected.composerEvidence;
    const failure = new ContentContractError(error?.code ?? "CONTENT_SCRIPT_FAILURE", error?.message, {
      ...(error?.details ?? error?.evidence ?? selectedSelectorEvidence()), stage, stageStartedAt, stageEndedAt:Date.now(),
      ...(["RESPONSE_TIMEOUT", "AMBIGUOUS_COMPLETION", "SEND_UNCONFIRMED"].includes(error?.code) ? { boundary:"EXTENSION", reason:error.code } : {}),
      ...(composer ? { expectedComposerBodySha256:composer.expectedBodySha256,
        expectedComposerBodyUtf8Bytes:composer.expectedBodyUtf8Bytes,
        observedComposerBodySha256:composer.composerBodySha256,
        observedComposerBodyUtf8Bytes:composer.composerBodyUtf8Bytes,
        composerBodyMatches:composer.composerBodyMatches, composerBodySource:composer.composerBodySource } : {}),
      sendAttempted, userMessageId, userMessageIdentity, documentId:DOCUMENT_ID, frameId:FRAME_ID,
    });
    if (pageLocator && stage === "RESPONSE_COMPLETION" && ["RESPONSE_TIMEOUT","AMBIGUOUS_COMPLETION"].includes(error.code)) {
      failure.pageLocator = pageLocator;
    }
    throw failure;
  } finally {
    currentJob = null;
  }
}

async function observeSubmittedPrompt(requestId, payload) {
  assertExpectedDocument(payload);
  if (currentJob) throw new ContentContractError("WEB_SESSION_BUSY", "Another Web provider prompt is active in this tab.");
  requirePageContract();
  const expected = {
    controllerMessageId: String(payload?.controllerMessageId || ""),
    runId: String(payload?.runId || ""),
    expectedConversationUrl: canonicalConversationUrl(payload?.expectedConversationUrl),
    expectedConversationId: payload?.expectedConversationId || null,
    expectedDocumentId: payload.expectedDocumentId,
    expectedFrameId: payload.expectedFrameId,
  };
  if (!expected.controllerMessageId || !expected.runId || !expected.expectedConversationUrl || !expected.expectedConversationId) {
    throw new ContentContractError("INVALID_DELIVERY", "An exact submitted-prompt binding is required.");
  }
  assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
  const page = inspectPageState();
  if (page.status !== "READY") {
    throw new ContentContractError(page.status, `Web provider page is not ready (${page.status}).`);
  }

  const abortController = new AbortController();
  currentJob = { requestId, abortController, expected };
  requirePageProvider().resetEvidence();
  try {
    // The prompt was submitted by the previous root document. Never click send here.
    const baseline = messageSnapshot();
    const userMessage = await waitForControlledUserMessage(expected, baseline, abortController.signal);
    return await waitForAssistantResponse({
      expected,
      baseline,
      userMessage,
      timeoutMs: Number.isSafeInteger(payload.timeoutMs) ? payload.timeoutMs : 300_000,
      stableMs: Number.isSafeInteger(payload.stableMs) ? Math.max(payload.stableMs, 1000) : 3500,
      signal: abortController.signal,
      requestId,
      preparationVersion: payload.preparationVersion,
    });
  } finally {
    currentJob = null;
  }
}

function cancelCurrentJob(requestId) {
  if (!currentJob || (requestId && currentJob.requestId !== requestId)) return false;
  currentJob.abortController.abort();
  requirePageContract().cancelGeneration();
  return true;
}

async function waitForExplicitManualFollowup(expected) {
  if (!manualFollowup?.selectExplicitManualFollowup) {
    throw new ContentContractError("UI_CONTRACT_CHANGED", "Manual follow-up selector is unavailable.");
  }
  const deadline = Date.now() + 15_000;
  let assistantId = null, assistantElement = null, userMessage = null;
  let lastText = "", lastTextChangeAt = Date.now(), lastDomMutationAt = Date.now();
  let observation = {};
  const requestId = expected.controllerMessageId;
  const capture = phase => captureDecision({ phase,requestId,assistantElement,assistantId,userMessage,extracted:lastText,
    observation:{ ...observation,lastTextChangeAt,lastDomMutationAt,requiredStableMs:3500 } });
  const observer = new MutationObserver(() => { lastDomMutationAt = Date.now(); });
  observer.observe(requirePageContract().mutationRoot(), {
    childList: true, subtree: true, characterData: true,
  });
  try {
    while (Date.now() < deadline) {
      assertExpectedDocument(expected);
      assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
      const page = inspectPageState();
      if (page.status !== "READY") {
        throw new ContentContractError(page.status, `Web provider page is not ready (${page.status}).`);
      }
      const messages = messageSnapshot();
      const selected = manualFollowup.selectExplicitManualFollowup(messages, expected.assistantMessageId);
      if (selected.status === "NONE") return null;
      if (selected.status === "UNAVAILABLE") {
        throw new ContentContractError("AMBIGUOUS_COMPLETION", "The original assistant response is no longer uniquely visible.");
      }
      if (selected.status === "AMBIGUOUS") {
        throw new ContentContractError("AMBIGUOUS_COMPLETION",
          "More than one manual follow-up turn exists after the controlled response.");
      }
      if (selected.status === "MATCHED") {
        const assistant = messages.find((message) =>
          message.role === "assistant" && message.id === selected.assistantMessageId);
        assistantElement = assistant?.element ?? null;
        userMessage = messages.find(message => message.role === "user" && message.id === selected.userMessageId) ?? null;
        const text = assistant?.element ? elementText(assistant.element) : "";
        if (assistantId !== selected.assistantMessageId || text !== lastText) {
          assistantId = selected.assistantMessageId;
          lastText = text;
          lastTextChangeAt = Date.now();
        }
        const stopVisible = requirePageContract().detectGeneration();
        const sendState = sendButtonState();
        const sendConfirmed = sendState.state === "ENABLED"
          || sendState.state === "CONFIRMED_EMPTY_COMPOSER";
        const stable = assistantId && lastText
          && Date.now() - lastTextChangeAt >= 3500
          && Date.now() - lastDomMutationAt >= 3500;
        let completionSignal = stable && requirePageContract().assistantCompletion?.(assistant?.element);
        observation = { decisionAt:Date.now(),stopButtonVisible:stopVisible,sendButtonState:sendState.state,
          composerPresent:page.composerPresent,completionSignal:completionSignal || null,
          stableForMs:Math.min(Date.now() - lastTextChangeAt,Date.now() - lastDomMutationAt),
          responseAssociation:"EXPLICIT_MANUAL_FOLLOWUP" };
        if (stable && !stopVisible && sendConfirmed
          && (!requirePageContract().assistantCompletion || (completionSignal && completionSignal !== "AWAIT_COPY_CONFIRMATION"))) {
          const documentUrl = location.href;
          const copy = await captureObservedResponse(requestId, expected, assistantId, assistantElement);
          if (assistantElement.isConnected === false || elementText(assistantElement) !== lastText
              || requirePageContract().detectGeneration()) {
            lastTextChangeAt = Date.now();
            continue;
          }
          observation.completionSignal = completionSignal;
          lastText = copy.text ?? lastText;
          observation.responseTextSource = copy.source;
          observation.responseTextAccess = copy.accessMethod;
          const decisionEvidence = await capture("COMPLETED");
          if (!requirePageContract().readResponseAccess && decisionEvidence?.status === "PERSISTED") watchCompletedResponse({ requestId,assistantId,userMessage,
            extracted:lastText,documentUrl,previousCaptureId:decisionEvidence.captureId });
          return {
            text: lastText,
            confidence: "CONFIRMED_BY_UI_STATE",
            confidenceReason: "EXPLICIT_MANUAL_FOLLOWUP",
            evidence: {
              documentId: DOCUMENT_ID,
              frameId: FRAME_ID,
              userMessageId: selected.userMessageId,
              assistantMessageId: selected.assistantMessageId,
              originalAssistantMessageId: expected.assistantMessageId,
              responseTextSource:copy.source, responseTextAccess:copy.accessMethod,
              ...(copy.fingerprint ? {responseFingerprint:copy.fingerprint} : {}),
              conversationUrl: canonicalConversationUrl(location.href),
              conversationId: conversationIdFromUrl(location.href),
              responseAssociation: "EXPLICIT_MANUAL_FOLLOWUP",
              stopButtonVisible: stopVisible,
              ...(completionSignal ? { completionSignal } : {}),
              ...(decisionEvidence ? { decisionEvidence } : {}),
              sendButtonState: sendState.state,
              sendButtonEnabled: sendState.state === "ENABLED" ? true
                : sendState.state === "DISABLED" ? false : null,
              stableForMs: observation.stableForMs,
              ...selectedSelectorEvidence(),
            },
          };
        }
      }
      await sleep(250);
    }
  } catch (error) {
    observation.errorCode = error?.code ?? "RESPONSE_FAILED";
    await capture("UNCONFIRMED");
    throw error;
  } finally {
    observer.disconnect();
  }
  observation.errorCode = "AMBIGUOUS_COMPLETION";
  await capture("UNCONFIRMED");
  throw new ContentContractError("AMBIGUOUS_COMPLETION",
    "The explicit manual follow-up was observed but completion could not be confirmed.");
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "agent.clearVerifiedComposerDraft") {
    const verify = () => {
      if (currentJob) throw new ContentContractError("WEB_SESSION_BUSY", "The page is processing another request.");
      if (!Number.isFinite(message.payload?.expiresAt) || Date.now() >= message.payload.expiresAt) {
        throw new ContentContractError("COMPOSER_CLEAR_EXPIRED", "The clear request expired.");
      }
      assertExpectedDocument(message.payload);
      assertExpectedConversation(message.payload.expectedConversationUrl, null);
    };
    Promise.resolve().then(() => {
      verify();
      const provider = requirePageProvider();
      if (provider.provider !== "CHATGPT_WEB" || location.href !== provider.rootUrl) {
        throw new ContentContractError("TAB_CHANGED", "The ChatGPT start page is required.");
      }
      return provider.clearVerifiedComposerDraft(message.payload.expectedDraft, verify, { requireUntouched:true });
    }).then(() => sendResponse({ok:true,empty:true,documentId:DOCUMENT_ID}))
      .catch(error => sendResponse({ok:false,code:error.code ?? "COMPOSER_CLEAR_UNCONFIRMED"}));
    return true;
  }
  if (message?.type === "agent.clearComposerDraft") {
    try {
      if (currentJob) throw new ContentContractError("WEB_SESSION_BUSY", "The page is processing another request.");
      if (!Number.isFinite(message.payload?.expiresAt) || Date.now() >= message.payload.expiresAt) {
        throw new ContentContractError("COMPOSER_CLEAR_EXPIRED", "The clear request expired.");
      }
      assertExpectedDocument(message.payload ?? {});
      assertExpectedConversation(message.payload?.expectedConversationUrl, message.payload?.expectedConversationId);
      requirePageContract().clearComposerDraft();
      sendResponse({ ok:true, empty:true, documentId:DOCUMENT_ID });
    } catch (error) {
      sendResponse({ ok:false, code:error.code ?? "COMPOSER_CLEAR_UNCONFIRMED" });
    }
    return false;
  }

  if (message?.type === "agent.composerFingerprint") {
    const inspect = async () => {
      assertExpectedDocument(message.payload);
      const provider = requirePageProvider();
      const expectedUrl = message.payload.expectedUrl ?? provider.rootUrl;
      if (!provider.canonicalizeUrl(expectedUrl) || location.href !== expectedUrl) {
        throw new ContentContractError("TAB_CHANGED", "The requested provider page is required.");
      }
      const fingerprint = await provider.inspectComposerFingerprint();
      assertExpectedDocument(message.payload);
      if (location.href !== expectedUrl) throw new ContentContractError("TAB_CHANGED", "The page changed.");
      const messages = provider.provider === "CLAUDE_WEB" ? provider.readMessages() : null;
      const responseDiagnostics = provider.provider === "CLAUDE_WEB" ? provider.responseDiagnostics?.() ?? null : null;
      const page = provider.provider === "CLAUDE_WEB" ? provider.inspectPageState() : null;
      return { ok:true, documentId:DOCUMENT_ID, frameId:FRAME_ID, fingerprint,
        ...(messages ? { messageSnapshot:{ messageCount:messages.length,
          userMessageCount:messages.filter(item => item.role === "user").length,
          assistantMessageCount:messages.filter(item => item.role === "assistant").length,
          assistantNonemptyCount:messages.filter(item => item.role === "assistant" && typeof item.text === "string" && item.text.trim()).length } } : {}),
        ...(responseDiagnostics ? { responseDiagnostics } : {}),
        ...(page ? { pageSummary:{ status:page.status, generating:provider.detectGeneration() === true,
          authenticationRequired:["SESSION_AUTH_REQUIRED","CAPTCHA_REQUIRED","SECURITY_CHECK_REQUIRED"].includes(page.status),
          rateLimited:page.status === "RATE_LIMITED", errorPage:page.status === "CLAUDE_ERROR_PAGE" } } : {}) };
    };
    void inspect().then(sendResponse, error => sendResponse({ ok:false, code:error.code ?? "TAB_INSPECTION_FAILED" }));
    return true;
  }

  if (message?.type === "agent.provider-recovery-pair") {
    const recoverPair = async () => {
    let selection;
    try {
      const expected = message.payload ?? {};
      assertExpectedDocument(expected);
      assertExpectedConversation(expected.expectedUrl, expected.expectedConversationId);
      if (currentJob || location.href !== expected.expectedUrl) {
        throw new ContentContractError("WEB_SESSION_BUSY", "The provider document is busy or changed.");
      }
      const provider = requirePageContract(), expectedIdentity = expected.userMessageIdentity;
      const policy = expected.recoveryPolicy ?? provider.recoveryPolicy;
      const stable = expectedIdentity?.kind === "PROVIDER_STABLE";
      if (!["exact-pair","claude-pair","chatgpt-stable-pair"].includes(policy)
        || expectedIdentity?.provider !== provider.provider || provider.detectGeneration()
        || (provider.provider === "CHATGPT_WEB" && !stable)) {
        throw new ContentContractError("QUERY_RECOVERY_PAGE_NOT_READY", "Invalid recovery policy or active generation.");
      }
      const messages = messageSnapshot();
      const chat = provider.provider === "CHATGPT_WEB";
      const userOnly = chat && messages.length === 1 && messages[0].role === "user";
      const pair = chat && !userOnly ? selectQueryPair(messages, expected.userMessageId) : null;
      const user = pair?.user ?? messages[0], assistant = pair?.assistant ?? messages[1];
      if (!userOnly && (chat ? !pair : messages.length !== 2 || user.role !== "user"
        || assistant.role !== "assistant" || !assistant.id || assistant.id === user.id)) {
        throw new ContentContractError("QUERY_RECOVERY_PAIR_AMBIGUOUS", "Expected a unique adjacent pair.");
      }
      if (pair) selection = {userId:user.id, assistantId:assistant.id, index:pair.index, messageCount:messages.length};
      if (!user.id || (chat && expectedIdentity.id !== user.id) || user.identity.kind !== expectedIdentity.kind
        || (stable || expectedIdentity.contentScriptInstanceId === DOCUMENT_ID
          ? user.id !== expected.userMessageId : expected.allowDocumentLocalRebind !== true)) {
        throw new ContentContractError("QUERY_RECOVERY_USER_MISMATCH", "User identity changed.");
      }
      if (userOnly && !expected.inspectPromptOnly)
        throw new ContentContractError("QUERY_RECOVERY_ASSISTANT_MISSING","Only the submitted user message is visible.");
      const verified = await root.WebBridgeResponseText.verifyPromptBody(user,
        {sha256:expected.expectedUserBodySha256,utf8Bytes:expected.expectedUserBodyUtf8Bytes},provider,expected.promptCopy,expected.reviewedTurn === true);
      if (userOnly) throw new ContentContractError("QUERY_RECOVERY_ASSISTANT_MISSING","No response pair to recover.");
      const completion = provider.assistantCompletion?.(assistant.element);
      if (!assistant.text?.trim() || !completion || completion === "AWAIT_COPY_CONFIRMATION") {
        throw new ContentContractError("QUERY_RECOVERY_INCOMPLETE", "Assistant reply is not complete.");
      }
      assertExpectedDocument(expected);
      assertExpectedConversation(expected.expectedUrl, expected.expectedConversationId);
      sendResponse({ok:true, documentId:DOCUMENT_ID, conversationId:provider.readConversationIdentity().conversationId,
        userMessageId:user.id, userMessageIdentity:user.identity, assistantMessageId:assistant.id,
        promptFingerprint:verified.fingerprint, promptBodySource:verified.source,
        identityVerifiedBy:expectedIdentity.kind === "PROVIDER_STABLE" ? "PROVIDER_STABLE_ID_AND_PROMPT"
          : expectedIdentity.contentScriptInstanceId === DOCUMENT_ID
            ? "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"
            : "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT",
        association:"DIRECT_DOM_ORDER", messageCount:messages.length, selection});
    } catch (error) {
      sendResponse({ok:false, code:error.code ?? "DELIVERY_RECOVERY_UNCONFIRMED",
        ...(error.code === "QUERY_PROMPT_COPY_REQUIRED" ? {witnessSha256:error.witnessSha256, selection} : {})});
    }
    };
    void recoverPair();
    return true;
  }

  if (message?.type === "agent.ping") {
    let page;
    let identity = { conversationUrl:null, conversationId:null, title:document.title };
    let provider = null;
    let generating = false;
    let selectorVersion = null;
    let inspectionError = null;
    try {
      const adapter = requirePageProvider();
      provider = adapter.provider;
      selectorVersion = adapter.evidence().selectorVersion ?? null;
      adapter.assertContract();
      page = adapter.inspectPageState({ includeDiagnostics:message.includeDiagnostics === true });
      identity = adapter.readConversationIdentity();
      generating = adapter.detectGeneration();
    } catch (error) {
      const safe = root.WebBridgeDiagnosticProjection.projectedError(error, "UI_CONTRACT_CHANGED");
      page = { status:safe.code, composerPresent:null };
      inspectionError = { code:safe.code, message:safe.message, stack:safe.stack ?? null, evidence:safe.details };
    }
    sendResponse({
      ok: true,
      url: identity.conversationUrl,
      conversationId: identity.conversationId,
      title: identity.title ?? document.title,
      ready: page.status === "READY" && page.composerPresent,
      pageUrl: location.href,
      composerPresent: page.composerPresent,
      composerEmpty: page.composerEmpty ?? null,
      composerState: page.composerState ?? null,
      composerFailure: page.composerFailure ?? null,
      composerVisibleTextPresent: page.composerVisibleTextPresent ?? null,
      composerDomTextPresent: page.composerDomTextPresent ?? null,
      attachmentsPresent: page.attachmentsPresent ?? null,
      attachmentCount:Number.isSafeInteger(page.attachmentCount) ? page.attachmentCount : null,
      diagnostics: page.diagnostics ?? null,
      pageState: page.pageState ?? { readyState:document.readyState ?? null,
        visibilityState:document.visibilityState ?? null, hasFocus:document.hasFocus?.() ?? null },
      inspectionError,
      busy: currentJob !== null,
      activeRequestId: currentJob?.requestId ?? null,
      generating,
      pageStatus: page.status,
      provider,
      selectorVersion,
      documentId: DOCUMENT_ID,
      frameId: FRAME_ID,
      runtimeVersion: RUNTIME_VERSION,
    });
    return false;
  }

  if (message?.type === "agent.recheck") {
    const expected = { ...message.payload };
    let recoveryJob = null;
    void (async () => {
      if (currentJob) throw new ContentContractError("WEB_SESSION_BUSY", "페이지가 다른 요청을 처리 중입니다.");
      if (expected.recoverSubmitted === true) currentJob = recoveryJob = { requestId:expected.controllerMessageId,
        abortController:new AbortController(), expected };
      assertExpectedDocument(expected);
      assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
      if (expected.captureSavedPlainResponse === true) {
        const getPair = () => {
          const provider = requirePageContract();
          if (inspectPageState().status !== "READY" || provider.detectGeneration()) {
            throw new ContentContractError("WEB_SESSION_BUSY", "The original conversation is not idle and ready.");
          }
          const messages = messageSnapshot();
          if (expected.requireStablePair && selectQueryPair(messages, expected.userMessageId)?.assistant.id !== expected.assistantMessageId)
            throw new ContentContractError("AMBIGUOUS_COMPLETION","Recovery pair changed during capture.");
          const users = messages.filter(item => item.role === "user" && item.id === expected.userMessageId);
          const assistants = messages.filter(item => item.role === "assistant" && item.id === expected.assistantMessageId);
          const user = users[0], assistant = assistants[0];
          const completion = assistant && provider.assistantCompletion?.(assistant.element);
          if (users.length !== 1 || assistants.length !== 1
            || messages[messages.indexOf(user) + 1] !== assistant || !assistant.text
            || !["ASSISTANT_TURN_COMPLETE","RESPONSE_SETTLED","PROVIDER_COMPLETION_STATUS"].includes(completion)) {
            throw new ContentContractError("AMBIGUOUS_COMPLETION", "The exact saved message pair is unavailable.");
          }
          return { user, assistant, completion };
        };
        const { user, assistant, completion } = getPair();
        const checkBody = item => expected.promptFingerprint
          ? root.WebBridgeResponseText.verifyPromptBody(item, expected.promptFingerprint, requirePageContract(), expected.promptCopy, expected.reviewedTurn === true) : item;
        const before = await checkBody(user);
        const observed = await captureObservedResponse(expected.controllerMessageId, expected, assistant.id, assistant.element);
        const capture = await captureDecision({ phase:"COMPLETED", captureId:expected.captureId,
          assistantElement:assistant.element, assistantId:assistant.id, userMessage:user, extracted:observed.text,
          observation:{ responseAssociation:"DIRECT_DOM_ORDER", completionSignal:completion, savedResponseRecovery:true,
            responseTextSource:observed.source, responseTextAccess:observed.accessMethod }, localOnly:true });
        assertExpectedDocument(expected);
        assertExpectedConversation(expected.expectedConversationUrl, expected.expectedConversationId);
        const latest = getPair();
        const after = await checkBody(latest.user);
        const evidenceAvailable = capture?.evidenceMode === "RESPONSE_ONLY" || typeof capture?.pageHtml === "string";
        if (latest.assistant.element !== assistant.element || latest.assistant.id !== assistant.id
            || latest.user.id !== user.id || latest.user.element !== user.element || after.text !== before.text
            || latest.assistant.text !== assistant.text || !evidenceAvailable) {
          throw new ContentContractError("RESPONSE_RECHECK_FAILED", "The original response changed during capture.");
        }
        return { capture };
      }
      if (expected.allowManualFollowup === true) {
        const manual = await waitForExplicitManualFollowup(expected);
        if (manual) {
          contentTrace("manual-followup-adopted", { requestId: expected.controllerMessageId,
            userMessageId: manual.evidence.userMessageId, assistantMessageId: manual.evidence.assistantMessageId });
          return manual;
        }
      }
      const baseline = messageSnapshot();
      const matches = baseline.filter(item => isExpectedUser(item, expected)
        && (expected.recoverSubmitted === true || item.id === expected.userMessageId));
      if (matches.length !== 1) throw new ContentContractError("AMBIGUOUS_PROMPT_BINDING", "원래 요청 메시지를 확인할 수 없습니다.");
      if (expected.recoverSubmitted === true) {
        const users = baseline.filter(item => item.role === "user");
        const assistants = baseline.filter(item => item.role === "assistant" && item.index > matches[0].index);
        if (baseline.length !== 2 || users.length !== 1 || assistants.length !== 1 || !matches[0].id || !assistants[0].id
          || (expected.userMessageId != null && expected.userMessageId !== matches[0].id)
          || (expected.assistantMessageId != null && expected.assistantMessageId !== assistants[0].id)) {
          throw new ContentContractError("AMBIGUOUS_COMPLETION", "원본 요청 한 개와 바로 뒤 응답 한 개만 복구할 수 있습니다.");
        }
        expected.assistantMessageId = assistants[0].id;
      }
      const result = await waitForAssistantResponse({ expected, baseline, userMessage: matches[0],
        timeoutMs: 15000, stableMs: 3500, signal: (recoveryJob?.abortController ?? new AbortController()).signal, requestId: expected.controllerMessageId });
      if (result.evidence.assistantMessageId !== expected.assistantMessageId) {
        throw new ContentContractError("AMBIGUOUS_COMPLETION", "원래 답변과 다른 메시지가 관측됐습니다.");
      }
      return result;
    })().finally(() => { if (recoveryJob && currentJob === recoveryJob) currentJob = null; })
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, code: error.code, error: error.message }));
    return true;
  }
  if (message?.type === "agent.cancel") {
    sendResponse({ ok: true, cancelled: cancelCurrentJob(message.requestId) });
    return false;
  }

  if (message?.type === "agent.prompt") {
    void executePrompt(message.requestId, message.payload)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => {
        if (error?.name === "AbortError") {
          sendResponse({ ok: false, code: "TURN_INTERRUPTED", error: "Prompt cancelled." });
        } else {
          const safe = root.WebBridgeDiagnosticProjection.projectedError(error, "CONTENT_SCRIPT_FAILURE");
          sendResponse({
            ok: false,
            code: safe.code,
            error: safe.message,
            evidence: safe.details ?? selectedSelectorEvidence(),
            ...(error.observation ? {observation:error.observation} : {}),
            ...(error.pageLocator ? {pageLocator:error.pageLocator} : {}),
            confidence: safe.code === "AMBIGUOUS_COMPLETION" ? "AMBIGUOUS" : null,
          });
        }
      });
    return true;
  }
  if (message?.type === "agent.observeSubmittedPrompt") {
    void observeSubmittedPrompt(message.requestId, message.payload)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => {
        if (error?.name === "AbortError") {
          sendResponse({ ok: false, code: "TURN_INTERRUPTED", error: "Prompt observation cancelled." });
        } else {
          const safe = root.WebBridgeDiagnosticProjection.projectedError(error, "CONTENT_SCRIPT_FAILURE");
          sendResponse({
            ok: false,
            code: safe.code,
            error: safe.message,
            evidence: safe.details ?? selectedSelectorEvidence(),
            confidence: safe.code === "AMBIGUOUS_COMPLETION" ? "AMBIGUOUS" : null,
          });
        }
      });
    return true;
  }

  return false;
});
root.ChatGptBridgeContentRuntime = Object.freeze({ documentId: DOCUMENT_ID, selectQueryPair });
})(globalThis);
