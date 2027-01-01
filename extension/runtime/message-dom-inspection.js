import { CHATGPT_WEB_TARGET_PROVIDER } from "./provider-target.js";

const plainConversationUrl = /^https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}$/u;

// Runs in the ChatGPT page's MAIN world so it can observe the exact Blob used
// by the site's own file-preview Download button. It returns only a digest.
export async function captureChatGPTAttachmentDownload(request) {
  const conversationId = location.pathname.match(/^\/c\/([a-f0-9-]{36})\/?$/iu)?.[1] ?? null;
  const fail = code => ({ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"UNAVAILABLE", code,
    turnId:request?.turnId ?? null, conversationId, userMessageId:request?.userMessageId ?? null,
    fileName:request?.fileName ?? null });
  if (!request || location.href !== request.conversationUrl || conversationId !== request.conversationId) {
    return fail("TAB_CHANGED");
  }
  const ids = [...document.querySelectorAll("[data-chatgpt-search-message-ids], [data-message-id]")]
    .filter(node => node.getAttribute("data-message-id") === request.userMessageId
      || (node.getAttribute("data-chatgpt-search-message-ids") ?? "").split(/\s+/u).includes(request.userMessageId));
  const users = ids.filter(node => {
    const role = node.getAttribute("data-message-author-role")
      ?? node.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
    return role === "user";
  });
  if (users.length !== 1) return fail(users.length ? "ATTACHMENT_MESSAGE_AMBIGUOUS" : "ATTACHMENT_MESSAGE_NOT_FOUND");
  const message = users[0];
  const expectedName = String(request.fileName ?? "").trim();
  const extension = expectedName.lastIndexOf(".");
  const stem = extension > 0 ? expectedName.slice(0, extension) : expectedName;
  const suffix = extension > 0 ? expectedName.slice(extension) : "";
  const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const displayNamePattern = new RegExp(`^${escaped(stem)}(?:\\((?:\\d+|\\d{8}[ -]\\d{6})\\))?${escaped(suffix)}$`, "iu");
  const chips = [...message.querySelectorAll("button, [role='button']")].filter(button =>
    displayNamePattern.test((button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent || "").trim()));
  if (chips.length !== 1) return fail(chips.length ? "ATTACHMENT_CHIP_AMBIGUOUS" : "ATTACHMENT_CHIP_NOT_FOUND");
  const observedFileName = (chips[0].getAttribute("aria-label") || chips[0].getAttribute("title") || chips[0].textContent || "").trim();
  const expectedStem = stem.replace(/\((?:\d+|\d{8}[ -]\d{6})\)$/u, "");
  const viewerMatches = header => [header, ...header.querySelectorAll("button, [role='button'], [title], span")].some(node =>
    [node.getAttribute("aria-label"), node.getAttribute("title"), node.textContent].some(value => {
      const label = value?.trim() ?? "";
      if (displayNamePattern.test(label)) return true;
      if (!/(?:파일 작업|file actions?)$/iu.test(label)) return false;
      const fileLabel = label.replace(/\s+(?:파일 작업|file actions?)$/iu, "");
      return displayNamePattern.test(fileLabel) || fileLabel.replace(/\((?:\d+|\d{8}[ -]\d{6})\)$/u, "") === expectedStem;
    }));
  const visibleHeaders = () => [...document.querySelectorAll("[data-testid='viewer-header']")]
    .filter(header => header.isConnected && !header.hidden && header.getClientRects().length
      && getComputedStyle(header).visibility !== "hidden");
  const openHeaders = visibleHeaders();
  // A same-name preview has no message identity; close it before opening the exact message's chip.
  if (openHeaders.length) {
    if (openHeaders.length !== 1) return fail("ATTACHMENT_PREVIEW_CLOSE_AMBIGUOUS");
    const closeButtons = [...openHeaders[0].querySelectorAll("button, [role='button']")].filter(button =>
      /^(?:뷰어 닫기|close viewer|close)$/iu.test((button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent || "").trim()));
    if (closeButtons.length !== 1) return fail(closeButtons.length ? "ATTACHMENT_PREVIEW_CLOSE_AMBIGUOUS" : "ATTACHMENT_PREVIEW_CLOSE_BUTTON_NOT_FOUND");
    closeButtons[0].click();
    const closeDeadline = Date.now() + 1_000;
    while (visibleHeaders().length && Date.now() < closeDeadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (visibleHeaders().length) return fail("ATTACHMENT_PREVIEW_CLOSE_UNCONFIRMED");
  }
  const downloadControls = scope => [...scope.querySelectorAll("button, [role='button']")].filter(button => {
    const label = (button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent || "").trim();
    return /^(?:다운로드|download)$/iu.test(label);
  });
  const priorDownloadControls = new Set(expectedName === "review-instructions.txt" ? downloadControls(document) : []);
  let downloadButton = null;
  let previewDownloadMethod = "PREVIEW_DOWNLOAD_BUTTON";
  chips[0].click();
  const deadline = Date.now() + 8_000;
  while (!downloadButton && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
    if (location.href !== request.conversationUrl || !message.isConnected) return fail("TAB_CHANGED");
    const candidates = visibleHeaders().filter(viewerMatches);
    if (candidates.length > 1) return fail("ATTACHMENT_PREVIEW_AMBIGUOUS");
    const header = candidates[0];
    if (header) {
      const buttons = downloadControls(header);
      if (buttons.length > 1) return fail("ATTACHMENT_DOWNLOAD_BUTTON_AMBIGUOUS");
      downloadButton = buttons[0];
    } else if (expectedName === "review-instructions.txt") {
      const buttons = downloadControls(document).filter(button => !priorDownloadControls.has(button) && button.isConnected
        && !button.hidden && button.getClientRects().length && getComputedStyle(button).visibility !== "hidden");
      if (buttons.length > 1) return fail("ATTACHMENT_DOWNLOAD_BUTTON_AMBIGUOUS");
      downloadButton = buttons[0];
      if (downloadButton) previewDownloadMethod = "MESSAGE_CHIP_OPENED_DOWNLOAD_BUTTON";
    }
  }
  if (!downloadButton) return fail("ATTACHMENT_PREVIEW_NOT_BOUND");

  const blobs = [];
  const originalCreateObjectUrl = URL.createObjectURL;
  let restore = () => {};
  try {
    URL.createObjectURL = function(object) {
      if (object instanceof Blob) {
        const record = { utf8Bytes:object.size, sha256:null };
        blobs.push(record);
        void object.arrayBuffer().then(buffer => crypto.subtle.digest("SHA-256", buffer))
          .then(hash => { record.sha256 = [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, "0")).join(""); })
          .catch(() => {});
      }
      return originalCreateObjectUrl.call(this, object);
    };
    restore = () => { URL.createObjectURL = originalCreateObjectUrl; };
    downloadButton.click();
    const downloadDeadline = Date.now() + 8_000;
    while (Date.now() < downloadDeadline && (!blobs.length || blobs.some(blob => blob.sha256 === null))) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  } catch {
    restore();
    return fail("ATTACHMENT_DOWNLOAD_FAILED");
  } finally { restore(); }
  if (blobs.length !== 1 || blobs[0].sha256 === null) return fail(blobs.length > 1 ? "ATTACHMENT_DOWNLOAD_AMBIGUOUS" : "ATTACHMENT_DOWNLOAD_BLOB_NOT_FOUND");
  const { utf8Bytes, sha256 } = blobs[0];
  const expectedSha256 = String(request.sha256 ?? "").replace(/^sha256:/u, "");
  return { source:"CHATGPT_MESSAGE_DOWNLOAD", status:utf8Bytes === request.utf8Bytes && sha256 === expectedSha256
      ? "BYTES_MATCHED" : "BYTES_MISMATCHED",
    code:null, turnId:request.turnId, conversationId, userMessageId:request.userMessageId,
    fileName:request.fileName, observedFileName, downloadMethod:previewDownloadMethod, utf8Bytes, sha256 };
}

