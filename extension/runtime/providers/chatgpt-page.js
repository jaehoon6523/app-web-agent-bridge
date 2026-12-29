(function registerChatGptPageProvider(root) {
  if (root.WebBridgePageProviders?.provider("CHATGPT_WEB")) return;
  const selectorRegistry = root.ChatGptBridgeSelectors;
  const responseText = root.ChatGptBridgeResponseText;
  const pageProviders = root.WebBridgePageProviders;
  const REQUIRED_SELECTOR_GROUPS = Object.freeze([
    "composer",
    "sendButton",
    "stopButton",
    "message",
    "messageContainer",
    "messageContent",
  ]);
  const selectorTelemetry = new Map();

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

  const {canonicalizeUrl, conversationIdFromUrl} = root.WebBridgeProviderRoutes.CHATGPT_WEB;

  function assertContract() {
    if (!pageProviders?.register || !selectorRegistry || typeof selectorRegistry.version !== "string"
      || !selectorRegistry.groups || typeof responseText?.elementText !== "function") {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "ChatGPT page adapter dependencies are unavailable.");
    }
    for (const group of REQUIRED_SELECTOR_GROUPS) {
      if (!Array.isArray(selectorRegistry.groups[group]) || selectorRegistry.groups[group].length === 0) {
        throw new PageProviderError("UI_CONTRACT_CHANGED", `Selector group ${group} is unavailable.`);
      }
    }
    if (typeof selectorRegistry.resolveSendButtonState !== "function") {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "Send-control state resolver is unavailable.");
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
    if (group === "composer") {
      const match = resolveComposer();
      if (match) selectorTelemetry.set(group, match.selector);
      return match;
    }
    if (group === "sendButton") {
      const composer = resolveComposer();
      if (composer?.element) return composerSend(composer);
    }
    const match = selectorRegistry.resolveFirst(
      group,
      (selector) => document.querySelectorAll(selector),
      isVisible,
    );
    if (match) selectorTelemetry.set(group, match.selector);
    return match;
  }

  const FALLBACK_COMPOSER = "[contenteditable='true'][role='textbox']";
  const FALLBACK_SEND_SELECTORS = Object.freeze([
    "button[data-testid='send-button']", "button[aria-label='Send prompt']",
    "button[aria-label='Send message']", "button[aria-label='보내기']",
  ]);

  function visibleSendCandidates(container, selectors = FALLBACK_SEND_SELECTORS) {
    const elements = new Map();
    for (const selector of selectors) {
      for (const element of container.querySelectorAll(selector)) {
        if (isVisible(element)) elements.set(element, { element, selector });
      }
    }
    return elements;
  }

  function fallbackSend(container) {
    const elements = visibleSendCandidates(container);
    // A generic submit button and multiple distinct send controls stay blocked.
    const match = elements.size === 1 ? [...elements.values()][0] : null;
    if (match) selectorTelemetry.set("sendButton", match.selector);
    return match;
  }

  function composerSend(composer) {
    const form = composer?.element?.closest?.("form") ?? composer?.fallbackContainer ?? null;
    return form ? fallbackSend(form) : null;
  }

  function fallbackCandidate(element) {
    if (element.closest?.("[role='dialog'], [role='navigation'], nav, [data-message-author-role]")
      || !isVisible(element) || ["aria-readonly", "aria-disabled", "aria-hidden"].some(name => element.getAttribute?.(name) === "true")) return null;
    const composer = element.closest?.("[data-testid='composer'], #composer, #composer-container");
    if (composer) return { element, fallbackContainer:composer, reason:"KNOWN_COMPOSER_CONTAINER" };
    const form = element.closest?.("form");
    if (!form || !element.closest?.("main, [role='main']")) return null;
    const controls = [...FALLBACK_SEND_SELECTORS, ...(selectorRegistry.groups.dictationButton ?? []),
      ...selectorRegistry.groups.stopButton].filter(selector => !selector.includes("aria-label*="));
    if (!controls.some(selector => [...form.querySelectorAll(selector)].some(isVisible))) return null;
    return { element, fallbackContainer:form, reason:"PROMPT_CONTROL_FORM" };
  }

  function fallbackCandidates() {
    return [...document.querySelectorAll(FALLBACK_COMPOSER)].map(fallbackCandidate).filter(Boolean);
  }

  function resolveComposer() {
    const registered = selectorRegistry.resolveFirst("composer", selector => document.querySelectorAll(selector), isVisible);
    if (registered) return registered;
    const candidates = fallbackCandidates();
    return candidates.length === 1 ? { ...candidates[0], selector:FALLBACK_COMPOSER } : null;
  }

  function evidence() {
    return {
      selectorVersion: selectorRegistry?.version ?? null,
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
      `Could not find a visible ${group} element.`,
      evidence(),
    );
  }

  function readConversationIdentity() {
    const conversationUrl = canonicalizeUrl(location.href);
    return {
      provider:"CHATGPT_WEB",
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
    if (/\/(auth|login)(\/|\?|$)/.test(url)
      || /log in to chatgpt|sign in to chatgpt|로그인.*chatgpt|세션.*만료/.test(combined)) {
      return "SESSION_AUTH_REQUIRED";
    }
    if (/captcha|verify you are human|로봇이 아님/.test(combined)) return "CAPTCHA_REQUIRED";
    if (/cloudflare|checking your browser|security check|보안 확인/.test(combined)) return "SECURITY_CHECK_REQUIRED";
    if (/rate limit|too many requests|요청 한도|try again later/.test(combined)) return "RATE_LIMITED";
    if (/something went wrong|internal server error|문제가 발생|unable to load/.test(combined)) {
      return "CHATGPT_ERROR_PAGE";
    }
    return null;
  }

  function composerText(element) {
    return element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
      ? element.value
      : (element.innerText || element.textContent || "");
  }

  function composerContentState(element) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      return { state:element.value.trim() ? "FORM_VALUE" : "EMPTY", visibleTextPresent:Boolean(element.value.trim()), domTextPresent:Boolean(element.textContent?.trim()) };
    }
    const visibleTextPresent = Boolean(element.innerText?.trim());
    const domTextPresent = Boolean(element.textContent?.trim());
    return { state:visibleTextPresent ? "VISIBLE_TEXT" : domTextPresent ? "DOM_ONLY_TEXT" : "EMPTY",
      visibleTextPresent, domTextPresent };
  }

  function composerFingerprintInput() {
    const match = resolveComposer();
    const editor = match?.element;
    if (!editor) throw new PageProviderError("UI_CONTRACT_CHANGED", "No verified editor was found.");
    // Pin before async fingerprinting so a removal during hashing is observable.
    composerEditStatus(editor);
    const state = composerContentState(editor);
    const shape = { emptyBlocks:0, breaks:0, placeholderAttributes:0, pseudoElementsWithContent:0 };
    const parts = { editable:[], nonEditable:[], hidden:[] };
    function visit(node, group) {
      if (node.nodeType === 3) {
        parts[group].push(node.data);
        return;
      }
      if (node.nodeType !== 1) return;
      const style = getComputedStyle(node);
      if (node.hidden || style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse"
        || style.contentVisibility === "hidden" || style.opacity === "0") group = "hidden";
      else if (group === "editable" && (node.getAttribute("contenteditable") === "false" || node.inert)) group = "nonEditable";
      if (node.matches("[placeholder],[data-placeholder],[aria-placeholder]")) shape.placeholderAttributes++;
      for (const pseudo of ["::before", "::after"]) {
        const value = getComputedStyle(node, pseudo).content;
        if (value && !["none", "normal", '""', "''"].includes(value)) shape.pseudoElementsWithContent++;
      }
      if (node.tagName === "BR") {
        shape.breaks++;
        if (!node.classList.contains("ProseMirror-trailingBreak")
          && !(node.parentElement.matches("p,div") && node.parentElement.childNodes.length === 1)) parts[group].push("\n");
        return;
      }
      const block = node !== editor && node.matches("p,div");
      if (block && !node.textContent.trim()) shape.emptyBlocks++;
      if (block && node.previousSibling && group === "editable"
        && (node.previousSibling.nodeType === 3 || node.previousSibling.matches?.("p,div"))) parts[group].push("\n");
      for (const child of node.childNodes) visit(child, group);
    }
    visit(editor, "editable");
    const input = editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement;
    const values = {
      bridgeInnerText:(input ? editor.value : editor.innerText).trim(),
      bridgeTextContent:editor.textContent.trim(),
      editable:input ? editor.value : parts.editable.join(""),
      nonEditable:parts.nonEditable.join(""),
      hidden:parts.hidden.join(""),
    };
    return { match, editor, state, values, shape };
  }

  async function inspectComposerFingerprint() {
    const { match, editor, state, values, shape } = composerFingerprintInput();
    const metrics = Object.fromEntries(await Promise.all(Object.entries(values).map(async ([name, value]) =>
      [name, { ...await responseText.utf8Fingerprint(value), utf16Units:value.length, hasNonWhitespace:Boolean(value.trim()) }])));
    if (!editor.isConnected || resolveComposer()?.element !== editor) {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "The editor changed during inspection.");
    }
    const form = editor.closest?.("form");
    const attachmentDom = {};
    if (form) {
      const controls = [...form.querySelectorAll("button, [role='button']")];
      attachmentDom.removeControls = controls.filter(control => /remove|제거/iu.test(control.getAttribute("aria-label") ?? "")).length;
      attachmentDom.inputFiles = [...form.querySelectorAll("input[type='file']")].reduce((count, input) => count + (input.files?.length ?? 0), 0);
      for (const [key, name] of [["diff", "review.diff"], ["instructions", "review-instructions.txt"]]) {
        const names = reviewAttachmentIndicators(form, editor, name);
        attachmentDom[key + "Labels"] = names.labels.length;
        attachmentDom[key + "Text"] = names.text.length;
      }
    }
    return { reuseSupported:true, selector:match.selector, composerState:state.state, metrics, shape,
      editGuard:composerEditStatus(editor), editHistory:root.BridgeComposerEditGuard?.diagnostics?.(),
      ...(form ? { attachmentDom } : {}) };
  }

  function composerEditStatus(editor) {
    const guard = root.BridgeComposerEditGuard;
    return guard ? guard.check(editor) : "COMPOSER_EDIT_HISTORY_UNCONFIRMED";
  }

  function assertPageFocused() {
    if (document.visibilityState !== "visible" || typeof document.hasFocus !== "function" || !document.hasFocus()) {
      throw new PageProviderError("DOCUMENT_NOT_FOCUSED", "The ChatGPT tab is not visible and focused.");
    }
  }

  function editorBody(element) {
    if (!element.classList?.contains("ProseMirror")) return composerText(element);
    const lines = [...element.childNodes];
    if (lines.every(node => node.nodeType === 3)) return element.textContent;
    if (!lines.every((node, index) => node.tagName === "P" || node.tagName === "DIV"
      || (index === 0 && node.nodeType === 3)) || lines.some(line => line.querySelector?.("p,div"))) return null;
    function inlineText(node) {
      if (node.nodeType === 3) return node.data;
      if (node.tagName === "BR") return node.classList.contains("ProseMirror-trailingBreak") ? "" : "\n";
      return [...node.childNodes].map(inlineText).join("");
    }
    return lines.map(line => {
      const onlyChild = line.firstChild;
      if (line.tagName === "DIV" && onlyChild?.tagName === "BR" && !onlyChild.nextSibling) return "";
      return inlineText(line);
    }).join("\n");
  }

  function detectComposer() {
    const match = firstVisible("composer");
    const content = match ? composerContentState(match.element) : null;
    return {
      present:Boolean(match),
      empty:content ? content.state === "EMPTY" : null,
      state:content?.state ?? null,
      visibleTextPresent:content?.visibleTextPresent ?? null,
      domTextPresent:content?.domTextPresent ?? null,
      element:match?.element ?? null,
    };
  }

  function composerAttachmentState(composer) {
    if (!composer?.element) return null;
    const form = composer.element.closest?.("form");
    if (!form) return null;
    const fileInputPresent = [...form.querySelectorAll("input[type='file']")].some(input => input.files?.length > 0);
    const attachmentButtonPresent = [...form.querySelectorAll("button, [role='button']")].some(button => {
      const label = button.getAttribute("aria-label") ?? "";
      return /remove|제거/iu.test(label) && label.trim().length > 0;
    });
    return fileInputPresent || attachmentButtonPresent;
  }
  function inspectPromptInput() {
    const composer = resolveComposer();
    if (!composer) return { composerEmpty:null, attachmentCount:null };
    const container = composer.fallbackContainer ?? composer.element.closest?.("[data-testid='composer'], #composer, #composer-container") ?? composer.element;
    const selectedFiles = [...document.querySelectorAll("input[type='file']")]
      .reduce((count, input) => count + (Number.isSafeInteger(input.files?.length) ? input.files.length : 0), 0);
    const previews = [...container.querySelectorAll("img, video, [data-testid*='attachment'], [data-testid*='file-preview'], [data-testid*='upload-preview']")]
      .filter(isVisible);
    const composerEmpty = composerText(composer.element).trim().length === 0;
    if (!composerEmpty) composerEditStatus(composer.element);
    return { composerEmpty, attachmentCount:selectedFiles + previews.length };
  }

  function detectGeneration() {
    return Boolean(firstVisible("stopButton"));
  }

  function assistantTurn(element) {
    if (!element?.isConnected) return null;
    const selector = "[data-talvt-turn-state]";
    const enclosingTurn = element.closest(selector);
    const nestedTurns = enclosingTurn ? [] : element.querySelectorAll(selector);
    return enclosingTurn ?? (nestedTurns.length === 1 ? nestedTurns[0] : null);
  }

  function assistantCompletion(element) {
    return assistantTurn(element)?.getAttribute("data-talvt-turn-state") === "complete" ? "ASSISTANT_TURN_COMPLETE" : null;
  }

  function decisionNodes(assistant) {
    const composer = resolveComposer();
    const send = composerSend(composer);
    return { turn:assistantTurn(assistant), composer:composer?.element, send:send?.element,
      stop:firstVisible("stopButton")?.element,
      bodies:assistant ? selectorRegistry.groups.messageContent.flatMap(selector =>
        assistant.matches(selector) ? [assistant] : [...assistant.querySelectorAll(selector)]) : [] };
  }

  function composerDiagnostics() {
    return { selectorVersion:selectorRegistry.version, ...sendGateEvidence(), composerSelectors:selectorRegistry.groups.composer.map((selector) => {
      const matches = [...document.querySelectorAll(selector)];
      return { selector, matched:matches.length, visible:matches.filter(isVisible).length,
        samples:matches.slice(0, 3).map((element) => {
          const style = getComputedStyle(element), rect = element.getBoundingClientRect();
          return { tagName:element.tagName, display:style.display, visibility:style.visibility,
            width:rect.width, height:rect.height, acceptedByVisibility:isVisible(element),
            connected:element.isConnected, disabled:element.disabled === true,
            readOnly:element.readOnly === true, editable:element.isContentEditable === true };
        }) };
    }), editableCandidates:["textarea", "[contenteditable='true']", "[role='textbox']"].map(selector => {
      // These counts diagnose selector coverage; they never select a composer.
      const matches = [...document.querySelectorAll(selector)];
      return { selector, matched:matches.length, visible:matches.filter(isVisible).length,
        samples:matches.slice(0, 3).map(element => ({ tagName:element.tagName,
          role:element.getAttribute?.("role") ?? null, contentEditable:element.getAttribute?.("contenteditable") ?? null,
          inForm:Boolean(element.closest?.("form")), inMain:Boolean(element.closest?.("main, [role='main']")),
          excludedAncestor:Boolean(element.closest?.("[role='dialog'], [role='navigation'], nav, [data-message-author-role]")),
          readOnly:element.getAttribute?.("aria-readonly") === "true",
          disabled:element.getAttribute?.("aria-disabled") === "true",
          ancestors:(() => {
            const result = [];
            for (let parent = element; parent && result.length < 8; parent = parent.parentElement) {
              result.push({ tagName:parent.tagName, role:parent.getAttribute?.("role") ?? null,
                elementId:String(parent.id ?? "").slice(0, 80), testId:parent.getAttribute?.("data-testid")?.slice(0, 80) ?? null });
            }
            return result;
          })(),
          controls:[...(element.closest?.("form")?.querySelectorAll("button") ?? [])].slice(0, 16).map(button => ({
            tagName:button.tagName, controlLabel:button.getAttribute?.("aria-label")?.slice(0, 160) ?? null,
            testId:button.getAttribute?.("data-testid")?.slice(0, 80) ?? null,
            disabled:button.disabled === true, ariaDisabled:button.getAttribute?.("aria-disabled") === "true",
            acceptedByVisibility:isVisible(button),
          })),
          fallbackReason:element.matches?.(FALLBACK_COMPOSER) ? fallbackCandidate(element)?.reason ?? null : null })) };
    }), composerFallback:{ selector:FALLBACK_COMPOSER, eligible:fallbackCandidates().length,
      selected:Boolean(resolveComposer()?.fallbackContainer) } };
  }

  function inspectPageState({ includeDiagnostics = false } = {}) {
    assertContract();
    if (!identifyPage()) return {status:"UI_CONTRACT_CHANGED",composerPresent:false};
    const composer = detectComposer();
    const input = inspectPromptInput();
    const generating = detectGeneration();
    const authenticationSignal = composer.present || generating ? null : detectAuthentication();
    const pageState = { readyState:document.readyState ?? null,
      visibilityState:document.visibilityState ?? null, hasFocus:document.hasFocus?.() ?? null,
      authenticationSignal };
    if (composer.present || generating) {
      return { status:"READY", composerPresent:composer.present, pageState, composerEmpty:composer.empty, attachmentCount:input.attachmentCount,
        ...(includeDiagnostics ? { composerEmpty:composer.empty, composerState:composer.state,
          composerVisibleTextPresent:composer.visibleTextPresent, composerDomTextPresent:composer.domTextPresent,
          attachmentsPresent:composerAttachmentState(composer) } : {}),
        diagnostics:composer.present && !includeDiagnostics ? null : composerDiagnostics() };
    }
    return {
      status:authenticationSignal ?? "UI_CONTRACT_CHANGED",
      composerPresent:false,
      composerEmpty:input.composerEmpty, attachmentCount:input.attachmentCount,
      pageState,
      diagnostics:composerDiagnostics(),
    };
  }

  function setNativeValue(element, value) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      const prototype = element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (!setter) throw new PageProviderError("UI_CONTRACT_CHANGED", "Composer value setter is unavailable.");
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
    let inserted = false;
    try { inserted = document.execCommand("insertText", false, value); } catch { inserted = false; }
    if (!inserted || !(element.innerText || "").trim()) {
      element.textContent = value;
      element.dispatchEvent(new InputEvent("input", { bubbles:true, inputType:"insertText", data:value }));
    }
    selection.removeAllRanges();
  }

  function extractAssistantResponse(element) {
    // The provider has already identified the assistant body. Read its visible
    // representation without rebuilding formatting or comparing another source.
    const text = responseText.elementText(element, selectorRegistry.groups.messageContent, selectorTelemetry);
    return typeof element.innerText === "string" ? element.innerText : text;
  }

  function messageContainer(roleNode) {
    for (const selector of selectorRegistry.groups.messageContainer) {
      const container = roleNode.closest(selector);
      if (container) {
        selectorTelemetry.set("messageContainer", selector);
        return container;
      }
    }
    return roleNode;
  }

  function messageId(container) {
    return container.getAttribute("data-message-id")
      || container.getAttribute("data-testid")
      || container.id
      || null;
  }

  function searchMessageIds(unit) {
    // Only collapse repeats within one unit. seenIds still rejects a second unit.
    return [...new Set((unit.getAttribute("data-chatgpt-search-message-ids") ?? "").split(/\s+/u).filter(Boolean))];
  }

  function identifyMessage(container, selectedId = null) {
    const value = selectedId ?? messageId(container);
    if (!value) return { id:null, kind:"UNAVAILABLE", source:null };
    const searchIds = container.matches?.("[data-chatgpt-search-unit-key]")
      ? searchMessageIds(container)
      : [];
    if (searchIds.length === 1 && searchIds[0] === value) return { id:value, kind:"PROVIDER_STABLE", source:"CHATGPT_SEARCH_MESSAGE_ID" };
    if (container.getAttribute?.("data-message-id")) return { id:value, kind:"PROVIDER_STABLE", source:"DATA_MESSAGE_ID" };
    return { id:value, kind:"DOCUMENT_LOCAL", source:container.hasAttribute?.("data-testid") ? "DATA_TEST_ID" : "DOM_ELEMENT_ID" };
  }

  // Only an accessibility heading outside message content can prove its single sibling branch.
  function headingRole(node, content, userSearchBody = false) {
    const labels = new Map([["내가 한 말:", "user"], ["You said:", "user"],
      ["ChatGPT 답변:", "assistant"], ["ChatGPT said:", "assistant"]]);
    for (let parent = content; parent; parent = parent.parentElement) {
      const children = [...(parent.children ?? [])];
      const headings = children.filter(child => child.tagName === "H4" && child.classList?.contains("sr-only"));
      if (!headings.length) continue;
      if (headings.length !== 1 || children.length !== 2) return null;
      const heading = headings[0], branch = children.find(child => child !== heading);
      let label = (heading.textContent ?? "").trim();
      if (label === "내가 한 말:나") label = "내가 한 말:";
      if (label === "ChatGPT 답변:ChatGPT") label = "ChatGPT 답변:";
      const role = labels.get(label);
      const bodySelector = "[data-markdown-text-tone='user-message'], [data-markdown-text-style='assistant-message'], [data-testid='collapsible-user-message-content'], [data-message-content], .markdown"
        + (userSearchBody ? ", [data-search-result-target]" : "");
      if (!role || !content.matches?.(bodySelector) || heading.closest(bodySelector) || !branch?.contains(content) || (node !== parent && !branch.contains(node) && !node.contains(parent))
        || parent.querySelectorAll("h4.sr-only").length !== 1) return null;
      // An outer turn wrapper is eligible only when all message evidence belongs to this one inner block.
      if (node !== parent && node.contains(parent) && (node.querySelectorAll("h4.sr-only").length !== 1
        || [...node.querySelectorAll(bodySelector + ", [data-message-author-role], [data-chatgpt-search-unit-key]")]
          .some(item => !parent.contains(item)))) return null;
      const bodies = [branch, ...branch.querySelectorAll(bodySelector)].filter(item => item.matches(bodySelector));
      const roots = bodies.filter(item => !bodies.some(other => other !== item && other.contains(item)));
      if (roots.length !== 1 || !roots[0].contains(content)) return null;
      const roleNodes = [node, parent, ...parent.querySelectorAll("[data-message-author-role], [data-chatgpt-search-unit-key]")];
      for (const item of roleNodes) {
        const explicit = item.getAttribute("data-message-author-role");
        const suffix = item.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
        if ((explicit && explicit !== role) || (suffix && suffix !== role)) return null;
      }
      // Distinct sibling units under one heading cannot borrow each other's role proof.
      const units = [...branch.querySelectorAll("[data-chatgpt-search-unit-key]")];
      if (branch.getAttribute("data-chatgpt-search-unit-key") !== null) units.unshift(branch);
      if (units.length > 1 || parent.querySelectorAll("[data-message-author-role]").length > 1) return null;
      return { role, content, container:parent, proof:{ source:"PAGE_ACCESSIBILITY_HEADING", tagName:"H4", label,
        relation:"DIRECT_SIBLING_MESSAGE_BRANCH", headingCount:1, messageBranchCount:1 } };
    }
    return null;
  }
  function messageEvidence(roleNode) {
    const content = roleNode.querySelector("[data-markdown-text-tone='user-message'], [data-markdown-text-style='assistant-message'], [data-testid='collapsible-user-message-content'], [data-message-content], .markdown");
    if (content) return headingRole(roleNode, content);
    const body = userSearchMessageBody(roleNode);
    return body ? headingRole(roleNode, body, true) : headingRole(roleNode, roleNode);
  }

  function userSearchMessageBody(node) {
    const key = node.getAttribute("data-chatgpt-search-unit-key");
    const id = node.getAttribute("data-chatgpt-search-message-ids")?.trim();
    if (!key?.endsWith(":user") || !/^[\w-]+$/u.test(id ?? "")) return null;
    const scopes = node.querySelectorAll("[data-content-search-unit-key]");
    const bubbles = node.querySelectorAll("[data-user-message-bubble='true']");
    if (scopes.length !== 1 || scopes[0].getAttribute("data-content-search-unit-key") !== key
      || bubbles.length !== 1 || bubbles[0].getAttribute("data-user-message-has-prompt") !== "true"
      || !scopes[0].contains(bubbles[0])) return null;
    // Search also marks inline links. In document order one outer body must
    // contain every other target. Sibling bodies remain ambiguous.
    const [body, ...nested] = bubbles[0].querySelectorAll("[data-search-result-target]");
    return body && nested.every(item => body.contains(item)) ? body : null;
  }

  function readMessages() {
    assertContract();
    // Inspect the union in DOM order: a search unit must not hide a legacy message.
    const selectors = ["[data-chatgpt-search-unit-key]", ...selectorRegistry.groups.message];
    const roleNodes = [...document.querySelectorAll(selectors.join(", "))];
    const seen = new Set(), seenIds = new Set(), messages = [];
    let messageSelectorRecorded = false;
    roleNodes.forEach((roleNode) => {
      const evidence = messageEvidence(roleNode);
      if (!evidence) throw new PageProviderError("UI_CONTRACT_CHANGED", "Message role evidence is unavailable.");
      if (seen.has(evidence.container)) return;
      seen.add(evidence.container);
      const unit = evidence.container.matches?.("[data-chatgpt-search-unit-key]") ? evidence.container
        : evidence.container.querySelector("[data-chatgpt-search-unit-key]");
      let id;
      if (unit) {
        const ids = searchMessageIds(unit);
        if (ids.length !== 1 || seenIds.has(ids[0])) throw new PageProviderError("AMBIGUOUS_PROMPT_BINDING", "Message identity is ambiguous.");
        id = ids[0];
        const legacy = unit.getAttribute("data-message-id");
        const bodies = evidence.role === "assistant" ? [...unit.querySelectorAll("[data-response-body]")] : [];
        if ((legacy && legacy !== id) || bodies.length > 1
          || (bodies.length && (bodies[0].getAttribute("data-response-body") !== id || !bodies[0].contains(evidence.content)))) {
          throw new PageProviderError("AMBIGUOUS_PROMPT_BINDING", "Message body identity conflicts with its search unit.");
        }
      } else id = messageId(messageContainer(roleNode));
      if (id && seenIds.has(id)) throw new PageProviderError("AMBIGUOUS_PROMPT_BINDING", "Message identity is ambiguous.");
      if (id) seenIds.add(id);
      messages.push({ id, identity:identifyMessage(unit ?? evidence.container,id), role:evidence.role, text:evidence.role === "assistant" ? extractAssistantResponse(evidence.content)
        : responseText.elementText(evidence.content, selectorRegistry.groups.messageContent, selectorTelemetry),
        index:messages.length, element:evidence.content, container:evidence.container });
      if (!messageSelectorRecorded) {
        const selector = selectors.find(candidate => roleNode.matches(candidate));
        if (selector) {
          selectorTelemetry.set("message", selector);
          messageSelectorRecorded = true;
        }
      }
    });
    return messages;
  }

  function expandUserMessage(message) {
    if (message.role !== "user" || !message.element?.isConnected || !message.container?.isConnected) return false;
    const buttons = [...message.container.querySelectorAll("button, [role='button']")].filter(button => {
      const label = (button.getAttribute("aria-label") || button.textContent || button.getAttribute("title") || "").trim();
      return /^(?:더 보기|Show more)$/iu.test(label) && !button.disabled
        && button.getAttribute("aria-disabled") !== "true" && button.getAttribute("aria-expanded") !== "true";
    });
    if (buttons.length !== 1) return false;
    buttons[0].click();
    return true;
  }

  function findSendControl() {
    assertContract();
    const composer = resolveComposer();
    const match = composerSend(composer);
    if (!match) {
      const state = composer?.element ? composerContentState(composer.element).state : "UNAVAILABLE";
      return { state:state === "EMPTY" ? "CONFIRMED_EMPTY_COMPOSER" : "UNKNOWN" };
    }
    return { state:match.element.disabled || match.element.getAttribute("aria-disabled") === "true"
      ? "DISABLED" : "ENABLED", selector:match.selector };
  }

  // Keep failure evidence about the selected control and upload indicators, never page text.
  function pageIssue() {
    const alertText = [...document.querySelectorAll("[role='alert'], [data-testid*='toast'], [data-testid*='error']")]
      .filter(isVisible).map(element => String(element.innerText ?? element.textContent ?? "").slice(0, 400).toLowerCase()).join("\n");
    return /rate limit|too many requests|요청 한도|try again later/u.test(alertText) ? "RATE_LIMITED"
      : /something went wrong|internal server error|문제가 발생|unable to load/u.test(alertText) ? "CHATGPT_ERROR_PAGE" : null;
  }

  function sendGateEvidence() {
    const composer = resolveComposer();
    const form = composer?.element?.closest?.("form") ?? null;
    const state = findSendControl();
    const send = composerSend(composer);
    const diff = form && composer?.element ? reviewAttachmentIndicators(form, composer.element, "review.diff") : { labels:[], text:[] };
    const instructions = form && composer?.element
      ? reviewAttachmentIndicators(form, composer.element, "review-instructions.txt") : { labels:[], text:[] };
    const scopedSendCount = form ? visibleSendCandidates(form).size : 0;
    const pageSendCount = visibleSendCandidates(document, selectorRegistry.groups.sendButton).size;
    const progress = form ? [...form.querySelectorAll("[role='progressbar'], progress, [aria-busy='true']")]
      .filter(isVisible).length : 0;
    const pageIssueSignal = pageIssue();
    return {
      sendControlState:state?.state ?? "UNKNOWN",
      sendControlSelector:state?.selector ?? send?.selector ?? null,
      sendControlMatchCount:pageSendCount,
      sendControlScopedMatchCount:scopedSendCount,
      sendControlNativeDisabled:send ? send.element.disabled === true : null,
      sendControlAriaDisabled:send ? send.element.getAttribute("aria-disabled") === "true" : null,
      sendControlMatchesComposer:Boolean(send && composer?.element?.closest?.("form")
        && send.element.closest?.("form") === composer.element.closest("form")),
      composerState:composer?.element ? composerContentState(composer.element).state : "UNAVAILABLE",
      pageVisibilityState:document.visibilityState ?? "UNKNOWN",
      pageHasFocus:document.hasFocus?.() ?? null,
      pageIssueSignal,
      attachmentDiffChipCount:diff.labels.length + diff.text.length,
      attachmentInstructionsChipCount:instructions.labels.length + instructions.text.length,
      attachmentProgressIndicatorCount:progress,
      attachmentBusyIndicatorCount:form ? [...form.querySelectorAll("[aria-busy='true']")].filter(isVisible).length : 0,
    };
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
    throw new PageProviderError("MESSAGE_SEND_FAILED", "ChatGPT send control did not become enabled.", {
      ...evidence(), ...sendGateEvidence(),
    });
  }

  async function reviewFile(attachment) {
    if (!(attachment.fileName === "review.diff" && attachment.mimeType === "text/x-diff"
      || attachment.fileName === "review-instructions.txt" && attachment.mimeType === "text/plain")
      || !Number.isSafeInteger(attachment.utf8Bytes) || attachment.utf8Bytes < 1 || attachment.utf8Bytes > 1_048_576
      || !/^[a-f0-9]{64}$/u.test(attachment.sha256 ?? "") || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(attachment.base64 ?? "")) {
      throw new PageProviderError("INVALID_WEB_ATTACHMENT", "The review attachment metadata is invalid.");
    }
    const binary = atob(attachment.base64), bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const sha256 = [...digest].map(value => value.toString(16).padStart(2, "0")).join("");
    if (bytes.length !== attachment.utf8Bytes || sha256 !== attachment.sha256) {
      throw new PageProviderError("INVALID_WEB_ATTACHMENT", "Review attachment bytes do not match their fingerprint.");
    }
    return new File([bytes], attachment.fileName, { type:attachment.mimeType });
  }

  function reviewAttachmentIndicators(form, editor, name) {
    if (!form) return { labels:[], text:[] };
    const dot = name.lastIndexOf(".");
    const displayName = new RegExp(`^${name.slice(0, dot)}(?:\\s?\\((?:\\d+|\\d{8}[ -]\\d{6})\\))?\\.${name.slice(dot + 1)}$`, "iu");
    const labels = [...form.querySelectorAll("button, [role='button']")].filter(button => {
      const label = button.getAttribute("aria-label")?.trim() ?? "";
      return displayName.test(label) || displayName.test(button.getAttribute("title")?.trim() ?? "")
        || displayName.test(label.replace(/^(?:remove(?: file| attachment)?|제거)\s*:?\s*/iu, "")
          .replace(/\s*(?:파일\s*)?제거$/u, "").trim());
    });
    const text = [...form.querySelectorAll("span,div,p")].filter(node =>
      !editor.contains(node) && node.childElementCount === 0 && displayName.test(node.textContent.trim()));
    return { labels, text };
  }

  async function attachReviewFiles(attachments, signal, observe, composerElement) {
    const files = await Promise.all(attachments.map(reviewFile));
    const composerForm = composerElement?.closest("form");
    if (!composerForm) throw new PageProviderError("ATTACHMENT_COMPOSER_UNAVAILABLE", "ChatGPT attachment composer form is unavailable.");
    const matchingChips = file => {
      const { labels, text } = reviewAttachmentIndicators(composerElement.closest("form"), composerElement, file.name);
      return text.length ? text : labels;
    };
    if (files.some(file => matchingChips(file).length)) throw new PageProviderError("ATTACHMENT_ALREADY_PRESENT", "The composer already contains a review attachment.");
    const transfer = new DataTransfer();
    files.forEach(file => transfer.items.add(file));
    transfer.effectAllowed = "copy";
    transfer.dropEffect = "copy";
    for (const type of ["dragenter", "dragover", "drop"]) {
      composerElement.dispatchEvent(new DragEvent(type, { bubbles:true, cancelable:true, dataTransfer:transfer }));
    }
    const deadline = Date.now() + 5_000;
    let validationSource = null;
    while (Date.now() < deadline) {
      const chips = files.map(matchingChips);
      if (chips.some(matches => matches.length > 1)) throw new PageProviderError("ATTACHMENT_INPUT_MISMATCH", "ChatGPT showed an ambiguous review attachment.");
      if (chips.every(matches => matches.length === 1 && isVisible(matches[0]))) {
        validationSource = "COMPOSER_DROP_ATTACHMENT";
        break;
      }
      await sleep(100, signal);
    }
    if (!validationSource) throw new PageProviderError("ATTACHMENT_INPUT_MISMATCH", "ChatGPT did not show all exact review files in the composer.");
    for (const { fileName, utf8Bytes, sha256 } of attachments) {
      observe?.({ type:"ATTACHMENT_INPUT_READY", evidence:{ fileName, utf8Bytes, sha256, validationSource } });
    }
    await sleep(800, signal);
    return () => {
      const chips = files.map(matchingChips);
      const details = {
        attachmentExpectedCount:files.length,
        attachmentConfirmedCount:chips.filter(matches => matches.length === 1 && isVisible(matches[0])).length,
        attachmentMissingCount:chips.filter(matches => matches.length === 0).length,
        attachmentAmbiguousCount:chips.filter(matches => matches.length > 1).length,
        attachmentFormChanged:composerElement.closest("form") !== composerForm,
      };
      const form = composerElement.closest("form");
      const removeCount = [...(form?.querySelectorAll("button, [role='button']") ?? [])].filter(button =>
        /remove|제거/iu.test(button.getAttribute("aria-label") ?? "")).length;
      if (details.attachmentConfirmedCount !== files.length || removeCount !== files.length) {
        throw new PageProviderError("ATTACHMENT_INPUT_MISMATCH", "A verified review attachment is missing before dispatch.", details);
      }
    };
  }

  function assertDispatchComposer(composer, signal) {
    root.ProviderSDK.assertDispatchComposer(composer.element, signal,
      [...selectorRegistry.groups.composer, FALLBACK_COMPOSER],
      (node, selector) => selector === FALLBACK_COMPOSER ? Boolean(fallbackCandidate(node)) : isVisible(node));
  }

  async function submitPrompt(text, signal, { assertCanMutate, observe, attachment, reuseDraft } = {}) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const composer = await waitForVisible("composer", 30_000, signal);
    assertDispatchComposer(composer, signal);
    assertCanMutate?.();
    assertPageFocused();
    const form = composer.element.closest("form");
    if (!form) throw new PageProviderError("COMPOSER_STATE_UNVERIFIABLE", "ChatGPT composer state cannot be verified.");
    const composerState = composerContentState(composer.element);
    const expectedText = text.replace(/\r\n?/gu, "\n");
    const readPrompt = element => {
      if (!reuseDraft) return editorBody(element)?.replace(/\r\n?/gu, "\n");
      const { editor, values } = composerFingerprintInput();
      if (attachment || editor !== element || element !== composer.element || composerEditStatus(editor) !== null
        || !Number.isSafeInteger(reuseDraft.observedAt)
        || root.BridgeComposerEditGuard?.diagnostics?.()?.observedAt !== reuseDraft.observedAt
        || values.hidden || values.nonEditable || !values.editable || values.editable !== expectedText
        || detectGeneration() || composerAttachmentState(detectComposer()) !== false
        || inspectPromptInput().attachmentCount !== 0) {
        throw new PageProviderError("QUERY_RESTORED_DRAFT_UNVERIFIED", "Restored prompt changed before dispatch.");
      }
      return values.editable;
    };
    if (reuseDraft) readPrompt(composer.element);
    else if (composerState.state !== "EMPTY") {
      throw new PageProviderError("COMPOSER_NOT_EMPTY", "The existing ChatGPT draft was preserved.", {
        composerState:composerState.state,
        composerVisibleTextPresent:composerState.visibleTextPresent,
        composerDomTextPresent:composerState.domTextPresent,
      });
    }
    const existingAttachments = form.querySelectorAll(
      "input[type='file'], button[aria-label*='remove' i], button[aria-label*='제거'], [role='button'][aria-label*='remove' i], [role='button'][aria-label*='제거']",
    );
    if ([...existingAttachments].some(item => item.matches("input[type='file']") ? item.files?.length : true)) {
      throw new PageProviderError("COMPOSER_HAS_ATTACHMENT", "The existing ChatGPT attachment was preserved.");
    }
    if (!reuseDraft) {
      composer.element.focus();
      setNativeValue(composer.element, expectedText);
    }
    assertDispatchComposer(composer, signal);
    const attachmentsConfirmed = attachment ? await attachReviewFiles(
      [attachment, ...(attachment.instructions ? [attachment.instructions] : [])], signal, observe, composer.element) : null;
    observe?.("SEND_CONTROL");
    await sleep(250, signal);
    const sendButton = await waitForEnabledSend(signal);
    // Allow one transient loss after input. Never activate a different window,
    // reinsert text or retry a click. Recheck the exact editor after every wait.
    let remaining = 10;
    const focused = () => document.visibilityState === "visible" && document.hasFocus?.() === true;
    const waitForFocus = async () => {
      while (!focused() && remaining > 0) {
        remaining--;
        await sleep(100, signal);
        assertCanMutate?.();
        assertDispatchComposer(composer, signal);
        if (firstVisible("composer")?.element !== composer.element
          || readPrompt(composer.element) !== expectedText
          || detectGeneration() || (!attachment && inspectPromptInput().attachmentCount !== 0)) {
          throw new PageProviderError("UI_CONTRACT_CHANGED", "The prompt changed while waiting for focus.");
        }
      }
    };
    if (!focused()) await waitForFocus();
    assertCanMutate?.();
    assertPageFocused();
    const currentComposer = firstVisible("composer");
    if (currentComposer?.element !== composer.element
      || (composer.fallbackContainer && currentComposer.fallbackContainer !== composer.fallbackContainer)
      || composerSend(currentComposer)?.element !== sendButton.element
      || sendButton.element.disabled || sendButton.element.getAttribute("aria-disabled") === "true") {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "Composer or send control changed before prompt dispatch.", evidence());
    }
    const comparedText = readPrompt(currentComposer.element);
    if (comparedText === undefined) {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "Cannot read the full editor body.", evidence());
    }
    const matches = comparedText === expectedText;
    const fingerprint = await responseText.utf8Fingerprint(expectedText);
    if (reuseDraft && (fingerprint.sha256 !== reuseDraft.sha256 || fingerprint.utf8Bytes !== reuseDraft.utf8Bytes)) {
      throw new PageProviderError("QUERY_RESTORED_DRAFT_UNVERIFIED", "Restored prompt fingerprint mismatch.");
    }
    const observed = matches ? fingerprint : await responseText.utf8Fingerprint(comparedText);
    observe?.({ type:"COMPOSER_INSPECTED", evidence:{
      expectedBodySha256:fingerprint.sha256, expectedBodyUtf8Bytes:fingerprint.utf8Bytes,
      composerBodySha256:observed.sha256, composerBodyUtf8Bytes:observed.utf8Bytes,
      composerBodyMatches:matches,
      composerBodySource:currentComposer.element.classList?.contains("ProseMirror") ? "STRUCTURED_TEXT" : "COMPOSER_TEXT",
    } });
    if (!matches) {
      let firstDifferenceOffset = 0;
      while (firstDifferenceOffset < comparedText.length && firstDifferenceOffset < expectedText.length
        && comparedText[firstDifferenceOffset] === expectedText[firstDifferenceOffset]) firstDifferenceOffset++;
      throw new PageProviderError("MESSAGE_SEND_FAILED", "Composer text differs from the requested prompt; nothing was sent.", {
        reason:"COMPOSER_TEXT_MISMATCH", dispatchStatus:"NOT_DISPATCHED",
        expectedTextLength:expectedText.length, observedTextLength:comparedText.length,
        firstDifferenceOffset,
      });
    }
    if (!focused()) await waitForFocus();
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    assertCanMutate?.();
    assertPageFocused();
    if (firstVisible("composer")?.element !== currentComposer.element
      || readPrompt(currentComposer.element) !== expectedText
      || firstVisible("sendButton")?.element !== sendButton.element
      || sendButton.element.disabled || sendButton.element.getAttribute("aria-disabled") === "true") {
      throw new PageProviderError("UI_CONTRACT_CHANGED", "Composer or send control changed during verification.", evidence());
    }
    attachmentsConfirmed?.();
    assertDispatchComposer(composer, signal);
    observe?.("SEND_ATTEMPTED");
    sendButton.element.click();
  }

  function clearComposerDraft(verifyBeforeEdit) {
    assertPageFocused();
    const composer = detectComposer();
    if (!composer.present || composerAttachmentState(composer) !== false || detectGeneration()) {
      throw new PageProviderError("COMPOSER_CLEAR_UNSAFE", "The composer or its attachment state is unavailable.");
    }
    if (composer.empty === true) return;
    if (!["FORM_VALUE", "VISIBLE_TEXT"].includes(composer.state)) {
      throw new PageProviderError("COMPOSER_CLEAR_UNSAFE", "The composer does not contain an identifiable visible draft.");
    }
    const element = composer.element;
    element.focus();
    const focused = detectComposer();
    if (document.activeElement !== element || focused.element !== element ||
      composerAttachmentState(focused) !== false || detectGeneration()) {
      throw new PageProviderError("COMPOSER_CLEAR_UNSAFE", "The composer changed before the edit.");
    }
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) element.select();
    else {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    verifyBeforeEdit?.(element);
    if (!document.execCommand("delete") || detectComposer().empty !== true) {
      throw new PageProviderError("COMPOSER_CLEAR_UNCONFIRMED", "The browser did not confirm an empty composer.");
    }
  }

  async function clearVerifiedComposerDraft(expected, assertCurrent, { requireUntouched = false } = {}) {
    const input = composerFingerprintInput();
    const verifyEditHistory = editor => {
      if (!requireUntouched) return;
      const code = composerEditStatus(editor);
      if (code) throw new PageProviderError(code, "The restored draft's edit history is not safe for cleanup.");
    };
    verifyEditHistory(input.editor);
    const text = input.values.editable.replace(/\r\n?/gu, "\n");
    const observed = await responseText.utf8Fingerprint(text);
    const mismatch = () => new PageProviderError("COMPOSER_DRAFT_CHANGED", "The existing draft does not match the unsent turn.");
    if (!text.trim() || observed.utf8Bytes !== expected?.utf8Bytes || observed.sha256 !== expected?.sha256
      || input.values.nonEditable || input.values.hidden) throw mismatch();
    assertCurrent();
    clearComposerDraft(element => {
      assertCurrent();
      verifyEditHistory(element);
      const current = composerFingerprintInput();
      if (document.activeElement !== element || element !== input.editor || current.editor !== element || current.values.nonEditable
        || current.values.hidden || current.values.editable.replace(/\r\n?/gu, "\n") !== text
        || detectGeneration() || inspectPromptInput().attachmentCount !== 0) throw mismatch();
    });
    const after = composerFingerprintInput();
    if (after.editor !== input.editor || after.values.editable || after.values.hidden || after.values.nonEditable
      || composerAttachmentState(detectComposer()) !== false || inspectPromptInput().attachmentCount !== 0) {
      throw new PageProviderError("COMPOSER_CLEAR_UNCONFIRMED", "Input or attachments remain after the edit.");
    }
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

  const registration = {
    provider:"CHATGPT_WEB",
    supportsReviewAttachments:true,
    rootUrl:"https://chatgpt.com/",
    matches:(value) => canonicalizeUrl(value) !== null,
    assertContract,
    identifyPage,
    detectAuthentication,
    detectComposer,
    inspectComposerFingerprint,
    readConversationIdentity,
    readMessages,
    identifyMessage,
    expandUserMessage,
    findSendControl,
    clearComposerDraft,
    clearVerifiedComposerDraft,
    submitPrompt,
    detectGeneration,
    assistantCompletion,
    pageIssue,
    decisionNodes,
    receivedDiff:responseText?.receivedDiff,
    utf8Fingerprint:responseText?.utf8Fingerprint,
    cancelGeneration,
    extractAssistantResponse,
    inspectPageState,
    inspectPromptInput,
    evidence,
    resetEvidence,
    mutationRoot,
    canonicalizeUrl,
    conversationIdFromUrl,
  };
  root.ProviderSDK.register(root.WebBridgeProviderDefinitions.CHATGPT_WEB, registration, responseText, pageProviders);
})(globalThis);
