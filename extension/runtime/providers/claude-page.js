(function registerClaudePageProvider(root) {
  if (root.WebBridgePageProviders?.provider("CLAUDE_WEB")) return;
  const pageProviders = root.WebBridgePageProviders;
  const SELECTOR_VERSION = "claude-dom-2026-09";
  const SELECTORS = Object.freeze({
    composer:Object.freeze([
      '[data-testid="chat-input"][contenteditable="true"]',
      '[data-testid="chat-input-ssr"][contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
    ]),
    sendButton:Object.freeze([
      'button[data-testid="chat-input-send"]',
      'button[aria-label="메시지 보내기"]',
      'button[aria-label="Send message"]',
      'button[aria-label="Send Message"]',
    ]),
    stopButton:Object.freeze([
      'button[data-testid="stop-button"]',
      'button[aria-label="Stop response"]',
      'button[aria-label="Stop Response"]',
    ]),
    streaming:Object.freeze([
      '[data-is-streaming="true"]',
    ]),
    userMessage:Object.freeze([
      '[data-testid="user-message"]',
      '[data-testid="human-message"]',
      '[data-user-message-bubble="true"]',
    ]),
    assistantMessage:Object.freeze([
      '[data-testid="assistant-message"]',
      '.font-claude-response',
      '[data-testid="chat-message-content"]',
      '[data-testid="ai-message"]',
      '.font-claude-message',
    ]),
    messageContainer:Object.freeze([
      '[data-test-render-count]',
      '[data-message-id]',
      '[data-message-uuid]',
      'article',
    ]),
    messageContent:Object.freeze([
      '.standard-markdown',
      '.progressive-markdown',
      '[data-testid="chat-message-content"]',
      '.font-claude-response',
      '.font-claude-message',
      '.prose',
    ]),
  });
  const selectorTelemetry = new Map();
  const learning = root.BridgeLearnedComposer;
  const learned = learning && root.chrome?.storage?.local
    ? learning.create("CLAUDE_WEB", root.chrome.storage.local) : null;
  let learnedRule = null;
  let loadGeneration = 0;
  let learnedReadFailure = null;
  const refreshLearned = async () => {
    const generation = ++loadGeneration;
    try {
      const rule = await learned?.active();
      if (generation !== loadGeneration) return;
      learnedRule = rule ?? null;
      learnedReadFailure = null;
    } catch {
      if (generation !== loadGeneration) return;
      learnedRule = null;
      learnedReadFailure = "CLAUDE_LEARNED_COMPOSER_STORAGE_READ_FAILED";
    }
  };
  if (learned) {
    void refreshLearned();
    root.chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes["bridge.learnedComposer.CLAUDE_WEB"]) void refreshLearned();
    });
  }
  const ephemeralMessageIds = new WeakMap();
  let nextEphemeralMessageId = 1;

  class PageProviderError extends Error {
    constructor(code, message, evidence = null) {
      super(message);
      this.name = "PageProviderError";
      this.code = code;
      this.evidence = evidence;
    }
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      }, { once:true });
    });
  }

  function canonicalizeUrl(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.hostname !== "claude.ai") return null;
    url.search = "";
    url.hash = "";
    url.username = "";
    url.password = "";
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/u, "") : url.pathname;
    if (path !== "/new" && !/^\/chat\/[^/]+$/u.test(path)) return null;
    return `${url.origin}${path}`;
  }

  function conversationIdFromUrl(value) {
    const canonical = canonicalizeUrl(value);
    if (!canonical) return null;
    const parts = new URL(canonical).pathname.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "chat") return null;
    try {
      const id = decodeURIComponent(parts[1]);
      return id.length > 0 ? id : null;
    } catch {
      return null;
    }
  }

  function assertContract() {
    if (!pageProviders?.register || typeof document?.querySelectorAll !== "function"
      || typeof root.HTMLElement !== "function") {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "Claude page adapter dependencies are unavailable.");
    }
    return true;
  }

  function isVisible(element) {
    if (!(element instanceof HTMLElement)) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
  }

  function firstVisible(group) {
    assertContract();
    if (group === "composer" && learnedRule) {
      const match = learnedComposerMatch();
      if (match) {
        selectorTelemetry.set(group, match.selector);
        return match;
      }
    }
    for (const selector of SELECTORS[group] ?? []) {
      const element = [...document.querySelectorAll(selector)].find(isVisible) ?? null;
      if (element) {
        selectorTelemetry.set(group, selector);
        return { element, selector };
      }
    }
    return null;
  }

  function learnedComposerMatch() {
    const selector = learnedRule?.rules.composer[0];
    if (!selector) return null;
    const elements = [...document.querySelectorAll(selector)];
    if (elements.length !== 1) return null;
    const element = elements[0];
    return isVisible(element) && element.matches("main textarea, main [contenteditable='true']")
      && !element.closest("dialog, [role='dialog'], [aria-hidden='true']")
      && !element.matches(":disabled, [readonly], [aria-disabled='true']") ? { element, selector } : null;
  }

  function evidence() {
    return {
      selectorVersion:SELECTOR_VERSION,
      ...(learnedReadFailure ? { learnedReadFailure } : {}),
      selectorsUsed:Object.fromEntries([...selectorTelemetry.entries()].sort()),
    };
  }

  function resetEvidence() {
    selectorTelemetry.clear();
  }

  async function waitForVisible(group, timeoutMs, signal) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const match = firstVisible(group);
      if (match) return match;
      await sleep(200, signal);
    }
    throw new PageProviderError(
      "UI_CONTRACT_CHANGED",
      `Could not find a visible Claude ${group} element.`,
      evidence(),
    );
  }

  function readConversationIdentity() {
    const conversationUrl = canonicalizeUrl(location.href);
    return {
      provider:"CLAUDE_WEB",
      conversationUrl,
      conversationId:conversationIdFromUrl(conversationUrl),
      title:document.title,
    };
  }

  function identifyPage() {
    const identity = readConversationIdentity();
    return identity.conversationUrl ? identity : null;
  }

  function detectAuthentication() {
    const url = String(location.href).toLowerCase();
    const title = String(document.title || "").toLowerCase();
    const text = String(document.body?.innerText || "").slice(0, 20_000).toLowerCase();
    const combined = `${title}\n${text}`;
    if (/\/(login|oauth|auth)(\/|\?|$)/u.test(url)
      || /log in to claude|sign in to claude|continue with google|continue with email/u.test(combined)) {
      return "SESSION_AUTH_REQUIRED";
    }
    if (/captcha|verify you are human|로봇이 아님/u.test(combined)) return "CAPTCHA_REQUIRED";
    if (/cloudflare|checking your browser|security check|보안 확인/u.test(combined)) return "SECURITY_CHECK_REQUIRED";
    if (/rate limit|too many requests|try again later|usage limit/u.test(combined)) return "RATE_LIMITED";
    if (/something went wrong|internal server error|unable to load|문제가 발생/u.test(combined)) {
      return "CLAUDE_ERROR_PAGE";
    }
    return null;
  }

  function composerText(element) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return element.value;
    // ProseMirror paragraphs contribute one newline each. innerText inserts CSS paragraph spacing.
    function read(node) {
      if (node.nodeType === 3) return node.textContent;
      if (node.nodeName === "BR") return node.classList.contains("ProseMirror-trailingBreak") ? "" : "\n";
      const children = [...node.childNodes];
      if (children.length === 1 && children[0].nodeName === "BR") return "";
      const block = child => ["P", "DIV"].includes(child?.nodeName);
      return children.map((child, index) =>
        (index && (block(child) || block(children[index - 1])) ? "\n" : "") + read(child)).join("");
    }
    return element.childNodes?.length ? read(element) : element.innerText || element.textContent || "";
  }

  async function inspectComposerFingerprint() {
    const match = firstVisible("composer");
    if (!match) throw new PageProviderError("UI_CONTRACT_CHANGED", "Claude editor missing.");
    const editor = match.element;
    const editable = composerText(editor);
    const textOf = selector => [...editor.querySelectorAll(selector)].map(node => node.textContent).join("");
    const values = {editable, bridgeInnerText:editor.innerText ?? "", bridgeTextContent:editor.textContent ?? "",
      nonEditable:textOf('[contenteditable="false"]'), hidden:textOf('[hidden], [aria-hidden="true"]')};
    const metrics = {};
    for (const [name, value] of Object.entries(values)) {
      metrics[name] = {...await root.WebBridgeResponseText.utf8Fingerprint(value),
        utf16Units:value.length, hasNonWhitespace:Boolean(value.trim())};
    }
    if (!editor.isConnected || firstVisible("composer")?.element !== editor || composerText(editor) !== editable)
      throw new PageProviderError("TAB_CHANGED", "Claude editor changed.");
    return {selector:match.selector, composerState:editable.trim() ? "VISIBLE_TEXT" : "EMPTY", metrics,
      shape:{emptyBlocks:editor.querySelectorAll("p:empty, div:empty").length, breaks:editor.querySelectorAll("br").length,
        placeholderAttributes:editor.querySelectorAll("[data-placeholder]").length,
        pseudoElementsWithContent:["::before","::after"].filter(pseudo =>
          !["none","normal",'""'].includes(getComputedStyle(editor, pseudo).content)).length}};
  }

  function detectComposer() {
    const match = firstVisible("composer");
    return {
      present:Boolean(match),
      empty:match ? composerText(match.element).trim().length === 0 : null,
      element:match?.element ?? null,
    };
  }

  function detectGeneration() {
    return Boolean(firstVisible("stopButton") || firstVisible("streaming"));
  }

  function assistantCompletion(element) {
    if (element?.matches?.('[aria-busy="true"],[data-is-streaming="true"]')
      || element?.querySelector?.('[aria-busy="true"],[data-is-streaming="true"]')) return null;
    const settled = root.WebBridgeResponseText?.responseCompletion(element);
    if (settled && settled !== "AWAIT_COPY_CONFIRMATION") return settled;
    if (detectGeneration()) return null;
    const completionLabels = [...document.querySelectorAll('[role="status"]')]
      .filter(isVisible)
      .map(node => String(node.textContent ?? "").trim())
      .filter(text => /(?:Claude\s+)?(?:has\s+)?(?:finished|completed)\s+(?:responding|response)|Claude가\s*응답을\s*완료했습니다/iu.test(text));
    return completionLabels.length === 1 ? "PROVIDER_COMPLETION_STATUS" : "AWAIT_COPY_CONFIRMATION";
  }

  function inspectPageState() {
    assertContract();
    const composer = detectComposer();
    const generating = detectGeneration();
    const auth = detectAuthentication();
    if (auth) {
      const container = composer.element?.closest?.('form, [data-testid="chat-input"], fieldset')
        ?? composer.element?.parentElement?.parentElement ?? composer.element;
      const files = [...document.querySelectorAll('input[type=file]')]
        .reduce((total, input) => total + (input.files?.length ?? 0), 0);
      const previews = [...(container?.querySelectorAll?.('img, video, [data-testid*="attachment"], [data-testid*="file-preview"], [aria-label*="Remove file"], [aria-label*="Remove attachment"]') ?? [])].filter(isVisible);
      const attachmentCount = files + previews.length;
      return { status:auth, composerPresent:composer.present,
        ...(composer.present ? {composerEmpty:composer.empty} : {}), attachmentsPresent:attachmentCount > 0, attachmentCount,
        generating };
    }
    if (composer.present || generating) {
      if (!composer.present) return { status:"READY", composerPresent:false };
      const container = composer.element.closest?.('form, [data-testid="chat-input"], fieldset')
        ?? composer.element.parentElement?.parentElement ?? composer.element;
      const files = [...document.querySelectorAll("input[type=file]")]
        .reduce((total, input) => total + (input.files?.length ?? 0), 0);
      const previews = [...(container.querySelectorAll?.('img, video, [data-testid*="attachment"], [data-testid*="file-preview"], [aria-label*="Remove file"], [aria-label*="Remove attachment"]') ?? [])].filter(isVisible);
      const attachmentCount = files + previews.length;
      return { status:"READY", composerPresent:true, composerEmpty:composer.empty,
        attachmentsPresent:attachmentCount > 0, attachmentCount };
    }
    return {
      status:auth ?? "UI_CONTRACT_CHANGED",
      composerPresent:false,
      ...(!auth ? { composerFailure:{ code:"CLAUDE_COMPOSER_NOT_FOUND",
        candidate:learning?.discover(document, isVisible) ?? null } } : {}),
    };
  }

  function setNativeValue(element, value) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      const prototype = element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (!setter) throw new PageProviderError("UI_CONTRACT_CHANGED", "Claude composer value setter is unavailable.");
      setter.call(element, value);
      element.dispatchEvent(new InputEvent("input", { bubbles:true, inputType:"insertText", data:value }));
      element.dispatchEvent(new Event("change", { bubbles:true }));
      return;
    }
    element.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
    if (element.classList?.contains("ProseMirror") && typeof DataTransfer === "function"
      && typeof ClipboardEvent === "function") {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", value);
      const paste = new ClipboardEvent("paste", { bubbles:true, cancelable:true, clipboardData });
      if (!element.dispatchEvent(paste) || composerText(element).trim()) return;
    }
    let inserted = false;
    try { inserted = document.execCommand("insertText", false, value); } catch { inserted = false; }
    if (!inserted || !(element.innerText || element.textContent || "").trim()) {
      element.textContent = value;
      element.dispatchEvent(new InputEvent("input", { bubbles:true, inputType:"insertText", data:value }));
    }
    selection.removeAllRanges();
  }

  function messageContainer(node) {
    for (const selector of SELECTORS.messageContainer) {
      const container = node.closest?.(selector);
      if (container) {
        selectorTelemetry.set("messageContainer", selector);
        return container;
      }
    }
    return node;
  }

  function userMessageIdentity(node) {
    // Identity may live on a wrapper. Body extraction must remain scoped to the
    // provider-selected user node so wrapper controls never become prompt text.
    return node.closest?.("[data-message-id]")
      ?? node.closest?.("[data-message-uuid]")
      ?? node;
  }

  function messageId(container) {
    const stable = container.getAttribute?.("data-message-id")
      || container.getAttribute?.("data-message-uuid")
      || container.id
      || null;
    if (stable) return stable;
    let ephemeral = ephemeralMessageIds.get(container);
    if (!ephemeral) {
      ephemeral = `claude-dom:${nextEphemeralMessageId++}`;
      ephemeralMessageIds.set(container, ephemeral);
    }
    return ephemeral;
  }

  function identifyMessage(container) {
    const messageIdAttribute = container.getAttribute?.("data-message-id") || null;
    const uuidAttribute = container.getAttribute?.("data-message-uuid") || null;
    const providerId = messageIdAttribute || uuidAttribute;
    if (providerId) return { id:providerId, kind:"PROVIDER_STABLE", source:messageIdAttribute ? "DATA_MESSAGE_ID" : "DATA_MESSAGE_UUID" };
    return { id:messageId(container), kind:"DOCUMENT_LOCAL", source:container.id ? "DOM_ELEMENT_ID" : "ELEMENT_WEAKMAP" };
  }

  let bodyRules;
  function extractAssistantResponse(element) {
    const prose = [...(element.querySelectorAll?.(".prose") ?? [])].filter(isVisible);
    if (prose.length === 1) {
      const body = prose[0], parent = body.parentElement;
      const continuationTags = new Set(["P", "PRE", "TABLE", "UL", "OL", "BLOCKQUOTE"]);
      const continuation = [...(parent?.children ?? [])]
        .filter(node => node === body || (continuationTags.has(node.tagName) && isVisible(node)))
        .sort((left, right) => left === right ? 0 : left.compareDocumentPosition?.(right) & 4 ? -1 : 1)
        .map(node => root.WebBridgeResponseText?.messageBodyText(node) ?? node.innerText ?? node.textContent ?? "")
        .filter(Boolean);
      if (continuation.length > 1) return continuation.join("\n");
      return root.WebBridgeResponseText?.messageBodyText(body) ?? String(body.innerText ?? body.textContent ?? "");
    }
    return bodyRules?.extract(element)
      ?? String(element.textContent ?? "");
  }

  function readMessages() {
    assertContract();
    const collected = [];
    const seen = new Set();

    function collect(group, role) {
      for (const selector of SELECTORS[group]) {
        for (const node of document.querySelectorAll(selector)) {
          const identityElement = role === "user" ? userMessageIdentity(node) : messageContainer(node);
          if (seen.has(identityElement)) continue;
          seen.add(identityElement);
          selectorTelemetry.set(group, selector);
          collected.push({ role, element:node, identityElement });
        }
      }
    }

    collect("userMessage", "user");
    collect("assistantMessage", "assistant");
    // Explicit semantic author roles survive changes in presentation classes.
    for (const node of document.querySelectorAll("[data-message-author-role]")) {
      const role = node.getAttribute("data-message-author-role");
      if (role !== "user" && role !== "assistant") continue;
      if (node.closest("pre,code,[hidden],[aria-hidden=true]") || !isVisible(node)) continue;
      if (collected.some(entry => entry.element.contains(node) || node.contains(entry.element))) continue;
      collected.push({ role, element:node });
    }
    collected.sort((a, b) => {
      if (a.element === b.element) return 0;
      const position = a.element.compareDocumentPosition?.(b.element) ?? 0;
      if (position & 4) return -1;
      if (position & 2) return 1;
      return 0;
    });

    return collected.map((entry, index) => {
      const identity = identifyMessage(entry.identityElement ?? entry.element);
      return {
      id:identity.id, identity,
      role:entry.role,
      text:entry.role === "assistant" ? extractAssistantResponse(entry.element)
        : root.WebBridgeResponseText?.messageBodyText(entry.element) ?? entry.element.textContent ?? "",
      index,
      element:entry.element,
    }; });
  }

  function responseDiagnostics() {
    const unique = selectors => new Set(selectors.flatMap(selector => [...document.querySelectorAll(selector)])).size;
    const count = selector => Math.min(10_000, document.querySelectorAll(selector).length);
    return {assistantSelectorNodeCount:unique(SELECTORS.assistantMessage),
      assistantSemanticNodeCount:count('[data-message-author-role="assistant"]'),
      messageAuthorRoleNodeCount:count('[data-message-author-role]'),
      assistantLikeTestIdNodeCount:count('[data-testid*="assistant"], [data-testid*="response"], [data-testid*="ai-message"]'),
      chatMessageTestIdNodeCount:count('[data-testid*="chat-message"]'),
      messageTestIdNodeCount:count('[data-testid*="message"]'),
      messageIdentityNodeCount:count('[data-message-id], [data-message-uuid], [data-test-render-count]'),
      alertNodeCount:count('[role="alert"], [data-testid*="error"]')};
  }

  function findSendControl() {
    assertContract();
    const match = firstVisible("sendButton");
    if (match) {
      const disabled = Boolean(match.element.disabled)
        || match.element.getAttribute("aria-disabled") === "true";
      return { state:disabled ? "DISABLED" : "ENABLED", selector:match.selector };
    }
    const composer = detectComposer();
    if (composer.present && composer.empty === true) {
      return { state:"CONFIRMED_EMPTY_COMPOSER", selector:null };
    }
    return { state:"UNKNOWN", selector:null };
  }

  async function waitForEnabledSend(signal) {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const state = findSendControl();
      if (state.state === "ENABLED") {
        const match = firstVisible("sendButton");
        if (match && !match.element.disabled && match.element.getAttribute("aria-disabled") !== "true") {
          return match;
        }
      }
      await sleep(150, signal);
    }
    throw new PageProviderError("MESSAGE_SEND_FAILED", "Claude send control did not become enabled.", evidence());
  }

  async function submitPrompt(text, signal, { assertCanMutate, observe, attemptId } = {}) {
    if (learned) await refreshLearned();
    const version = learnedRule?.version;
    const note = async matched => {
      if (!version || !attemptId || signal?.aborted) return;
      try {
        if (root.chrome.runtime?.sendMessage) {
          const receipt = await root.chrome.runtime.sendMessage({type:"bridge.claude.composer-attempt", version, attemptId, matched});
          if (receipt?.ok !== true) throw new Error("COMPOSER_STORAGE_WRITE_FAILED");
        } else {
          await learned.recordAttempt(version, attemptId, matched);
        }
      }
      catch (error) {
        console.warn("[bridge:claude-composer] Attempt record unavailable", {
          code:error?.message === "COMPOSER_STORAGE_LOCK_UNAVAILABLE" ? error.message : "COMPOSER_STORAGE_WRITE_FAILED",
        });
      }
    };
    let composer;
    try { composer = await waitForVisible("composer", 30_000, signal); }
    catch (error) {
      if (error.code === "UI_CONTRACT_CHANGED") await note(false);
      throw error;
    }
    const usingLearned = Boolean(version && composer.element === learnedComposerMatch()?.element);
    assertCanMutate?.();
    composer.element.focus();
    if (composerText(composer.element).trim().length > 0) {
      throw new PageProviderError("COMPOSER_NOT_EMPTY", "Refusing to overwrite existing Claude draft text.", evidence());
    }
    try {
      if (composer.element.isConnected === false) {
        throw new PageProviderError("COMPOSER_INPUT_UNVERIFIED", "Claude composer was replaced.", evidence());
      }
      setNativeValue(composer.element, text);
      await sleep(250, signal);
      const normalize = value => value.replace(/\r\n?/gu, "\n");
      if (composer.element.isConnected === false
        || (usingLearned && learnedComposerMatch()?.element !== composer.element)
        || normalize(composerText(composer.element)) !== normalize(text)) {
        throw new PageProviderError("COMPOSER_INPUT_UNVERIFIED", "Claude composer did not retain the requested text.", evidence());
      }
    } catch (error) {
      await note(false);
      throw error;
    }
    await note(usingLearned);
    observe?.("SEND_CONTROL");
    const sendButton = await waitForEnabledSend(signal);
    assertCanMutate?.();
    const currentComposer = firstVisible("composer");
    const currentSend = firstVisible("sendButton");
    const normalize = value => value.replace(/\r\n?/gu, "\n");
    if (signal?.aborted) throw signal.reason;
    const failedChecks = [];
    if (currentComposer?.element !== composer.element || composer.element.isConnected === false) {
      failedChecks.push("COMPOSER_REPLACED");
    } else if (normalize(composerText(composer.element)) !== normalize(text)) {
      failedChecks.push("COMPOSER_TEXT_CHANGED");
    }
    if (currentSend?.element !== sendButton.element || sendButton.element.isConnected === false) {
      failedChecks.push("SEND_CONTROL_REPLACED");
    } else if (sendButton.element.disabled || sendButton.element.getAttribute("aria-disabled") === "true") {
      failedChecks.push("SEND_CONTROL_DISABLED");
    }
    if (failedChecks.length) {
      throw new PageProviderError("COMPOSER_OR_SEND_CONTROL_CHANGED",
        "Claude input or send control changed before dispatch.", { ...evidence(), failedChecks });
    }
    observe?.("SEND_ATTEMPTED");
    sendButton.element.click();
  }

  function cancelGeneration() {
    const stop = firstVisible("stopButton");
    if (!stop) return false;
    stop.element.click();
    return true;
  }

  function mutationRoot() {
    return document.querySelector("main") || document.body;
  }

  const spec = {
    provider:"CLAUDE_WEB",
    recoveryPolicy:"claude-pair",
    rootUrl:"https://claude.ai/new",
    matches:(value) => canonicalizeUrl(value) !== null,
    assertContract,
    identifyPage,
    detectAuthentication,
    detectComposer,
    readConversationIdentity,
    readMessages,
    identifyMessage,
    responseDiagnostics,
    findSendControl,
    submitPrompt,
    detectGeneration,
    cancelGeneration,
    extractAssistantResponse,
    utf8Fingerprint:root.WebBridgeResponseText?.utf8Fingerprint,
    receivedDiff:root.WebBridgeResponseText?.receivedDiff,
    copyTarget:root.WebBridgeResponseText?.copyTarget,
    assistantCompletion,
    inspectPageState,
    inspectComposerFingerprint,
    evidence,
    resetEvidence,
    mutationRoot,
    canonicalizeUrl,
    conversationIdFromUrl,
  };
  bodyRules = root.WebBridgeResponseText?.responseRules?.(spec.provider, SELECTORS.messageContent, selectorTelemetry);
  pageProviders.register({ ...spec, bodyRules });
})(globalThis);