export async function captureExactMessageAttachment(chromeApi, request, sender) {
  const fail = code => ({ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"UNAVAILABLE", code,
    turnId:request?.turnId ?? null, conversationId:request?.conversationId ?? null,
    userMessageId:request?.userMessageId ?? null, fileName:request?.fileName ?? null });
  let requestUrl = null;
  try { requestUrl = new URL(request?.conversationUrl); } catch { /* Reject below. */ }
  const requestedId = requestUrl?.pathname.match(/^\/c\/([a-f0-9-]{36})\/?$/iu)?.[1] ?? null;
  let senderUrl = null;
  try { senderUrl = new URL(sender?.url); } catch { /* Reject below. */ }
  const senderMatchesDocument = sender?.url === request?.conversationUrl
    || (sender?.documentId && senderUrl?.origin === "https://chatgpt.com" && senderUrl.pathname === "/"
      && !senderUrl.search && !senderUrl.hash);
  if (!Number.isSafeInteger(sender?.tab?.id) || sender.frameId !== 0
    || !senderMatchesDocument || !plainConversationUrl.test(request?.conversationUrl ?? "")
    || requestedId !== request?.conversationId) {
    return fail("ATTACHMENT_SENDER_BINDING_INVALID");
  }
  let before;
  try { before = await chromeApi.tabs.get(sender.tab.id); }
  catch { return fail("ATTACHMENT_TAB_NOT_FOUND"); }
  if (before.url !== request.conversationUrl) return fail("TAB_CHANGED");
  try {
    const target = sender.documentId
      ? { tabId:sender.tab.id, documentIds:[sender.documentId] }
      : { tabId:sender.tab.id, frameIds:[0] };
    const results = await chromeApi.scripting.executeScript({ target, world:"MAIN",
      func:captureChatGPTAttachmentDownload, args:[request] });
    const after = await chromeApi.tabs.get(sender.tab.id);
    const observed = results.find(item => item.frameId === 0);
    if (after.url !== before.url || !observed) return fail("TAB_CHANGED");
    return observed.result ?? fail("ATTACHMENT_DOWNLOAD_NO_RESULT");
  } catch { return fail("ATTACHMENT_DOWNLOAD_EXECUTION_FAILED"); }
}

// Serialized by chrome.scripting; keep this function independent of module state.
export function inspectMessageDom(request, requestId) {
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
      return { role, proof:{ source:"PAGE_ACCESSIBILITY_HEADING", tagName:"H4", label,
        relation:"DIRECT_SIBLING_MESSAGE_BRANCH", headingCount:1, messageBranchCount:1 } };
    }
    return null;
  }
  // This function runs from a serialized script, so keep the provider's body check local.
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
  let stage = "page_url", cause = "URL_ACCESS_EXCEPTION";
  // Do not turn an injected exception into a successful executeScript result.
  const report = (code, cause) => {
    try {
      if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(requestId) && Number.isSafeInteger(request.tabId))
        console.warn(JSON.stringify({ layer:"extension_page", requestId, tabId:request.tabId,
          at:new Date().toISOString(), stage, code, cause }));
    } catch { /* Diagnostics must not alter inspection. */ }
  };
  try {
    if (location.href !== request.conversationUrl) {
      report("TAB_CHANGED", "URL_MISMATCH");
      return { errorCode: "TAB_CHANGED" };
    }
    stage = "content_dom";
    cause = "SELECTOR_QUERY_EXCEPTION";
    const selectors = ["[data-message-author-role]", "[data-chatgpt-search-unit-key]", "article[data-testid^='conversation-turn-']"];
    const contentSelectors = ["[data-markdown-text-tone='user-message']", "[data-markdown-text-style='assistant-message']",
      "[data-testid='collapsible-user-message-content']", "[data-message-content]", ".markdown"];
    let nodes = [], selector = null;
    for (const candidate of selectors) {
      const found = [...document.querySelectorAll(candidate)];
      if (found.length && selector === null) selector = candidate;
      for (const node of found) if (!nodes.includes(node)) nodes.push(node);
    }
    cause = "DOM_READ_EXCEPTION";
    const attribute = (node, name) => {
      const value = node?.getAttribute(name) ?? null;
      const safe = value !== null && value.length <= 160 && /^[\w:.-]*$/u.test(value)
        && (name !== "data-message-content" || ["", "true", "false"].includes(value));
      return { present:value !== null, value:safe ? value : null, length:value?.length ?? null,
        kind:value === null ? "ABSENT" : value === "" ? "EMPTY" : safe ? "TOKEN" : "REDACTED_CONTENT" };
    };
    const attributes = node => Object.fromEntries(["data-message-id", "data-testid", "data-message-content",
      "data-message-author-role", "data-chatgpt-search-unit-key", "data-chatgpt-search-message-ids", "id"]
      .map(name => [name, attribute(node, name)]));
    const matches = [], seenContents = new Map();
    let userCount = 0, assistantCount = 0, unknownCount = 0;
    nodes.forEach((node, index) => {

      let content = node, contentSelector = null;
      for (const candidate of contentSelectors) {
        cause = "SELECTOR_QUERY_EXCEPTION";
        const found = node.querySelector(candidate);
        cause = "DOM_READ_EXCEPTION";
        if (found) { content = found; contentSelector = candidate; break; }
      }
      const searchBody = contentSelector === null ? userSearchMessageBody(node) : null;
      if (searchBody) { content = searchBody; contentSelector = "[data-search-result-target]"; }
      const evidence = headingRole(node, content, searchBody !== null), role = evidence?.role ?? null;
      if (seenContents.has(content)) {
        const previous = matches.find(match => match.index === seenContents.get(content));
        // Multiple selector aliases may share a body; none may contradict its role evidence.
        if (previous?.roleConfirmed && (!evidence || previous.role !== role)) {
          if (previous.role === "user") userCount--; else assistantCount--;
          unknownCount++;
          previous.role = null; previous.roleConfirmed = false; previous.roleProof = null;
        }
        return;
      }
      seenContents.set(content, index);
      if (role === "user") userCount++; else if (role === "assistant") assistantCount++; else unknownCount++;
      const text = content.innerText ?? content.textContent ?? "";
      const controllers = [...text.matchAll(/^\[controller_message_id:([^\]\r\n]+)\]\r?$/gm)].map(m => m[1]);
      const runs = [...text.matchAll(/^\[run_id:([^\]\r\n]+)\]\r?$/gm)].map(m => m[1]);
      const controllerMatch = controllers.includes(request.controllerMessageId), runMatch = runs.includes(request.runId);
      if (!controllerMatch && !runMatch) return;
      const container = node.closest("[data-message-id]") ?? node.closest("article[data-testid^='conversation-turn-']") ?? node;
      const roleConfirmed = evidence !== null;
      matches.push({ index, role, roleConfirmed,
        roleProof:roleConfirmed ? { ...evidence.proof, messageIndex:index } : null,
        controllerMatch, runMatch, controllerMarkerCount:controllers.length, runMarkerCount:runs.length,
        exactMarkers:controllerMatch && runMatch && controllers.length === 1 && runs.length === 1,
        node:{ tagName:node.tagName, attributes:attributes(node) },
        container:{ tagName:container.tagName, attributes:attributes(container) },
        content:{ tagName:content.tagName, selector:contentSelector, fallback:contentSelector === null, attributes:attributes(content) } });
    });
    const complete = matches.length <= 20;
    return { observedUrl:location.href, observedAt:new Date().toISOString(),
      result:complete && matches.length === 1 && matches[0].role === "user" && matches[0].roleConfirmed && matches[0].exactMarkers ? "FOUND" : "NOT_CONFIRMED",
      selector, selectorFallback:selector !== null && selector !== selectors[0], selectorsTried:selectors,
      scope:{ messageCount:nodes.length, userCount, assistantCount, unknownCount,
        firstIndex:nodes.length ? 0 : null, lastIndex:nodes.length ? nodes.length - 1 : null,
        coverage:"CURRENT_DOM_ONLY", historyComplete:false, matchedCount:matches.length, matchesTruncated:!complete },
      matches:matches.slice(0, 20) };
  } catch (error) {
    report("MESSAGE_DOM_INSPECTION_FAILED", cause);
    throw error;
  }
}

