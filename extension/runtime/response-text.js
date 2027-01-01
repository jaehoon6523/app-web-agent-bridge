(function exposeResponseText(root) {
  // Compare user bubbles only. One visible bubble cannot satisfy two sends.
  function messagePrefix(text) {
    if (typeof text !== "string") return "";
    let bytes = 0, end = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      bytes += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      if (bytes > 64) break;
      end += ch.length;
    }
    return text.slice(0,end);
  }

  // Read the bound bubble, without CSS layout, toolbar text or the hidden remainder.
  function bubbleHead(message) {
    const el = message.element;
    if (el?.nodeType !== 1) return message.element?.innerText ?? message.text;
    let head = "";
    function append(node) {
      if (node.nodeType === 3) head += node.data.slice(0, 96 - head.length);
      if (node.nodeType !== 1 || node.matches("button,[role=button],[role=toolbar],script,style,[hidden]")) return;
      if (node.tagName === "BR") head += "\n";
      for (const child of node.childNodes) {
        if (head.length >= 96) break;
        append(child);
      }
    }
    append(el);
    return head;
  }

  // Capture only after the submitted user has passed full verification.
  // Compare the same rendered representation across reloads, without decoding Markdown.
  function renderedLocator(user) {
    if (user?.role !== "user" || user.identity?.kind !== "PROVIDER_STABLE"
      || !user.id || user.identity.id !== user.id || !user.element?.isConnected) return null;
    const head = bubbleHead(user);
    const prefix = messagePrefix(head);
    if (!prefix.trim() || !matchSentMessages([user],[head],user)) return null;
    return {userId:user.id, prefix, truncated:head.length > prefix.length};
  }

  // A prefix is only a locator within a bound page. Never issue a submission proof here.
  function matchSentMessages(messages, sent, target, truncated = false) {
    if (!Array.isArray(sent) || !sent.length || !Array.isArray(messages)) return null;
    const users = messages.filter(m => m.role === "user");
    let result;
    for (let i = sent.length - 1; i >= 0; i--) {
      const prefix = messagePrefix(sent[i]);
      if (!prefix.trim()) return null;
      const matches = users.filter(m => {
        if (target && i === sent.length - 1 && m !== target) return false;
        const text = bubbleHead(m);
        if (messagePrefix(text) !== prefix) return false;
        if (text.length > prefix.length) return sent[i] !== prefix || (truncated && i === sent.length - 1);
        const controls = m.container?.querySelectorAll?.("button, [role='button']") ?? [];
        return ![...controls].some(b => b.getAttribute?.("aria-expanded") !== "true"
          && /^(?:더\s*보기|Show more)$/iu.test((b.getAttribute?.("aria-label") || b.textContent || b.title || "").trim()));
      });
      if (!matches.length || (i === sent.length - 1 && matches.length !== 1)) return null;
      result ??= matches[0];
      users.splice(users.indexOf(matches[0]),1);
    }
    return result;
  }

  function isBarePreparationProposal(text) {
    if (!text.startsWith("{")) return false;
    try { return JSON.parse(text).type === "REQUIREMENTS_PROPOSAL"; }
    catch { return false; }
  }

  function elementText(element, selectors, selectorTelemetry) {
    let matchedSelector = null;
    for (const selector of selectors) {
      if (element.matches?.(selector) || element.querySelector?.(selector)) { matchedSelector = selector; break; }
    }
    const containerText = element.textContent ?? "";
    // readMessages() has already bound this node to one provider-identified message body.
    // Preserve its exact text-node sequence; never trim or choose a longest nested fragment.
    selectorTelemetry.set("messageContent", matchedSelector ?? "messageContainer:textContent");
    if (containerText.includes("CONTROLLER_PACKET_BEGIN") || /^답변시작\r?$/mu.test(containerText)
      || isBarePreparationProposal(containerText)) selectorTelemetry.set("messageContent", "messageContainer:packet");
    return containerText;
  }

  // Input is a single provider-bound message body, never the whole page.
  function messageBodyText(element) {
    const controls = 'button, [role="button"], [role="toolbar"], script, style, [hidden]';
    if (!element?.querySelector?.(controls)) return element?.innerText ?? element?.textContent ?? "";
    const copy = element.cloneNode(true);
    for (const node of copy.querySelectorAll(controls)) node.remove();
    return copy.textContent ?? "";
  }

  function textBlock(input) {
    const text = typeof input === "string" ? input : messageBodyText(input);
    return typeof text === "string" ? text.replace(/\p{White_Space}+/gu, "") : "";
  }

  function diffText(text) {
    const value = String(text ?? "");
    const starts = [...value.matchAll(/^--- Git Diff \uc2dc\uc791 ---\r?\n/gmu)];
    const ends = [...value.matchAll(/^--- Git Diff \ub05d ---\r?$/gmu)];
    if (starts.length !== 1 || ends.length !== 1) return null;
    const from = starts[0].index + starts[0][0].length, to = ends[0].index;
    const diff = to > from ? value.slice(from, to) : "";
    return diff || null;
  }

  async function receivedDiff(text) {
    const diff = diffText(text);
    return diff ? utf8Fingerprint(diff) : null;
  }

  // Only inspect the provider-bound user body. Never trim, remove whitespace or
  // search substrings to make the observed bytes agree with the ledger.
  function* promptBodies(message) {
    yield ["MESSAGE_SNAPSHOT", message.text];
    const el = message.element;
    if (!el) return;
    yield ["MESSAGE_DOM_TEXT", el.textContent];
    yield ["MESSAGE_INNER_TEXT", el.innerText];
    if (!el.childNodes) return;
    const block = new Set(["DIV","P","PRE"]);
    function lines(parent) {
      return [...parent.childNodes].map((child,index,siblings) => {
        if (child.nodeType === 3) return child.textContent ?? child.data;
        if (child.tagName === "BR") return "\n";
        if (child.nodeType !== 1 || child.hidden || ["STYLE","SCRIPT","BUTTON"].includes(child.tagName)) return "";
        const separator = index && (block.has(child.tagName) || block.has(siblings[index-1].tagName)) ? "\n" : "";
        return separator + lines(child);
      }).join("");
    }
    yield ["MESSAGE_STRUCTURED", lines(el)];
  }

  // A CODE boundary is only a candidate. Never accept it without an independent
  // byte-exact fingerprint from the provider's copy action on this user message.
  function inlineText(element) {
    if (!element?.childNodes) return null;
    let plain = "", projected = "";
    const ranges = [];
    function visit(node) {
      if (node.nodeType === 3) {
        plain += node.textContent;
        projected += node.textContent;
        return true;
      }
      if (node.nodeType === 8) return true;
      if (node.hidden || ["BUTTON","STYLE","SCRIPT","BR"].includes(node.tagName)) return false;
      if (node.tagName === "CODE" && !node.closest?.("pre")) {
        const value = node.textContent;
        if (!value || /[\r\n\x60]/u.test(value) || node.childNodes.length !== 1
          || node.childNodes[0].nodeType !== 3 || ranges.length >= 128) return false;
        ranges.push([plain.length, plain.length + value.length]);
        plain += value;
        projected += "`" + value + "`";
        return true;
      }
      for (const child of node.childNodes ?? []) if (!visit(child)) return false;
      return true;
    }
    if (!visit(element) || !ranges.length || plain !== element.textContent) return null;
    return {ranges, projected, plain};
  }

  async function inlineCodeObservation(element) {
    const parts = inlineText(element);
    if (!parts) return null;
    return {ranges:parts.ranges, projected:await utf8Fingerprint(parts.projected), original:await utf8Fingerprint(parts.plain)};
  }

  async function inlineMismatchEvidence(element, runId, provider, wanted, observed) {
    if (!runId?.startsWith("query_") || provider.provider !== "CHATGPT_WEB") return {};
    const inline = await inlineCodeObservation(element).catch(() => null);
    if (!inline || inline.original.sha256 !== observed.sha256) return {};
    return {
      inlineCodeCount:inline.ranges.length, inlineProjectionSha256:inline.projected.sha256,
      inlineProjectionUtf8Bytes:inline.projected.utf8Bytes,
      inlineProjectionMatches:inline.projected.sha256 === wanted.sha256 && inline.projected.utf8Bytes === wanted.utf8Bytes,
    };
  }

  async function mismatchComparison(message, expected, expanded, provider, expectedText, observedText, literal) {
    let firstDifferenceOffset = 0;
    while (firstDifferenceOffset < expectedText.length && firstDifferenceOffset < observedText.length
      && expectedText[firstDifferenceOffset] === observedText[firstDifferenceOffset]) firstDifferenceOffset++;
    const fingerprint = provider.utf8Fingerprint;
    const [wanted, observed, diff] = await Promise.all([fingerprint(expectedText), fingerprint(observedText), provider.receivedDiff(observedText)]);
    const composer = expected.composerEvidence ?? {};
    const snapshotText = typeof message.text === "string" ? message.text : "";
    const domText = typeof message.element?.textContent === "string" ? message.element.textContent : "";
    const innerText = typeof message.element?.innerText === "string" ? message.element.innerText : "";
    const normalizeNewlines = value => value.replace(/\r\n?/gu, "\n");
    const comparison = { ...await inlineMismatchEvidence(message.element, expected.runId, provider, wanted, observed),
      expectedTextLength:expectedText.length, observedTextLength:observedText.length,
      expectedBodySha256:wanted.sha256, observedBodySha256:observed.sha256,
      expectedBodyUtf8Bytes:wanted.utf8Bytes, observedBodyUtf8Bytes:observed.utf8Bytes,
      messageSnapshotExact:snapshotText === expectedText,
      messageSnapshotNewlinesNormalized:normalizeNewlines(snapshotText) === normalizeNewlines(expectedText),
      messageDomExact:domText === expectedText,
      messageDomTrimmedExact:domText.trim() === expectedText,
      messageInnerTextNewlinesNormalized:normalizeNewlines(innerText) === normalizeNewlines(expectedText),
      messageSnapshotDomExact:snapshotText === domText,
      messageSnapshotLength:snapshotText.length,
      messageDomLength:domText.length,
      firstDifferenceExpectedCodePoint:expectedText.codePointAt(firstDifferenceOffset) ?? null,
      firstDifferenceObservedCodePoint:observedText.codePointAt(firstDifferenceOffset) ?? null,
      expectedComposerBodySha256:composer.expectedBodySha256, expectedComposerBodyUtf8Bytes:composer.expectedBodyUtf8Bytes,
      observedComposerBodySha256:composer.composerBodySha256, observedComposerBodyUtf8Bytes:composer.composerBodyUtf8Bytes,
      composerBodyMatches:composer.composerBodyMatches, composerBodySource:composer.composerBodySource,
      firstDifferenceOffset, promptExpanded:expanded,
      ...(diff ? { observedDiffSha256:diff.sha256, observedDiffUtf8Bytes:diff.utf8Bytes } : {}),
      observedBodySource:literal !== undefined ? "LITERAL_CODE" : "USER_MESSAGE_TEXT" };
    return comparison;
  }

  // This witness detects a changed rendering around Copy. It never proves the
  // prompt: only the independently captured bytes can do that.
  function copyWitness(message) {
    const el = message.element;
    if (!el || el.isConnected === false) return null;
    return JSON.stringify([message.text, el.textContent, el.innerText, el.innerHTML ?? inlineText(el)?.projected]);
  }

  function copiedPrompt(message, expected) {
    const copy = expected.promptCopy;
    if (copy && copy.id === message.id && message.identity?.kind === "PROVIDER_STABLE"
      && message.element === copy.element && copy.witness && copyWitness(message) === copy.witness) {
      return copy.approval ? {source:"PILOT_APPROVED_COPY",text:message.text,approval:copy.approval}
        : {source:"PROVIDER_USER_COPY",text:expected.plainText};
    }
    return null;
  }

  async function confirmSubmittedCopy(user, expected, provider, documentId) {
    // Stage/reason codes only. No prompt or clipboard text.
    const note = (stage, reason) => { expected.copyCheck = {stage,reason}; return false; };
    let stage = "PRECONDITION";
    try {
      if (provider.provider !== "CHATGPT_WEB" || !expected.runId?.startsWith("query_")) return note("PRECONDITION","NOT_CHATGPT_QUERY");
      if (expected.attachment) return note("PRECONDITION","HAS_ATTACHMENT");
      if (expected.composerEvidence?.composerBodyMatches !== true) return note("PRECONDITION","COMPOSER_UNCONFIRMED");
      if (user.identity?.kind !== "PROVIDER_STABLE" || user.identity.id !== user.id || !user.id) return note("PRECONDITION","USER_ID_UNSTABLE");
      const witness = copyWitness(user);
      if (!witness) return note("PRECONDITION","NO_WITNESS");
      stage = "CAPTURE_REQUEST";
      const requestId = expected.controllerMessageId;
      const proof = await root.chrome.runtime.sendMessage({type:"agent.captureQueryPrompt", requestId,
        payload:{turnId:requestId, runId:expected.runId, documentId, pageUrl:root.location.href, userMessageId:user.id}});
      if (proof?.status !== "CAPTURED") return note(proof?.stage === "OWNER_READ" || proof?.stage === "CAPTURE" || proof?.stage === "OWNER_RECHECK" ? proof.stage : "CAPTURE_REPLY",proof?.reason ?? proof?.status ?? "NO_REPLY");
      stage = "VERIFY";
      const wanted = await utf8Fingerprint(expected.plainText);
      if (proof.userMessageId !== user.id) return note("VERIFY","USER_ID_MISMATCH");
      if (copyWitness(user) !== witness) return note("VERIFY","DOM_CHANGED");
      const exact = proof.sha256 === wanted.sha256 && proof.utf8Bytes === wanted.utf8Bytes;
      const approval = !exact && expected.promptApprovals?.find(a=>a.sha256 === proof.sha256 && a.utf8Bytes === proof.utf8Bytes);
      if (!exact && !approval) {
        expected.unreviewedCopy = {sha256:proof.sha256,utf8Bytes:proof.utf8Bytes};
        return note("COMPARE","DIFFERENT");
      }
      delete expected.copyCheck; // Success is already recorded as the submission source.
      expected.promptCopy = {id:user.id,element:user.element,witness,approval};
      return true;
    } catch (error) {
      return note(stage, root.WebBridgeDiagnosticProjection.copyExceptionReason(error));
    }
  }

  // Same complete user bubble as inspectPlainPromptDom. Never use a preview,
  // innerText, clipboard text or a normalized representation for this check.
  async function reviewedBody(message) {
    const bodies = new Set();
    for (const node of root.document.querySelectorAll("[data-chatgpt-search-message-ids], [data-message-id]")) {
      const id = node.getAttribute("data-chatgpt-search-message-ids") ?? node.getAttribute("data-message-id");
      const role = node.getAttribute("data-message-author-role")
        ?? node.getAttribute("data-chatgpt-search-unit-key")?.match(/:(user|assistant)$/u)?.[1];
      if (id !== message.id || role !== "user") continue;
      const body = node.querySelector("[data-user-message-bubble='true'] [data-search-result-target], [data-markdown-text-tone='user-message'], [data-testid='collapsible-user-message-content']");
      if (body) bodies.add(body);
    }
    if (bodies.size !== 1) return null;
    const [body] = bodies, text = body.textContent;
    if (!text || !body.isConnected) return null;
    const fingerprint = await utf8Fingerprint(text);
    return body.isConnected && body.textContent === text ? {text,fingerprint} : null;
  }

  async function verifyPromptBody(message, expected, provider, copy = null, reviewed = false) {
    if (reviewed) {
      const body = provider.provider === "CHATGPT_WEB" && message.identity?.kind === "PROVIDER_STABLE"
        && message.identity.id === message.id && await reviewedBody(message);
      if (!body || body.fingerprint.sha256 !== expected.sha256 || body.fingerprint.utf8Bytes !== expected.utf8Bytes)
        throw Object.assign(new Error("Reviewed user body changed."),{code:"QUERY_APPROVED_BODY_CHANGED"});
      return {...body,source:"APPROVED_TURN_DOM"};
    }
    // A copy is scoped to one observed rendering. Don't silently fall back
    // to a different DOM candidate after the copy or during recheck.
    if (copy && provider.provider === "CHATGPT_WEB") {
      const witness = copyWitness(message);
      if (witness && message.id && message.identity?.kind === "PROVIDER_STABLE"
        && message.identity.id === message.id && copy.status === "CAPTURED"
        && copy.userMessageId === message.id && copy.sha256 === expected.sha256
        && copy.utf8Bytes === expected.utf8Bytes
        && copy.witnessSha256 === (await utf8Fingerprint(witness)).sha256 && copyWitness(message) === witness) {
        return {source:"PROVIDER_USER_COPY",fingerprint:{sha256:copy.sha256,utf8Bytes:copy.utf8Bytes},text:witness};
      }
      throw Object.assign(new Error("Prompt copy no longer matches."),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
    }
    const seen = new Set();
    const candidates = provider.provider === "CHATGPT_WEB" ? promptBodies(message) : [["MESSAGE_SNAPSHOT",message.text]];
    for (const [source,text] of candidates) {
      if (typeof text !== "string" || !text || seen.has(text)) continue;
      seen.add(text);
      const observed = await provider.utf8Fingerprint(text);
      if (observed.sha256 === expected.sha256 && observed.utf8Bytes === expected.utf8Bytes) {
        return {fingerprint:observed,source,text};
      }
    }
    if (provider.provider === "CHATGPT_WEB" && message.identity?.kind === "PROVIDER_STABLE"
      && message.id && message.identity.id === message.id) {
      const witness = copyWitness(message);
      if (witness) {
        const witnessSha256 = (await utf8Fingerprint(witness)).sha256;
        throw Object.assign(new Error("Exact provider copy required."),
          {code:"QUERY_PROMPT_COPY_REQUIRED", witnessSha256});
      }
    }
    throw Object.assign(new Error("No complete user body matches the stored prompt."),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
  }

  async function utf8Fingerprint(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes));
    return { utf8Bytes:bytes.length, sha256:[...digest].map(byte => byte.toString(16).padStart(2, "0")).join("") };
  }

  // Read the entire associated turn in document order, including new siblings.
  function responseBody(element, selectors, telemetry, learnedBody = null) {
    const ui = 'button,[role="button"],[role="toolbar"],[hidden],[aria-hidden="true"],script,style,template';
    const matched = selectors.find(selector => element.matches?.(selector) || element.querySelector?.(selector));
    if (matched) telemetry.set("messageContent", matched);
    function excluded(node) {
      const style = root.getComputedStyle?.(node);
      return node.matches(ui) || style?.display === "none" || style?.visibility === "hidden" || style?.visibility === "collapse";
    }
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      if (excluded(ancestor)) return "";
    }
    function render(node) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || excluded(node)) return "";
      // A verified body path helps identify ancillary landmarks outside it.
      if (learnedBody && node.matches("aside,nav") && !node.contains(learnedBody)
          && !learnedBody.contains(node)) return "";
      if (node.localName === "br") return "\n";
      let out = "", boundary = false;
      for (const child of node.childNodes) {
        const piece = render(child);
        if (!piece) continue;
        const display = child.nodeType === 1 ? root.getComputedStyle?.(child)?.display : null;
        const block = display && display !== "contents" && !display.startsWith("inline") && display !== "none" && display !== "ruby";
        if (out && (boundary || block) && !out.endsWith("\n") && !piece.startsWith("\n")) out += "\n";
        out += piece;
        boundary = block;
      }
      return out;
    }
    return element.childNodes ? render(element) : element.textContent ?? "";
  }

  // This address is scoped to the current document and one copy operation.
  async function copyTarget(element) {
    if (!element?.isConnected) return null;
    const path = [];
    for (let node = element; node !== root.document.documentElement; node = node.parentElement) {
      if (!node.parentElement) return null;
      path.push(Array.prototype.indexOf.call(node.parentElement.children, node));
    }
    const identityAttributes = ["data-message-id", "data-message-uuid", "id", "data-message-author-role"];
    const identity = identityAttributes.map(name => [name, element.getAttribute(name)]);
    return { path:path.reverse(), identity, ...(await utf8Fingerprint(element.textContent ?? "")) };
  }

  function responseCompletion(element) {
    if (!element?.isConnected) return null;
    const busy = '[aria-busy="true"],[data-is-streaming="true"]';
    if (element.closest(busy) || element.querySelector(busy)) return null;
    const done = '[aria-busy="false"],[data-is-streaming="false"]';
    if (element.matches(done)) return "RESPONSE_SETTLED";
    // A button alone is not proof of completion. Wait for a positive completion signal.
    return "AWAIT_COPY_CONFIRMATION";
  }

  // Learn only structural paths inside a previously associated response.
  // No text, class names, attributes or executable selectors enter storage.
  const contract = "responseBody";
  const storageKey = provider => "bridge.responseBody." + provider;
  const validRule = path => Array.isArray(path) && path.length > 0 && path.length <= 8
    && path.every(tag => typeof tag === "string" && /^[a-z][a-z0-9-]*$/u.test(tag));
  function follow(element, path) {
    let nodes = [element];
    for (const tag of path) {
      nodes = nodes.flatMap(parent => [...parent.children].filter(child => child.localName === tag));
      if (nodes.length !== 1) return null;
    }
    return nodes[0];
  }

  async function recordResponseFailure(provider, attempt, stage, code, receipt) {
    const result = await root.chrome.runtime.sendMessage({type:"response.failure",provider,attempt,stage,code,
      evidenceRef:receipt?.status === "PERSISTED" ? receipt.captureId : null});
    if (!result) return {ok:false,status:"UNCONFIRMED"};
    if (result.status === "UNCONFIRMED") return result;
    if (!result.ok) throw new Error("RECOVERY_ATTEMPT_WRITE_FAILED");
    return result;
  }

  function responseRules(provider, selectors, telemetry) {
    const key = storageKey(provider), storage = root.chrome?.storage;
    let active, generation = 0;
    const receive = state => {
      const rule = state?.versions?.find(item => item.status === "ACTIVE");
      active = validRule(rule?.path) ? rule : null;
    };
    if (storage?.local?.get && storage.onChanged?.addListener) {
      const token = generation;
      Promise.resolve(storage.local.get(key)).then(data => { if (generation === token) receive(data[key]); })
        .catch(() => console.warn("RESPONSE_RULE_READ_FAILED"));
      storage.onChanged?.addListener((changes, area) => {
        if (area === "local" && changes[key]) { generation++; receive(changes[key].newValue); }
      });
    }
    const fallback = element => responseBody(element, selectors, telemetry);
    const read = (element, rule) => {
      const node = rule && follow(element, rule.path);
      if (node?.closest('button,nav,aside,[role="toolbar"],[hidden],[aria-hidden="true"],script,style,template')) return null;
      return node ? responseBody(element, selectors, telemetry, node) : null;
    };
    return {
      extract(element) { return read(element, active) ?? fallback(element); },
      // Compatibility entry point for existing callers of the rule manager.
      failure(attempt, stage, code, receipt) {
        return recordResponseFailure(provider, attempt, stage, code, receipt);
      },
      async observe(element, copy, attempt, usedVersion) {
        if (!copy.fingerprint || !copy.text || !attempt || !root.chrome?.runtime?.sendMessage) return;
        const version = active?.version;
        if (usedVersion !== version || !element.isConnected || element.closest('[hidden],[aria-hidden=true]')) return;
        const matched = version ? read(element, active) === copy.text : null;
        let path = null;
        if (!matched && fallback(element) !== copy.text) {
          const queue = [[element, []]];
          for (const [node, route] of queue) {
            for (const child of node.children) {
              const candidate = [...route, child.localName];
              if (!validRule(candidate) || follow(element, candidate) !== child) continue;
              if (read(element, {path:candidate}) === copy.text) { path = candidate; break; }
              queue.push([child,candidate]);
            }
            if (path) break;
          }
        }
        if (!path && !version) return;
        if ((await utf8Fingerprint(copy.text)).sha256 !== copy.fingerprint.sha256) return;
        const answer = await root.chrome.runtime.sendMessage({ type:"response.observe", provider, path,
          attempt, version, matched, sourceHash:copy.fingerprint.sha256 })
          .catch(() => null);
        if (!answer) return {ok:false,status:"UNCONFIRMED"};
        if (answer.status === "UNCONFIRMED") return answer;
        if (!answer.ok) throw new Error("RESPONSE_RULE_WRITE_FAILED");
        return answer;
      },
      version:() => active?.version,
    };
  }

  const RESPONSE_STORAGE_WAIT_MS = 1000;
  function readResponseStorage(storage, key) {
    let timer;
    return Promise.race([
      Promise.resolve().then(() => storage.get(key)),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("RESPONSE_STORAGE_READ_TIMEOUT")), RESPONSE_STORAGE_WAIT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
  }

  function installResponseWriter(api, resolve) {
    const pending = new Map();
    const approvals = new Map();
    async function handle(msg, sender, canWrite, persist) {
      const { provider, version } = msg;
      const key = storageKey(provider);
      const approve = msg.type === "response.approve";
      if (approve) {
        if (sender.url !== api.runtime.getURL("popup.html")) return false;
      } else if (!sender.url || sender.frameId !== 0 || !Number.isInteger(sender.tab?.id)
        || resolve({conversationUrl:sender.url})?.provider !== provider
        || (msg.type === "response.observe" && !/^[a-f0-9]{64}$/u.test(msg.sourceHash))
        || typeof msg.attempt !== "string" || !msg.attempt
        || (msg.path && !validRule(msg.path))) return false;
      const state = (await readResponseStorage(api.storage.local, key))[key] ?? {versions:[], history:[]};
      if (!canWrite()) return false;
      if (msg.type === "response.failure") {
        const {attempt,stage,code,evidenceRef} = msg;
        const identifier = v => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/u.test(v);
        if (!identifier(attempt) || !identifier(code) || (evidenceRef != null && !identifier(evidenceRef))
            || !["PAGE_READY","ASSOCIATION","COMPLETION","COPY","RESPONSE_ACCESS","EVIDENCE"].includes(stage)) return false;
        const attempts = state.recoveryAttempts ?? [];
        state.recoveryAttempts = [...attempts, {id:crypto.randomUUID(),requestId:attempt,stage,code,
          evidenceRef:evidenceRef ?? null,at:Date.now()}].slice(-64);
        if (!canWrite()) return false;
        return persist(key, state);
      }
      const active = state.versions.find(v => v.status === "ACTIVE");
      if (approve) {
        const candidate = state.versions.find(v => v.version === version);
        if (candidate?.status === "ACTIVE") return true;
        if (candidate?.status !== "AWAITING_APPROVAL") return false;
        if (active) active.status = "SUPERSEDED";
        candidate.status = "ACTIVE";
        candidate.activatedAt = Date.now();
      } else {
        if (active?.version !== version) return false;
        if (active) {
          if (typeof msg.matched !== "boolean") return false;
          if (active.recent.includes(msg.attempt)) return true;
          active.recent = [...active.recent,msg.attempt].slice(-64);
          active.failures = msg.matched ? 0 : active.failures + 1;
          if (active.failures >= 3) {
            active.status = "ROLLED_BACK";
            const previous = state.versions.filter(v => v.status === "SUPERSEDED")
              .sort((a,b) => b.activatedAt - a.activatedAt)[0];
            if (previous) { previous.status = "ACTIVE"; previous.failures = 0; }
            state.history.push({version, at:Date.now(), reason:"COPY_BODY_MISMATCH", restored:previous?.version ?? null});
          }
        }
        if (msg.path) {
          const pathHash = (await utf8Fingerprint(JSON.stringify([provider, contract, msg.path]))).sha256;
          const prior = state.versions.filter(v => (v.pathHash ?? v.version) === pathHash);
          const last = prior.at(-1);
          const fresh = !prior.some(v => v.evidenceRef === msg.attempt || v.recent?.includes(msg.attempt));
          const id = last ? (await utf8Fingerprint(JSON.stringify([pathHash,last.version,msg.attempt]))).sha256 : pathHash;
          if (!last || (last.status === "ROLLED_BACK" && fresh)) state.versions.push({ pathHash,
            provider, contract, path:msg.path, version:id, sourceHash:msg.sourceHash,
            verifiedAt:new Date().toISOString(), evidenceRef:msg.attempt, status:"AWAITING_APPROVAL", failures:0, recent:[],
          });
        }
      }
      if (!canWrite()) return false;
      return persist(key, state);
    }
    function drain(provider, lane) {
      if (lane.running) return;
      const request = lane.queue.shift();
      if (!request) {
        if (pending.get(provider) === lane) pending.delete(provider);
        return;
      }
      lane.running = true;
      void request.run().finally(() => {
        lane.running = false;
        drain(provider, lane);
      });
    }

    api.runtime.onMessage.addListener((msg,sender,reply) => {
      if (!["response.observe","response.approve","response.failure","response.approvalStatus"].includes(msg?.type)) return;
      const provider = msg.provider;
      if (typeof provider !== "string" || !provider || sender.id !== api.runtime.id || !resolve({provider})) {
        reply({ok:false,status:"FAILED"});
        return;
      }
      const approvalRequest = msg.type === "response.approve" || msg.type === "response.approvalStatus";
      const approvalKey = approvalRequest ? JSON.stringify([provider, msg.version]) : null;
      if (approvalRequest && (sender.url !== api.runtime.getURL("popup.html")
          || typeof msg.version !== "string" || !msg.version)) {
        reply({ok:false,status:"FAILED"});
        return;
      }
      if (msg.type === "response.approvalStatus") {
        reply({status:approvals.get(approvalKey)?.status ?? "UNKNOWN"});
        return;
      }
      const previousApproval = approvalKey && approvals.get(approvalKey);
      if (["IN_FLIGHT","UNCONFIRMED"].includes(previousApproval?.status)) {
        reply({ok:false,status:"UNCONFIRMED"});
        return;
      }
      const approval = approvalKey && {status:"IN_FLIGHT"};
      if (approval) approvals.set(approvalKey, approval);
      const lane = pending.get(provider) ?? {running:false, queue:[]};
      pending.set(provider, lane);
      let answered = false, writeStarted = false, timer;
      const finish = status => {
        if (approval) approval.status = status;
        if (answered) return;
        answered = true;
        clearTimeout(timer);
        try { reply({ok:status === "PERSISTED",status}); } catch { /* The receiver may have gone away. */ }
      };
      const persist = async (key, state) => {
        if (answered) return false;
        writeStarted = true;
        await api.storage.local.set({[key]:state});
        return true;
      };
      const request = {
        async run() {
          clearTimeout(timer);
          timer = setTimeout(() => finish(writeStarted ? "UNCONFIRMED" : "FAILED"), RESPONSE_STORAGE_WAIT_MS);
          try {
            finish(await handle(msg, sender, () => !answered, persist) ? "PERSISTED" : "FAILED");
          } catch {
            finish("FAILED");
          }
          // An issued set() may still commit after the reply deadline. Keep the
          // lane until the actual operation settles; the next request reads fresh.
        },
      };
      // Expire queued requests without retaining their closures behind a stalled write.
      timer = setTimeout(() => {
        const index = lane.queue.indexOf(request);
        if (index !== -1) lane.queue.splice(index, 1);
        finish("FAILED");
      }, 2 * RESPONSE_STORAGE_WAIT_MS);
      lane.queue.push(request);
      drain(provider, lane);
      return true;
    });
  }

  const responseText = Object.freeze({ messagePrefix, matchSentMessages, renderedLocator, mismatchComparison, copiedPrompt, confirmSubmittedCopy, inlineMismatchEvidence, inlineCodeObservation, promptBodies, verifyPromptBody, responseRules, recordResponseFailure, installResponseWriter, responseCompletion, responseBody, copyTarget, elementText, messageBodyText, textBlock, diffText, receivedDiff, utf8Fingerprint });
  root.WebBridgeResponseText = responseText;
  root.ChatGptBridgeResponseText = responseText;
})(globalThis);
