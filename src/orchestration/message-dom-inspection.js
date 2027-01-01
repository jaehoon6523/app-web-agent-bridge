import { randomUUID } from "node:crypto";

export function validateMessageDomRequest(input) {
  const tabId = typeof input?.tabId === "string" && /^\d+$/u.test(input.tabId) ? Number(input.tabId) : input?.tabId;
  const plain = typeof input?.userMessageId === "string";
  if (!Number.isSafeInteger(tabId) || tabId < 0
    || ![input?.conversationUrl, input?.controllerMessageId, input?.runId].every(value => typeof value === "string")
    || !/^https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}$/u.test(input?.conversationUrl ?? "")
    || (plain ? !/^plain_turn_[a-f0-9-]{36}$/u.test(input.controllerMessageId)
      || !/^(?:plain|query)_[a-f0-9-]{36}$/u.test(input.runId) || !/^[a-f0-9-]{36}$/u.test(input.userMessageId)
      || (input.runId.startsWith("query_") && (input.openMissing || input.copyProbe || input.editProbe || input.attachment))
      : !/^delivery_[a-f0-9-]{36}$/u.test(input?.controllerMessageId ?? "")
      || !/^prep_[a-f0-9-]{36}$/u.test(input?.runId ?? ""))) {
    throw Object.assign(new Error("Invalid message DOM inspection request."), { code:"INVALID_DOM_INSPECTION_REQUEST" });
  }
  return { tabId, conversationUrl:input.conversationUrl, controllerMessageId:input.controllerMessageId, runId:input.runId,
    ...(plain ? { userMessageId:input.userMessageId,
      ...(Array.isArray(input.expectedBodySha256) ? { expectedBodySha256:input.expectedBodySha256
        .slice(0, 2).filter(hash => typeof hash === "string" && /^[a-f0-9]{64}$/u.test(hash)) } : {}),
      ...(input.openMissing === true ? { openMissing:true } : {}),
      ...(input.copyProbe === true ? { copyProbe:true,
        ...(typeof input.expectedCopyBody === "string" && input.expectedCopyBody.length <= 4096
          ? { expectedCopyBody:input.expectedCopyBody } : {}),
        ...(input.assistantOnly === true ? { assistantOnly:true } : {}) } : {}),
      ...(input.editProbe === true ? { editProbe:true } : {}),
      ...(input.inspectControls === true ? { inspectControls:true } : {}),
      ...(["review.diff", "review-instructions.txt"].includes(input.attachment?.fileName) && Number.isSafeInteger(input.attachment.utf8Bytes)
        && input.attachment.utf8Bytes > 0 && /^[a-f0-9]{64}$/u.test(input.attachment.sha256 ?? "")
        ? { attachment:{fileName:input.attachment.fileName, utf8Bytes:input.attachment.utf8Bytes, sha256:input.attachment.sha256} } : {}) } : {}) };
}

function projectCopyDelta(value) {
  const isCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 16384;
  const counts = ["expectedBytes", "observedBytes", "insertedBytes", "removedBytes", "firstDifferenceUtf16"];
  if (!value || !counts.every(key => isCount(value[key])) || !Array.isArray(value.edits) || value.edits.length > 96
    || value.observedBytes - value.expectedBytes !== value.insertedBytes - value.removedBytes) return null;
  const types = ["LF", "CR", "SPACE", "TAB", "MARKDOWN", "LETTER", "NUMBER", "OTHER"];
  const edits = [];
  for (const edit of value.edits) {
    if (!["INSERT", "REMOVE"].includes(edit?.operation) || !types.includes(edit?.characterType)
      || !["expectedOffsetUtf16", "observedOffsetUtf16", "utf16Units", "bytes"].every(key => isCount(edit?.[key]))) return null;
    const { operation, characterType, expectedOffsetUtf16, observedOffsetUtf16, utf16Units, bytes } = edit;
    edits.push({ operation, characterType, expectedOffsetUtf16, observedOffsetUtf16, utf16Units, bytes });
  }
  return { ...Object.fromEntries(counts.map(key => [key,value[key]])), edits, truncated:value.truncated === true };
}