// Serialized by chrome.scripting. The explicit open action may expand only the exact saved message.
export async function inspectPlainPromptDom(request, expectedTabUrl = request.conversationUrl) {
  if (location.href !== expectedTabUrl) return { errorCode:"TAB_CHANGED" };
  function findMessage() {
    const matches = new Map();
    for (const node of document.querySelectorAll("[data-chatgpt-search-message-ids], [data-message-id]")) {
      const id = node.getAttribute("data-chatgpt-search-message-ids") ?? node.getAttribute("data-message-id");
      if (id !== request.userMessageId) continue;
      const role = node.getAttribute("data-message-author-role");
      const searchRole = node.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
      if ((role ?? searchRole) !== "user" || (searchRole && searchRole !== "user")) continue;
      const body = node.querySelector("[data-user-message-bubble='true'] [data-search-result-target], [data-markdown-text-tone='user-message'], [data-testid='collapsible-user-message-content']");
      if (body) matches.set(body, node);
    }
    return matches.size === 1 ? matches.entries().next().value : [];
  }
  const displayedText = body => {
    const blocks = body.querySelectorAll?.("pre code") ?? [];
    return (blocks.length === 1 ? blocks[0].textContent : body.textContent) ?? "";
  };
  const base = { observedUrl:location.href, userMessageId:request.userMessageId };
  let [body, node] = findMessage();
  if (!body) return { ...base, result:"NOT_CONFIRMED" };
  let text = displayedText(body);
  let promptExpanded = false;
  if (request.openMissing === true) {
    const container = node.closest?.("article[data-testid^='conversation-turn-']") ?? node;
    const buttons = [...container.querySelectorAll("button, [role='button']")].filter(button => {
      const label = (button.getAttribute("aria-label") || button.textContent || button.getAttribute("title") || "").trim();
      return /^(?:더 보기|Show more)$/iu.test(label) && !button.disabled
        && button.getAttribute("aria-disabled") !== "true" && button.getAttribute("aria-expanded") !== "true";
    });
    if (buttons.length === 1) {
      buttons[0].click();
      promptExpanded = true;
      const deadline = Date.now() + 1800;
      do {
        await new Promise(resolve => setTimeout(resolve, 150));
        if (location.href !== expectedTabUrl) return { errorCode:"TAB_CHANGED" };
        const [updated, updatedNode] = findMessage();
        if (updated && displayedText(updated) !== text) {
          body = updated;
          node = updatedNode;
          text = displayedText(updated);
          break;
        }
      } while (Date.now() < deadline);
    }
  }
  const fingerprint = async value => {
    const bytes = new TextEncoder().encode(value);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { utf8Bytes:bytes.length, sha256:Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") };
  };
  let edit;
  if (request.editProbe === true) {
    const article = node.closest?.("article[data-testid^='conversation-turn-']");
    const scope = article ?? node;
    const editors = () => [...scope.querySelectorAll("textarea, [contenteditable='true'][role='textbox']")];
    const actions = pattern => [...scope.querySelectorAll("button")].filter(button => button.type === "button"
      && !button.disabled && button.getAttribute("aria-disabled") !== "true"
      && pattern.test((button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent || "").trim()));
    const editLabel = /^(?:edit(?: message)?|수정|메시지 수정|편집)$/iu;
    const editSelector = "button[data-testid='edit-turn-action-button']:not([disabled]), button[data-testid='edit-message-button']:not([disabled])";
    const editButtons = [...new Set([...actions(editLabel), ...scope.querySelectorAll(editSelector)])];
    if (editors().length || scope.querySelector("[data-message-author-role='assistant']") || editButtons.length !== 1) {
      const hasPageControl = editButtons.length === 0 && [...document.querySelectorAll("button")].some(button =>
        editLabel.test((button.getAttribute("aria-label") || button.getAttribute("title") || "").trim())
        || /^edit-(?:turn-action-button|message-button)$/u.test(button.getAttribute("data-testid") ?? ""));
      edit = { status:"EDITOR_NOT_AVAILABLE", ...(editButtons.length === 0 ? {
        code:hasPageControl ? "EDIT_CONTROL_OUTSIDE_TARGET" : "EDIT_CONTROL_NOT_RENDERED",
      } : {}) };
    } else {
      let value;
      let closed = false;
      try {
        editButtons[0].click();
        const deadline = Date.now() + 1_500;
        do {
          const fields = editors();
          if (fields.length === 1 && location.href === expectedTabUrl) {
            value = fields[0].value ?? fields[0].innerText;
            break;
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        } while (Date.now() < deadline);
      } finally {
        if (location.href === expectedTabUrl) {
          const cancel = actions(/^(?:cancel|취소)$/iu);
          if (cancel.length === 1) {
            cancel[0].click();
            const deadline = Date.now() + 500;
            while (editors().length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
            closed = editors().length === 0 && scope.isConnected === true;
          }
        }
      }
      edit = !closed ? { status:"EDITOR_CLOSE_UNCONFIRMED" }
        : typeof value !== "string" ? { status:"EDITOR_NOT_AVAILABLE" }
          : { status:"CAPTURED", ...await fingerprint(value.replace(/\r\n?/gu, "\n")) };
    }
  }
  const diffFingerprint = async value => {
    const starts = [...value.matchAll(/^--- Git Diff 시작 ---\r?\n/gmu)];
    const ends = [...value.matchAll(/^--- Git Diff 끝 ---\r?$/gmu)];
    const from = starts.length === 1 ? starts[0].index + starts[0][0].length : -1;
    const to = ends.length === 1 ? ends[0].index : -1;
    return from >= 0 && to > from ? fingerprint(value.slice(from, to)) : null;
  };
  const candidates = new Set([node, body]);
  for (const selector of ["pre code", "[data-markdown-text-tone='user-message']",
    "[data-testid='collapsible-user-message-content']", "[data-search-result-target]"]) {
    for (const scope of [node, body]) {
      for (const candidate of scope.querySelectorAll?.(selector) ?? []) candidates.add(candidate);
    }
  }
  const expectedDiffSha256 = String(request.expectedDiffSha256 ?? "").replace(/^sha256:/u, "");
  let diff = null;
  const seenText = new Set();
  search: for (const candidate of [...candidates].slice(0, 64)) {
    for (const value of [displayedText(candidate), candidate.textContent, candidate.innerText]) {
      if (typeof value !== "string" || !value || seenText.has(value)) continue;
      seenText.add(value);
      const candidateDiff = await diffFingerprint(value);
      if (candidateDiff && (!diff || candidateDiff.utf8Bytes > diff.utf8Bytes)) diff = candidateDiff;
      if (candidateDiff?.sha256 === expectedDiffSha256) {
        diff = candidateDiff;
        break search;
      }
      if (!candidateDiff && expectedDiffSha256 && value.startsWith("diff --git ")) {
        const code = await fingerprint(value);
        if (code.sha256 === expectedDiffSha256) {
          diff = code;
          break search;
        }
      }
    }
  }
  const query = request.queryBody === true || request.runId?.startsWith("query_");
  const inlineCode = query ? await globalThis.WebBridgeResponseText?.inlineCodeObservation?.(body) : null;
  const rendered = query ? body.innerText : body.innerText?.replace(/\r\n?/gu, "\n");
  const expectedBodies = request.expectedBodySha256 ?? [];
  let matchedBody;
  let bodySource;
  if (expectedBodies.length) {
    // Test complete representations of this exact message against the stored digest.
    const structured = element => {
      const block = new Set(["DIV", "P", "PRE"]);
      function lines(parent) {
        return [...parent.childNodes].map((child, index, siblings) => {
          if (child.nodeType === 3) return child.textContent;
          if (child.tagName === "BR") return "\n";
          if (child.nodeType !== 1 || ["BUTTON", "STYLE", "SCRIPT"].includes(child.tagName) || child.hidden) return "";
          const previous = siblings[index - 1];
          const separator = index > 0 && (block.has(child.tagName) || block.has(previous?.tagName)) ? "\n" : "";
          return separator + lines(child);
        }).join("");
      }
      return element.childNodes ? lines(element) : null;
    };
    const literal = [...node.querySelectorAll?.("pre code, pre:not(:has(code))") ?? []];
    const completed = new Set();
    const readBodies = globalThis.WebBridgeResponseText?.promptBodies;
    const sources = query && readBodies ? [...readBodies({element:body})] : [
      ["BODY", body.textContent], ["RENDERED", rendered], ["STRUCTURED", structured(body)],
      ["MESSAGE_BODY", node.textContent], ["MESSAGE_RENDERED", node.innerText], ["MESSAGE_STRUCTURED", structured(node)],
      ...(!query && literal.length === 1 ? [["LITERAL", literal[0].textContent]] : []),
    ];
    for (const [source, value] of sources) {
      if (typeof value !== "string" || !value || completed.has(value)) continue;
      completed.add(value);
      const candidate = await fingerprint(query ? value : value.replace(/\r\n?/gu, "\n").trim());
      if (expectedBodies.includes(candidate.sha256)) { matchedBody = candidate; bodySource = source; break; }
    }
  }
  // A page can show a response before Bridge receives a completion event.
  // Expose the adjacent message IDs for inspection only, without adopting a response.
  const messageSelector = "[data-message-id][data-message-author-role], [data-chatgpt-search-unit-key][data-chatgpt-search-message-ids]";
  let turns = [...document.querySelectorAll(messageSelector)].map(element => {
    const legacyId = element.getAttribute("data-message-id");
    const searchIds = (element.getAttribute("data-chatgpt-search-message-ids") ?? "").split(/\s+/u).filter(Boolean);
    const legacyRole = element.getAttribute("data-message-author-role")?.trim() || null;
    const searchRole = element.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
    const distinctIds = new Set([legacyId, ...searchIds].filter(Boolean));
    return { element, id:distinctIds.size === 1 ? [...distinctIds][0] : null,
      role:legacyRole && searchRole && legacyRole !== searchRole ? null : legacyRole ?? searchRole };
  });
  // Use the same role and container evidence as recovery, including accessible
  // headings. Never drop an intervening or contradictory raw message.
  let identityFailure;
  try {
    const adapter = globalThis.WebBridgePageProviders?.resolve(location.href);
    if (adapter?.provider === "CHATGPT_WEB") {
      const messages = adapter.readMessages().map(m=>({role:m.role,element:m.container,
        id:m.identity?.kind==="PROVIDER_STABLE" && m.identity.id===m.id ? m.id : null}));
      const covered = turns.every(t=>messages.filter(m=>m.id && m.id===t.id && m.role===t.role
        && (m.element===t.element || m.element.contains(t.element) || t.element.contains(m.element))).length===1);
      if (!covered) identityFailure = "ADAPTER_COVERAGE_MISMATCH";
      turns = covered ? messages : [];
    }
  } catch (error) {
    identityFailure = ["UI_CONTRACT_CHANGED", "AMBIGUOUS_PROMPT_BINDING"].includes(error?.code)
      ? error.code : "ADAPTER_READ_FAILED";
    turns = [];
  }
  const users = turns.filter(turn => turn.id === request.userMessageId && turn.role === "user");
  const user = users.length === 1 ? users[0] : null;
  const sameUser = user && (user.element === node || node.contains?.(user.element) || user.element.contains?.(node));
  const next = sameUser ? turns[turns.indexOf(user) + 1] : null;
  const adjacentAssistantMessageId = next?.role === "assistant" && /^[a-f0-9-]{36}$/u.test(next.id ?? "")
    && next.id !== request.userMessageId && turns.filter(turn => turn.id === next.id).length === 1 ? next.id : null;
  const inspectControls = (element, targetId, kind) => {
    const action = kind === "edit" ? /^(?:edit(?: message)?|수정|메시지 수정|편집)$/iu
      : /^(?:copy(?: (?:message|response))?|복사|메시지 복사|응답 복사)$/iu;
    const testId = kind === "edit" ? /^edit-(?:turn-action-button|message-button)$/u
      : /^copy-(?:turn-action-button|message-button)$/u;
    const buttonSelector = "button, [role='button']";
    const count = scope => {
      const buttons = [...scope.querySelectorAll(buttonSelector)];
      const actions = buttons.filter(button => testId.test(button.getAttribute("data-testid") ?? "")
        || action.test((button.getAttribute("aria-label") || button.getAttribute("title") || "").trim()));
      return { buttons:buttons.length, actions:actions.length, disabled:actions.filter(button =>
        button.disabled || button.getAttribute("aria-disabled") === "true").length };
    };
    const scopes = [];
    for (let scope = element; scope && scopes.length < 8; scope = scope.parentElement) {
      const inScope = turns.filter(turn => turn.element === scope || scope.contains(turn.element));
      const foreign = inScope.filter(turn => turn.id !== targetId).length;
      scopes.push({ ...count(scope), foreign, searchUnit:scope.hasAttribute("data-chatgpt-search-unit-key"),
        turnArticle:scope.matches("article[data-testid^='conversation-turn-']"),
        editors:scope.querySelectorAll("textarea, [contenteditable='true'][role='textbox']").length,
        complete:scope.getAttribute("data-talvt-turn-state") === "complete",
        completionNodes:scope.querySelectorAll("[data-talvt-turn-state='complete']").length });
      if (foreign > 0) break;
    }
    return { scopes, page:count(document) };
  };
  const messageControls = request.inspectControls === true ? {
    user:inspectControls(node, request.userMessageId, "edit"),
    assistant:adjacentAssistantMessageId ? inspectControls(next.element, adjacentAssistantMessageId, "copy") : null,
  } : null;
  return { ...base, result:"FOUND", promptExpanded, body:await fingerprint(query ? body.textContent ?? text : text.trim()),
    ...(messageControls ? { messageControls } : {}),
    ...(typeof rendered === "string" && rendered !== text ? { renderedBody:await fingerprint(rendered) } : {}),
    ...(inlineCode ? {inlineCode} : {}),
    ...(matchedBody ? { matchedBody, bodySource } : {}),
    ...(edit ? { edit } : {}),
    ...(adjacentAssistantMessageId ? { adjacentAssistantMessageId } : {}),
    ...(!sameUser ? { identityFailure:identityFailure ?? (user ? "USER_CONTAINER_MISMATCH"
      : users.length ? "MULTIPLE_USERS_MATCHED" : "USER_NOT_MATCHED") } : {}),
    assistantObservation:adjacentAssistantMessageId ? "ADJACENT_ASSISTANT" : !sameUser ? "USER_IDENTITY_UNCONFIRMED"
      : !next || next.role === "user" ? "NO_ADJACENT_ASSISTANT_IN_DOM" : "ADJACENT_IDENTITY_UNCONFIRMED",
    diff };
}

// Only pass the target ID to the page. Never expose the ledger digest or text.
export async function captureQueryPrompt(chromeApi, tabId, pageUrl, userMessageId, documentId = null, review = false) {
  const unavailable = {status:"QUERY_PROMPT_COPY_UNCONFIRMED"};
  if (!/^https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}$/u.test(pageUrl)
    || !/^[a-f0-9-]{36}$/u.test(userMessageId)) return unavailable;
  const current = async () => {
    const tab = await chromeApi.tabs.get(tabId);
    return tab.id === tabId && !tab.pendingUrl && !tab.incognito && tab.url === pageUrl;
  };
  if (!await current()) return unavailable;
  const results = await chromeApi.scripting.executeScript({
    target:{tabId, ...(documentId ? {documentIds:[documentId]} : {frameIds:[0]})},
    world:"MAIN", func:inspectPlainPromptCopy, args:[{userMessageId, exactQuery:true,...(review ? {review:true} : {})},pageUrl],
  });
  const [frame] = results;
  const proof = frame?.result;
  if (review && ["MESSAGE_NOT_UNIQUE","COPY_CONTROL_NOT_UNIQUE","COPY_CAPTURE_UNAVAILABLE","COPY_OUTPUT_NOT_UNIQUE","TAB_CHANGED"].includes(proof?.status)) {
    return {...unavailable,reason:proof.status};
  }
  if (results.length !== 1 || frame?.frameId !== 0 || !frame.documentId
    || (documentId && frame.documentId !== documentId) || !await current()
    || proof?.status !== "CAPTURED" || !/^[a-f0-9]{64}$/u.test(proof.sha256)
    || !Number.isSafeInteger(proof.utf8Bytes) || proof.utf8Bytes <= 0) return unavailable;
  let anchor;
  if (review && proof.text) {
    // Bind future approval to this browser document, never to a later re-open.
    const [snapshot] = await chromeApi.scripting.executeScript({
      target:{tabId,documentIds:[frame.documentId]},world:"ISOLATED",func:inspectPlainPromptDom,
      args:[{userMessageId,queryBody:true},pageUrl],
    }).catch(()=>[]);
    const dom=snapshot?.result;
    if (snapshot?.documentId===frame.documentId && snapshot.frameId===0 && dom?.result==="FOUND"
      && dom.observedUrl===pageUrl && dom.userMessageId===userMessageId && dom.adjacentAssistantMessageId
      && dom.body && await current()) {
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pageUrl));
      anchor={route:[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join(""),
        body:dom.body,userId:userMessageId,assistantId:dom.adjacentAssistantMessageId};
    }
  }
  return {status:"CAPTURED",userMessageId,sha256:proof.sha256,utf8Bytes:proof.utf8Bytes,
    ...(anchor ? {anchor} : {}),
    ...(review && typeof proof.text === "string" ? {text:proof.text} : {})};
}

// The copy action runs in the page context. Capture its output without writing to the clipboard.
export async function inspectPlainPromptCopy(request, expectedTabUrl) {
  if (location.href !== expectedTabUrl) return { status:"TAB_CHANGED" };
  const nodes = [...document.querySelectorAll("[data-message-id], [data-chatgpt-search-message-ids]")];
  const matchesUser = node => {
    const id = node.getAttribute("data-message-id") ?? node.getAttribute("data-chatgpt-search-message-ids");
    const suffix = node.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
    const role = node.getAttribute("data-message-author-role") ?? suffix;
    return id === request.userMessageId && role === "user" && suffix !== "assistant";
  };
  const matches = nodes.filter(matchesUser);
  if (request.exactQuery && matches.length !== 1) return {status:"MESSAGE_NOT_UNIQUE"};
  const scopes = new Set(matches.map(node => node.closest("article[data-testid^='conversation-turn-']") ?? node));
  if (scopes.size !== 1) return { status:"MESSAGE_NOT_UNIQUE" };
  const [scope] = scopes;
  if (nodes.some(node => scope.contains(node) && node.getAttribute("data-message-author-role") === "assistant")) {
    return { status:"MESSAGE_NOT_UNIQUE" };
  }
  const buttons = [...scope.querySelectorAll("button")].filter(button => button.type === "button"
    && !button.disabled && button.getAttribute("aria-disabled") !== "true"
    && (button.getAttribute("data-testid") === "copy-turn-action-button"
      || /^(?:copy|copy message|복사|메시지 복사)$/iu.test(button.getAttribute("aria-label") ?? "")));
  if (buttons.length !== 1) return { status:"COPY_CONTROL_NOT_UNIQUE" };
  // The copy action can change its own icon and label. Pin the prompt subtree
  // and its owner across the click, retaining whole-unit checks on older DOMs.
  const owner = matches[0];
  const bodySelector = "[data-user-message-bubble='true'], [data-markdown-text-tone='user-message'], [data-testid='collapsible-user-message-content']";
  const queryBody = () => {
    const bodies = [...(owner.querySelectorAll?.(bodySelector) ?? [])];
    const first = bodies[0];
    return first && !first.contains(buttons[0]) && bodies.every(item => first.contains(item)) ? first : owner;
  };
  const body = request.exactQuery ? queryBody() : null;
  const originalBody = body?.innerHTML;
  const clipboard = navigator.clipboard;
  if (typeof clipboard?.writeText !== "function" || typeof clipboard.write !== "function") {
    return { status:"COPY_CAPTURE_UNAVAILABLE" };
  }
  const originals = ["writeText", "write"].map(key => Object.getOwnPropertyDescriptor(clipboard, key));
  const captured = [];
  let timer;
  let complete;
  const waitForCopy = new Promise(resolve => { complete = resolve; });
  try {
    Object.defineProperty(clipboard, "writeText", { configurable:true, value:async text => {
      captured.push(String(text));
      complete();
    } });
    Object.defineProperty(clipboard, "write", { configurable:true, value:async items => {
      for (const item of items) {
        if (item.types.includes("text/plain")) captured.push(await (await item.getType("text/plain")).text());
      }
      complete();
    } });
    buttons[0].click();
    await Promise.race([waitForCopy, new Promise(resolve => { timer = setTimeout(resolve, 1_500); })]);
  } catch {
    return { status:"COPY_CAPTURE_UNAVAILABLE" };
  } finally {
    clearTimeout(timer);
    for (const [index, key] of ["writeText", "write"].entries()) {
      if (originals[index]) Object.defineProperty(clipboard, key, originals[index]);
      else if (Object.hasOwn(clipboard, key)) delete clipboard[key];
    }
  }
  if (location.href !== expectedTabUrl || !scope.isConnected || (request.exactQuery
      && (owner.isConnected === false || !scope.contains(owner) || !matchesUser(owner)
        || queryBody() !== body || body.innerHTML !== originalBody
        || [...document.querySelectorAll("[data-message-id], [data-chatgpt-search-message-ids]")].filter(matchesUser).length !== 1))) return { status:"TAB_CHANGED" };
  if (captured.length !== 1) return { status:"COPY_OUTPUT_NOT_UNIQUE" };
  const encoder = new TextEncoder();
  const copied = request.exactQuery ? captured[0] : captured[0].replace(/\r\n?/gu, "\n");
  const bytes = encoder.encode(copied);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const expected = request.expectedCopyBody;
  let delta;
  if (typeof expected === "string" && expected.length <= 4096 && copied.length <= 4096) {
    const before = Array.from(expected), after = Array.from(copied);
    const stride = after.length + 1;
    const lengths = new Uint16Array((before.length + 1) * stride);
    for (let i = before.length - 1; i >= 0; i--) {
      for (let j = after.length - 1; j >= 0; j--) {
        const offset = i * stride + j;
        lengths[offset] = before[i] === after[j] ? lengths[offset + stride + 1] + 1
          : Math.max(lengths[offset + stride], lengths[offset + 1]);
      }
    }
    const type = char => {
      if (char === "\n") return "LF";
      if (char === "\r") return "CR";
      if (char === " ") return "SPACE";
      if (char === "\t") return "TAB";
      if ("\\`*_{}[]()#+.!<>-|~".includes(char)) return "MARKDOWN";
      if (/\p{Letter}/u.test(char)) return "LETTER";
      if (/\p{Number}/u.test(char)) return "NUMBER";
      return "OTHER";
    };
    const edits = [];
    let i = 0, j = 0, expectedOffset = 0, observedOffset = 0;
    let insertedBytes = 0, removedBytes = 0, firstDifference = null, truncated = false, previous = null;
    while (i < before.length || j < after.length) {
      if (i < before.length && j < after.length && before[i] === after[j]) {
        expectedOffset += before[i++].length;
        observedOffset += after[j++].length;
        previous = null;
        continue;
      }
      firstDifference ??= expectedOffset;
      const offset = i * stride + j;
      const insert = j < after.length && (i === before.length || lengths[offset + 1] > lengths[offset + stride]);
      const operation = insert ? "INSERT" : "REMOVE";
      const char = insert ? after[j++] : before[i++];
      const characterType = type(char);
      const size = encoder.encode(char).length;
      if (previous?.operation === operation && previous.characterType === characterType) {
        previous.utf16Units += char.length;
        previous.bytes += size;
      } else if (edits.length < 96) {
        previous = { operation, characterType, expectedOffsetUtf16:expectedOffset, observedOffsetUtf16:observedOffset,
          utf16Units:char.length, bytes:size };
        edits.push(previous);
      } else {
        truncated = true;
        previous = null;
      }
      if (insert) {
        insertedBytes += size;
        observedOffset += char.length;
      } else {
        removedBytes += size;
        expectedOffset += char.length;
      }
    }
    delta = { expectedBytes:encoder.encode(expected).length, observedBytes:bytes.length, insertedBytes, removedBytes,
      firstDifferenceUtf16:firstDifference ?? expected.length, edits, truncated };
  }
  return { status:"CAPTURED", utf8Bytes:bytes.length,
    ...(request.exactQuery && request.review === true ? {text:copied} : {}),
    sha256:[...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, "0")).join(""), ...(delta ? { delta } : {}) };
}

