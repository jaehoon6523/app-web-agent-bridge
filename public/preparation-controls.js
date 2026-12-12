import { renderInvalidAbandonment } from "./invalid-preparation-abandonment.js";
import { renderPreparationTransmission } from "./preparation-tab-choice.js";
import { renderPreparationResponse, renderPreparationConversation } from "./preparation-view.js";

export function createPreparationControls({
  $, tabChoice, tabChoiceFailures, operations, health, text, node, refresh, actionState,
  buttonReason, request, capabilities, webConnected, currentPreparationActions, disabledWebReason,
  webSessionCommand, command, webActions, view,
}) {
  function proposalControls() {
    const caps = capabilities();
    const actions = currentPreparationActions();
    $("proposeRequirements").hidden = true;
    actionState("reviseRequirements", !actions.reply || operations.webTurn !== "IDLE",
      !webConnected() ? "브릿지 확장 연결이 확인돼야 답변을 전송할 수 있습니다." : "현재 전송이나 복구 확인이 끝나야 답변을 보낼 수 있습니다.",
      "같은 ChatGPT 대화에 답변을 전송합니다.");
    const approvalDisabled = !actions.approve || operations.approval !== "IDLE";
    actionState("saveProject", approvalDisabled,
      !caps.has("preparation.approve")
        ? view.agreement?.status === "READY"
          ? view.snapshot?.preparationApprovalBlocked
            ? "기존 작업의 복구 또는 종료를 확인한 뒤 구현을 시작할 수 있습니다."
            : "응답 정리 또는 연결 확인이 끝나야 작업을 시작할 수 있습니다."
          : "확인 질문을 모두 정리해 요구사항 검토 단계가 되어야 작업을 시작할 수 있습니다."
        : "작업 시작 요청을 처리 중입니다.",
      "현재 요구사항을 승인하고 작업을 시작합니다.");
    const cancelDisabled = !actions.cancel || operations.preparationStart !== "IDLE";
    $("closeProject").textContent = view.preparation?.state === "FAILED" && view.agreement?.status === "APPROVED"
      ? "합의 보존하고 준비 닫기" : "요구사항 정리 취소";
    actionState("closeProject", cancelDisabled,
      !view.connected ? "최신 상태 확인 후 준비를 종료할 수 있습니다."
        : !caps.has("preparation.cancel") ? "현재 응답 또는 전송 처리가 끝난 뒤 준비를 취소할 수 있습니다."
          : "이전 준비 작업을 처리 중입니다.",
      "현재 준비를 종료하고 기록은 보존합니다.");
    const activeDelivery = view.preparation?.deliveries?.find((item) => item.deliveryId === view.preparation?.webSession?.activeDeliveryId);
    const unsentFailure = activeDelivery?.state === "FAILED"
      && (activeDelivery.unsent === true || view.preparation.error?.details?.browserDispatchStarted === false);
    const discardVisible = Boolean(activeDelivery && !unsentFailure && (
      ["RECOVERY_REQUIRED", "AMBIGUOUS", "WEB_BLOCKED"].includes(view.preparation.state)
      || ["DELIVERY_RECOVERY_UNCONFIRMED", "REBIND_DURING_ACTIVE_DELIVERY"].includes(view.preparation.error?.code)
    ));
    const invalidAbandonment = caps.has("preparation.abandonInvalid"), pendingAbandonment = activeDelivery?.invalidAbandonmentIntent;
    const nextDiscardTarget = discardVisible ? JSON.stringify([view.preparation.preparationId, activeDelivery.deliveryId, invalidAbandonment, pendingAbandonment?.requestId]) : null;
    if (nextDiscardTarget !== view.discardTarget) {
      view.discardTarget = nextDiscardTarget;
      $("discardUnresolved").checked = false;
      $("discardNoResend").checked = false;
      $("discardReason").value = "";
      $("discardPageUnconfirmed").checked = false;
    }
    $("discardPanel").hidden = !discardVisible;
    renderInvalidAbandonment($, invalidAbandonment, pendingAbandonment);
    text("discardDelivery", discardVisible ? `준비 ID: ${view.preparation.preparationId} · 전송 ID: ${activeDelivery.deliveryId} · 세션: ${activeDelivery.sessionId} · 대화: ${activeDelivery.conversationId ?? view.preparation.webSession?.conversationUrl ?? "확인되지 않음"}` : "");
    $("discardDeliveryButton").disabled = !discardVisible || !actions.discard || (operations.preparationStart !== "IDLE"
      && !(pendingAbandonment && operations.preparationStart === "UNKNOWN_RESULT"))
      || (!pendingAbandonment && (!$("discardUnresolved").checked || !$("discardNoResend").checked || (invalidAbandonment && !$("discardPageUnconfirmed").checked) || $("discardReason").value.trim().length < 3));
    for (const button of document.querySelectorAll("[data-web-command]")) button.disabled = !caps.has(button.dataset.webCommand) || operations.webTurn !== "IDLE";
  }
  function renderPreparation() {
    if (!view.preparation) {
      $("preparationStoredResponse").hidden = true;
      text("preparationStoredResponseBody", "");
      $("preparationRequirementInspector").hidden = true;
      view.preparationSignature = "";
      view.preparationRecovery?.root.remove();
      view.preparationRecovery = null;
      document.querySelector(".preparation-tab-choice")?.remove();
      tabChoice.reset();
      return;
    }
    const signature = JSON.stringify([view.preparation, operations.webTurn, [...capabilities()], [...tabChoiceFailures]]);
    if (signature === view.preparationSignature) return;
    view.preparationSignature = signature;
    const requirementInspector = $("preparationRequirementInspector");
    if (requirementInspector.dataset.version !== JSON.stringify([view.preparation.preparationId, view.preparation.version])) requirementInspector.hidden = true;
    renderPreparationConversation($, text, view.preparation);
    $("planningFollowUp").hidden = !view.preparation.followUp;
    text("planningFollowUp", view.preparation.followUp ? `이전 적용 작업: ${view.preparation.followUp.objective} · 요구사항은 이번에 다시 승인합니다.` : "");
    document.querySelector(".preparation-tab-choice")?.remove();
    const summary = $("proposalSummary");
    const contentSignature = JSON.stringify([view.preparation.preparationId, view.agreement, view.preparation.discussion]);
    if (contentSignature !== view.preparationContentSignature) {
      view.preparationContentSignature = contentSignature;
      const content = $("proposalSummaryContent");
      const heading = view.agreement?.status === "READY" ? "합의된 작업 범위" : "현재 정리된 범위";
      content.replaceChildren(node("h2", heading), node("p", view.agreement?.summary ?? "요구사항을 정리하고 있습니다."));
      if ((view.agreement?.unresolvedQuestions ?? []).length) {
        content.append(node("p", "추가 확인 필요", "eyebrow"));
        for (const question of view.agreement.unresolvedQuestions) content.append(node("p", question));
      }
      const discussion = $("preparationDiscussion");
      if (discussion.dataset.preparationId !== view.preparation.preparationId) {
        discussion.dataset.preparationId = view.preparation.preparationId;
        discussion.open = false;
      }
      const discussionBody = $("preparationDiscussionBody");
      discussionBody.replaceChildren();
      for (const turn of view.preparation.discussion ?? []) {
        const row = node("article", "", "record");
        row.append(node("strong", turn.actor === "USER" ? "사용자" : "웹 설계자"), node("pre", turn.content));
        discussionBody.append(row);
      }
      $("projectRequirements").replaceChildren();
      for (const item of view.agreement?.requirements ?? []) {
        const row = node("article", "", "record");
        row.append(node("strong", item.statement), node("p", item.acceptanceCriteria, "muted"));
        const preparationId = view.preparation.preparationId;
        const inspect = node("button", `${item.requirementId ?? "요구사항"} · 명세 상세`);
        inspect.type = "button";
        inspect.addEventListener("click", () => {
          if (view.preparation?.preparationId !== preparationId || !view.agreement?.requirements?.some(req =>
            req.statement === item.statement && req.acceptanceCriteria === item.acceptanceCriteria)) return;
          requirementInspector.dataset.version = JSON.stringify([preparationId, view.preparation.version]);
          text("preparationRequirementTitle", item.statement);
          text("preparationRequirementAcceptance", item.acceptanceCriteria);
          text("preparationRequirementState", view.agreement.status === "APPROVED" ? "확정된 명세"
            : view.agreement.status === "READY" ? "검토할 명세 · 사용자 승인 대기" : "협의 중인 명세");
          requirementInspector.hidden = false;
        });
        row.append(inspect);
        $("projectRequirements").append(row);
      }
    }
    text("reviewerProviderSummary", `감사 provider · Judge ${view.preparation.reviewers?.JUDGE?.provider ?? "CHATGPT_WEB"} · Critic ${view.preparation.reviewers?.CRITIC?.provider ?? "CHATGPT_WEB"} · 준비 대화는 ChatGPT`);
    const session = view.preparation.webSession;
    const diagnostic = view.preparation.diagnostics ?? session?.diagnostics ?? {};
    if (view.preparationRecovery?.root.dataset.preparationId !== view.preparation.preparationId) {
      view.preparationRecovery?.root.remove();
      const root = node("details", "", "session-recovery");
      root.dataset.preparationId = view.preparation.preparationId;
      const content = node("div", ""), buttons = new Map();
      root.append(node("summary", "응답·전송 상태"), content);
      for (const [label, action] of webActions) {
        const button = node("button", label);
        button.type = "button";
        button.dataset.webCommand = action;
        button.addEventListener("click", () => webSessionCommand(action));
        buttons.set(action, { button, label });
        root.append(button);
      }
      view.preparationRecovery = { root, content, buttons };
      $("preparationDiagnosticsBody").append(root);
    }
    const { content: recovery, buttons } = view.preparationRecovery;
    recovery.replaceChildren();
    const rootReady = session?.bindingState === "ROOT_READY" && Number.isSafeInteger(session?.tabId)
      && typeof session?.documentId === "string" && session.documentId && session?.frameId === 0;
    const exactBound = session?.bindingState === "BOUND" && diagnostic.exactConversation === true;
    const bindingConfirmed = exactBound || rootReady;
    recovery.append(node("p", bindingConfirmed ? "사용할 대화 탭이 확인됐습니다."
      : "대화 탭 연결을 확인해야 합니다. 아래 상태 확인 또는 탭 선택을 이용하세요.",
      bindingConfirmed ? "recovery-guidance ok" : "recovery-guidance error"));
    const tabCandidates = tabChoice.candidates(view.preparation);
    if (!tabCandidates.length) tabChoice.reset();
    if (tabCandidates.length) summary.prepend(tabChoice.render({
      candidates: tabCandidates, operation: operations.webTurn, allowed: capabilities().has("web.rebind"),
      preparation: view.preparation,
      hint: new URLSearchParams(location.search).get("prepareTab"),
      rejection: tabChoiceFailures.get(session.activeDeliveryId) ?? "",
      onSubmit: selectedTabId => webSessionCommand("web.rebind", { selectedTabId }),
      onRefresh: async () => { tabChoiceFailures.delete(session.activeDeliveryId); view.preparationSignature = ""; await refresh(); },
      onView: tabId => request("/api/preparations/tab-focus", { method:"POST", body:JSON.stringify({
        preparationId:view.preparation.preparationId, deliveryId:session.activeDeliveryId, tabId }) }),
    }));
    const deliveries = view.preparation.deliveries ?? [];
    const displayedDelivery = deliveries.find(item => item.deliveryId === session?.activeDeliveryId) ?? deliveries.at(-1);
    const storedResponse = $("preparationStoredResponse");
    const rawText = displayedDelivery?.response?.rawText;
    const identifiedResponse = displayedDelivery?.validation?.status === "CONFIRMED"
      && ["ACK_PENDING", "COMPLETE"].includes(displayedDelivery.processingState) && Boolean(rawText?.trim());
    const responseKey = identifiedResponse ? JSON.stringify([view.preparation.preparationId, displayedDelivery.deliveryId]) : "";
    if (storedResponse.dataset.delivery !== responseKey) {
      storedResponse.dataset.delivery = responseKey;
      storedResponse.open = false;
    }
    storedResponse.hidden = !identifiedResponse;
    const shownResponse = identifiedResponse ? rawText : "";
    if ($("preparationStoredResponseBody").textContent !== shownResponse) text("preparationStoredResponseBody", shownResponse);
    text("preparationStoredResponseState", !identifiedResponse ? ""
      : displayedDelivery.processingState === "ACK_PENDING" ? "응답 저장됨 · 수신 확인 대기" : "응답 저장과 수신 확인 완료");
    if (displayedDelivery && !tabCandidates.length && !displayedDelivery.response?.rawText?.trim()
      && !["ACK_PENDING", "COMPLETE"].includes(displayedDelivery.processingState)) {
      summary.prepend(renderPreparationTransmission(displayedDelivery));
    }
    if (displayedDelivery) {
      const states = { RESERVED: "연결 확인 중 · 미전송", DISPATCHING: "전송 확인 중", SUBMITTED: "응답 대기",
        RESPONSE_STARTED: "응답 생성 중", RESPONSE_COMPLETED: "응답 수신 · 검증 또는 수신 확인 필요",
        ACKNOWLEDGED: "응답 처리 완료", RECOVERY_REQUIRED: "전송 상태 확인 필요", FAILED: "요청 실패" };
      const failures = displayedDelivery.validation?.checks?.filter(item => !item.passed) ?? [];
      const confidenceFailure = failures.find(item => item.name === "응답 신뢰도");
      const displayedFailures = failures.filter(item => item !== confidenceFailure);
      const responseSettled = displayedDelivery.processingState === "COMPLETE";
      const status = responseSettled ? "응답 처리 완료 · 성공 trace 보존됨"
        : displayedDelivery.processingState === "ACK_PENDING" ? "응답 검증·저장 완료 · 전송 정리 확인 필요"
          : states[displayedDelivery.state] ?? "처리 상태 미확인";
      recovery.append(node("p", status, responseSettled ? "recovery-guidance ok" : "recovery-guidance warn"));
      const cleanup = view.preparation.tabCleanup?.deliveryId === displayedDelivery.deliveryId ? view.preparation.tabCleanup : null;
      if (displayedDelivery.deliveryId) recovery.append(node("p", `전송 · ${displayedDelivery.deliveryId}`, "muted"));
      if (displayedDelivery.bridgeOwnedPreparationTab === true) recovery.append(node("p", "탭 소유권 · Bridge", "muted"));
      if (cleanup?.status === "CLOSED") recovery.append(node("p", `탭 닫힘 영수증 · 탭 ${cleanup.tabId ?? "확인 전"}`, "muted"));
      if (displayedDelivery.cancelRequestedAt && !responseSettled) {
        recovery.append(node("p", "종료 요청을 저장했습니다. 이 전송의 수신 확인이 끝나면 협의가 자동으로 종료됩니다."));
      }
      const confidenceReason = displayedDelivery.response?.confidenceReason
        ?? displayedDelivery.response?.evidence?.confidenceReason
        ?? null;
      renderPreparationResponse(recovery, displayedDelivery, node);
      if (displayedDelivery.response?.confidence === "HEURISTIC") {
        recovery.append(node("p", "응답 전달 검증: 확인 불가 · 이번 요청에 대한 응답인지 DOM 순서로 확정하지 못함", "recovery-guidance error"));
        recovery.append(node("p", confidenceReason === "VIRTUALIZED_USER_DOM_UNCERTAIN"
          ? "DOM 상태: 가상화 또는 DOM 변경 의심 · 사용자 메시지가 현재 DOM에서 사라졌을 가능성"
          : "DOM 상태: 원인 특정 불가 · DOM 변경 또는 확장 상태 확인 필요", "diagnostic-row health error"));
      }
      if (["RECOVERY_REQUIRED", "AMBIGUOUS"].includes(displayedDelivery.state) && !displayedDelivery.response) {
        recovery.append(node("p", "전송 결과가 불명확합니다. 브릿지 연결이 끊겼거나 서버가 재시작되어 확장에 재확인 명령이 전달되지 않았을 수 있습니다. 서버와 확장 연결을 확인한 뒤 상태를 다시 확인하세요.", "recovery-guidance error"));
      }
      if (displayedFailures.length) {
        const otherFailures = failures.filter(item => item !== confidenceFailure);
        if (otherFailures.length) recovery.append(node("p", "확인하지 못한 항목: " + otherFailures.map(item => item.name).join(", "), "recovery-guidance error"));
      }
    }
    recovery.append(node("p", "선택자·문서 토큰·전송 상세·원시 응답은 진단 로그 내보내기에 포함됩니다."));
    for (const [action, { button, label }] of buttons) {
      const recheck = action === "web.reconcile" && displayedDelivery?.state === "FAILED"
        && displayedDelivery.unsent === true && displayedDelivery.tabRecheck
        && capabilities().has(action);
      const nextLabel = recheck ? "탭 다시 확인하고 전송 계속"
        : action === "web.reconcile" && displayedDelivery?.processingState === "ACK_PENDING" ? "수신 확인 다시 처리" : label;
      if (button.textContent !== nextLabel) button.textContent = nextLabel;
      const disabled = !capabilities().has(action) || operations.webTurn !== "IDLE";
      button.disabled = disabled;
      buttonReason(button, disabled ? disabledWebReason(action) : "");
    }
    const error = view.preparation.error;
    const progress = { INITIALIZING: "ChatGPT 대화에 연결 중입니다.",
      WAITING_WEB_RESPONSE: "응답을 기다리고 있습니다.",
      DISCUSSING: "질문에 답해 작업 범위를 정하세요.",
      AGREEMENT_READY: "완료 기준을 확인하고 승인하세요.",
      APPROVING: "작업을 생성하고 있습니다.",
      RECOVERY_REQUIRED: "전송 결과 확인이 필요합니다." };
    text("projectHeading", view.workflow.state === "AGREEMENT_READY" ? "요구사항 준비 완료"
      : view.workflow.state === "APPROVING" ? "작업을 시작하고 있습니다"
      : view.preparation.state === "FAILED" ? "작업을 시작하지 못했습니다"
      : "요구사항 정리 중");
    text("projectLead", (view.workflow.state === "AGREEMENT_READY"
      ? "작업 범위, 완료 기준, 검증 방식을 확인한 뒤 승인하세요."
      : view.workflow.state === "APPROVING" ? "요구사항은 확정됐고 작업 생성 상태를 확인하고 있습니다."
      : view.preparation.state === "FAILED" ? "합의 내용은 보존됩니다. 원인을 확인한 뒤 다음 행동을 선택하세요."
      : "질문에 답하면서 작업 범위와 완료 기준을 확정합니다.")
      + (view.preparation.projectConversationSource ? " 이전 프로젝트 대화를 이어가지만 이번 요구사항은 별도로 승인해야 합니다." : ""));
    const exception = $("preparationException");
    exception.hidden = !error;
    exception.className = "flow-band" + (error ? " error" : "");
    exception.replaceChildren();
    if (error) {
      exception.append(
        node("h2", view.preparation.state === "FAILED" ? "작업 시작에 실패했습니다." : "현재 상태를 확인해야 합니다."),
        node("p", error.message)
      );
    }
    text("proposalStatus", error ? "" : progress[view.workflow.state] ?? "최신 준비 상태를 확인하세요.");
  }
  return { proposalControls, renderPreparation };
}