function projectMessageControls(value) {
  const counts = (input, keys) => Object.fromEntries(keys.map(key => [key,
    Number.isSafeInteger(input?.[key]) && input[key] >= 0 ? input[key] : null]));
  const buttons = ["buttons", "actions", "disabled"];
  const message = input => Array.isArray(input?.scopes) ? {
    page:counts(input.page, buttons),
    scopes:input.scopes.slice(0, 8).map(scope => ({
      ...counts(scope, [...buttons, "foreign", "editors", "completionNodes"]),
      searchUnit:scope?.searchUnit === true, turnArticle:scope?.turnArticle === true,
      complete:scope?.complete === true,
    })),
  } : null;
  return { user:message(value?.user), assistant:message(value?.assistant) };
}

function projectObservation(result) {
  const token = value => typeof value === "string" && value.length <= 160 && /^[\w:.-]*$/u.test(value) ? value : null;
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const selectors = ["[data-message-author-role]", "[data-chatgpt-search-unit-key]", "article[data-testid^='conversation-turn-']"];
  const contentSelectors = ["[data-markdown-text-tone='user-message']", "[data-markdown-text-style='assistant-message']",
    "[data-testid='collapsible-user-message-content']", "[data-message-content]", ".markdown", "[data-search-result-target]"];
  const node = value => ({ tagName:token(value?.tagName), attributes:Object.fromEntries([
    "data-message-id", "data-testid", "data-message-content", "data-message-author-role",
    "data-chatgpt-search-unit-key", "data-chatgpt-search-message-ids", "id"].map(key => {
    const a = value?.attributes?.[key];
    return [key, { present:a?.present === true,
      value:key !== "data-message-content" || ["", "true", "false"].includes(a?.value) ? token(a?.value) : null, length:count(a?.length),
      kind:["ABSENT", "EMPTY", "TOKEN", "REDACTED_CONTENT"].includes(a?.kind) ? a.kind : null }];
  })) });
  const matches = result.matches.map(m => {
    const role = ["user", "assistant"].includes(m.role) ? m.role : null;
    const proof = m.roleProof;
    const headingLabels = role === "user" ? ["내가 한 말:", "You said:"] : ["ChatGPT 답변:", "ChatGPT said:"];
    const roleConfirmed = m.roleConfirmed === true && role !== null
      && proof?.source === "PAGE_ACCESSIBILITY_HEADING" && proof.tagName === "H4"
      && headingLabels.includes(proof.label) && proof.relation === "DIRECT_SIBLING_MESSAGE_BRANCH"
      && proof.headingCount === 1 && proof.messageBranchCount === 1
      && count(m.index) !== null && proof.messageIndex === m.index;
    return { index:count(m.index), role, roleConfirmed,
      roleProof:roleConfirmed ? { source:proof.source, tagName:"H4", label:proof.label,
        relation:proof.relation, headingCount:1, messageBranchCount:1, messageIndex:m.index } : null,
      controllerMatch:m.controllerMatch === true, runMatch:m.runMatch === true,
      controllerMarkerCount:count(m.controllerMarkerCount), runMarkerCount:count(m.runMarkerCount),
      exactMarkers:m.controllerMatch === true && m.runMatch === true && m.controllerMarkerCount === 1 && m.runMarkerCount === 1,
      node:node(m.node), container:node(m.container), content:{ ...node(m.content),
        selector:contentSelectors.includes(m.content?.selector) ? m.content.selector : null, fallback:m.content?.fallback === true } };
  });
  const scope = result.scope ?? {};
  const selector = selectors.includes(result.selector) ? result.selector : null;
  return { tabId:result.tabId, windowId:count(result.windowId), frameId:0, chromeDocumentId:token(result.chromeDocumentId),
    observedUrl:result.observedUrl, observedAt:typeof result.observedAt === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(result.observedAt) ? result.observedAt : null,
    result:result.result === "FOUND" && scope.matchesTruncated === false && scope.matchedCount === 1 && matches.length === 1
      && matches[0].role === "user" && matches[0].roleConfirmed && matches[0].exactMarkers ? "FOUND" : "NOT_CONFIRMED",
    selector, selectorFallback:selector !== null && selector !== selectors[0],
    selectorsTried:selectors,
    scope:{ ...Object.fromEntries(["messageCount", "userCount", "assistantCount", "unknownCount", "firstIndex", "lastIndex", "matchedCount"]
      .map(key => [key, count(scope[key])])), coverage:"CURRENT_DOM_ONLY", historyComplete:false, matchesTruncated:scope.matchesTruncated !== false }, matches };
}

