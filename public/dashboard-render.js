import { updateDashboardDiagnostics, showDashboardPageError, bindingPresentation, runCommandSuccessMessage, phaseReasons, userFacingError, userFacingStoredError } from "./dashboard-status-view.js";
import { renderInitialRequest, renderPreparationOutcome, renderPreparationResponse, readPreparationOptions, renderPreparationConversation, bindPreparationConversation, renderWorkspaceHeading } from "./preparation-view.js";
import { renderConversation } from "./conversation-view.js";
import { renderProjectOverview } from "./project-overview-view.js";
import { filterRunsForHistory, groupRunsByProject, normalizeDashboardState, runCommandRecoveryScope, recoverRunCommandLinks } from "./dashboard-model.js";
import { projectRunListKnowledge } from "./dashboard-run-list-knowledge.js";
import { projectDashboardStartActions } from "./dashboard-start-actions.js";
import { projectPreparationActions, projectReviewerActions, projectRunCommandActions, reviewerProviderMatches } from "./dashboard-action-capabilities.js";
import { createRunContextView, reviewerRuntimeTechnicalSummary } from "./run-context-view.js";
import {
  classifyDashboardFailure, connectionNoticeFor, dashboardStateReady,
  initialDashboardConnectionState, markDashboardSessionAuthenticated,
  markDashboardSessionPending, markStateReadReady, markStateReadStarted,
  projectDashboardKnowledge, requestFailureCode,
} from "./dashboard-connection-state.js";
export function renderDashboard({ $, render, inspectorScrollPositions, operations, runCommandBlocked, health, signal, runAppearance, workerRuntimeStatus, renderApplyInspector, renderAudit, renderLog, terminal, labels, reasons, text, folderName, syncReviewerProviderControls, time, node, syncRunInformationArchitecture, selectProject, openRun, actionState, renderRunContextView, capabilities, webConnected, currentPreparationActions, renderPreparationPersistence, command, closeInspectorEvidence, proposalControls, renderPreparation, roleReviewTarget, view }) {
  if (!$("dashboardPageError").hidden) return;
  renderPreparation();
  const run = view.selected && view.snapshot?.run?.runId !== view.selected ? null : view.snapshot?.run;
  const roleTarget = roleReviewTarget(run);
  $("roleReviewPanel").hidden = !roleTarget;
  if (view.roleReviewRead?.targetKey !== roleTarget?.key) {
    view.roleReviewRead = null;
    $("roleReviewResults").replaceChildren();
    text("roleReviewStatus", "");
  }
  $("loadRoleReviews").disabled = !roleTarget || !view.connected || view.roleReviewRead?.pending === true;
  if (view.applyDecision && (view.applyDecision.runId !== run?.runId || view.applyDecision.version !== view.workflow.runVersion
    || view.applyDecision.candidateId !== run?.candidate?.candidateId || !capabilities().has("code.apply"))) {
    view.applyDecision = null;
    $("applyDecisionDialog").close();
  }
  if (view.deleteDecision && (view.deleteDecision.runId !== run?.runId || view.deleteDecision.version !== view.workflow.runVersion
    || !capabilities().has("run.delete"))) {
    view.deleteDecision = null;
    $("deleteRunDialog").close();
  }
  if (view.evidencePage?.candidateId && (view.evidencePage.target !== run?.runId
    || view.evidencePage.candidateId !== run?.candidate?.candidateId)) {
    closeInspectorEvidence(false);
  }
  const preflight = view.snapshot?.preflight, caps = capabilities();
  $("runPanel").dataset.runId = run?.runId ?? "";
  text("commandResult", run && view.lastCommandResult?.runId === run.runId ? view.lastCommandResult.message : "");
  if (!run) { text("runObjective", ""); text("runStatus", ""); }
  if (!$("proposalWaiting")) {
    const waiting = node("p", "ChatGPT 응답을 기다리고 있습니다", "proposal-waiting");
    const spinner = node("span", "", "spinner"), dots = node("span", "...", "waiting-dots");
    waiting.append(spinner, dots);
    waiting.id = "proposalWaiting"; waiting.setAttribute("role", "status"); waiting.setAttribute("aria-live", "polite");
    $("startForm").append(waiting);
  }
  if ($("proposalWaiting").parentElement !== $("projectForm")) $("projectForm").prepend($("proposalWaiting"));
  $("proposalWaiting").hidden = view.workflow.stage !== "PREPARE" || !["INITIALIZING", "WAITING_WEB_RESPONSE"].includes(view.workflow.state);
  proposalControls();
  renderPreparationPersistence();
  const checks = preflight?.checks;
  const knowledge = projectDashboardKnowledge(view.connectionState);
  health("apiHealth", "서버", knowledge.transport.currentlyReachable ? "ok" : "unknown",
    knowledge.transport.currentlyReachable ? "정상" : "확인 필요");
  health("sessionHealth", "대시보드", knowledge.session.currentlyVerified ? "ok" : "unknown",
    knowledge.session.currentlyVerified ? "인증됨" : "확인 필요");
  const runtimeUnavailable = view.snapshot?.runtimeAvailability?.ready === false;
  const workerStatus = runtimeUnavailable
    ? { state:"warn", detail:"런타임 준비 필요" }
    : workerRuntimeStatus(view.snapshot?.workerRuntime);
  health("engineHealth", "Worker", workerStatus.state, workerStatus.detail);
  health("channelHealth", "확장", !view.connected || typeof checks?.extensionAuthenticated !== "boolean" ? "unknown" : checks.extensionAuthenticated ? "ok" : "warn",
    !view.connected || typeof checks?.extensionAuthenticated !== "boolean" ? "확인 전" : checks.extensionAuthenticated ? "연결됨" : "연결 대기");
  signal("serverSignal", "서버", knowledge.transport.currentlyReachable ? "ok" : "error",
    knowledge.transport.currentlyReachable ? "연결됨" : "상태 확인 필요");
  signal("cliSignal", "CLI", view.connected ? workerStatus.state : "warn",
    !view.connected ? "상태 확인 필요" : workerStatus.detail);
  const webAuthenticated = checks?.extensionAuthenticated === true;
  const runActions = projectRunCommandActions({
    stateAvailable:knowledge.stateRead.currentlyAvailable,
    runPresent:Boolean(run),
    commandCapabilities:[...caps],
    workerTurnAvailable:Boolean(run?.workerTurnId),
    archived:Boolean(run?.archivedAt),
  });
  const reviewerActionsFor = (role, exactBindingAvailable = false, exactDiscardDeliveryAvailable = false) => projectReviewerActions({
    stateAvailable:knowledge.stateRead.currentlyAvailable,
    runPresent:Boolean(run),
    extensionAuthenticated:webAuthenticated,
    commandCapabilities:[...caps],
    reviewerRuntimes:view.snapshot?.reviewerRuntimes,
    role,
    exactBindingAvailable,
    exactDiscardDeliveryAvailable,
  });
  signal("webSignal", "웹", view.connected ? (webAuthenticated ? "ok" : "warn") : "warn",
    !view.connected ? "상태 확인 필요" : webAuthenticated ? "연결됨" : "연결 대기");
  const lastBinding = preflight?.lastWebBinding;
  const bindingStatus = bindingPresentation({ connected:view.connected, webAuthenticated, binding:lastBinding, workflowStage:view.workflow.stage });
  signal("webBindingSignal", "대화 탭", bindingStatus.state, bindingStatus.detail);
  signal("refreshSignal", "런", view.connected && view.lastConfirmed ? "ok" : "error",
    view.connected ? `갱신됨 ${time(view.lastConfirmed)}` : `마지막 확인 · ${view.lastConfirmed ? time(view.lastConfirmed) : "없음"}`);
  const runListKnowledge = view.snapshot
    ? projectRunListKnowledge(view.snapshot)
    : Object.freeze({ status:"NOT_OBSERVED", count:null, runs:null });
  const runsKnown = ["AVAILABLE_EMPTY", "AVAILABLE_NONEMPTY"].includes(runListKnowledge.status);
  const allRuns = runListKnowledge.runs ?? [], unfinished = runsKnown
    ? allRuns.find((r) => r.blocksNewRun ?? !terminal.has(r.phase)) : null;
  const busy = Boolean(unfinished);
  const preparationStartBlocked = view.snapshot?.preparationStartBlocked ?? busy;
  const activePreparation = view.snapshot?.activePreparation;
  const startActions = projectDashboardStartActions({ stateAvailable:knowledge.stateRead.currentlyAvailable, runListKnowledge,
    runtimeAvailable:view.snapshot?.runtimeAvailability?.ready === true, extensionAuthenticated:checks?.extensionAuthenticated === true,
    preparationStartCapability:caps.has("preparation.start"), hasUnfinishedRun:preparationStartBlocked, workflowStage:view.workflow.stage,
    preparationActive:activePreparation === undefined ? undefined : activePreparation !== null });
  syncReviewerProviderControls();
  const reviewerProvidersLocked = view.workflow.stage !== "START" || operations.preparationStart !== "IDLE" || !view.connected || preparationStartBlocked;
  $("judgeReviewerProvider").disabled = reviewerProvidersLocked;
  $("criticReviewerProvider").disabled = reviewerProvidersLocked;
  $("showUnfinishedRun").hidden = !busy;
  $("showUnfinishedRun").disabled = (operations.runCommand !== "IDLE") || !view.connected;
  $("historySearch").value = view.historyQuery;
  $("historyStatusFilter").value = ["ALL", "ACTIVE", "ATTENTION", "CLOSED", "ARCHIVED"].includes(view.historyScope) ? view.historyScope : "ALL";
  view.historyScope = $("historyStatusFilter").value;
  const activeHistoryRuns = allRuns.filter((item) => !item.archivedAt);
  const archivedHistoryRuns = allRuns.filter((item) => item.archivedAt);
  const filteredRuns = filterRunsForHistory(allRuns, { query:view.historyQuery, scope:view.historyScope });
  const filtersActive = Boolean(view.historyQuery.trim()) || view.historyScope !== "ALL";
  $("historyClearFilters").hidden = !filtersActive;
  const historyBaseCount = view.historyScope === "ARCHIVED" ? archivedHistoryRuns.length : activeHistoryRuns.length;
  text("historyFilterSummary", !runsKnown ? "작업 기록 조회 불가 · 현재 실행 목록을 확인할 수 없습니다."
    : filtersActive ? `${historyBaseCount}건 중 ${filteredRuns.length}건 표시` : `전체 ${activeHistoryRuns.length}건 · 보관 ${archivedHistoryRuns.length}건`);
  const list = $("runList");
  const groups = runsKnown ? groupRunsByProject(activeHistoryRuns) : [];
  if (runsKnown) for (const record of view.snapshot?.projectConversations ?? []) {
    if (record.targetRoot && !groups.some((item) => item.targetRoot === record.targetRoot)) groups.push({ targetRoot:record.targetRoot, runs:[] });
  }
  if (runsKnown && view.projectViewRoot && !groups.some((item) => item.targetRoot === view.projectViewRoot)) {
    view.projectViewRoot = null; sessionStorage.setItem("bridge.project.view", "");
  }
  const historyGroups = runsKnown ? groupRunsByProject(filteredRuns) : [];
  if (runsKnown && view.historyScope === "ALL") {
    const needle = view.historyQuery.trim().toLowerCase();
    for (const record of view.snapshot?.projectConversations ?? []) {
      if (!record.targetRoot || historyGroups.some((item) => item.targetRoot === record.targetRoot)) continue;
      const target = record.targetRoot.toLowerCase();
      const name = folderName(record.targetRoot).toLowerCase();
      if (!needle || target.includes(needle) || name.includes(needle)) historyGroups.push({ targetRoot:record.targetRoot, runs:[] });
    }
  }
  $("historyEmpty").hidden = runsKnown && historyGroups.length > 0;
  text("historyEmpty", runsKnown ? "조건에 맞는 실행 기록이 없습니다." : "작업 기록 조회 불가 · 현재 실행 목록을 확인할 수 없습니다.");
  const selectedHistoryRun = view.workflow.stage !== "START" ? run?.runId : null;
  const historyKey = JSON.stringify([view.projectViewRoot, view.historyScope, selectedHistoryRun, view.connected, historyGroups.map(group =>
    [group.targetRoot, group.runs.map(item => [item.runId, item.objective, item.phase])])]);
  if (view.historyRenderKey !== historyKey) {
    view.historyRenderKey = historyKey;
    list.replaceChildren();
    for (const group of historyGroups) {
      const section = node("section", "", "project-history");
      const projectHeadingLink = Boolean(group.targetRoot && view.historyScope !== "ARCHIVED");
      const heading = group.targetRoot
        ? node(projectHeadingLink ? "button" : "h3", folderName(group.targetRoot),
          projectHeadingLink ? `project-open${view.projectViewRoot === group.targetRoot ? " active" : ""}` : "")
        : node("h3", "기타 작업");
      if (group.targetRoot) heading.title = group.targetRoot;
      if (projectHeadingLink) heading.addEventListener("click", () => selectProject(group.targetRoot));
      section.append(heading);
      for (const r of group.runs) {
        const button = node("button", r.objective, `run-item${r.runId === selectedHistoryRun ? " active" : ""}`);
        if (r.runId === selectedHistoryRun) button.setAttribute("aria-current", "true");
        button.append(node("small", labels[r.phase] ?? r.phase, `health ${runAppearance(r.phase)}`));
        button.addEventListener("click", () => openRun(r.runId)); section.append(button);
      }
      list.append(section);
    }
  }
  const overviewGroup = view.projectViewRoot ? groups.find((item) => item.targetRoot === view.projectViewRoot) : null;
  $("projectOverview").hidden = !overviewGroup;
  $("workflow").hidden = Boolean(overviewGroup);
  const resultStage = view.workflow.stage === "RESULT";
  const userStep = view.workflow.stage === "START" ? "stepCollect"
    : view.workflow.stage === "PREPARE"
      ? (view.workflow.state === "APPROVING" || view.preparation?.state === "FAILED"
        ? "stepStartWork"
        : view.agreement?.status === "READY" || view.workflow.state === "AGREEMENT_READY"
          ? "stepReview"
          : "stepCollect")
      : view.workflow.stage === "WORK" ? "stepWork"
      : "stepResult";
  const stepIds = ["stepCollect", "stepReview", "stepStartWork", "stepWork", "stepResult"];
  const stepIndex = stepIds.indexOf(userStep);
  for (const [index, id] of stepIds.entries()) {
    const item = $(id);
    item.setAttribute("aria-current", id === userStep ? "step" : "false");
    item.classList.toggle("done", index < stepIndex);
    item.classList.toggle("failed", id === "stepStartWork" && view.preparation?.state === "FAILED");
  }
  // HOLD keeps its run inside the WORK stage (still in progress, not a final result), but it means a human
  // decision is needed, so the step nav gets a small badge to make that state noticeable at a glance.
  $("stepWorkBadge").hidden = !(view.workflow.stage === "WORK" && view.workflow.state === "HOLD");
  text("runStageHeading", resultStage ? "결과" : "작업");
  $("startPanel").hidden = Boolean(overviewGroup) || view.workflow.stage !== "START";
  $("followUpSource").hidden = !view.followUpSource;
  text("followUpSource", view.followUpSource ? `이어서 작업: ${view.followUpSource.objective} · 새 부탁과 요구사항은 다시 승인합니다. · 원본 작업 ID ${view.followUpSource.runId}${$("startRoot").value !== view.followUpSource.targetRoot ? " 폴더가 달라졌습니다. 원래 프로젝트를 선택하세요." : ""}` : "");
  if (view.workflow.stage !== "START") view.projectConversationRoot = null;
  if (view.workflow.stage === "START") {
    const root = $("startRoot").value.trim();
    const saved = view.snapshot?.projectConversations?.find((item) => item.targetRoot === root && item.conversationId);
    if (view.projectConversationRoot !== root) {
      const previous = view.snapshot?.projectConversations?.find((item) => item.targetRoot === view.projectConversationRoot);
      if ($("reuseProjectConversation").checked || previous?.conversationUrl === $("conversationUrl").value || view.followUpSource?.conversationUrl === $("conversationUrl").value) $("conversationUrl").value = "";
      view.projectConversationRoot = root;
      $("reuseProjectConversation").checked = Boolean(saved);
      $("conversationUrl").value = saved?.conversationUrl ?? (view.followUpSource?.targetRoot === root ? view.followUpSource.conversationUrl ?? "" : $("conversationUrl").value);
    }
    $("projectConversationPanel").hidden = !saved;
    text("projectConversationDetail", saved ? `저장된 대화: ${saved.conversationUrl} · 마지막 확인 ${time(saved.updatedAt)}` : "");
    if (saved && /^https:\/\/chatgpt\.com\/c\/[^/?#\s]+\/?$/u.test(saved.conversationUrl)) $("projectConversationLink").href = saved.conversationUrl;
    else $("projectConversationLink").removeAttribute("href");
    const reuse = Boolean(saved && $("reuseProjectConversation").checked);
    if (reuse) $("conversationUrl").value = saved.conversationUrl;
    $("conversationUrl").readOnly = reuse;
  }
  const preparing = view.workflow.stage === "PREPARE";
  const viewingPreparation = !overviewGroup && ["START", "PREPARE"].includes(view.workflow.stage);
  const prepActions = currentPreparationActions();
  renderPreparationOutcome($, view.preparation, {
    visible: viewingPreparation, connected:view.connected, extensionConnected: webConnected(),
    canReconcile: caps.has("web.reconcile") && operations.webTurn === "IDLE",
    canClose: prepActions.cancel && operations.preparationStart === "IDLE",
    canApprove: prepActions.approve && operations.approval === "IDLE",
    canReply: prepActions.reply && operations.webTurn === "IDLE",
    canStart: startActions.canOpenNewRun,
    closeLabel: preparing ? $("closeProject").textContent : $("cancelInitialPreparation").textContent,
  });
  const feedback = $("proposalFeedback");
  if (preparing && viewingPreparation && view.preparation?.preparationId && feedback.dataset.preparationId !== view.preparation.preparationId) {
    feedback.dataset.preparationId = view.preparation.preparationId;
    feedback.value = "";
  }
  renderWorkspaceHeading($, text, view.preparation, checks, preparing && !overviewGroup, view.snapshot?.projectConversations);
  renderInitialRequest(view.workflow, view.preparation, $, text, document, caps.has("preparation.cancel"), view.preparationRecovery?.root);
  $("projectPanel").hidden = Boolean(overviewGroup) || !preparing;
  $("runPanel").hidden = Boolean(overviewGroup) || !["WORK", "RESULT"].includes(view.workflow.stage) || !run;
  const shownRun = $("runPanel").hidden ? null : run;
  const shownPreparation = $("projectPanel").hidden ? null : view.preparation;
  const workspacePath = overviewGroup?.targetRoot ?? shownRun?.targetRoot ?? shownPreparation?.targetRoot ?? "";
  const workspaceIdentity = shownRun?.runId ?? shownPreparation?.preparationId ?? "";
  const scrollOwner = JSON.stringify([overviewGroup?.targetRoot, shownRun?.runId,
    shownRun?.candidate?.candidateId, shownPreparation?.preparationId]);
  const inspectorScroll = $("studioInspectorScroll");
  const inspectorOwnerChanged = view.inspectorOwner !== scrollOwner;
  if (inspectorOwnerChanged) {
    if (view.inspectorOwner) inspectorScrollPositions.set(view.inspectorOwner, inspectorScroll.scrollTop);
    view.inspectorOwner = scrollOwner;
  }
  text("studioWorkspacePath", workspacePath);
  $("studioWorkspacePath").title = workspacePath;
  text("studioContextTitle", overviewGroup ? "프로젝트 기록" : shownPreparation ? "협의" : "현재 작업");
  text("studioContextStage", overviewGroup ? "이력 열람" : shownRun ? labels[shownRun.phase] ?? shownRun.phase : $(userStep).textContent.trim());
  $("studioContextIdentityRow").hidden = !workspaceIdentity;
  text("studioContextIdentity", workspaceIdentity);
  $("studioContextIdentity").title = workspaceIdentity;
  const contextDetail = shownPreparation && !$("preparationOutcome").hidden ? $("preparationOutcomeNext").textContent
    : shownRun?.phase === "RECOVERY_REQUIRED" || shownRun?.phase === "FAILED"
      ? reasons[shownRun.terminationReason] ?? userFacingStoredError(shownRun.error, "확인된 오류 사유가 없습니다.")
      : shownRun?.phase === "WORKER_RUNNING" && view.snapshot?.workerRuntime?.turnId === shownRun.workerTurnId && shownRun.workerTurnId
        ? workerRuntimeStatus(view.snapshot.workerRuntime).detail : "";
  $("studioContextDetailRow").hidden = !contextDetail;
  text("studioContextDetailLabel", shownPreparation ? "다음 행동" : shownRun?.phase === "WORKER_RUNNING" ? "Worker 관측" : "확인할 사항");
  text("studioContextDetail", contextDetail);
  if (!shownRun) $("applyInspector").hidden = true;
  actionState("planRun", !startActions.canStartPreparation || operations.preparationStart !== "IDLE" || operations.folderPicker !== "IDLE"
    || operations.runCommand !== "IDLE" || operations.webTurn !== "IDLE",
    runtimeUnavailable ? "실행 런타임 준비가 필요합니다."
      : !knowledge.stateRead.currentlyAvailable || !runsKnown ? "최신 상태와 작업 기록을 확인한 뒤 준비 대화를 시작할 수 있습니다."
        : !webConnected() ? "브릿지 확장 인증이 확인되지 않아 전송할 수 없습니다. ChatGPT 탭은 연결 후 자동으로 엽니다."
          : "현재 요청이나 작업이 끝나야 준비 대화를 시작할 수 있습니다.",
    "ChatGPT 탭이 없으면 새 탭을 열고 첫 부탁을 전송합니다.");
  if (view.workflow.stage === "START") {
    if (view.workflow.state === "CONNECTING_WEB") {
      text("startReason", "ChatGPT 대화 탭에 연결 중입니다. 아직 메시지를 전송하지 않았습니다.");
    } else if (view.preparation?.state === "WEB_BLOCKED" && view.preparation?.error) {
      const heldFailure = view.preparation.lifecycle === "ACTIVE";
      text("startReason", heldFailure && view.preparation.error.code === "WEB_TAB_SELECTION_REQUIRED"
        ? "사용할 ChatGPT 탭을 선택해야 합니다. 아래 후보를 선택한 뒤 전송 계속 버튼을 누르세요. 아직 메시지를 전송하지 않았습니다."
        : (heldFailure ? "현재 준비 요청이 실패했습니다. 오류를 확인하거나 ‘요청 취소’를 선택하세요. "
        : `이전 준비 ${view.preparation.preparationId}의 전송 실패 기록입니다. `)
        + view.preparation.error.message + " 상세 원인은 진단 로그로 내보낼 수 있습니다.");
    }
  }
  $("chooseFolder").disabled = !currentPreparationActions().chooseFolder || operations.folderPicker !== "IDLE";
  $("newRun").disabled = !startActions.canOpenNewRun || operations.preparationStart !== "IDLE" || operations.runCommand !== "IDLE";
  $("openActivePreparation").hidden = !activePreparation || (!overviewGroup
    && ["START", "PREPARE"].includes(view.workflow.stage) && view.workflow.preparationId === activePreparation.preparationId);
  $("openActivePreparation").disabled = !knowledge.stateRead.currentlyAvailable || view.openingPreparation;
  text("newRunReason", !knowledge.stateRead.currentlyAvailable ? "최신 상태 확인 후 새 작업을 시작할 수 있습니다."
    : !runsKnown ? "작업 기록 조회 불가 · 현재 실행 목록을 확인한 뒤 새 작업을 시작할 수 있습니다."
    : view.workflow.stage === "PREPARE" ? "현재 준비를 유지합니다. 종료하려면 ‘준비 취소’를 선택하세요."
    : view.preparation?.lifecycle === "ACTIVE" && view.preparation.error?.code === "WEB_TAB_SELECTION_REQUIRED"
      ? "현재 준비 요청에 사용할 ChatGPT 탭을 선택해야 합니다."
    : activePreparation ? "현재 요청의 응답 또는 처리 결과를 확인 중입니다."
    : preparationStartBlocked ? "진행 중인 작업을 먼저 확인하세요."
    : activePreparation === undefined ? "현재 준비 상태를 확인한 뒤 새 작업을 시작할 수 있습니다."
    : !webConnected() ? "준비 대화를 시작하려면 웹 확장 인증이 필요합니다."
    : busy ? "새 협의를 시작할 수 있습니다. 구현을 시작하려면 기존 작업의 복구 상태를 확인하세요." : "");
  if (overviewGroup) renderProjectOverview({ group:overviewGroup, projectConversation:view.snapshot?.projectConversations?.find(item => item.targetRoot === overviewGroup.targetRoot), busyRun:unfinished, allRuns, $, text, node, folderName, labels, runAppearance, terminal, time, connected:view.connected, newRunDisabled:$("newRun").disabled, openRun });
  if (view.workflow.stage === "START" && view.workflow.state !== "CONNECTING_WEB"
    && !view.preparation?.error && !checks?.extensionAuthenticated) {
    text("startReason", "입력은 가능합니다. 브릿지 확장이 인증되면 준비 대화를 시작할 수 있습니다. ChatGPT 탭은 자동으로 엽니다.");
  }
  if (view.recoveryRunId !== run?.runId) {
    view.recoveryRunId = run?.runId;
    $("recoveryConfirm").checked = false;
    text("reconcileResult", "");
  }
  if (view.interventionRunId !== run?.runId) {
    view.interventionRunId = run?.runId ?? null;
    $("workerInterventionKind").value = "GUIDANCE";
    $("workerInterventionText").value = "";
    text("workerInterventionStatus", "");
  }
  if (view.reviewDiscussionRunId !== run?.runId) {
    view.reviewDiscussionRunId = run?.runId ?? null;
    $("reviewDiscussionRole").value = "JUDGE";
    $("reviewDiscussionText").value = "";
    $("reviewDiscussionUnresolved").checked = false;
    $("reviewDiscussionNoResend").checked = false;
    $("reviewDiscussionDiscardReason").value = "";
    text("reviewDiscussionStatus", "");
  }
  if (!$("reviewDiscussionRole").value) $("reviewDiscussionRole").value = "JUDGE";
  const discussionActive = ["HOLD","AWAITING_APPLY"].includes(run?.phase) && Boolean(run?.candidate?.candidateId);
  const unresolvedDiscussion = [...(run?.reviewDiscussions ?? [])].reverse().find((item) => item.status === "UNCONFIRMED") ?? null;
  const discussionRole = $("reviewDiscussionRole").value;
  const discussionRuntime = view.snapshot?.reviewerRuntimes?.[discussionRole] ?? null;
  const discussionBinding = (run?.conversationBindings ?? []).find((item) =>
    item.role === discussionRole && item.conversationUrl && item.conversationId && item.activeDeliveryId === null
      && reviewerProviderMatches(item.provider, discussionRuntime?.provider));
  const unresolvedRuntime = unresolvedDiscussion ? view.snapshot?.reviewerRuntimes?.[unresolvedDiscussion.role] ?? null : null;
  const unresolvedBinding = unresolvedDiscussion ? (run?.conversationBindings ?? []).find((item) =>
    item.role === unresolvedDiscussion.role && item.activeDeliveryId === unresolvedDiscussion.discussionId
      && item.sessionId && item.conversationUrl
      && reviewerProviderMatches(item.provider, unresolvedRuntime?.provider)) : null;
  const discussionText = $("reviewDiscussionText").value.trim();
  const discussionActions = reviewerActionsFor(discussionRole, Boolean(discussionBinding));
  const unresolvedActions = reviewerActionsFor(unresolvedDiscussion?.role ?? null, false, Boolean(unresolvedBinding));
  $("reviewDiscussionPanel").hidden = !discussionActive;
  $("sendReviewDiscussion").disabled = !discussionActive || operations.runCommand !== "IDLE"
    || !discussionActions.discuss || !discussionText || Boolean(unresolvedDiscussion);
  $("reviewDiscussionRecovery").hidden = !unresolvedDiscussion;
  text("reviewDiscussionRecoveryDetail", unresolvedDiscussion
    ? `${unresolvedDiscussion.role} · ${unresolvedDiscussion.discussionId} · 전송 결과 미확인. 자동 재전송하지 않습니다.`
    : "");
  $("discardReviewDiscussion").disabled = !unresolvedDiscussion || !unresolvedActions.discardDiscussion
    || operations.runCommand !== "IDLE" || !$("reviewDiscussionUnresolved").checked
    || !$("reviewDiscussionNoResend").checked || $("reviewDiscussionDiscardReason").value.trim().length < 3;
  if (!discussionActive) {
    text("reviewDiscussionStatus", "");
  } else if (unresolvedDiscussion) {
    text("reviewDiscussionStatus", "이전 감사자 대화 전송 결과가 미확인이라 새 질문을 보내지 않습니다. 아래에서 결과 미확인과 자동 재전송 금지를 확인한 뒤 폐기할 수 있습니다.");
  } else if (view.snapshot?.reviewerRuntimes?.[discussionRole]?.availability !== "AVAILABLE") {
    text("reviewDiscussionStatus", `${discussionRole} 감사 provider를 현재 사용할 수 없습니다. 다른 역할의 연결 상태와는 별개입니다.`);
  } else if (!discussionBinding) {
    text("reviewDiscussionStatus", `${discussionRole}의 기존 대화 연결이 아직 확인되지 않았습니다. 다른 역할을 선택하거나 감사자 연결 상태를 확인하세요.`);
  } else if (!view.connected) {
    text("reviewDiscussionStatus", "최신 상태 확인 후 감사자에게 질문할 수 있습니다.");
  } else if (!caps.has("code.review.discuss")) {
    text("reviewDiscussionStatus", "현재 감사 작업이 진행 중이거나 아직 자유 대화를 받을 수 있는 정지 상태가 아닙니다.");
  } else {
    text("reviewDiscussionStatus", run?.phase === "AWAITING_APPLY"
      ? "이 대화는 이미 계산된 PASS와 적용 권한을 변경하지 않습니다. 답변을 확인한 뒤 적용 여부를 별도로 결정하세요."
      : "답변은 기록되며, 이후 ‘웹 감사 다시 시도’를 실행하면 참고자료로 전달됩니다. 대화만으로 감사 판정은 바뀌지 않습니다.");
  }
  const reviewerBindingHold = run?.phase === "HOLD" && run?.terminationReason === "WEB_BINDING_REQUIRED"
    && ["JUDGE","CRITIC"].includes(run?.coordination?.activeRole);
  const reviewerRole = reviewerBindingHold ? run.coordination.activeRole : null;
  const reviewerBinding = reviewerRole
    ? (run.conversationBindings ?? []).find((item) => item.role === reviewerRole) ?? null
    : null;
  const reviewerCandidates = reviewerBindingHold
    ? (run?.coordination?.bindingCandidates ?? []).filter((candidate) =>
        Boolean(reviewerBinding?.provider) && candidate.provider === reviewerBinding.provider)
    : [];
  $("reviewBindingRecoveryPanel").hidden = !reviewerBindingHold;
  const reviewerCandidateList = $("reviewBindingRecoveryCandidates"); reviewerCandidateList.replaceChildren();
  if (reviewerBindingHold) {
    if (run.coordination?.phase === "ROLE_BINDING_RECOVERED") {
      text("reviewBindingRecoveryStatus", `${reviewerRole} 대화 탭을 다시 연결했습니다. ‘웹 감사 다시 시도’로 재개하세요.`);
    } else if (reviewerCandidates.length) {
      text("reviewBindingRecoveryStatus", `${reviewerRole} 대화 탭이 여러 개입니다. 사용할 탭 하나를 선택하세요.`);
      for (const candidate of reviewerCandidates) {
        const button = node("button", `${candidate.provider} · tab ${candidate.tabId}${candidate.windowId === null ? "" : ` · window ${candidate.windowId}`}`);
        button.type = "button"; button.title = candidate.url ?? reviewerBinding?.conversationUrl ?? "";
        button.disabled = operations.runCommand !== "IDLE" || !reviewerActionsFor(reviewerRole).rebind;
        button.addEventListener("click", () => {
          if (!button.disabled) command("code.review.rebind", { role:reviewerRole, selectedTabId:candidate.tabId });
        });
        reviewerCandidateList.append(button);
      }
    } else {
      text("reviewBindingRecoveryStatus", `${reviewerRole} 대화 탭을 찾지 못했습니다. 정확한 대화를 하나만 열고 ‘독립 검토 다시 시작’을 누르세요.`);
    }
  } else {
    text("reviewBindingRecoveryStatus", "");
  }
  const notePanel = $("operatorNotePanel");
  notePanel.hidden = !run;
  if (notePanel.dataset.runId !== run?.runId) {
    notePanel.dataset.runId = run?.runId ?? "";
    $("operatorNoteKind").value = "NOTE";
    $("operatorNoteText").value = "";
  }
  const noteText = $("operatorNoteText").value.trim();
  $("addOperatorNote").disabled = runCommandBlocked("run.note.add")
    || !runActions.operatorNote || !noteText;
  text("operatorNoteStatus", run
    ? "메모와 결정은 append-only 작업 기록입니다. 에이전트에게 전달하려면 위 전용 대화·개입 기능을 사용하세요."
    : "");
  const noteList = $("operatorNoteList"); noteList.replaceChildren();
  for (const note of [...(run?.operatorNotes ?? [])].reverse()) {
    const row = node("article", "", "conversation-entry decision");
    const title = note.kind === "DECISION" ? "결정" : "메모";
    row.append(
      node("strong", title),
      node("p", `${time(note.createdAt)} · 당시 상태 ${labels[note.phase] ?? note.phase ?? "미확인"}${note.candidateId ? ` · 후보 ${note.candidateId}` : ""}`, "muted"),
      node("p", note.text),
    );
    noteList.append(row);
  }
  if (!(run?.operatorNotes ?? []).length) noteList.append(node("p", "아직 사용자 메모가 없습니다.", "muted"));
  if (!$("workerInterventionKind").value) $("workerInterventionKind").value = "GUIDANCE";
  const interventionActive = run?.phase === "WORKER_RUNNING";
  const interventionKind = $("workerInterventionKind").value;
  const interventionText = $("workerInterventionText").value.trim();
  const interventionTurnId = run?.workerTurnId ?? null;
  const scopeChange = interventionKind === "REQUIREMENTS_CHANGE";
  $("workerInterventionPanel").hidden = !interventionActive;
  $("sendWorkerIntervention").disabled = !interventionActive || operations.runCommand !== "IDLE"
    || !runActions.interveneWorker || !interventionText || scopeChange;
  if (!interventionActive) {
    text("workerInterventionStatus", "");
  } else if (scopeChange) {
    text("workerInterventionStatus", "요구사항이나 완료 기준을 바꾸는 내용은 현재 승인 범위를 우회할 수 없습니다. 작업을 중단한 뒤 새 작업에서 다시 합의·승인하세요.");
  } else if (!view.connected) {
    text("workerInterventionStatus", "최신 상태 확인 후 Worker에 전달할 수 있습니다.");
  } else if (!interventionTurnId || !caps.has("code.worker.intervene")) {
    text("workerInterventionStatus", "현재 Worker에 실시간으로 전달할 수 있는 상태가 아직 확인되지 않았습니다. Worker 실행이 시작된 뒤 다시 시도하세요.");
  } else if (operations.runCommand !== "IDLE") {
    text("workerInterventionStatus", "현재 명령 처리가 끝난 뒤 전달할 수 있습니다.");
  } else {
    text("workerInterventionStatus", "질문·참고는 현재 Worker turn에만 전달되며 승인된 요구사항 자체는 바뀌지 않습니다. 전송 실패 시 자동 재전송하지 않습니다.");
  }
  $("recoveryPanel").hidden = run?.phase !== "RECOVERY_REQUIRED";
  const decisionQuestions = run?.phase === "HOLD" && run?.terminationReason === "USER_DECISION_REQUIRED"
    ? (run.missingInformation ?? []).filter((item) => item.status === "NEEDS_USER_DECISION") : [];
  $("decisionPanel").hidden = !(run?.phase === "HOLD" && run?.terminationReason === "USER_DECISION_REQUIRED");
  text("decisionStatus", decisionQuestions.length ? "" : "확인 질문이 기록에 없습니다. 진행 기록을 확인하고 이 실행을 중단한 뒤 새 작업으로 요청하세요.");
  const questionSignature = JSON.stringify([run?.runId, run?.candidate?.candidateId, decisionQuestions]);
  if (view.decisionSignature !== questionSignature) {
    view.decisionSignature = questionSignature;
    const container = $("decisionQuestions"); container.replaceChildren();
    for (const question of decisionQuestions) {
      const label = node("label", question.reason ?? "감사자의 질문");
      const answer = node("textarea", ""); answer.rows = 3; answer.maxLength = 4000;
      answer.dataset.requestItemId = question.requestItemId;
      answer.placeholder = "이 질문에 대한 결정을 자연어로 적으세요.";
      answer.addEventListener("input", render);
      label.append(answer); container.append(label);
    }
  }
  $("submitDecision").disabled = operations.runCommand !== "IDLE" || !reviewerActionsFor(null).decisionReply
    || !decisionQuestions.length || [...$("decisionQuestions").querySelectorAll("textarea")].some((item) => !item.value.trim());
  $("reconcileRun").disabled = operations.runCommand !== "IDLE" || !runActions.reconcileRun;
  $("retryRun").textContent = "Worker 다시 실행";
  if (run?.phase === "RECOVERY_REQUIRED") {
    const recoveryConfirmed = $("recoveryConfirm").checked;
    const abandonBlocked = (operations.runCommand !== "IDLE") || !runActions.abandonRun || !recoveryConfirmed;
    const abandonReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리가 끝나야 실행을 폐기할 수 있습니다."
      : !view.connected ? "최신 상태 확인 후 실행을 폐기할 수 있습니다."
      : !runActions.abandonRun ? "현재 런이 복구 폐기 명령을 받을 수 없는 상태입니다. 상태 갱신 후에도 같으면 실행 기록의 오류·복구 상태를 확인하세요."
      : !recoveryConfirmed ? "외부 작업 종료·대상 저장소 상태 확인·실행 폐기를 한 번에 확인하세요."
      : "확인 기록 후 이 실행을 폐기할 수 있습니다.";
    actionState("abandonRun", abandonBlocked, abandonReason, abandonReason);
  } else {
    $("abandonRun").disabled = true;
    $("abandonRun").title = "";
  }
  if (caps.has("code.review.retry")) {
    $("retryRun").textContent = "독립 검토 다시 시작";
    const retryReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리가 끝나야 감사를 다시 시도할 수 있습니다."
      : !reviewerActionsFor(null).retryReview ? "브라우저 확장과 해당 감사자의 대화 연결을 복구해야 현재 변경사항의 독립 검토를 다시 시작할 수 있습니다."
      : "Worker를 다시 실행하지 않고 현재 후보를 같은 요구사항으로 다시 감사합니다. REWORK 판정이면 기존 수정 루프를 이어갑니다.";
    actionState("retryRun", operations.runCommand !== "IDLE" || !reviewerActionsFor(null).retryReview, retryReason, retryReason);
  } else if (run?.phase === "RECOVERY_REQUIRED") {
    const retryReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리가 끝나야 다시 시도할 수 있습니다."
      : caps.has("run.retry") ? "실패한 격리 작업 공간을 정리하고 같은 요구사항으로 Worker를 다시 실행합니다."
      : "변경사항이 고정되기 전 Worker 실패가 안전하게 확인된 경우에만 Worker를 다시 실행할 수 있습니다.";
    actionState("retryRun", (operations.runCommand !== "IDLE") || !runActions.retryWorker, retryReason, retryReason);
  } else {
    $("retryRun").disabled = true;
    $("retryRun").title = "";
  }
  for (const [id, allowed] of [["stopRun", runActions.stopRun], ["applyCode", runActions.applyCode],
    ["exportEvidence", runActions.exportEvidence], ["deleteRun", runActions.deleteRun]]) {
    $(id).disabled = operations.runCommand !== "IDLE" || !allowed;
  }
  $("archiveRun").textContent = run?.archivedAt ? "보관 해제" : "기록 보관";
  $("archiveRun").disabled = runCommandBlocked(run?.archivedAt ? "run.unarchive" : "run.archive") || !runActions.archiveRun;
  $("runWorkerConsole").hidden = !["PROVISIONING", "WORKER_RUNNING", "CANDIDATE_CAPTURE", "VERIFYING", "FAILED", "RECOVERY_REQUIRED"].includes(run?.phase);
  if (!$("runWorkerConsole").hidden) {
    const worker = view.snapshot.workerRuntime;
    const currentTurn = Boolean(run.workerTurnId) && worker?.turnId === run.workerTurnId;
    const state = currentTurn ? workerRuntimeStatus(worker).detail : "이 Worker의 최신 활동은 확인되지 않았습니다.";
    text("runWorkerConsoleState", `${labels[run.phase]} · ${state}`);
    text("runWorkerConsoleCandidate", run.candidate?.candidateId ? `고정 후보 · ${run.candidate.candidateId}` : "고정 후보 없음");
    const lastTurn = run.workerTurns?.at(-1);
    const workerError = lastTurn?.metadata?.error;
    const failure = lastTurn?.turnId === run.workerTurnId && lastTurn?.status === "failed"
      ? (workerError === "External turn timed out; execution state requires recovery."
        ? "Worker 응답 시간이 초과됐습니다. 복구 조치를 확인하세요."
        : userFacingStoredError(workerError, "Worker 실행이 실패했습니다.")) : "";
    $("runWorkerConsoleFailure").hidden = !failure;
    text("runWorkerConsoleFailure", failure);
  }
  if (!run) {
    $("applyInspector").hidden = true;
    if (inspectorOwnerChanged) inspectorScroll.scrollTop = inspectorScrollPositions.get(scrollOwner) ?? 0;
    return;
  }
  $("continueProject").hidden = run.phase !== "APPLIED" || Boolean(run.archivedAt);
  $("continueProject").disabled = $("newRun").disabled;
  text("runFollowUp", run.followUp ? `이전 적용 작업: ${run.followUp.objective} · ${run.followUp.runId}` : "");
  $("openFollowUp").hidden = !run.followUp;
  $("openFollowUp").disabled = !view.snapshot?.runs?.some((item) => item.runId === run.followUp?.runId);
  $("openFollowUp").title = $("openFollowUp").disabled ? "이전 작업 기록이 삭제되어 열 수 없습니다." : "이전 적용 작업의 기록을 엽니다.";
  let lineagePanel = $("runLineage");
  if (!lineagePanel) {
    lineagePanel = node("section", "", "flow-band");
    lineagePanel.id = "runLineage"; lineagePanel.hidden = true;
    lineagePanel.append(node("h2", "작업 계보"));
    const summary = node("p", "", "muted"); summary.id = "runLineageSummary";
    const children = node("div", ""); children.id = "runLineageChildren";
    lineagePanel.append(summary, children);
    $("openFollowUp")?.after(lineagePanel);
  }
  const projected = view.snapshot?.runs ?? [];
  const currentProjection = projected.find((item) => item.runId === run.runId) ?? null;
  const parentRunId = currentProjection?.parentRunId ?? run.followUp?.runId ?? null;
  const parent = parentRunId ? projected.find((item) => item.runId === parentRunId) ?? null : null;
  const children = projected.filter((item) => item.parentRunId === run.runId);
  lineagePanel.hidden = !parentRunId && children.length === 0;
  const lineageSummary = [];
  if (parentRunId) lineageSummary.push(parent
    ? `이전 작업: ${parent.objective}`
    : `이전 작업 기록 없음: ${parentRunId}`);
  if (children.length) lineageSummary.push(`후속 작업 ${children.length}건`);
  text("runLineageSummary", lineageSummary.join(" · "));
  const lineageChildren = $("runLineageChildren"); lineageChildren.replaceChildren();
  for (const child of children) {
    const button = node("button", `${child.objective}${child.archivedAt ? " · 보관됨" : ""}`);
    button.type = "button";
    button.addEventListener("click", () => openRun(child.runId));
    lineageChildren.append(button);
  }
  text("runObjective", run.objective);
  renderRunContextView(run, view.snapshot);
  text("runStatus", labels[run.phase] ?? run.phase); $("runStatus").className = `health ${runAppearance(run.phase)}`;
  text("runReason", reasons[run.terminationReason] ?? (userFacingStoredError(run.error ?? view.snapshot?.error, "") || (run.phase === "CANCELLED" ? "중단됨 · 기록은 보존됩니다." : run.phase === "AWAITING_APPLY" ? "검토 통과 · 아직 적용되지 않았습니다." : run.phase === "APPLIED" ? "적용 완료 · 배포·환경 검증은 별도입니다." : phaseReasons[run.phase] ?? `미해결 필수 지적 ${(run.findings ?? []).filter((f) => f.required && ["OPEN","FIX_SUBMITTED"].includes(f.status)).length}건`)));
  text("runTime", `작업 ID ${run.runId} · 버전 ${run.version} · 접수 ${time(run.createdAt)} · 변경 ${time(run.updatedAt)}${run.archivedAt ? ` · 보관 ${time(run.archivedAt)}` : ""}`);
  const workerEvidence = run.worker?.provenance;
  text("workerProvenance", workerEvidence ? `Worker 출처: 설정 ${workerEvidence.requested.provider ?? "미지정"} / 실행 보고 ${workerEvidence.reported.provider ?? "미확인"} · 모델 보고 ${workerEvidence.reported.model ?? "미확인"}` : "Worker 실행 출처: 현재 기록에서 확인되지 않음");
  let reviewerRuntimeStatus = $("reviewerRuntimeStatus");
  if (!reviewerRuntimeStatus) {
    reviewerRuntimeStatus = node("p", "", "muted");
    reviewerRuntimeStatus.id = "reviewerRuntimeStatus";
    $("workerProvenance")?.after(reviewerRuntimeStatus);
  }
  text("reviewerRuntimeStatus",
    reviewerRuntimeTechnicalSummary(view.snapshot?.reviewerRuntimes));
  let reviewIndependenceStatus = $("reviewIndependenceStatus");
  if (!reviewIndependenceStatus) {
    reviewIndependenceStatus = node("p", "", "muted");
    reviewIndependenceStatus.id = "reviewIndependenceStatus";
    $("reviewerRuntimeStatus")?.after(reviewIndependenceStatus);
  }
  const independence = run.reviews?.at(-1)?.reviewerIndependence ?? null;
  if (independence) {
    const providers = (independence.bindings ?? []).map((item) => item.provider ?? "미확인");
    const providerText = independence.providerSeparation === "VERIFIED"
      ? `provider 분리 확인 (${providers.join(" / ")})`
      : `provider 분리 미보장 (${providers.join(" / ")})`;
    text("reviewIndependenceStatus",
      `감사자 독립성: 역할·세션·대화 분리 확인 · ${providerText} · model identity 관측 불가 · 계정 격리 미검증 · Round 0 peer artifact 없음, 교차검토는 공개 artifact만 전달`);
  } else {
    text("reviewIndependenceStatus", run.phase === "AWAITING_APPLY"
      ? "감사자 독립성: 이 PASS에는 현재 독립성 계약이 없습니다. 같은 후보를 다시 감사해야 적용 권한을 얻을 수 있습니다."
      : "감사자 독립성: 아직 고정된 감사 결과가 없습니다.");
  }
  const stopReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리 중입니다."
    : !view.connected ? "최신 상태 확인 후 중단할 수 있습니다."
    : terminal.has(run.phase) ? "이미 종료된 작업입니다."
    : run.phase === "RECOVERY_REQUIRED" ? "복구 확인 후 종료할 수 있습니다."
    : caps.has("run.stop") ? "작업을 중단합니다. 기록은 보존됩니다."
    : run.phase === "APPLYING" ? "적용 중에는 중단할 수 없습니다."
    : "현재 단계에서는 중단할 수 없습니다.";
  actionState("stopRun", (operations.runCommand !== "IDLE") || !runActions.stopRun, stopReason, stopReason);
  text("stopReason", stopReason);

  const applyReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리 중입니다."
    : !view.connected ? "최신 상태 확인 후 적용할 수 있습니다."
    : caps.has("code.apply") ? "검토 통과 변경사항을 프로젝트에 적용합니다."
    : run.phase === "AWAITING_APPLY" ? "현재 적용할 수 없습니다. 상태를 확인하세요."
    : "검토 통과 후 적용할 수 있습니다.";
  actionState("applyCode", (operations.runCommand !== "IDLE") || !runActions.applyCode, applyReason, applyReason);
  if (!$("runPanel").hidden) renderApplyInspector(run, applyReason);
  if (inspectorOwnerChanged) inspectorScroll.scrollTop = inspectorScrollPositions.get(scrollOwner) ?? 0;

  const exportReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리 중입니다."
    : !view.connected ? "최신 상태 확인 후 다운로드할 수 있습니다."
    : !caps.has("evidence.export") ? "다운로드할 감사 기록이 없습니다."
    : "감사 기록을 다운로드합니다.";
  actionState("exportEvidence", (operations.runCommand !== "IDLE") || !runActions.exportEvidence, exportReason, exportReason);
  text("commandReason", "");
  syncRunInformationArchitecture(run);
  const signature = JSON.stringify([run, view.snapshot?.events, view.snapshot?.messages, view.snapshot?.assessments, view.snapshot?.findings, view.snapshot?.evidence, view.connected, (operations.runCommand !== "IDLE")]);
  if (view.renderedRecords !== signature) {
    view.renderedRecords = signature;
    renderConversation(run, $("conversationTimeline"), node, time);
    const history = $("preparationHistoryTimeline");
    history.replaceChildren();
    for (const turn of run.preparationSnapshot?.discussion ?? []) {
      const entry = node("article", "", "record");
      entry.append(node("strong", turn.actor === "USER" ? "사용자" : "웹 설계자"), node("pre", turn.content));
      history.append(entry);
    }
    if (!history.children.length) history.append(node("p", "이 실행에 저장된 협의 기록이 없습니다.", "muted"));
    renderAudit();
    renderLog();
  }
}
