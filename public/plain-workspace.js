import { plainStartTabFailedFields, plainStartTabResponseFailedFields } from "./plain-start-tab-checks.js";
import { applyClosedPlainTabReceipts, filterClosedPlainTabCandidates, isCurrentPlainTabListRead, isCurrentPlainTabPreflight } from "./plain-review-tab-state.js";
import { responseCaptureStatus } from "./response-capture-status.js";
export function workerSessionSummary(run) {
  const worker = run.turns.filter(turn => turn.role === "WORKER" && turn.threadId);
  return worker.length > 1
    ? worker[0].threadId === worker.at(-1).threadId ? "첫·마지막 Worker 세션 일치" : "첫·마지막 Worker 세션 불일치"
    : worker.length === 1 ? "Worker 응답 기록 1건 · 비교 대상 없음"
    : run.status === "RUNNING" ? "실행 중 · Worker 응답 미기록"
    : run.status === "FAILED" ? "실패 · Worker 응답 미기록" : "Worker 응답 기록 없음";
}
export function bindPlainWorkspace({ $, text, request }) {
let unsentDraftTurn = null;
let acknowledgedDraftTurns = [];
let verifiedDraftCopy = null;
let plainCrossReviewSource = null;
let plainWorkerSubmitting = false;

let plainWorkerRead = 0;
let plainReviewTabs = new Map();
let plainReviewTabCheck = null;
let plainReviewTabRevision = 0;
let plainReviewTabRead = 0;
let closedPlainReviewTabIds = new Map();
function firstPlainReviewerRole() { return $("plainWorkerReviewerOrder").value === "CRITIC_INDEPENDENT_FIRST" ? "CRITIC" : "JUDGE"; }
function renderPlainFirstReviewerRole() {
  const role = firstPlainReviewerRole();
  text("plainStartReviewerTabLabel", `${role} 첫 검토 탭`);
  text("preflightPlainStartReviewerTab", `${role} 탭 확인`);
  plainReviewTabCheck = null;
  text("plainStartReviewerTabStatus", "역할 순서가 바뀌었습니다. 첫 검토 탭을 다시 확인하세요.");
}
function reviewTabSummary(tab) {
  if (tab.transport?.status === "RECEIVER_MISSING") return `탭 ${tab.tabId} · 페이지 응답 없음`;
  const page = tab.pageStatus ?? tab.status ?? "상태 미확인";
  const composer = tab.composerEmpty === true ? "작성창 비어 있음" : tab.composerEmpty === false ? "작성창 내용 있음" : "작성창 미확인";
  const attachments = tab.attachmentsPresent === false ? "첨부 없음" : tab.attachmentsPresent === true ? "첨부 있음" : "첨부 미확인";
  const failed = plainStartTabFailedFields(tab, tab);
  const evidenceGap = failed.length ? ` · 목록 조회 시 미충족 ${failed.join(", ")}` : "";
  return `탭 ${tab.tabId} · ${page} · ${composer} · ${attachments}${evidenceGap}`;
}
function renderBridgeTabInventory(entries) {
  const tabs = Array.isArray(entries) ? entries : [];
  const summary = $("bridgeOwnedTabsSummary"), list = $("bridgeOwnedTabsList"), cleanup = $("cleanupEligibleBridgeTabs");
  const eligible = tabs.filter(item => item.state === "CLEANUP_ELIGIBLE");
  const protectedTabs = tabs.filter(item => ["PROTECTED", "UNVERIFIED"].includes(item.state));
  const unknownCount = tabs.filter(item => item.state === "REVIEW_REQUIRED").length;
  if (summary) summary.textContent = `전체 ${tabs.length}개 · 안전 종료 가능 ${eligible.length}개 · 보호 중 ${protectedTabs.length}개 · 소유권 확인 필요 ${unknownCount}개`;
  if (cleanup) {
    cleanup.disabled = eligible.length === 0;
    cleanup.dataset.count = String(eligible.length);
    cleanup.dataset.targets = JSON.stringify(eligible.map(item => ({ tabId:item.tabId, windowId:item.windowId,
      documentId:item.documentId, conversationUrl:item.conversationUrl, conversationId:item.conversationId ?? null,
      sessionId:item.sessionId, runId:item.runId, deliveryId:item.deliveryId })));
  }
  if (!list) return;
  list.replaceChildren();
  for (const item of tabs) {
    const row = document.createElement("section"), title = document.createElement("strong"), detail = document.createElement("p");
    row.className = "bridge-tab-inventory-row";
    title.textContent = `탭 ${item.tabId} · ${item.pageKind ?? "페이지 미확인"} · ${item.state ?? "상태 미확인"}`;
    detail.className = "muted";
    detail.textContent = [item.conversationId ? `대화 ${item.conversationId}` : null,
      item.documentId ? `문서 ${item.documentId}` : "문서 ID 미확인", item.reason ?? null].filter(Boolean).join(" · ");
    row.append(title, detail);
    if (item.reason === "OWNERSHIP_UNKNOWN_USER_CONFIRMATION_REQUIRED" && item.safeForConfirmedClose === true) {
      const close = document.createElement("button"); close.type = "button"; close.textContent = "이 소유권 불명 탭을 확인 후 닫기";
      close.addEventListener("click", async () => {
        if (!window.confirm(`탭 ${item.tabId} · 대화 ${item.conversationId ?? "식별자 없음"}를 닫습니다. 작성창 비움, 무첨부, 미해결 전송 없음이 확인됐습니다. 계속할까요?`)) return;
        try {
          await request("/api/selector-diagnostics/close-unowned-tab", { method:"POST", body:JSON.stringify({
            tabId:item.tabId, windowId:item.windowId, documentId:item.documentId, conversationUrl:item.conversationUrl,
            conversationId:item.conversationId, userConfirmed:true }) });
          if (summary) summary.textContent = `탭 ${item.tabId} 종료 완료. 목록을 갱신합니다.`;
          await refreshPlainReviewTabs();
        } catch (error) { if (summary) summary.textContent = `탭 ${item.tabId} 종료 실패 · ${error.code ?? "TAB_CLOSE_FAILED"}`; }
      });
      row.append(close);
    }
    list.append(row);
  }
  if (cleanup && cleanup.dataset.bound !== "true") {
    cleanup.dataset.bound = "true";
    cleanup.addEventListener("click", async () => {
      const targets = JSON.parse(cleanup.dataset.targets || "[]");
      const count = targets.length;
      const targetSummary = targets.map(item => `탭 ${item.tabId} · 창 ${item.windowId} · 문서 ${item.documentId}`).join("\n");
      if (!count || !window.confirm(`다음 ${count}개 탭만 다시 검사해 닫습니다. 확인 목록 밖의 탭은 처리하지 않습니다.\n\n${targetSummary}`)) return;
      cleanup.disabled = true;
      try {
        const result = await request("/api/selector-diagnostics/cleanup-eligible-tabs", { method:"POST", body:JSON.stringify({ targets }) });
        if (summary) summary.textContent = `정리 결과 ${result.closedCount ?? 0}/${result.eligibleCount ?? count}개 종료.`;
        await refreshPlainReviewTabs();
        if (list && Array.isArray(result.results)) {
          const heading = document.createElement("strong"); heading.textContent = "최근 탭별 정리 결과"; list.prepend(heading);
          for (const item of result.results) {
            const row = document.createElement("p"); row.textContent = `탭 ${item.tabId} · 문서 ${item.documentId ?? "미확인"} · ${item.status} · ${item.reason ?? "사유 없음"}`;
            list.insertBefore(row, heading.nextSibling);
          }
        }
      } catch (error) { if (summary) summary.textContent = `Bridge 탭 정리 실패 · ${error.code ?? "TAB_CLEANUP_FAILED"}`; }
      finally { cleanup.disabled = Number(cleanup.dataset.count ?? 0) === 0; }
    });
  }
}
async function refreshPlainReviewTabs() {
  const read = ++plainReviewTabRead;
  const revision = ++plainReviewTabRevision;
  plainReviewTabCheck = null;
  text("plainReviewTabsStatus", "열린 탭 상태를 읽는 중입니다.");
  const deliveryOutput = $("plainProtectedDelivery");
  if (deliveryOutput) deliveryOutput.textContent = "";
  try {
    const snapshot = await request("/api/selector-diagnostics");
    if (!isCurrentPlainTabListRead({ requestRead:read, currentRead:plainReviewTabRead,
      requestRevision:revision, currentRevision:plainReviewTabRevision })) return;
    if (deliveryOutput) {
      const targetId = $("plainProtectedTabId").value.trim();
      const target = snapshot.tabs?.find(tab => String(tab.tabId) === targetId);
      const protectedTab = targetId ? {
        tabId:Number(targetId),
        observed:Boolean(target),
        documentId:target?.documentId,
        urlType:target?.url === "https://chatgpt.com/" ? "ROOT" : target?.url ? "OTHER" : undefined,
        navigationInProgress:target?.navigationInProgress,
        transport:target?.transport?.status,
      } : undefined;
      deliveryOutput.textContent = JSON.stringify({
        requestId:snapshot.requestId,
        inspectedAt:snapshot.inspectedAt,
        protectedTab,
        observedTabs:snapshot.tabs?.map(tab => ({ tabId:tab.tabId, documentId:tab.documentId,
          composerEmpty:tab.composerEmpty, transport:tab.transport?.status })),
        pageControls:target ? {
          pageState:target.pageState ?? null,
          sendControlState:target.diagnostics?.sendControlState ?? null,
          sendControlSelector:target.diagnostics?.sendControlSelector ?? null,
          sendControlMatchCount:target.diagnostics?.sendControlMatchCount ?? null,
          sendControlNativeDisabled:target.diagnostics?.sendControlNativeDisabled ?? null,
          sendControlAriaDisabled:target.diagnostics?.sendControlAriaDisabled ?? null,
            sendControlMatchesComposer:target.diagnostics?.sendControlMatchesComposer ?? null,
            pageIssueSignal:target.diagnostics?.pageIssueSignal ?? null,
            pageVisibilityState:target.diagnostics?.pageVisibilityState ?? null,
            pageHasFocus:target.diagnostics?.pageHasFocus ?? null,
          composerState:target.diagnostics?.composerState ?? null,
          attachmentDiffChipCount:target.diagnostics?.attachmentDiffChipCount ?? null,
          attachmentInstructionsChipCount:target.diagnostics?.attachmentInstructionsChipCount ?? null,
          attachmentProgressIndicatorCount:target.diagnostics?.attachmentProgressIndicatorCount ?? null,
          attachmentBusyIndicatorCount:target.diagnostics?.attachmentBusyIndicatorCount ?? null,
          composerSelectors:target.diagnostics?.composerSelectors ?? [],
          composerFallback:target.diagnostics?.composerFallback ?? null,
          controls:(target.diagnostics?.editableCandidates ?? []).flatMap(candidate =>
            (candidate.samples ?? []).flatMap(sample => sample.controls ?? [])).map(control => ({
              controlLabel:control.controlLabel ?? null, testId:control.testId ?? null,
              disabled:control.disabled ?? null, ariaDisabled:control.ariaDisabled ?? null,
              visible:control.acceptedByVisibility ?? null,
            })),
        } : undefined,
        delivery:snapshot.delivery,
      }, null, 2);
    }
    const ownedTabsOutput = $("bridgeOwnedTabsStatus");
    if (ownedTabsOutput) ownedTabsOutput.textContent = JSON.stringify(snapshot.preparationTabs ?? [], null, 2);
    renderBridgeTabInventory(snapshot.preparationTabs ?? []);
    const listedTabs = new Map((snapshot.tabs ?? []).filter(tab => Number.isSafeInteger(tab.tabId)
      && (/^[a-f0-9-]{36}$/iu.test(tab.documentId ?? "") || tab.transport?.status === "RECEIVER_MISSING")
      && (tab.url ?? tab.pageUrl) === "https://chatgpt.com/").map(tab => [String(tab.tabId), tab]));
    const filtered = filterClosedPlainTabCandidates(listedTabs, closedPlainReviewTabIds);
    plainReviewTabs = filtered.tabs;
    closedPlainReviewTabIds = filtered.closedTabIds;
    const select = $("plainStartReviewerTab"), previous = select.value;
    select.replaceChildren(new Option("검토 탭 선택", ""), ...[...plainReviewTabs.values()].map(tab =>
      new Option(reviewTabSummary(tab), String(tab.tabId))));
    if (plainReviewTabs.has(previous)) select.value = previous;
    text("plainStartReviewerTabStatus", "첫 역할이 사용할 탭을 선택한 뒤 확인하세요.");
    text("plainReviewTabsStatus", plainReviewTabs.size
      ? `${plainReviewTabs.size}개 새 대화 탭 확인 후보를 읽었습니다. 작성창 내용은 읽거나 표시하지 않았습니다.`
      : "사용 가능한 새 대화 탭이 없습니다. 기존 초안과 대화는 그대로 보존됩니다.");
  } catch (error) {
    if (!isCurrentPlainTabListRead({ requestRead:read, currentRead:plainReviewTabRead,
      requestRevision:revision, currentRevision:plainReviewTabRevision })) return;
    plainReviewTabs = new Map();
    if (deliveryOutput) deliveryOutput.textContent = [error.status, error.code ?? "TAB_INSPECTION_FAILED"].filter(Boolean).join(" · ");
    text("plainReviewTabsStatus", error.code ?? "탭 진단을 읽지 못했습니다.");
  }
}
async function preflightPlainStartReviewerTab() {
  const role = firstPlainReviewerRole(), select = $("plainStartReviewerTab"), tab = plainReviewTabs.get(select.value);
  plainReviewTabCheck = null;
  if (!tab) { text("plainStartReviewerTabStatus", "검토 탭을 먼저 선택하세요."); return; }
  if (!tab.documentId) { text("plainStartReviewerTabStatus", "선택한 탭의 페이지 응답을 먼저 복구하세요."); return; }
  const selectedTabId = select.value, requestRevision = plainReviewTabRevision;
  text("plainStartReviewerTabStatus", `선택한 ${role} 탭에서 문서를 확인한 뒤 앞으로 가져와 같은 문서를 다시 확인합니다.`);
  try {
    const result = await request("/api/plain-worker-loop/tab-preflight", { method:"POST", body:JSON.stringify({
      role, tabId:tab.tabId, documentId:tab.documentId,
    }) });
    if (!isCurrentPlainTabPreflight({ tab, selectedTabId:select.value, currentTab:plainReviewTabs.get(selectedTabId),
      requestRevision, currentRevision:plainReviewTabRevision })) {
      text("plainStartReviewerTabStatus", "탭이 닫히거나 바뀌어 사전검사 응답을 폐기했습니다.");
      return;
    }
    const failedFields = plainStartTabResponseFailedFields(result, tab);
    if (failedFields.length) {
      text("plainStartReviewerTabStatus", `대시보드 응답 검사 실패 · ${failedFields.join(", ")}`);
      return;
    }
    plainReviewTabCheck = { role, tabId:tab.tabId, documentId:tab.documentId };
    text("plainStartReviewerTabStatus", `확인됨 · ${role} · 탭 ${tab.tabId} · 작성창 비어 있음 · 첨부 없음 · 선택 탭에 활성 전송 소유권 없음`);
    refreshPlainWorker($("plainWorkerRunSelect").value).catch(error => {
      text("plainWorkerStatus", error.code ?? "PLAIN_WORKER_REFRESH_FAILED");
    });
  } catch (error) {
    if (!isCurrentPlainTabPreflight({ tab, selectedTabId:select.value, currentTab:plainReviewTabs.get(selectedTabId),
      requestRevision, currentRevision:plainReviewTabRevision })) {
      text("plainStartReviewerTabStatus", "탭이 닫히거나 바뀌어 사전검사 응답을 폐기했습니다.");
      return;
    }
    if (error.status === 404 && !error.code) {
      text("plainStartReviewerTabStatus", "실행 중인 서버에 탭 사전검사 API가 없습니다 (HTTP 404).");
      return;
    }
    const fields = Array.isArray(error.failedChecks) ? error.failedChecks : [];
    const source = error.status ? `서버가 사전검사를 거부했습니다 (HTTP ${error.status})` : "사전검사 응답을 받지 못했습니다";
    const missingFields = error.status === 409 && !fields.length && error.code === "PLAIN_START_TAB_NOT_VERIFIED"
      ? "실행 중인 서버 응답에 실패 필드가 없습니다" : "";
    text("plainStartReviewerTabStatus", [source, error.code, ...fields, missingFields].filter(Boolean).join(" · "));
  }
}
$("refreshPlainReviewTabs").addEventListener("click", refreshPlainReviewTabs);
$("restorePlainReviewReceiver")?.addEventListener("click", async event => {
  const select = $("plainStartReviewerTab"), id = select.value, tab = plainReviewTabs.get(id), button = event.currentTarget;
  if (tab?.transport?.status !== "RECEIVER_MISSING") {
    text("plainStartReviewerTabStatus", "페이지 응답이 없는 검토 탭을 선택하세요.");
    return;
  }
  plainReviewTabCheck = null;
  button.disabled = true;
  try {
    const { tabs } = await request("/api/selector-diagnostics/restore-review-tab-receiver", {
      method:"POST", body:JSON.stringify({ tabId:tab.tabId }),
    });
    if (plainReviewTabs.get(id) !== tab || select.value !== id) return;
    const [recovered] = tabs ?? [];
    if (recovered?.tabId !== tab.tabId || !recovered.documentId || recovered.transport?.status !== "RESPONDED") {
      throw Object.assign(new Error("The recovered document could not be verified."), { code:"RECEIVER_RECOVERY_UNCONFIRMED" });
    }
    plainReviewTabs.set(id, recovered);
    select.selectedOptions[0].textContent = reviewTabSummary(recovered);
    text("plainStartReviewerTabStatus", "페이지 응답을 확인했습니다. 검토 탭 사전검사를 실행하세요.");
  } catch (error) {
    if (select.value === id) text("plainStartReviewerTabStatus", error.code ?? `탭 응답 복구 실패 (HTTP ${error.status ?? "미확인"})`);
  } finally { button.disabled = false; }
});
async function preparePlainReviewTabFromDashboard(event) {
  const button = event.currentTarget;
  const role = firstPlainReviewerRole();
  plainReviewTabCheck = null;
  button.disabled = true;
  text("plainStartReviewerTabStatus", "기존 프로필에서 검토 탭을 준비하고 있습니다.");
  try {
    const { verified, tab } = await request("/api/plain-worker-loop/prepare-review-tab", {
      method:"POST", body:JSON.stringify({ role, freshOnly:button.id === "prepareFreshPlainReviewTab" }),
    });
    if (role !== firstPlainReviewerRole()) return;
    if (!verified || !Number.isSafeInteger(tab?.tabId) || !/^[a-f0-9-]{36}$/iu.test(tab.documentId ?? "")) {
      throw Object.assign(new Error("The prepared tab could not be verified."), { code:"PLAIN_START_TAB_NOT_VERIFIED" });
    }
    const id = String(tab.tabId);
    plainReviewTabs.set(id, tab);
    const select = $("plainStartReviewerTab");
    if (![...select.options].some(option => option.value === id)) {
      select.add(new Option(`탭 ${id} · 작성창 비어 있음 · 첨부 없음`, id));
    }
    select.value = id;
    plainReviewTabCheck = { role, tabId:tab.tabId, documentId:tab.documentId };
    const composer = tab.freshComposer === "CLEARED" ? "작성창 자동으로 비움" : "작성창 비어 있음";
    text("plainStartReviewerTabStatus", `확인됨 · ${role} · 탭 ${id} · ${composer} · 첨부 없음 · 충돌 전송 없음`);
  } catch (error) {
    text("plainStartReviewerTabStatus", [error.code ?? "PLAIN_START_TAB_PREPARE_FAILED",
      ...(error.stage ? [error.stage] : []), ...(error.failedChecks ?? [])].join(" · "));
  } finally {
    button.disabled = false;
  }
}
$("preparePlainReviewTab")?.addEventListener("click", preparePlainReviewTabFromDashboard);
$("prepareFreshPlainReviewTab")?.addEventListener("click", preparePlainReviewTabFromDashboard);
$("plainWorkerReviewerOrder").addEventListener("change", renderPlainFirstReviewerRole);
renderPlainFirstReviewerRole();
$("inspectPlainProtectedComposer")?.addEventListener("click", async event => {
  const button = event.currentTarget;
  const tabId = $("plainProtectedTabId").value.trim();
  const documentId = $("plainProtectedDocumentId").value.trim();
  if (!/^\d+$/u.test(tabId) || !Number.isSafeInteger(Number(tabId))
    || (documentId && !/^[a-f0-9-]{36}$/iu.test(documentId))) {
    text("plainProtectedComposer", "탭 ID와 문서 ID 형식을 확인하세요.");
    return;
  }
  button.disabled = true;
  text("plainProtectedComposer", "지문을 읽는 중입니다.");
  try {
    const query = new URLSearchParams({ tabId, protectedRead:"1", ...(documentId ? { documentId } : {}) });
    const { requestId, inspectedAt, composerFingerprint } = await request(`/api/selector-diagnostics?${query}`);
    const editable = composerFingerprint?.metrics?.editable;
    if (!requestId || !inspectedAt || composerFingerprint?.tabId !== Number(tabId)
      || !composerFingerprint.documentId || (documentId && composerFingerprint.documentId !== documentId) || !editable) {
      text("plainProtectedComposer", "같은 문서의 지문 응답을 받지 못했습니다.");
      return;
    }
    text("plainProtectedComposer", JSON.stringify({ requestId, inspectedAt, tabId:Number(tabId),
      documentId:composerFingerprint.documentId, utf8Bytes:editable.utf8Bytes, sha256:editable.sha256 }, null, 2));
  } catch (error) {
    text("plainProtectedComposer", [error.status, error.code ?? "TAB_INSPECTION_FAILED"].filter(Boolean).join(" · "));
  } finally {
    button.disabled = false;
  }
});
$("inspectPlainComposer")?.addEventListener("click", async event => {
  const select = $("plainStartReviewerTab"), tab = plainReviewTabs.get(select.value), button = event.currentTarget;
  if (!tab) { text("plainComposerFingerprint", "검토 탭을 먼저 선택하세요."); return; }
  if (!tab.documentId) { text("plainComposerFingerprint", "선택한 탭의 페이지 응답을 먼저 복구하세요."); return; }
  button.disabled = true;
  verifiedDraftCopy = null;
  $("clearVerifiedReviewCopy").hidden = true;
  text("plainComposerFingerprint", "선택한 문서의 작성창을 읽는 중입니다.");
  try {
    const query = new URLSearchParams({ tabId:tab.tabId, documentId:tab.documentId });
    const { requestId, composerFingerprint } = await request(`/api/selector-diagnostics?${query}`);
    if (plainReviewTabs.get(select.value)?.documentId !== tab.documentId) return;
    if (composerFingerprint?.documentId !== tab.documentId || composerFingerprint.tabId !== tab.tabId) {
      text("plainComposerFingerprint", "같은 문서의 지문 응답을 받지 못했습니다.");
      return;
    }
    text("plainComposerFingerprint", JSON.stringify({ requestId, ...composerFingerprint }, null, 2));
    const editable = composerFingerprint.metrics?.editable;
    const matches = acknowledgedDraftTurns.filter(turn => turn.tabId !== tab.tabId
      && turn.documentId !== tab.documentId && turn.sentBodySha256 === editable?.sha256
      && turn.sentBodyUtf8Bytes === editable?.utf8Bytes);
    if (matches.length === 1 && tab.attachmentsPresent === false) {
      verifiedDraftCopy = { runId:matches[0].runId, turnId:matches[0].turnId,
        tabId:tab.tabId, documentId:tab.documentId };
      $("clearVerifiedReviewCopy").hidden = false;
    }
  } catch (error) {
    if (plainReviewTabs.get(select.value)?.documentId === tab.documentId) {
      text("plainComposerFingerprint", error.code ?? "TAB_INSPECTION_FAILED");
    }
  } finally { button.disabled = false; }
});
$("plainStartReviewerTab").addEventListener("change", () => {
  plainReviewTabCheck = null;
  verifiedDraftCopy = null;
  $("clearVerifiedReviewCopy").hidden = true;
  text("plainComposerFingerprint", "");
  text("plainStartReviewerTabStatus", "탭이 바뀌었습니다. 다시 확인하세요.");
});
$("clearVerifiedUnsentDraft")?.addEventListener("click", async event => {
  const button = event.currentTarget, select = $("plainStartReviewerTab");
  const tab = plainReviewTabs.get(select.value), draft = unsentDraftTurn;
  if (!draft || !tab?.documentId || tab.composerEmpty !== false || tab.attachmentsPresent !== false) {
    text("plainStartReviewerTabStatus", "미전송 기록과 무첨부 작성창이 있는 탭을 먼저 선택하세요.");
    return;
  }
  button.disabled = true;
  plainReviewTabCheck = null;
  try {
    const result = await request("/api/composer/clear-verified-unsent", { method:"POST", body:JSON.stringify({
      ...draft, tabId:tab.tabId, documentId:tab.documentId,
    }) });
    if (result.empty !== true || result.tabId !== tab.tabId || result.documentId !== tab.documentId) {
      throw Object.assign(new Error("The editor did not confirm the edit."), {code:"COMPOSER_CLEAR_UNCONFIRMED"});
    }
    await refreshPlainReviewTabs();
    text("plainStartReviewerTabStatus", "검증된 미전송 초안을 비웠습니다. 전송 전 사전검사를 실행하세요.");
  } catch (error) {
    text("plainStartReviewerTabStatus", error.code ?? "COMPOSER_CLEAR_UNCONFIRMED");
  } finally { button.disabled = false; }
});
$("clearVerifiedReviewCopy").addEventListener("click", async event => {
  const button = event.currentTarget;
  const tab = plainReviewTabs.get($("plainStartReviewerTab").value);
  const draft = verifiedDraftCopy;
  if (!draft || draft.tabId !== tab?.tabId || draft.documentId !== tab.documentId) return;
  verifiedDraftCopy = null;
  button.hidden = true;
  plainReviewTabCheck = null;
  try {
    const result = await request("/api/composer/clear-verified-review-copy", {
      method:"POST", body:JSON.stringify(draft),
    });
    if (result.empty !== true || result.tabId !== draft.tabId || result.documentId !== draft.documentId) {
      throw Object.assign(new Error("The editor did not confirm the edit."), {code:"COMPOSER_CLEAR_UNCONFIRMED"});
    }
    await refreshPlainReviewTabs();
    text("plainStartReviewerTabStatus", "검증된 검토문 복사본을 비웠습니다. 선택한 탭을 다시 확인하세요.");
  } catch (error) {
    text("plainStartReviewerTabStatus", error.code ?? "COMPOSER_CLEAR_UNCONFIRMED");
  }
});
$("preflightPlainStartReviewerTab").addEventListener("click", preflightPlainStartReviewerTab);
function showPlainWorkerTranscript({ run }) {
  const labels = { RUNNING: "진행 중", COMPLETED: "완료", FAILED: "실패", LEGACY: "이전 기록 · 종료 상태 미확인",
    INVALID: "무결성 확인 실패" };
  const evidenceLabels = { PENDING: "증거 검증 중", VERIFIED: "브라우저 증거 검증됨", INCOMPLETE: "브라우저 증거 불완전" };
  text("plainWorkerStatus", [labels[run.status], evidenceLabels[run.evidenceStatus] ?? "증거 상태 미확인",
    run.runId, run.error, run.workerFailureStage].filter(Boolean).join(" · "));
  $("plainWorkerEvidence").hidden = !run.turns.length;
  text("plainWorkerTranscript", run.turns.map(turn => {
    const capture = turn.responseCapture ?? turn.browserReceipt?.responseCapture;
    const provenance = responseCaptureStatus(capture);
    return [
    turn.role, turn.runId, turn.threadId ?? turn.conversationId, turn.turnId,
    `수신 출처 ${provenance.source}`,
    `출처 지문 ${provenance.fingerprintStatus}`,
    `수신 길이·SHA-256 ${capture?.observed?.utf8Bytes ?? "?"} · ${capture?.observed?.sha256 ?? "?"}`,
    "송신 원문", turn.sent, "수신 원문", turn.received,
  ].join("\n"); }).join("\n\n"));
}
function showPlainWorker({ run, runs, canPrepareReviewTab, canInspectComposerFingerprint, todoLedger, canResumeSeedOnlyTodoRun }) {
  const select = $("plainWorkerRunSelect");
  const cleaned = applyClosedPlainTabReceipts({ tabs:plainReviewTabs, closedTabIds:closedPlainReviewTabIds,
    selectedTabId:$("plainStartReviewerTab").value, preflight:plainReviewTabCheck,
    revision:plainReviewTabRevision, listRead:plainReviewTabRead }, run?.turns);
  if (cleaned.changed) {
    plainReviewTabs = cleaned.tabs;
    closedPlainReviewTabIds = cleaned.closedTabIds;
    plainReviewTabCheck = cleaned.preflight;
    plainReviewTabRevision = cleaned.revision;
    plainReviewTabRead = cleaned.listRead;
    const tabSelect = $("plainStartReviewerTab");
    tabSelect.replaceChildren(new Option("검토 탭 선택", ""), ...[...plainReviewTabs.values()].map(tab =>
      new Option(reviewTabSummary(tab), String(tab.tabId))));
    tabSelect.value = cleaned.selectedTabId;
    text("plainStartReviewerTabStatus", "닫힘 영수증이 확인된 탭을 후보에서 제외했습니다.");
  }
  $("openPlainWorker").hidden = false;
  if ($("preparePlainReviewTab")) $("preparePlainReviewTab").hidden = canPrepareReviewTab !== true;
  if ($("prepareFreshPlainReviewTab")) $("prepareFreshPlainReviewTab").hidden = canPrepareReviewTab !== true;
  if ($("inspectPlainComposer")) $("inspectPlainComposer").hidden = canInspectComposerFingerprint !== true;
  const unsent = run?.status === "FAILED" ? run.turns.filter(turn => turn.receipt === "TURN_FAILED"
    && turn.code === "MESSAGE_SEND_FAILED" && turn.diagnostics?.reason === "COMPOSER_TEXT_MISMATCH"
    && turn.diagnostics?.dispatchStatus === "NOT_DISPATCHED" && turn.diagnostics.sendAttempted === false
    && turn.diagnostics.browserDispatchStarted === false) : [];
  unsentDraftTurn = unsent.length === 1 ? {runId:run.runId, turnId:unsent[0].turnId} : null;
  if (verifiedDraftCopy?.runId !== run?.runId) {
    verifiedDraftCopy = null;
    $("clearVerifiedReviewCopy").hidden = true;
  }
  const acknowledged = new Set(run?.turns.filter(turn => turn.receipt === "ACK_CONFIRMED").map(turn => turn.turnId));
  acknowledgedDraftTurns = canPrepareReviewTab === true && run?.status === "FAILED"
    ? run.turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && acknowledged.has(turn.turnId)) : [];
  const lastTurn = run?.turns.at(-1);
  $("resumeSeedOnlyTodoRun").hidden = !(run?.status === "FAILED" && canResumeSeedOnlyTodoRun === true);
  const replies = run?.turns.filter(turn => turn.receipt === "RESPONSE_SAVED") ?? [];
  const judgeTurns = run?.turns.filter(turn => turn.role === "JUDGE") ?? [];
  const initialJudgeFailure = judgeTurns.find(turn => turn.receipt === "TURN_FAILED" && turn.stage === "SEND_CONTROL"
    && turn.code === "MESSAGE_SEND_FAILED" && turn.diagnostics?.dispatchStatus === "NOT_DISPATCHED"
    && turn.diagnostics.sendAttempted === false && turn.diagnostics.browserDispatchStarted === false);
  const retryableInitialJudgeRecovery = run?.firstJudgeRecovery?.status === "RECOVERY_REQUIRED"
    && run.firstJudgeRecovery.turnId === initialJudgeFailure?.turnId
    && run.firstJudgeRecovery.error === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
    && (run.firstJudgeRecovery.attempt ?? 1) === 1
    && run.turns.filter(turn => turn.turnId === initialJudgeFailure?.turnId
      && ["RESPONSE_SAVED", "BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED", "REBOUND_DISPATCH_PENDING"].includes(turn.receipt)).length === 0;
  const initialJudgeButton = $("resumeInitialPlainJudge");
  initialJudgeButton.dataset.turnId = initialJudgeFailure?.turnId ?? "";
  initialJudgeButton.hidden = !(canPrepareReviewTab === true && run?.status === "FAILED"
    && run.reviewerOrder === "JUDGE_THEN_CRITIC" && (!run.firstJudgeRecovery || retryableInitialJudgeRecovery)
    && !replies.length && initialJudgeFailure);
  const acknowledgedJudgeReply = replies.filter(turn => turn.role === "JUDGE"
    && acknowledged.has(turn.turnId) && run.turns.some(item => item.role === "JUDGE" && item.turnId === turn.turnId
      && item.receipt === "BROWSER_RECEIPT_PERSISTED"));
  const criticContinuation = run?.criticContinuation;
  const criticEvents = (run?.turns ?? []).filter(turn => turn.role === "CRITIC");
  const criticTurnEvents = (run?.turns ?? []).filter(turn => turn.turnId === criticContinuation?.criticTurnId);
  const originalJudgeDispatch = (run?.turns ?? []).find(turn => turn.role === "JUDGE"
    && turn.turnId === acknowledgedJudgeReply[0]?.turnId && turn.receipt === "DISPATCH_PENDING");
  const criticFailureHash = criticEvents[0]?.diffSha256?.replace(/^sha256:/u, "");
  const judgeHash = originalJudgeDispatch?.diffSha256?.replace(/^sha256:/u, "");
  const safeCriticBindFailure = criticEvents.length === 1 && criticTurnEvents.length === 1
    && run.turns.at(-1) === criticEvents[0]
    && criticEvents[0].runId === run.runId && criticEvents[0].sessionId === `web_${run.runId}_CRITIC`
    && criticEvents[0].turnId === criticContinuation.criticTurnId
    && criticEvents[0].receipt === "TURN_FAILED" && criticEvents[0].stage === "OWNERSHIP_BIND"
    && criticEvents[0].code === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
    && criticEvents[0].diagnostics?.stage === "OWNERSHIP_BIND"
    && /^[a-f0-9-]{36}$/iu.test(criticEvents[0].diagnostics?.documentId ?? "")
    && criticEvents[0].diagnostics?.dispatchStatus === "NOT_DISPATCHED"
    && criticEvents[0].diagnostics?.sendAttempted === false
    && criticEvents[0].diagnostics?.browserDispatchStarted === false
    && !criticEvents[0].diagnostics?.observedMessageId && !criticEvents[0].diagnostics?.userMessageId
    && !criticEvents[0].userMessageId && !criticEvents[0].assistantMessageId && !criticEvents[0].observedMessageId
    && /^[a-f0-9]{64}$/u.test(criticFailureHash ?? "") && criticFailureHash === judgeHash
    && criticContinuation.diffSha256?.replace(/^sha256:/u, "") === judgeHash;
  const retryableCriticContinuation = criticContinuation?.status === "UNCONFIRMED"
    && criticContinuation.judgeTurnId === acknowledgedJudgeReply[0]?.turnId
    && ((criticContinuation.error === "PLAIN_WORKER_DIFF_CHANGED" && criticEvents.length === 0
      && criticTurnEvents.length === 0)
      || (["PREPARATION_TAB_OWNERSHIP_BIND_FAILED", "PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE"].includes(criticContinuation.error)
        && safeCriticBindFailure));
  const canContinueAcknowledgedJudge = run?.status === "FAILED" && run.reviewerOrder === "JUDGE_THEN_CRITIC"
    && !run.taggedReview && (!criticContinuation || retryableCriticContinuation)
    && (criticEvents.length === 0 || retryableCriticContinuation)
    && acknowledgedJudgeReply.length === 1;
  const acknowledgedJudgeButton = $("resumeAcknowledgedPlainJudge");
  acknowledgedJudgeButton.dataset.turnId = acknowledgedJudgeReply[0]?.turnId ?? "";
  acknowledgedJudgeButton.hidden = !(canPrepareReviewTab === true && plainReviewTabCheck?.role === "CRITIC"
    && canContinueAcknowledgedJudge);
  $("resumePlainJudge").hidden = !(canPrepareReviewTab === true && run?.status === "FAILED"
    && run.independentOnly === true && run.reviewerOrder === "CRITIC_INDEPENDENT_FIRST"
    && !run.taggedReview && replies.length === 1 && replies[0].role === "CRITIC"
    && acknowledged.has(replies[0].turnId) && judgeTurns.length === 1
    && judgeTurns[0].receipt === "TURN_FAILED" && judgeTurns[0].stage === "BINDING"
    && judgeTurns[0].code === "PLAIN_START_TAB_NOT_VERIFIED");
  const crossReviewCanStart = run?.status === "COMPLETED" && run.independentOnly === true
    || run?.status === "FAILED" && run.independentOnly === true
    || run?.status === "FAILED" && lastTurn?.role === "CRITIC"
      && lastTurn.receipt === "TURN_FAILED" && lastTurn.stage === "BINDING";
  plainCrossReviewSource = canPrepareReviewTab === true && crossReviewCanStart
    && run.reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && replies.length === 2
    && replies[0].role === "CRITIC" && replies[1].role === "JUDGE"
    && replies.every(turn => acknowledged.has(turn.turnId))
    && !run.taggedReview
    ? run.runId : null;
  $("resumePlainCrossReview").hidden = !plainCrossReviewSource;
  if ($("clearVerifiedUnsentDraft")) $("clearVerifiedUnsentDraft").hidden = canPrepareReviewTab !== true || !unsentDraftTurn;
  $("startPlainWorker").disabled = plainWorkerSubmitting || runs.some(item => item.status === "RUNNING");
  select.replaceChildren(new Option("Run 선택", ""), ...runs.map(item =>
    new Option(`${item.runId} · ${item.status}`, item.runId)));
  select.value = run?.runId ?? "";
  if (!run) {
    text("plainWorkerStatus", "저장된 Run이 없습니다.");
    text("plainWorkerTimeline", "");
    if ($("plainWorkerTaggedMessages")) text("plainWorkerTaggedMessages", "");
    text("plainWorkerTodoLedger", "");
    $("plainWorkerEvidence").hidden = true;
    return;
  }
  if (todoLedger?.mode === "LIVE") {
    const todoLines = [`LIVE_V1 · 라운드 ${todoLedger.round}/${todoLedger.maxRounds}`,
      ...todoLedger.todos.map(todo => `TODO ${todo.todoId} · ${todo.ownerRole} · ${todo.status}${todo.decision
        ? ` · ${todo.decision.reasonCode} · Diff ${todo.decision.candidateDiffSha256}` : ""}`),
      ...(todoLedger.terminal ? [`종료 · ${todoLedger.terminal.status} · ${todoLedger.terminal.reasonCode}`] : [])];
    text("plainWorkerTodoLedger", todoLines.join("\n"));
  } else text("plainWorkerTodoLedger", "");
  const responses = new Set(run.turns.filter(turn => turn.receipt === "RESPONSE_SAVED").map(turn => turn.turnId));
  showPlainWorkerTranscript({ run: { ...run, turns: run.turns.filter(turn => typeof turn.received === "string"
    || (turn.receipt === "DISPATCH_PENDING" && !responses.has(turn.turnId))) } });
  if (run.status === "INTERRUPTED") text("plainWorkerStatus", `중단됨 · ${run.runId} · 전송 결과를 확인해야 합니다. 자동 재전송하지 않습니다.`);
  const turns = run.turns;
  if ($("plainWorkerTaggedMessages")) text("plainWorkerTaggedMessages", turns
    .filter(turn => ["TAGGED_INDEPENDENT_VERDICT", "TAGGED_USER_MESSAGE"].includes(turn.receipt) && typeof turn.userText === "string")
    .map(turn => `${turn.role}\n${turn.userText}`).join("\n\n"));
  const lines = [workerSessionSummary(run)];
  for (const role of ["JUDGE", "CRITIC"]) {
    const received = turns.filter(turn => turn.role === role && typeof turn.received === "string");
    const acknowledged = new Set(turns.filter(turn => turn.role === role && turn.receipt === "ACK_CONFIRMED").map(turn => turn.turnId));
    const persisted = received.filter(turn => turn.browserReceipt?.status === "PERSISTED").length;
    lines.push(`${role} · 응답 기록 ${received.length}건 · 브라우저 저장 영수증 ${persisted}/${received.length}건 확인 · ACK ${received.length && received.every(turn => acknowledged.has(turn.turnId)) ? "확인" : "미확인"}`);
    lines.push(...received.map(turn => `  Diff · Worker ${turn.workerDiffSha256 ?? turn.diffSha256 ?? "미기록"} · 브라우저 수신 ${turn.browserReceivedDiffSha256 ?? "미기록"} · 비교 ${turn.diffMatch === true ? "일치" : turn.diffMatch === false ? "불일치" : "미검증"}`));
  }
  lines.push(...turns.map(turn => [turn.role, turn.turnId, turn.receipt ?? "TRANSCRIPT_RECORDED",
    turn.diagnostics?.stage ?? turn.stage, turn.diagnostics?.reason, turn.code, turn.workerDiffSha256 ?? turn.diffSha256,
    turn.browserReceipt?.status === "PERSISTED" ? `PERSISTED ${turn.browserReceipt.captureId}` : null]
    .filter(Boolean).join(" · ")));
  text("plainWorkerTimeline", lines.join("\n"));
}
async function refreshPlainWorker(runId = $("plainWorkerRunSelect").value) {
  const read = ++plainWorkerRead;
  let result;
  try {
    result = await request(`/api/plain-worker-loop${runId ? `?runId=${encodeURIComponent(runId)}` : ""}`);
  } catch (error) {
    // A superseded read must not replace the current Run's status with its error.
    if (read !== plainWorkerRead) return;
    throw error;
  }
  if (read === plainWorkerRead) showPlainWorker(result);
}
$("plainWorkerRunSelect").addEventListener("change", async event => {
  verifiedDraftCopy = null;
  acknowledgedDraftTurns = [];
  $("clearVerifiedReviewCopy").hidden = true;
  plainCrossReviewSource = null;
  $("resumePlainJudge").hidden = true;
  $("resumeInitialPlainJudge").hidden = true;
  $("resumePlainCrossReview").hidden = true;
  try { await refreshPlainWorker(event.target.value); }
  catch (error) { text("plainWorkerStatus", error.code ?? error.message); }
});
$("resumePlainJudge").addEventListener("click", async event => {
  const button = event.currentTarget;
  const runId = $("plainWorkerRunSelect").value, verified = plainReviewTabCheck;
  if (!runId || !verified) {
    text("plainWorkerStatus", "Judge에 사용할 빈 검토 탭을 먼저 확인하세요.");
    return;
  }
  button.disabled = true;
  try {
    await request(`/api/plain-worker-loop/${encodeURIComponent(runId)}/judge-continuation`, {
      method:"POST", body:JSON.stringify({ failedJudgeTurnId:null,
        startTab:{ tabId:verified.tabId, documentId:verified.documentId },
        coverageContract:$("plainWorkerCoverageContract").value.trim() }),
    });
    await refreshPlainWorker(runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
  } finally {
    button.disabled = false;
  }
});
$("resumeSeedOnlyTodoRun").addEventListener("click", async event => {
  const button = event.currentTarget;
  const runId = $("plainWorkerRunSelect").value, verified = plainReviewTabCheck;
  const objective = $("plainWorkerObjective").value.trim();
  if (!runId || !objective || verified?.role !== "JUDGE") {
    text("plainWorkerStatus", "같은 요청 내용과 검증된 빈 Judge 탭을 확인하세요.");
    return;
  }
  button.disabled = true;
  try {
    await request(`/api/plain-worker-loop/${encodeURIComponent(runId)}/retry-seed-only-todo`, {
      method:"POST", body:JSON.stringify({objective, startTab:{tabId:verified.tabId, documentId:verified.documentId}}),
    });
    await refreshPlainWorker(runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
  } finally {
    button.disabled = false;
  }
});
$("resumeInitialPlainJudge").addEventListener("click", async event => {
  const button = event.currentTarget;
  const runId = $("plainWorkerRunSelect").value;
  const verified = plainReviewTabCheck;
  if (!runId || !button.dataset.turnId || verified?.role !== "JUDGE") {
    text("plainWorkerStatus", "새 빈 Judge 검토 탭을 먼저 확인하세요.");
    return;
  }
  button.disabled = true;
  try {
    await request(`/api/plain-worker-loop/${encodeURIComponent(runId)}/initial-judge-recovery`, {
      method:"POST", body:JSON.stringify({turnId:button.dataset.turnId,
        startTab:{tabId:verified.tabId, documentId:verified.documentId}}),
    });
    await refreshPlainWorker(runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
  } finally {
    button.disabled = false;
  }
});
$("resumeAcknowledgedPlainJudge").addEventListener("click", async event => {
  const button = event.currentTarget;
  const runId = $("plainWorkerRunSelect").value, verified = plainReviewTabCheck;
  if (!runId || !button.dataset.turnId || verified?.role !== "CRITIC") {
    text("plainWorkerStatus", "새 빈 Critic 검토 탭을 먼저 확인하세요.");
    return;
  }
  button.disabled = true;
  try {
    await request(`/api/plain-worker-loop/${encodeURIComponent(runId)}/critic-continuation`, {
      method:"POST", body:JSON.stringify({ judgeTurnId:button.dataset.turnId, startTab:{ tabId:verified.tabId, documentId:verified.documentId } }),
    });
    await refreshPlainWorker(runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
  } finally {
    button.disabled = false;
  }
});
$("resumePlainCrossReview").addEventListener("click", async event => {
  const button = event.currentTarget;
  const sourceRunId = plainCrossReviewSource, verified = plainReviewTabCheck;
  if (!sourceRunId || !verified || verified.role !== "CRITIC") {
    text("plainWorkerStatus", "교차검토에 쓸 Critic 탭을 먼저 확인하세요.");
    return;
  }
  const evidence = $("plainWorkerCoverageContract").value.trim()
    || "저장된 두 독립 판정의 공통 범위에서 반례나 누락을 확인하세요.";
  button.disabled = true;
  try {
    const { runId } = await request(`/api/plain-worker-loop/${encodeURIComponent(sourceRunId)}/cross-review`, {
      method:"POST", body:JSON.stringify({ evidence, startTab:{ tabId:verified.tabId, documentId:verified.documentId } }),
    });
    await refreshPlainWorker(runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
  } finally {
    button.disabled = false;
  }
});
$("openPlainWorker").addEventListener("click", () => {
  const panel = $("plainWorkerPanel");
  panel.hidden = !panel.hidden;
  $("openPlainWorker").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) {
    $("plainWorkerRoot").value ||= $("startRoot").value;
    $("plainWorkerObjective").focus();
  }
});
  bindPlainStartForm({ $, text, request, firstPlainReviewerRole, refreshPlainWorker,
    checkedTab:() => plainReviewTabCheck, isSubmitting:() => plainWorkerSubmitting,
    setSubmitting(active) { plainWorkerSubmitting = active; if (active) plainWorkerRead++; } });
  return { refreshPlainWorker, submitting: () => plainWorkerSubmitting };
}

export function bindPlainStartForm({ $, text, request, firstPlainReviewerRole, refreshPlainWorker,
  checkedTab, isSubmitting, setSubmitting }) {
  let plainWorkerReviewSource;
$("plainWorkerInputFile")?.addEventListener("change", async event => {
  const picker = event.currentTarget;
  const file = picker.files[0];
  plainWorkerReviewSource = file ? null : undefined;
  if (!file) return;
  try {
    if (file.size > 120_000) throw new Error("Input is too large.");
    const input = JSON.parse(await file.text());
    if (picker.files[0] !== file) return;
    const { diffMode, sourceRunId, sourceFiles } = input ?? {};
    const reusesDiff = diffMode !== undefined || sourceRunId !== undefined || sourceFiles !== undefined;
    if (reusesDiff && ((diffMode !== undefined && diffMode !== "reuse")
      || !/^plain_[a-f0-9-]{36}$/u.test(sourceRunId ?? "")
      || !Array.isArray(sourceFiles) || !sourceFiles.length
      || sourceFiles.some(file => typeof file !== "string" || !file.trim())
      || new Set(sourceFiles).size !== sourceFiles.length)) {
      throw new Error("Invalid saved Diff source.");
    }
    const fields = {
      plainWorkerObjective:input?.objective, plainWorkerRoot:input?.targetRoot,
      plainWorkerCoverageContract:input?.coverageContract, plainWorkerExpectedDiffSha256:input?.expectedDiffSha256,
    };
    if (Object.values(fields).some(value => typeof value !== "string" || !value.trim())
      || fields.plainWorkerCoverageContract.length > 32_000
      || !/^[a-f0-9]{64}$/u.test(fields.plainWorkerExpectedDiffSha256)
      || !Number.isSafeInteger(input.expectedDiffBytes) || input.expectedDiffBytes < 1 || input.expectedDiffBytes > 1_048_576) {
      throw new Error("Invalid review input.");
    }
    for (const [id, value] of Object.entries(fields)) $(id).value = value;
    $("plainWorkerExpectedDiffBytes").value = String(input.expectedDiffBytes);
    plainWorkerReviewSource = reusesDiff ? { diffMode:"reuse", sourceRunId, sourceFiles } : undefined;
    text("plainWorkerStatus", reusesDiff
      ? `저장된 Diff 재사용 · ${sourceRunId} · 파일 ${sourceFiles.length}개` : "검토 입력을 불러왔습니다.");
  } catch {
    if (picker.files[0] === file) text("plainWorkerStatus", "검토 입력 JSON을 읽지 못했습니다.");
  }
});
$("startPlainWorker").addEventListener("click", async () => {
  if (isSubmitting()) return;
  if (plainWorkerReviewSource === null) {
    text("plainWorkerStatus", "유효한 검토 입력 JSON을 불러온 뒤 시작하세요.");
    return;
  }
  const objective = $("plainWorkerObjective").value.trim(), targetRoot = $("plainWorkerRoot").value.trim();
  if (!objective || !targetRoot) {
    text("plainWorkerStatus", "작업 요청과 격리 프로젝트 폴더를 입력하세요.");
    return;
  }
  const expectedDiffBytes = $("plainWorkerExpectedDiffBytes").value.trim();
  const expectedDiffSha256 = $("plainWorkerExpectedDiffSha256").value.trim();
  if (Boolean(expectedDiffBytes) !== Boolean(expectedDiffSha256)) {
    text("plainWorkerStatus", "기대 Diff 바이트 수와 SHA-256을 함께 입력하세요.");
    return;
  }
  setSubmitting(true);
  $("startPlainWorker").disabled = true;
  try {
    const reviewerOrder = $("plainWorkerReviewerOrder").value;
    const independentOnly = reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && $("plainWorkerIndependentOnly").checked;
    if (plainWorkerReviewSource && (!independentOnly || !expectedDiffBytes || !expectedDiffSha256)) {
      throw Object.assign(new Error("Diff 재사용에는 독립 판정 모드와 기대 바이트 수·해시가 필요합니다."),
        {code:"INVALID_PLAIN_DIFF_SOURCE"});
    }
    let startTabs;
    const firstRole = firstPlainReviewerRole();
    const plainReviewTabCheck = checkedTab();
    if (reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && (!plainReviewTabCheck || plainReviewTabCheck.role !== firstRole)) {
      throw Object.assign(new Error(`${firstRole}의 첫 검토 탭을 먼저 확인하세요.`), {code:"PLAIN_START_TAB_REQUIRED"});
    }
    if (plainReviewTabCheck?.role === firstRole) {
      startTabs = { [firstRole]:{tabId:plainReviewTabCheck.tabId,documentId:plainReviewTabCheck.documentId} };
    }
    const coverageContract = $("plainWorkerCoverageContract").value.trim();
    if (reviewerOrder === "CRITIC_INDEPENDENT_FIRST" && expectedDiffBytes && coverageContract.length < 100) {
      throw Object.assign(new Error("중립 파일별 범위표와 호출부·테스트 기준을 공통 검토 자료에 넣으세요."), {code:"PLAIN_COVERAGE_CONTRACT_REQUIRED"});
    }
    const expectedDiff = expectedDiffBytes && expectedDiffSha256
      ? { expectedDiffBytes:Number(expectedDiffBytes), expectedDiffSha256 } : {};
    let todoTasks;
    if ($("plainWorkerTodoEnabled").checked) {
      todoTasks = ["WORKER", "JUDGE", "CRITIC"].map(role => {
        const prefix = `plainWorkerTodo${role[0]}${role.slice(1).toLowerCase()}`;
        const title = $(`${prefix}Title`).value.trim();
        const acceptanceCriteria = $(`${prefix}Criteria`).value.trim();
        if (!title || !acceptanceCriteria) throw Object.assign(new Error(`${role} TODO와 완료 기준을 모두 입력하세요.`), {code:"TODO_INPUT_INVALID"});
        return {ownerRole:role, title, acceptanceCriteria};
      });
    }
    const requestBody = { objective, targetRoot, reviewerOrder,
      startTabs,
      ...(independentOnly ? {independentOnly:true} : {}), ...plainWorkerReviewSource,
      ...(coverageContract ? {coverageContract} : {}), ...(todoTasks ? {todoTasks} : {}), ...expectedDiff };
    if (todoTasks) {
      const signature = JSON.stringify({objective, targetRoot, reviewerOrder, todoTasks});
      let priorRequest;
      try { priorRequest = JSON.parse(sessionStorage.getItem("bridge.todo.start") ?? "null"); } catch { priorRequest = null; }
      const requestId = priorRequest?.signature === signature && /^[a-f0-9-]{36}$/iu.test(priorRequest.id ?? "")
        ? priorRequest.id : crypto.randomUUID();
      requestBody.requestId = requestId;
      sessionStorage.setItem("bridge.todo.start", JSON.stringify({id:requestId, signature}));
    }
    const result = await request("/api/plain-worker-loop", { method: "POST", body: JSON.stringify(requestBody) });
    if (todoTasks) sessionStorage.removeItem("bridge.todo.start");
    await refreshPlainWorker(result.run.runId);
  } catch (error) {
    text("plainWorkerStatus", error.code ?? error.message);
    $("startPlainWorker").disabled = false;
  } finally {
    setSubmitting(false);
  }
});
}