// No adapter/session initialization, receipt access, or diagnostic persistence.
/** @param {{timeoutMs?: number, requestId?: ReturnType<typeof randomUUID>, onDiagnostic?: (detail: {origin: string, stage: string|null, cause: string}) => void}} [options] */
export function collectMessageDomInspection(transport, input, options = {}) {
  const { timeoutMs = input?.attachment ? 20_000 : 10_000, requestId = randomUUID(), onDiagnostic } = options;
  const payload = validateMessageDomRequest(input);
  if (!transport?.authenticated) throw Object.assign(new Error("Connect the extension first."), { code:"EXTENSION_NOT_AUTHENTICATED" });
  return new Promise((resolve, reject) => {
    let timer;
    const finish = (error, value) => {
      clearTimeout(timer); transport.off("message", receive); transport.off("state", stateChanged);
      error ? reject(error) : resolve(value);
    };
    const receive = message => {
      if (message.type !== "extension.message-dom.inspected" || message.requestId !== requestId) return;
      const result = message.payload;
      if (result?.errorCode) {
        const detail = result.diagnostic;
        const causes = {
          request_validation:["INVALID_DOM_INSPECTION_REQUEST"],
          tab_open:["NORMAL_WINDOW_UNAVAILABLE", "TAB_CREATION_UNCONFIRMED", "TAB_CREATE_EXCEPTION"],
          tab_query:["TAB_LOOKUP_EXCEPTION", "NO_MATCHING_CONVERSATION_TAB", "MULTIPLE_MATCHING_CONVERSATION_TABS"], tab_url:["URL_MISMATCH", "URL_ACCESS_EXCEPTION"], injection:["SCRIPT_EXECUTION_EXCEPTION"],
          page_url:["URL_MISMATCH"], tab_requery:["TAB_REQUERY_EXCEPTION", "URL_MISMATCH", "OBSERVATION_MISMATCH"]
        };
        if (typeof detail?.stage === "string" && Object.hasOwn(causes, detail.stage) && causes[detail.stage].includes(detail.cause))
          onDiagnostic?.({ origin:"extension", stage:detail.stage, cause:detail.cause });
        else onDiagnostic?.({ origin:"extension", stage:null, cause:"UNCLASSIFIED" });
        return finish(Object.assign(new Error("Message DOM inspection unavailable."),
        { code:["TAB_CHANGED", "TAB_NOT_FOUND", "AMBIGUOUS", "INVALID_DOM_INSPECTION_REQUEST", "MESSAGE_DOM_INSPECTION_FAILED"].includes(result.errorCode) ? result.errorCode : "MESSAGE_DOM_INSPECTION_FAILED" }));
      }
      if (payload.userMessageId) {
        if (payload.openMissing && result?.result === "OPENED") {
          if (Number.isSafeInteger(result.tabId) && result.tabId >= 0) return finish(null, { result:"OPENED" });
        }
        const evidence = value => Number.isSafeInteger(value?.utf8Bytes) && value.utf8Bytes >= 0
          && /^[a-f0-9]{64}$/u.test(value.sha256) ? { utf8Bytes:value.utf8Bytes, sha256:value.sha256 } : null;
        if (!Number.isSafeInteger(result?.tabId) || (payload.inspectControls && result.tabId !== payload.tabId)
          || result?.observedUrl !== payload.conversationUrl || result.frameId !== 0
          || result.userMessageId !== payload.userMessageId || !["FOUND", "NOT_CONFIRMED"].includes(result.result)
          || (result.result === "FOUND" && !evidence(result.body))) {
          return finish(Object.assign(new Error("Invalid message DOM observation."), { code:"INVALID_DOM_OBSERVATION" }));
        }
        const renderedBody = evidence(result.renderedBody);
        const copiedBody = payload.copyProbe && result.copy?.status === "CAPTURED" ? evidence(result.copy) : null;
        const assistantCopy = payload.copyProbe && result.assistantObservation === "ADJACENT_ASSISTANT"
          && /^[a-f0-9-]{36}$/u.test(result.adjacentAssistantMessageId ?? "")
          && result.adjacentAssistantMessageId !== result.userMessageId
          && result.assistantCopy?.assistantMessageId === result.adjacentAssistantMessageId
          ? evidence(result.assistantCopy) : null;
        const assistantCopyStatuses = new Set(["ASSISTANT_TARGET_UNCONFIRMED", "ASSISTANT_ID_REQUIRED",
          "ASSISTANT_ID_NOT_FOUND", "ASSISTANT_ID_AMBIGUOUS", "DOCUMENT_ID_UNAVAILABLE", "DOCUMENT_MISMATCH",
          "GENERATION_IN_PROGRESS", "COPY_CONTROL_NOT_FOUND", "COPY_CONTROL_OUTSIDE_TARGET", "COPY_CONTROL_MULTIPLE", "COPY_CONTROL_DISABLED",
          "COPY_CAPTURE_UNAVAILABLE", "COPY_ACTION_FAILED", "COPY_OUTPUT_MISSING", "COPY_OUTPUT_MULTIPLE",
          "ASSISTANT_MESSAGE_CHANGED", "COPY_SCRIPT_EXECUTION_FAILED", "COPY_RESULT_INVALID", "CAPTURED"]);
        const assistantCopyStatus = assistantCopyStatuses.has(result.assistantCopyStatus)
          ? result.assistantCopyStatus : payload.copyProbe ? "NOT_OBSERVED" : null;
        const assistantCopyCompletionStatus = ["COMPLETED", "GENERATION_IN_PROGRESS", "UNCONFIRMED"].includes(result.assistantCopyCompletionStatus)
          ? result.assistantCopyCompletionStatus : payload.copyProbe ? "UNCONFIRMED" : null;
        const assistantCopyStages = {
          ASSISTANT_TARGET_UNCONFIRMED:"assistant_target", ASSISTANT_ID_REQUIRED:"assistant_target",
          ASSISTANT_ID_NOT_FOUND:"assistant_target", ASSISTANT_ID_AMBIGUOUS:"assistant_target",
          DOCUMENT_ID_UNAVAILABLE:"document_binding", DOCUMENT_MISMATCH:"document_binding",
          GENERATION_IN_PROGRESS:"response_state", COPY_CONTROL_NOT_FOUND:"copy_control", COPY_CONTROL_OUTSIDE_TARGET:"copy_control",
          COPY_CONTROL_MULTIPLE:"copy_control", COPY_CONTROL_DISABLED:"copy_control",
          COPY_CAPTURE_UNAVAILABLE:"copy_capture", COPY_ACTION_FAILED:"copy_capture",
          COPY_OUTPUT_MISSING:"copy_capture", COPY_OUTPUT_MULTIPLE:"copy_capture",
          ASSISTANT_MESSAGE_CHANGED:"assistant_target", COPY_SCRIPT_EXECUTION_FAILED:"document_binding",
          COPY_RESULT_INVALID:"copy_capture", CAPTURED:"copy_capture", NOT_OBSERVED:"not_attempted",
        };
        const editedBody = payload.editProbe && result.edit?.status === "CAPTURED" ? evidence(result.edit) : null;
        const inline = payload.runId.startsWith("query_") && result.inlineCode;
        const projected = inline && evidence(inline.projected);
        const ranges = inline?.ranges;
        const inlineCode = projected && Array.isArray(ranges) && ranges.length > 0 && ranges.length <= 128
          && evidence(inline.original)?.sha256 === evidence(result.body)?.sha256
          && projected.utf8Bytes === result.body?.utf8Bytes + 2 * ranges.length
          && ranges.every((r,i) => Array.isArray(r) && r.length === 2 && r.every(Number.isSafeInteger)
            && r[0] >= (i ? ranges[i-1][1] : 0) && r[1] > r[0] && r[1] <= result.body.utf8Bytes)
          ? {ranges, projected, projectionMatches:input.expectedBodySha256?.includes(projected.sha256) === true} : null;
        const matchedBody = evidence(result.matchedBody);
        const matchingBody = [matchedBody, editedBody, copiedBody, renderedBody].find(item => item && input.expectedBodySha256?.includes(item.sha256));
        const body = matchingBody ?? evidence(result.body);
        const copyStatus = ["CAPTURED", "TAB_CHANGED", "MESSAGE_NOT_UNIQUE", "COPY_CONTROL_NOT_UNIQUE",
          "COPY_CAPTURE_UNAVAILABLE", "COPY_OUTPUT_NOT_UNIQUE"].includes(result.copy?.status) ? result.copy.status : "NOT_OBSERVED";
        const attachment = result.attachment;
        const download = payload.attachment && attachment?.source === "CHATGPT_MESSAGE_DOWNLOAD"
          && attachment.turnId === payload.controllerMessageId && attachment.userMessageId === payload.userMessageId
          && attachment.conversationId === new URL(payload.conversationUrl).pathname.split("/").at(-1)
          && attachment.fileName === payload.attachment.fileName ? evidence(attachment) : null;
        const diff = evidence(result.diff);
        const expected = input.expectedDiffSha256?.replace(/^sha256:/u, "");
        return finish(null, { result:result.result, tabId:result.tabId, userMessageId:result.userMessageId,
          ...(inlineCode ? {inlineCode} : {}),
          body, bodyMatch:body && input.expectedBodySha256?.length ? input.expectedBodySha256.includes(body.sha256) : null,
          ...(result.result === "FOUND" && /^[a-f0-9-]{36}$/u.test(result.adjacentAssistantMessageId ?? "")
            && result.adjacentAssistantMessageId !== result.userMessageId
            ? { adjacentAssistantMessageId:result.adjacentAssistantMessageId } : {}),
          ...(result.result === "FOUND" && ["ADJACENT_ASSISTANT", "USER_IDENTITY_UNCONFIRMED",
            "NO_ADJACENT_ASSISTANT_IN_DOM", "ADJACENT_IDENTITY_UNCONFIRMED"].includes(result.assistantObservation)
            ? { assistantObservation:result.assistantObservation } : {}),
          ...(result.result === "FOUND" && result.assistantObservation === "USER_IDENTITY_UNCONFIRMED"
            && ["ADAPTER_COVERAGE_MISMATCH", "UI_CONTRACT_CHANGED", "AMBIGUOUS_PROMPT_BINDING",
              "ADAPTER_READ_FAILED", "USER_CONTAINER_MISMATCH", "MULTIPLE_USERS_MATCHED", "USER_NOT_MATCHED"]
              .includes(result.identityFailure) ? { identityFailure:result.identityFailure } : {}),
          diff, diffMatch:diff && expected ? diff.sha256 === expected : null,
          ...(payload.inspectControls ? { messageControls:projectMessageControls(result.messageControls),
            chromeDocumentId:/^[a-f0-9-]{32,36}$/iu.test(result.chromeDocumentId ?? "") ? result.chromeDocumentId : null } : {}),
          ...(matchingBody && matchingBody === matchedBody && ["BODY", "RENDERED", "STRUCTURED", "MESSAGE_BODY",
            "MESSAGE_RENDERED", "MESSAGE_STRUCTURED", "MESSAGE_DOM_TEXT", "MESSAGE_INNER_TEXT", "LITERAL"].includes(result.bodySource) ? { bodySource:result.bodySource } : {}),
          ...(payload.copyProbe ? { copyStatus, copiedBody,
            assistantCopyDiagnostic:{ status:assistantCopyStatus,
              stage:assistantCopyStages[assistantCopyStatus] ?? "not_attempted", code:assistantCopyStatus,
              completionStatus:assistantCopyCompletionStatus },
            ...(assistantCopy && assistantCopy.utf8Bytes > 0 ? { assistantCopy } : {}),
            copyDelta:payload.expectedCopyBody && copiedBody ? projectCopyDelta(result.copy?.delta) : null,
            copyMatch:copiedBody && input.expectedBodySha256?.length ? input.expectedBodySha256.includes(copiedBody.sha256) : null } : {}),
          ...(payload.editProbe ? { editedBody,
            editStatus:["CAPTURED", "EDITOR_NOT_AVAILABLE", "EDITOR_CLOSE_UNCONFIRMED"].includes(result.edit?.status)
              ? result.edit.status : "NOT_OBSERVED",
            ...(["EDIT_CONTROL_OUTSIDE_TARGET", "EDIT_CONTROL_NOT_RENDERED"].includes(result.edit?.code)
              ? { editCode:result.edit.code } : {}),
            editMatch:editedBody && input.expectedBodySha256?.length ? input.expectedBodySha256.includes(editedBody.sha256) : null } : {}),
          ...(payload.attachment ? { download, downloadMatch:download && attachment.status === "BYTES_MATCHED"
            && download.sha256 === payload.attachment.sha256 && download.utf8Bytes === payload.attachment.utf8Bytes,
            downloadCode:/^(?:ATTACHMENT_[A-Z_]+|TAB_CHANGED)$/u.test(attachment?.code ?? "") ? attachment.code : null } : {}),
          ...(result.promptExpanded === true ? { promptExpanded:true } : {}) });
      }
      if (result?.tabId !== payload.tabId || result.observedUrl !== payload.conversationUrl || result.frameId !== 0
        || !["FOUND", "NOT_CONFIRMED"].includes(result.result) || !Array.isArray(result.matches) || result.matches.length > 20) {
        onDiagnostic?.({ origin:"server", stage:null, cause:"INVALID_OBSERVATION" });
        return finish(Object.assign(new Error("Invalid message DOM observation."), { code:"INVALID_DOM_OBSERVATION" }));
      }
      try { finish(null, projectObservation(result)); }
      catch { onDiagnostic?.({ origin:"server", stage:null, cause:"INVALID_OBSERVATION" }); finish(Object.assign(new Error("Invalid message DOM observation."), { code:"INVALID_DOM_OBSERVATION" })); }
    };
    const stateChanged = () => { if (!transport.authenticated) finish(Object.assign(new Error("Extension disconnected."), { code:"EXTENSION_DISCONNECTED" })); };
    timer = setTimeout(() => finish(Object.assign(new Error("Message DOM inspection timed out."), { code:"MESSAGE_DOM_INSPECTION_TIMEOUT" })), timeoutMs);
    transport.on("message", receive); transport.on("state", stateChanged);
    try { transport.send({ type:"controller.message-dom.inspect", requestId, payload }); }
    catch (error) { onDiagnostic?.({ origin:"server", stage:null, cause:"TRANSPORT_SEND_EXCEPTION" }); finish(error); }
  });
}

