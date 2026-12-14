import { phaseReasons, userFacingStoredError } from "./dashboard-status-view.js";
import { renderConversation } from "./conversation-view.js";
import { reviewerRuntimeTechnicalSummary } from "./run-context-view.js";

export function renderRunDetail({
  $, run, snapshot, connected, caps, runActions, reviewerActionsFor, scrollOwner, inspectorScroll,
  inspectorOwnerChanged, inspectorScrollPositions, operations, health, runAppearance, workerRuntimeStatus,
  renderApplyInspector, renderAudit, renderLog, terminal, labels, reasons, text, time, node,
  syncRunInformationArchitecture, render, openRun, actionState, renderRunContextView, cache,
}) {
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
  } else if (!connected) {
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
  if (cache.decisionSignature !== questionSignature) {
    cache.decisionSignature = questionSignature;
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
      : !connected ? "최신 상태 확인 후 실행을 폐기할 수 있습니다."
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
  $("archiveRun").disabled = operations.runCommand !== "IDLE" || !runActions.archiveRun;
  $("runWorkerConsole").hidden = !["PROVISIONING", "WORKER_RUNNING", "CANDIDATE_CAPTURE", "VERIFYING", "FAILED", "RECOVERY_REQUIRED"].includes(run?.phase);
  if (!$("runWorkerConsole").hidden) {
    const worker = snapshot.workerRuntime;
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
  $("openFollowUp").disabled = !snapshot?.runs?.some((item) => item.runId === run.followUp?.runId);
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
  const projected = snapshot?.runs ?? [];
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
  renderRunContextView(run, snapshot);
  text("runStatus", labels[run.phase] ?? run.phase); $("runStatus").className = `health ${runAppearance(run.phase)}`;
  text("runReason", reasons[run.terminationReason] ?? (userFacingStoredError(run.error ?? snapshot?.error, "") || (run.phase === "CANCELLED" ? "중단됨 · 기록은 보존됩니다." : run.phase === "AWAITING_APPLY" ? "검토 통과 · 아직 적용되지 않았습니다." : run.phase === "APPLIED" ? "적용 완료 · 배포·환경 검증은 별도입니다." : phaseReasons[run.phase] ?? `미해결 필수 지적 ${(run.findings ?? []).filter((f) => f.required && ["OPEN","FIX_SUBMITTED"].includes(f.status)).length}건`)));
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
    reviewerRuntimeTechnicalSummary(snapshot?.reviewerRuntimes));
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
    : !connected ? "최신 상태 확인 후 중단할 수 있습니다."
    : terminal.has(run.phase) ? "이미 종료된 작업입니다."
    : run.phase === "RECOVERY_REQUIRED" ? "복구 확인 후 종료할 수 있습니다."
    : caps.has("run.stop") ? "작업을 중단합니다. 기록은 보존됩니다."
    : run.phase === "APPLYING" ? "적용 중에는 중단할 수 없습니다."
    : "현재 단계에서는 중단할 수 없습니다.";
  actionState("stopRun", (operations.runCommand !== "IDLE") || !runActions.stopRun, stopReason, stopReason);
  text("stopReason", stopReason);

  const applyReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리 중입니다."
    : !connected ? "최신 상태 확인 후 적용할 수 있습니다."
    : caps.has("code.apply") ? "검토 통과 변경사항을 프로젝트에 적용합니다."
    : run.phase === "AWAITING_APPLY" ? "현재 적용할 수 없습니다. 상태를 확인하세요."
    : "검토 통과 후 적용할 수 있습니다.";
  actionState("applyCode", (operations.runCommand !== "IDLE") || !runActions.applyCode, applyReason, applyReason);
  if (!$("runPanel").hidden) renderApplyInspector(run, applyReason);
  if (inspectorOwnerChanged) inspectorScroll.scrollTop = inspectorScrollPositions.get(scrollOwner) ?? 0;

  const exportReason = (operations.runCommand !== "IDLE") ? "현재 요청 처리 중입니다."
    : !connected ? "최신 상태 확인 후 다운로드할 수 있습니다."
    : !caps.has("evidence.export") ? "다운로드할 감사 기록이 없습니다."
    : "감사 기록을 다운로드합니다.";
  actionState("exportEvidence", (operations.runCommand !== "IDLE") || !runActions.exportEvidence, exportReason, exportReason);
  text("commandReason", "");
  syncRunInformationArchitecture(run);
  const signature = JSON.stringify([run, snapshot?.events, snapshot?.messages, snapshot?.assessments, snapshot?.findings, snapshot?.evidence, connected, (operations.runCommand !== "IDLE")]);
  if (cache.renderedRecords !== signature) {
    cache.renderedRecords = signature;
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