// Capture the provider's own response-copy output while swallowing the actual
// clipboard write. This avoids reconstructing Markdown from rendered DOM and
// does not read or change the user's clipboard contents.
export async function captureAssistantResponseCopy(request, expectedTabUrl) {
  const failed = (stage, code) => ({ status:code, stage, code });
  if (location.href !== expectedTabUrl) return failed("document_binding", "DOCUMENT_MISMATCH");
  const wanted = request?.assistantMessageId;
  if (typeof wanted !== "string" || !wanted) return failed("assistant_target", "ASSISTANT_ID_REQUIRED");
  const nodes = [...document.querySelectorAll("[data-message-id], [data-message-uuid], [data-chatgpt-search-message-ids], [data-testid], [id]")];
  const target = request.target;
  let bound = null;
  if (target) {
    bound = document.documentElement;
    if (!Array.isArray(target.path) || !target.path.length) return failed("assistant_target","ASSISTANT_MESSAGE_CHANGED");
    for (const index of target.path) bound = Number.isSafeInteger(index) && index >= 0 ? bound?.children[index] : null;
    if (!bound?.isConnected) return failed("assistant_target","ASSISTANT_MESSAGE_CHANGED");
    const snapshot = bound.textContent ?? "";
    const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(snapshot));
    const hex = [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,"0")).join("");
    const identity = Array.isArray(target.identity) && target.identity.length > 0
      && target.identity.every(pair => Array.isArray(pair) && pair.length === 2
        && typeof pair[0] === "string" && bound.getAttribute(pair[0]) === pair[1]);
    const stableId = bound.getAttribute("data-message-id") || bound.getAttribute("data-message-uuid") || bound.id;
    const explicitRole = bound.getAttribute("data-message-author-role");
    if (!identity || (stableId && stableId !== wanted) || (explicitRole && explicitRole !== "assistant")
        || bound.querySelector("[data-message-author-role='user']")
        || hex !== target.sha256 || !bound.isConnected || snapshot !== bound.textContent || location.href !== expectedTabUrl)
      return failed("assistant_target","ASSISTANT_MESSAGE_CHANGED");
  }
  const matches = bound ? [bound] : nodes.filter(node => {
    const legacyId = node.getAttribute("data-message-id")?.trim();
    const searchIds = (node.getAttribute("data-chatgpt-search-message-ids") ?? "").split(/\s+/u).filter(Boolean);
    const ids = new Set([legacyId, ...searchIds].filter(Boolean));
    const legacyRole = node.getAttribute("data-message-author-role")?.trim();
    const searchRole = node.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
    if (ids.size > 1 || (legacyRole && searchRole && legacyRole !== searchRole)) return false;
    const id = [...ids][0] ?? (node.getAttribute("data-message-uuid") || node.getAttribute("data-testid") || node.id);
    const role = legacyRole || searchRole;
    const hasAssistant = role === "assistant" || node.matches("[data-message-author-role='assistant']")
      || Boolean(node.querySelector("[data-message-author-role='assistant']"));
    const hasUser = role === "user" || node.matches("[data-message-author-role='user']")
      || Boolean(node.querySelector("[data-message-author-role='user']"));
    return id === wanted && hasAssistant && !hasUser;
  });
  const scopes = bound ? new Set([bound]) : new Set(matches.map(node => node.closest("article[data-testid^='conversation-turn-']")
    ?? node.closest("article") ?? node));
  if (scopes.size === 0) return failed("assistant_target", "ASSISTANT_ID_NOT_FOUND");
  if (scopes.size !== 1) return failed("assistant_target", "ASSISTANT_ID_AMBIGUOUS");
  const [scope] = scopes;
  const stopButtons = [...document.querySelectorAll("button[data-testid='stop-button'], button[aria-label='Stop generating'], button[aria-label*='Stop'], button[aria-label*='중지']")]
    .filter(button => !button.hidden && (typeof button.getClientRects !== "function" || button.getClientRects().length > 0));
  if (stopButtons.length) return { ...failed("response_state", "GENERATION_IN_PROGRESS"), completionStatus:"GENERATION_IN_PROGRESS" };
  const turnState = scope.matches?.("[data-talvt-turn-state]") ? scope
    : scope.querySelector("[data-talvt-turn-state]");
  const completionStatus = turnState?.getAttribute("data-talvt-turn-state") === "complete" ? "COMPLETED" : "UNCONFIRMED";
  const isCopyButton = button => button.type === "button"
    && (button.getAttribute("data-testid") === "copy-turn-action-button"
      || button.getAttribute("data-testid") === "copy-message-button"
      || /^(?:copy(?: (?:message|response))?|복사|메시지 복사|응답 복사)$/iu
        .test((button.getAttribute("aria-label") || button.getAttribute("title") || "").trim()));
  const localButtons = [...scope.querySelectorAll("button")].filter(button => isCopyButton(button) && !button.closest?.("pre,code"));
  const pageButtons = localButtons.length === 0 ? [...document.querySelectorAll("button")].filter(isCopyButton) : [];
  const buttons = localButtons.length ? localButtons : pageButtons.filter(button => {
    const ids = (button.getAttribute("aria-controls") ?? "").split(/\s+/u).filter(Boolean);
    return ids.length === 1 && nodes.filter(node => node.id === ids[0]).length === 1
      && matches.some(node => node.id === ids[0] && document.getElementById(ids[0]) === node);
  });
  if (buttons.length === 0) return { ...failed("copy_control",
    pageButtons.length ? "COPY_CONTROL_OUTSIDE_TARGET" : "COPY_CONTROL_NOT_FOUND"), completionStatus };
  if (buttons.length > 1) return { ...failed("copy_control", "COPY_CONTROL_MULTIPLE"), completionStatus };
  if (buttons[0].disabled || buttons[0].getAttribute("aria-disabled") === "true")
    return { ...failed("copy_control", "COPY_CONTROL_DISABLED"), completionStatus };
  const clipboard = navigator.clipboard;
  if (typeof clipboard?.writeText !== "function" || typeof clipboard.write !== "function") {
    return failed("copy_capture", "COPY_CAPTURE_UNAVAILABLE");
  }
  const originals = ["writeText", "write"].map(key => Object.getOwnPropertyDescriptor(clipboard, key));
  const captured = [];
  let timer;
  let complete;
  const waitForCopy = new Promise(resolve => { complete = resolve; });
  try {
    Object.defineProperty(clipboard, "writeText", { configurable:true, value:async text => {
      captured.push(String(text)); complete();
    } });
    Object.defineProperty(clipboard, "write", { configurable:true, value:async items => {
      for (const item of items) if (item.types.includes("text/plain")) {
        captured.push(await (await item.getType("text/plain")).text());
      }
      complete();
    } });
    buttons[0].click();
    await Promise.race([waitForCopy, new Promise(resolve => { timer = setTimeout(resolve, 1_500); })]);
  } catch { return failed("copy_capture", "COPY_ACTION_FAILED"); }
  finally {
    clearTimeout(timer);
    for (const [index, key] of ["writeText", "write"].entries()) {
      if (originals[index]) Object.defineProperty(clipboard, key, originals[index]);
      else if (Object.hasOwn(clipboard, key)) delete clipboard[key];
    }
  }
  if (location.href !== expectedTabUrl) return failed("document_binding", "DOCUMENT_MISMATCH");
  if (!scope.isConnected) return failed("assistant_target", "ASSISTANT_MESSAGE_CHANGED");
  if (captured.length === 0) return failed("copy_capture", "COPY_OUTPUT_MISSING");
  if (captured.length > 1) return failed("copy_capture", "COPY_OUTPUT_MULTIPLE");
  const body = captured[0], bytes = new TextEncoder().encode(body);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return { status:"CAPTURED", stage:"copy_capture", code:"CAPTURED", completionStatus, source:"PROVIDER_COPY_BUTTON", body, utf8Bytes:bytes.length,
    sha256:[...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, "0")).join("") };
}