export async function handleMessageDomInspection(transport, req, res, input = req.query, onObservation) {
  const requestId = randomUUID();
  res.set("Cache-Control", "no-store");
  res.set("X-Inspection-Request-Id", requestId);
  let detail;
  try {
    const observation = await collectMessageDomInspection(transport, input, { requestId, onDiagnostic:d => { detail = d; } });
    res.json(onObservation ? { ...observation, evidenceRecorded:await onObservation(observation) } : observation);
  }
  catch (error) {
    const code = error.code ?? "MESSAGE_DOM_INSPECTION_FAILED";
    const safeCodes = ["TAB_CHANGED", "TAB_NOT_FOUND", "AMBIGUOUS", "INVALID_DOM_INSPECTION_REQUEST", "MESSAGE_DOM_INSPECTION_FAILED",
      "EXTENSION_NOT_AUTHENTICATED", "INVALID_DOM_OBSERVATION", "EXTENSION_DISCONNECTED", "MESSAGE_DOM_INSPECTION_TIMEOUT"];
    try {
      const tabId = /^\d+$/u.test(input.tabId) ? Number(input.tabId) : null;
      console.warn(JSON.stringify({ layer:"server", requestId, tabId:Number.isSafeInteger(tabId) ? tabId : null,
        at:new Date().toISOString(), code:safeCodes.includes(code) ? code : "UNCLASSIFIED",
        ...(input.userMessageId ? { openMissing:input.openMissing === true,
          extensionVersion:/^\d+(?:\.\d+){1,3}$/u.test(input.extensionVersion) ? input.extensionVersion : null } : {}),
        ...(detail ?? (code === "MESSAGE_DOM_INSPECTION_TIMEOUT"
          ? { origin:"server", stage:"response_wait", cause:"TIMEOUT" }
          : ["INVALID_DOM_INSPECTION_REQUEST", "EXTENSION_NOT_AUTHENTICATED", "EXTENSION_DISCONNECTED"].includes(code)
            ? { origin:"server", stage:null, cause:code } : { origin:"unknown", stage:null, cause:"UNCLASSIFIED" })) }));
    } catch { /* Preserve the existing HTTP result. */ }
    res.status(error.code === "INVALID_DOM_INSPECTION_REQUEST" ? 400 : 503).json({
      code, ...(input.userMessageId && detail ? { diagnostic:detail } : {}),
    });
  }
}
