import { showDashboardPageError } from "./dashboard-status-view.js";
import { filterRunsForHistory } from "./dashboard-model.js";

export function createStudioEvidence({ $, request, actionState, text, node, openRun, refresh, recordPatchPage, operations, command, selectInspector, view }) {
  function restoreEvidenceFocus(page) {
    if (!page?.source || page.target !== view.snapshot?.run?.runId
      || (page.candidateId && page.candidateId !== view.snapshot.run.candidate?.candidateId)) return;
    const source = $(page.source);
    const trigger = Array.from(source?.querySelectorAll("button") ?? [])
      .find(button => button.dataset.evidenceId === page.id && button.dataset.patchPath === page.patchPath
        && button.dataset.evidenceStart === page.evidenceStart && !button.disabled);
    trigger?.focus();
  }

  function closeInspectorEvidence(restoreFocus = true) {
    view.evidenceRequest++;
    if (view.evidencePage?.candidateId) {
      if (restoreFocus) restoreEvidenceFocus(view.evidencePage);
      view.evidencePage = null;
    }
    $("inspectorEvidenceReader").hidden = true;
    text("inspectorCopyStatus", "");
  }

  async function openEvidence(id, startLine = 1, candidateId = undefined, source = "", patchPath, endLine) {
    if (operations.runCommand !== "IDLE") return;
    const target = view.snapshot?.run?.runId;
    const requestId = ++view.evidenceRequest;
    const result = await command("evidence.get", { evidenceId:id, startLine, endLine:endLine ?? startLine + 199, patchPath });
    if (requestId !== view.evidenceRequest || !result || view.snapshot?.run?.runId !== target) return;
    if (candidateId && (view.snapshot.run.candidate?.candidateId !== candidateId || result.candidateId !== candidateId)) return;
    if (patchPath !== undefined && (result.patchPath !== patchPath || result.kind !== "PATCH")) return;
    const missingLocation = result.patchLocationFound === false;
    const hasNext = endLine === undefined && result.omittedAfter;
    view.evidencePage = { id, next:hasNext ? result.endLine + 1 : null, target, candidateId, source, patchPath,
      evidenceStart:endLine === undefined ? undefined : String(startLine) };
    const range = missingLocation ? "" : `${result.startLine}–${result.endLine} / ${result.totalLines}줄${hasNext ? " · 다음 구간 있음" : ""}`;
    if (candidateId) {
      if (patchPath === undefined) recordPatchPage(view.snapshot.run, result);
      const path = patchPath ?? result.result?.path;
      text("inspectorEvidenceTitle", `${result.kind}${path ? " · " + path : ""}`);
      text("inspectorEvidenceContent", missingLocation ? "이 파일의 텍스트 변경 구간을 원본 Diff에서 확인할 수 없습니다." : result.content);
      text("inspectorCopyStatus", "");
      $("copyInspectorEvidence").disabled = missingLocation || !result.content;
      text("inspectorEvidenceRange", range);
      $("nextInspectorEvidence").disabled = !hasNext;
      $("inspectorEvidenceReader").hidden = false;
      $("inspectorEvidenceContent").focus();
    } else {
      $("inspectorEvidenceReader").hidden = true;
      text("evidenceTitle", `${result.kind} · ${id}`); text("evidenceContent", result.content);
      text("evidenceRange", range);
      actionState("nextEvidence", !result.omittedAfter,
        "이 근거의 마지막 구간입니다. 더 불러올 내용이 없습니다.",
        "다음 근거 구간을 불러옵니다.");
      if (!$("evidenceDialog").open) $("evidenceDialog").showModal();
    }
  }

  function bindStudioEvents() {
  function renderStudioSearch() {
    const query = $("studioSearchQuery").value.trim().toLocaleLowerCase();
    const results = $("studioSearchResults"), run = view.snapshot?.run;
    results.replaceChildren();
    if (!query) { text("studioSearchStatus", "검색어를 입력하세요."); return; }
    const matches = filterRunsForHistory(view.snapshot?.runs ?? [], {query, scope:"ALL"}).map(item => ({
      label:item.objective ?? item.runId, open:() => openRun(item.runId),
    }));
    if (run && !$("applyInspector").hidden) {
      for (const [kind, entries] of [["requirement", run.requirements?.items ?? []], ["finding", view.snapshot.findings ?? []]]) {
        for (const item of entries) {
          const id = kind === "requirement" ? item.requirementId : item.findingId;
          const label = `${id} · ${item.statement ?? item.problem ?? ""}`;
          if (label.toLocaleLowerCase().includes(query)) matches.unshift({
            label, open:() => { $("showAudit").click(); selectInspector(run, kind, id); },
          });
        }
      }
    }
    for (const item of matches.slice(0, 12)) {
      const button = node("button", item.label);
      button.type = "button";
      button.addEventListener("click", () => { $("studioSearchDialog").close(); item.open(); });
      results.append(button);
    }
    text("studioSearchStatus", matches.length ? `${Math.min(matches.length, 12)}건 표시` : "일치하는 기록이 없습니다.");
  }
  function openStudioSearch() {
    if (!$("dashboardPageError").hidden || $("studioSearchDialog").open) return;
    $("studioSearchQuery").value = "";
    renderStudioSearch();
    $("studioSearchDialog").showModal();
  }
  $("openStudioSearch").addEventListener("click", openStudioSearch);
  $("studioSearchQuery").addEventListener("input", renderStudioSearch);
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k"
      && !document.querySelector("dialog[open]")) {
      event.preventDefault();
      openStudioSearch();
    }
  });
  $("closeEvidence").addEventListener("click", () => $("evidenceDialog").close());
  $("openStudioDiagnostics").addEventListener("click", () => {
    const details = $("connectionDiagnostics");
    details.open = true;
    details.querySelector("summary")?.focus();
  });
  $("evidenceDialog").addEventListener("close", () => {
    if (view.evidencePage?.candidateId) return;
    restoreEvidenceFocus(view.evidencePage);
    view.evidencePage = null;
  });
  $("closeInspectorEvidence").addEventListener("click", () => closeInspectorEvidence());
  $("copyInspectorEvidence").addEventListener("click", async () => {
    const page = view.evidencePage;
    if (!page?.candidateId || $("copyInspectorEvidence").disabled) return;
    let message = "원문을 복사했습니다.";
    try { await navigator.clipboard.writeText($("inspectorEvidenceContent").textContent); }
    catch { message = "복사 권한을 확인하거나 원문에서 직접 복사하세요."; }
    if (page === view.evidencePage) text("inspectorCopyStatus", message);
  });
  for (const [button, inspector] of [["nextEvidence", false], ["nextInspectorEvidence", true]]) {
    $(button).addEventListener("click", () => {
      if (view.evidencePage?.next && view.evidencePage.target === view.snapshot?.run?.runId && Boolean(view.evidencePage.candidateId) === inspector) {
        return openEvidence(view.evidencePage.id, view.evidencePage.next, view.evidencePage.candidateId, view.evidencePage.source, view.evidencePage.patchPath);
      }
    });
  }
  $("refreshDashboard").addEventListener("click", () => { if ($("dashboardPageError").hidden) void refresh().catch(showDashboardPageError); });
  }
  return { restoreEvidenceFocus, closeInspectorEvidence, openEvidence, bindStudioEvents };
}