export async function replyToMessageDomInspection(chromeApi, send, message) {
  const request = message.payload;
  const fail = (code, stage, cause) => {
    const diagnostic = stage ? { stage, cause } : undefined;
    try {
      if (stage && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(message.requestId))
        console.warn(JSON.stringify({ layer:"extension", requestId:message.requestId, tabId:request.tabId,
          at:new Date().toISOString(), stage, code, cause }));
    } catch { /* Preserve the original reply if the log sink fails. */ }
    return send({ type:"extension.message-dom.inspected", requestId:message.requestId,
      payload:{ errorCode:code, ...(diagnostic && { diagnostic }) } });
  };
  const plain = typeof request?.userMessageId === "string";
  if (!Number.isSafeInteger(request?.tabId) || request.tabId < 0
    || ![request.conversationUrl, request.controllerMessageId, request.runId].every(value => typeof value === "string")
    || !plainConversationUrl.test(request?.conversationUrl ?? "")
    || (plain ? !/^plain_turn_[a-f0-9-]{36}$/u.test(request.controllerMessageId)
      || !/^(?:plain|query)_[a-f0-9-]{36}$/u.test(request.runId) || !/^[a-f0-9-]{36}$/u.test(request.userMessageId)
      || (request.runId.startsWith("query_") && (request.openMissing || request.copyProbe || request.editProbe || request.attachment))
      : !/^delivery_[a-f0-9-]{36}$/u.test(request?.controllerMessageId ?? "")
      || !/^prep_[a-f0-9-]{36}$/u.test(request?.runId ?? ""))) {
    return fail("INVALID_DOM_INSPECTION_REQUEST", "request_validation", "INVALID_DOM_INSPECTION_REQUEST");
  }
  let stage = "tab_query";
  try {
    let before = plain ? await chromeApi.tabs.get(request.tabId).catch(() => null) : await chromeApi.tabs.get(request.tabId);
    const isPlainTarget = tab => tab?.incognito !== true
      && CHATGPT_WEB_TARGET_PROVIDER.canonicalize(tab?.url) === request.conversationUrl;
    if (plain && request.inspectControls === true && !isPlainTarget(before)) {
      return fail("TAB_CHANGED", "tab_url", "URL_MISMATCH");
    }
    if (plain && !isPlainTarget(before)) {
      const tabs = (await chromeApi.tabs.query({})).filter(isPlainTarget);
      if (request.openMissing === true && tabs.length === 0) {
        stage = "tab_open";
        const windows = (await chromeApi.windows.getAll({ windowTypes:["normal"] }))
          .filter(window => window.incognito === false && Number.isSafeInteger(window.id));
        const window = windows.find(item => item.focused) ?? windows[0];
        if (!window) return fail("MESSAGE_DOM_INSPECTION_FAILED", stage, "NORMAL_WINDOW_UNAVAILABLE");
        const tab = await chromeApi.tabs.create({ url:request.conversationUrl, active:false, windowId:window.id });
        if (tab.incognito || !Number.isSafeInteger(tab.id)) {
          return fail("MESSAGE_DOM_INSPECTION_FAILED", stage, "TAB_CREATION_UNCONFIRMED");
        }
        return send({ type:"extension.message-dom.inspected", requestId:message.requestId,
          payload:{ result:"OPENED", tabId:tab.id } });
      }
      if (tabs.length === 0) return fail("TAB_NOT_FOUND", "tab_query", "NO_MATCHING_CONVERSATION_TAB");
      if (tabs.length > 1) return fail("AMBIGUOUS", "tab_query", "MULTIPLE_MATCHING_CONVERSATION_TABS");
      before = tabs[0];
    }
    stage = "tab_url";
    if (!plain && before?.url !== request.conversationUrl) return fail("TAB_CHANGED", "tab_url", "URL_MISMATCH");
    stage = "injection";
    const results = await chromeApi.scripting.executeScript({ target:{ tabId:before.id ?? request.tabId, frameIds:[0] },
      world:"ISOLATED", func:plain ? inspectPlainPromptDom : inspectMessageDom,
      args:[request, plain ? before.url : message.requestId] });
    const observed = results.find(item => item.frameId === 0);
    let copy;
    let assistantCopy;
    let assistantCopyStatus;
    let assistantCopyCompletionStatus;
    let attachment;
    if (plain && request.copyProbe === true && observed?.result?.result === "FOUND") {
      if (!observed.documentId) {
        assistantCopyStatus = "DOCUMENT_ID_UNAVAILABLE";
        assistantCopyCompletionStatus = "UNCONFIRMED";
      } else if (!request.assistantOnly) {
        const copied = await chromeApi.scripting.executeScript({ target:{ tabId:before.id ?? request.tabId,
          documentIds:[observed.documentId] }, world:"MAIN", func:inspectPlainPromptCopy, args:[request, before.url] });
        copy = copied.find(item => item.frameId === 0 && item.documentId === observed.documentId)?.result;
      }
      const assistantMessageId = observed.result.adjacentAssistantMessageId;
      if (assistantCopyStatus === "DOCUMENT_ID_UNAVAILABLE") {
        // The response capture cannot be bound to a verified document.
      } else if (observed.result.assistantObservation !== "ADJACENT_ASSISTANT") {
        assistantCopyStatus = "ASSISTANT_TARGET_UNCONFIRMED";
        assistantCopyCompletionStatus = "UNCONFIRMED";
      } else if (!/^[a-f0-9-]{36}$/u.test(assistantMessageId ?? "")) {
        assistantCopyStatus = "ASSISTANT_ID_REQUIRED";
        assistantCopyCompletionStatus = "UNCONFIRMED";
      } else if (typeof observed.documentId !== "string" || !observed.documentId) {
        assistantCopyStatus = "DOCUMENT_ID_UNAVAILABLE";
        assistantCopyCompletionStatus = "UNCONFIRMED";
      } else {
        try {
          const result = await chromeApi.scripting.executeScript({ target:{ tabId:before.id ?? request.tabId,
            documentIds:[observed.documentId] }, world:"MAIN", func:captureAssistantResponseCopy,
            args:[{ assistantMessageId }, before.url] });
          const captured = result.find(item => item.frameId === 0 && item.documentId === observed.documentId)?.result;
          if (!captured) { assistantCopyStatus = "DOCUMENT_MISMATCH"; assistantCopyCompletionStatus = "UNCONFIRMED"; }
          else {
            assistantCopyStatus = captured.status;
            assistantCopyCompletionStatus = captured.completionStatus === "COMPLETED" ? "COMPLETED"
              : captured.completionStatus === "GENERATION_IN_PROGRESS" ? "GENERATION_IN_PROGRESS" : "UNCONFIRMED";
            if (captured.status === "CAPTURED" && captured.code === "CAPTURED" && captured.utf8Bytes > 0
              && /^[a-f0-9]{64}$/u.test(captured.sha256 ?? "")) {
              assistantCopy = { assistantMessageId, utf8Bytes:captured.utf8Bytes, sha256:captured.sha256 };
            } else if (captured.status === "CAPTURED") assistantCopyStatus = "COPY_RESULT_INVALID";
          }
        } catch { assistantCopyStatus = "COPY_SCRIPT_EXECUTION_FAILED"; assistantCopyCompletionStatus = "UNCONFIRMED"; }
      }
    }
    if (plain && request.attachment && before.url === request.conversationUrl
      && observed?.result?.result === "FOUND" && observed.documentId) {
      const downloaded = await chromeApi.scripting.executeScript({ target:{ tabId:before.id ?? request.tabId,
        documentIds:[observed.documentId] }, world:"MAIN", func:captureChatGPTAttachmentDownload, args:[{
        ...request.attachment, turnId:request.controllerMessageId, userMessageId:request.userMessageId,
        conversationUrl:request.conversationUrl, conversationId:new URL(request.conversationUrl).pathname.split("/").at(-1),
      }] });
      attachment = downloaded.find(item => item.frameId === 0 && item.documentId === observed.documentId)?.result;
    }
    stage = "tab_requery";
    const after = await chromeApi.tabs.get(before.id ?? request.tabId);
    if (after.url !== before.url || !observed || observed.result?.observedUrl !== before.url) {
      const pageMismatch = after.url === before.url && observed?.result?.errorCode === "TAB_CHANGED";
      return fail("TAB_CHANGED", pageMismatch ? "page_url" : "tab_requery",
        after.url !== before.url || pageMismatch ? "URL_MISMATCH" : "OBSERVATION_MISMATCH");
    }
    stage = null;
    send({ type:"extension.message-dom.inspected", requestId:message.requestId,
      payload:{ ...observed.result, ...(plain ? { observedUrl:request.conversationUrl } : {}),
        ...(copy ? { copy } : {}), ...(assistantCopyStatus ? { assistantCopyStatus,
          assistantCopyCompletionStatus:assistantCopyCompletionStatus ?? "UNCONFIRMED" } : {}),
        ...(assistantCopy ? { assistantCopy } : {}), ...(attachment ? { attachment } : {}),
        tabId:before.id ?? request.tabId, windowId:after.windowId,
        chromeDocumentId:observed.documentId ?? null, frameId:0 } });
  } catch { fail("MESSAGE_DOM_INSPECTION_FAILED", stage, {
    tab_query:"TAB_LOOKUP_EXCEPTION", tab_url:"URL_ACCESS_EXCEPTION", tab_open:"TAB_CREATE_EXCEPTION",
    injection:"SCRIPT_EXECUTION_EXCEPTION", tab_requery:"TAB_REQUERY_EXCEPTION"
  }[stage]); }
}
