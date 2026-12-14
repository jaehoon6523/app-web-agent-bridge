import { registerFixedScopeTests } from '../helpers/fixed-scope-regressions.js';
import { registerTabSelectionTests } from "../helpers/preparation-tab-regressions.js";
import { registerTabFocusUiContract } from "../helpers/tab-focus-ui-contract.js";
import { registerCandidateSelectionTests } from "../helpers/tab-focus-selection.js";
registerCandidateSelectionTests(dashboard);
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDashboardState } from "../../public/dashboard-model.js";
import { workflowForRun } from "../../src/orchestration/preparation-service.js";
import { dashboard } from "../helpers/dashboard-ui.mjs";
export { dashboard };

function prepared() {
  return {
    workflow: { stage: "PREPARE", state: "DISCUSSING", preparationId: "p1", preparationVersion: 3 },
    preparation: {
      preparationId: "p1", version: 3, objective: "  아무거나\n", targetRoot: "C:/project",
      agreement: { status: "DISCUSSING", summary: "어떤 기능이 필요한가요?", unresolvedQuestions: ["원하는 기능?"], requirements: [] },
      discussion: [{ turnId: "t1", preparationId: "p1", sequence: 1, actor: "USER", content: "아무거나" }],
      webSession: { sessionId: "s1", conversationId: "c1", conversationUrl: "https://chatgpt.com/c/c1", activeDeliveryId: "d1" },
    },
    runs: [], run: null, preflight: { checks: { extensionAuthenticated: true } }, commandCapabilities: ["preparation.reply", "web.reconcile"],
  };
}
registerTabFocusUiContract({dashboard, prepared});
function renderedText(element) {
  return [element?.textContent ?? "", ...(element?.children ?? []).map(renderedText)].join("\n");
}
test("a historical result keeps the active preparation gate through a delayed refresh", async () => {
  const run = { runId:"old-run", version:101, phase:"APPLIED", objective:"Completed task",
    projectRef:{targetRoot:"C:/project"} };
  const preparation = {preparationId:"prep-historical",version:17,lifecycle:"COMPLETED"};
  const workflow = {...workflowForRun(run), preparationId:preparation.preparationId, preparationVersion:preparation.version};
  const active = {preparationId:"prep-recovering",version:33};
  const state = { run, runs:[run], workflow, preparation, dataKnowledge:{runs:{status:"AVAILABLE_NONEMPTY"}},
    activePreparation:active, commandCapabilities:[],
    runtimeAvailability:{ready:true}, preflight:{checks:{extensionAuthenticated:true}} };
  const ui = await dashboard(state);
  assert.equal(ui.elements.get("runPanel").dataset.runId, run.runId);
  assert.equal(ui.run("snapshot.preparation.version"), 17);
  assert.equal(ui.run("snapshot.activePreparation.version"), 33);
  assert.equal(ui.elements.get("newRun").disabled, true);
  assert.equal(ui.elements.get("continueProject").disabled, true);
  assert.match(ui.elements.get("newRunReason").textContent, /현재 요청/u);

  const originalFetch = ui.context.fetch;
  for (const latest of [null, {...active,version:35}]) {
    const oldState = {...state};
    let finishOldRead;
    ui.context.fetch = () => new Promise(resolve => { finishOldRead = resolve; });
    const oldRefresh = ui.run("refresh()");
    state.activePreparation = latest;
    ui.context.fetch = originalFetch;
    await ui.run("refresh()");
    assert.equal(ui.elements.get("newRun").disabled, latest !== null);
    finishOldRead({ok:true,json:async () => oldState});
    await oldRefresh;
    assert.deepEqual(ui.run("snapshot.activePreparation"), latest);
    assert.equal(ui.run("connected"), true);
    assert.equal(ui.elements.get("newRun").disabled, latest !== null);
  }
});

test("legacy result with no global preparation state keeps history available and start unconfirmed", async () => {
  const run = {id:"legacy-result", version:2, status:"CANCELLED", objective:"Completed task"};
  const workflow = {stage:"RESULT", state:"CANCELLED", runId:run.id, runVersion:run.version};
  const ui = await dashboard({ run, runs:[{runId:run.id, phase:run.status}], workflow,
    activePreparation:undefined, commandCapabilities:[], preflight:{checks:{}} });
  assert.equal(ui.elements.get("runPanel").dataset.runId, run.id);
  assert.equal(ui.elements.get("newRun").disabled, true);
  assert.equal(ui.elements.get("openActivePreparation").hidden, true);
  assert.match(ui.elements.get("newRunReason").textContent, /준비 상태를 확인/u);
});

test("active preparation version must match the visible preparation", () => {
  const state = prepared();
  state.preparation.lifecycle = "ACTIVE";
  state.activePreparation = {preparationId:"p1",version:2};
  assert.throws(() => normalizeDashboardState(state), /activePreparation.*identity\/version/u);
});

for (const [outcome, id, version, autoApproveOnReady = false] of [
  ["newer version of the same preparation", "active-prep", 34],
  ["a preparation eligible for automatic approval without submitting it", "active-prep", 34, true],
  ["another preparation", "replacement-prep", 34],
  ["an older version", "active-prep", 32],
  ["no active preparation", null, null],
]) test(`recovery navigation handles ${outcome}`, async () => {
  const run = {runId:"result-run", version:101, phase:"APPLIED", objective:"Completed task"};
  const state = {run, runs:[run], workflow:workflowForRun(run), commandCapabilities:[],
    preflight:{checks:{extensionAuthenticated:true}}, activePreparation:{preparationId:"active-prep",version:33}};
  const ui = await dashboard(state);
  const originalFetch = ui.context.fetch;
  const preparation = id && {preparationId:id, version, lifecycle:"ACTIVE", state:"RECOVERY_REQUIRED",
    objective:"Pending preparation", targetRoot:"C:/project", webSession:{sessionId:"session"}};
  if (autoApproveOnReady) Object.assign(preparation, {autoApproveOnReady, state:"AGREEMENT_READY",
    agreement:{status:"READY",unresolvedQuestions:[]}, deliveries:[{deliveryId:"delivery"}]});
  const reads = [];
  ui.context.fetch = async (url, options) => {
    reads.push([url, options.method ?? "GET"]);
    if (url !== "/api/state?view=start") return originalFetch(url, options);
    return {ok:true,json:async () => ({...state,run:null,preparation,
      activePreparation:preparation && {preparationId:id,version},
      workflow:{stage:autoApproveOnReady ? "PREPARE" : "START",
        state:preparation?.state ?? "START_IDLE",preparationId:id,preparationVersion:version},
      commandCapabilities:autoApproveOnReady ? ["preparation.approve"] : [],
      dataKnowledge:{runs:{status:"AVAILABLE_NONEMPTY"}},
    })};
  };
  const button = ui.elements.get("openActivePreparation");
  assert.equal(button.hidden, false);
  await button.listeners.click();
  assert.deepEqual(reads, [["/api/state?view=start","GET"]]);
  const accepted = id === "active-prep" && version >= 33;
  assert.equal(ui.elements.get(autoApproveOnReady ? "projectPanel" : "startPanel").hidden, !accepted);
  assert.equal(ui.elements.get("runPanel").hidden, accepted);
  assert.equal(ui.run("snapshot.activePreparation.version"), accepted ? 34 : 33);
});

test("initial recovery stays open when extension capabilities change and closes for a different preparation", async () => {
  const state = prepared();
  Object.assign(state.workflow, {stage:"START", state:"RECOVERY_REQUIRED"});
  Object.assign(state.preparation, {lifecycle:"ACTIVE", state:"RECOVERY_REQUIRED",
    error:{code:"DELIVERY_RECOVERY_UNCONFIRMED", message:"Inspect the current delivery."},
    deliveries:[{deliveryId:"d1", state:"SUBMITTED"}]});
  state.preflight.checks.extensionAuthenticated = false;
  state.commandCapabilities = [];
  const ui = await dashboard(state);
  const previous = ui.elements.get("startRecovery").children[0];
  assert.equal(previous.className, "session-recovery");
  previous.open = true;
  state.preflight.checks.extensionAuthenticated = true;
  state.commandCapabilities = ["web.inspect", "preparation.discard"];
  await ui.run("refresh()");
  const current = ui.elements.get("startRecovery").children[0];
  assert.equal(current, previous, "same preparation retains the open recovery controls across capability refresh");
  assert.equal(current.open, true, "a capability refresh must not hide the newly enabled recovery action");
  assert.equal(current.children.find(item => item.dataset.webCommand === "web.inspect").disabled, false);
  state.preparation.preparationId = "p2";
  state.workflow.preparationId = "p2";
  await ui.run("refresh()");
  assert.notEqual(ui.elements.get("startRecovery").children[0], previous);
  assert.equal(ui.elements.get("startRecovery").children[0].open, false);
});
test("task conversation attributes each turn to its role and reviewed candidate after reopening", async () => {
  const run = { runId:"r1", version:3, phase:"AWAITING_APPLY", objective:"Greeting", candidate:{ candidateId:"candidate-2" },
    preparationSnapshot:{ preparationId:"prep-1", discussion:[
      { actor:"USER", content:"인사말을 보여줘", createdAt:"2026-01-01T00:00:00Z" },
      { actor:"WEB_DESIGNER", content:"인사말 요구사항", createdAt:"2026-01-01T00:01:00Z" },
    ] },
    messages:[
      { fromActor:"CODE_WORKER", content:JSON.stringify({ summary:"구현했다고 보고함" }), candidateId:"candidate-2", createdAt:"2026-01-01T00:02:00Z" },
      { messageId:"judge-1", fromActor:"CHATGPT_WEB_AGENT", role:"JUDGE", content:"근거 확인 요청", createdAt:"2026-01-01T00:03:00Z" },
      { messageId:"critic-1", fromActor:"CHATGPT_WEB_AGENT", role:"CRITIC", content:"반례 확인", createdAt:"2026-01-01T00:04:00Z" },
    ], requests:[
      { requestId:"judge-1", phase:"ROUND0", candidateId:"candidate-2", auditManifestHash:"manifest-2" },
      { requestId:"critic-1", phase:"ROUND1", candidateId:"candidate-2", auditManifestHash:"manifest-2" },
    ], missingInformation:[{ requestItemId:"q1", question:"표시할 문구는 무엇인가요?" }], userDecisions:[{ at:"2026-01-01T00:05:00Z", candidateId:"candidate-2", responses:[{ requestItemId:"q1", answer:"이 문구입니다" }] }],
    reviews:[{ decision:"PASS", candidateId:"candidate-2", auditManifestHash:"manifest-2", createdAt:"2026-01-01T00:06:00Z" }],
  };
  const state = { workflow:workflowForRun(run), run, runs:[run], commandCapabilities:[], preflight:{ checks:{} } };
  const ui = await dashboard(state);
  const cards = ui.elements.get("conversationTimeline").children;
  assert.deepEqual(cards.map((card) => card.children[0].textContent),
    ["사용자 · 요구사항", "웹 설계자 · 요구사항", "구현자 보고", "Judge 의견", "Critic 의견", "사용자 답변", "감사 판정"]);
  assert.match(renderedText(cards[3]), /1차 독립 검토/u);
  assert.match(renderedText(cards[4]), /교차 검토/u);
  assert.match(renderedText(cards[5]), /표시할 문구는 무엇인가요\?/u);
  assert.match(renderedText(cards[5]), /이 문구입니다/u);
  assert.doesNotMatch(renderedText(cards[5]), /q1/u);
  assert.match(renderedText(cards[6]), /검토 통과/u);
  assert.doesNotMatch(renderedText(cards[2]), /검토 통과/u);
  ui.elements.get("showAudit").listeners.click();
  assert.equal(ui.elements.get("conversationPanel").hidden, true);
  assert.equal(ui.elements.get("auditPanel").hidden, false);
  ui.elements.get("showConversation").listeners.click();
  assert.equal(ui.elements.get("conversationPanel").hidden, false);
});

test("implementation intervention sends only bounded guidance and keeps requirement changes outside the active run", async () => {
  const run = { runId:"worker-live", version:4, phase:"WORKER_RUNNING", objective:"Greeting",
    workerTurnId:"turn-1", projectRef:{ targetRoot:"C:/project" } };
  const state = { workflow:workflowForRun(run), run, runs:[run], commandCapabilities:["code.worker.intervene","run.stop"],
    workerRuntime:{ turnId:"previous-turn" }, preflight:{ checks:{ extensionAuthenticated:true } } };
  const ui = await dashboard(state, async () => ({ payload:{ status:"DELIVERED", interventionId:"intervention-1", turnId:"turn-1" } }));
  assert.equal(ui.elements.get("workerInterventionPanel").hidden, false);
  assert.equal(ui.elements.get("workerInterventionKind").value, "GUIDANCE");
  assert.equal(ui.elements.get("sendWorkerIntervention").disabled, true);

  ui.elements.get("workerInterventionText").value = "Reuse the existing helper before adding another one.";
  ui.elements.get("workerInterventionText").listeners.input();
  assert.equal(ui.elements.get("sendWorkerIntervention").disabled, false);
  await ui.elements.get("sendWorkerIntervention").listeners.click();
  const mutation = ui.calls.find((call) => call.url === "/api/commands" && call.body.type === "code.worker.intervene");
  assert.deepEqual(mutation.body.payload, { runId:"worker-live", expectedVersion:4, turnId:"turn-1", kind:"GUIDANCE",
    text:"Reuse the existing helper before adding another one." });
  assert.equal(ui.elements.get("workerInterventionText").value, "");

  const commandCount = ui.calls.filter((call) => call.url === "/api/commands").length;
  ui.elements.get("workerInterventionKind").value = "REQUIREMENTS_CHANGE";
  ui.elements.get("workerInterventionKind").listeners.change();
  ui.elements.get("workerInterventionText").value = "Also add account settings.";
  ui.elements.get("workerInterventionText").listeners.input();
  assert.equal(ui.elements.get("sendWorkerIntervention").disabled, true);
  assert.match(ui.elements.get("workerInterventionStatus").textContent, /새 작업에서 다시 합의·승인/u);
  await ui.elements.get("sendWorkerIntervention").listeners.click();
  assert.equal(ui.calls.filter((call) => call.url === "/api/commands").length, commandCount);
});

test("refresh restores preparation and questions, and reply retains preparation identity", async () => {
  const ui = await dashboard(prepared());
  assert.equal(ui.elements.get("projectPanel").hidden, false);
  assert.equal(ui.elements.get("startPanel").hidden, true);
  assert.equal(ui.elements.get("planningObjective").value, "  아무거나\n");
  assert.equal(ui.elements.get("reviseRequirements").disabled, false);
  assert.equal(ui.elements.get("saveProject").disabled, true);
  ui.elements.get("proposalFeedback").value = "채팅";
  await ui.elements.get("reviseRequirements").listeners.click();
  const mutation = ui.calls.find((call) => call.url.endsWith("/reply"));
  assert.deepEqual(mutation, { url: "/api/preparations/p1/reply",
    body: { content:"채팅", requestId:"request-1", expectedVersion:3 } });
});
test("refresh restores the completed root action trace without an active delivery pointer", async () => {
  const state = prepared();
  state.preparation.webSession = {
    sessionId: "s-root", conversationId: "created", conversationUrl: "https://chatgpt.com/c/created",
    activeDeliveryId: null, bindingState: "BOUND", tabId: 8, windowId: 1,
    documentId: "document-root", frameId: 0,
  };
  state.preparation.diagnostics = { exactConversation: true, tabId: 8, pageReachable: true };
  state.preparation.deliveries = [{
    commandRequestId: "command-start", deliveryId: "delivery-root", preparationId: "p1", sessionId: "s-root",
    state: "ACKNOWLEDGED", processingState: "COMPLETE", validation: { status: "CONFIRMED", checks: [] },
    trace: { requestId: "delivery-root", actionId: "delivery-root", bindingId: "s-root:p1",
      tabId: 8, documentId: "document-root", frameId: 0, result: "success" },
  }];
  for (let load = 0; load < 2; load++) {
    const ui = await dashboard(state);
    const output = renderedText(ui.elements.get("preparationDiagnosticsBody"));
    assert.doesNotMatch(output, /command-start|document-root/);
    assert.equal(ui.run("preparation.deliveries[0].trace.result"), "success");
    assert.match(output, /응답 처리 완료/u);
  }
});
test("a stored response stays visibly unfinished while acknowledgement is pending", async () => {
  const state = prepared();
  state.preparation.diagnostics = { exactConversation: true, canRecover: true, tabId: 8, pageReachable: true };
  state.preparation.deliveries = [{
    deliveryId: "d1", preparationId: "p1", sessionId: "s1", state: "RESPONSE_COMPLETED",
    processingState: "ACK_PENDING", response: { rawText: "stored raw response", packet: { type: "REQUIREMENTS_PROPOSAL", questions: [], items: [] } },
    validation: { status: "CONFIRMED", checks: [] },
  }];
  const ui = await dashboard(state);
  const output = renderedText(ui.elements.get("preparationDiagnosticsBody"));
  assert.match(output, /응답 검증·저장 완료 · 전송 정리 확인 필요/u);
  assert.doesNotMatch(output, /응답 처리 완료 · 성공 trace 보존됨/u);
  assert.doesNotMatch(output, /응답 수신·전송 종료 확인됨/u);
  assert.match(output, /진단 로그 내보내기/u);
  assert.doesNotMatch(output, /stored raw response/u);
  assert.equal(ui.run("preparation.deliveries[0].response.rawText"), "stored raw response");
});
test("preparation refresh preserves the reply draft and controls while closure awaits ACK", async () => {
  const state = prepared(), context = state.preparation;
  context.lifecycle = "ACTIVE";
  const delivery = {
    deliveryId:"d1", preparationId:"p1", sessionId:"s1", state:"RESPONSE_COMPLETED",
    processingState:"ACK_PENDING", response:{rawText:"stored reply"},
  };
  context.deliveries = [delivery];
  const ui = await dashboard(state);
  const field = ui.elements.get("proposalFeedback");
  const recoveryButton = ui.run('preparationRecovery.buttons.get("web.reconcile").button');
  field.value = "한글 초안";
  field.selectionStart = 1;
  field.selectionEnd = 3;
  ui.context.document.activeElement = field;
  delivery.cancelRequestedAt = "2026-11-24T00:00:00Z";
  await ui.run("refresh()");
  assert.equal(ui.elements.get("preparationResponseState").textContent, "저장됨");
  assert.equal(ui.elements.get("preparationAckState").textContent, "대기");
  assert.equal(ui.elements.get("preparationClosureState").textContent, "요청 보류");
  assert.equal(ui.elements.get("preparationTabState").textContent, "종료 전");
  assert.match(ui.elements.get("preparationOutcomeNext").textContent, /보류된 종료/u);
  assert.equal(ui.elements.get("reconcilePreparationOutcome").hidden, true);
  assert.equal(ui.elements.get("proposalFeedback"), field);
  assert.equal(ui.context.document.activeElement, field);
  assert.deepEqual([field.value, field.selectionStart, field.selectionEnd], ["한글 초안", 1, 3]);
  assert.equal(ui.run('preparationRecovery.buttons.get("web.reconcile").button'), recoveryButton);
  assert.ok(ui.calls.every(item => item.body === null || item.url === "/api/dashboard/session"));

  Object.assign(delivery, {state:"ACKNOWLEDGED", processingState:"COMPLETE"});
  context.lifecycle = "ABANDONED";
  context.webSession.activeDeliveryId = null;
  state.workflow = {...state.workflow, stage:"START", state:"START_IDLE"};
  state.commandCapabilities = [];
  context.tabCleanup = {deliveryId:"older-delivery", status:"CLOSED"};
  await ui.run("refresh()");
  assert.equal(ui.elements.get("preparationAckState").textContent, "확인 완료");
  assert.equal(ui.elements.get("preparationClosureState").textContent, "종료됨");
  assert.equal(ui.elements.get("preparationTabState").textContent, "미확인");
  context.tabCleanup = {deliveryId:"d1", status:"CLOSED"};
  await ui.run("refresh()");
  assert.equal(ui.elements.get("preparationTabState").textContent, "닫힘 확인");
});
test("reconcile sends exact identity and never follows with a proposal", async () => {
  const ui = await dashboard(prepared());
  await ui.run('webSessionCommand("web.reconcile")');
  const calls = ui.calls.filter((call) => call.url === "/api/preparations/web");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.sessionId, "s1");
  assert.equal(calls[0].body.deliveryId, "d1");
  assert.equal(calls[0].body.preparationId, "p1");
  assert.equal(calls[0].body.expectedVersion, 3);
  assert.equal(ui.calls.some((call) => call.url.includes("proposal")), false);
});
test("timeout inspects request outcome and prevents duplicate reply", async () => {
  const ui = await dashboard(prepared(), async () => { throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); });
  ui.elements.get("proposalFeedback").value = "채팅";
  await ui.elements.get("reviseRequirements").listeners.click();
  await ui.elements.get("reviseRequirements").listeners.click();
  assert.equal(ui.calls.filter((call) => call.url.endsWith("/reply")).length, 1);
  assert.ok(ui.calls.some((call) => call.url === "/api/state?requestId=request-1"));
  assert.equal(ui.elements.get("reviseRequirements").disabled, true);
});
test("missing server workflow fails closed without constructing a preparation", async () => {
  const ui = await dashboard({ runs: [], preflight: {}, commandCapabilities: ["preparation.start"] });
  assert.equal(ui.elements.get("planRun").disabled, true);
  assert.match(ui.elements.get("connectionNotice").textContent, /상태 응답 해석 실패 · 기술 진단을 확인하세요/u);
});
registerTabSelectionTests({ dashboard, prepared });

test("an initial binding failure displays the original error and holds the request until explicit cancellation", async () => {
  const state = prepared();
  state.workflow = { stage: "START", state: "WEB_BLOCKED", preparationId: "p1", preparationVersion: 3 };
  Object.assign(state.preparation, { state: "WEB_BLOCKED", lifecycle: "ACTIVE", error: {
    code: "UI_CONTRACT_CHANGED", message: "ChatGPT composer is unavailable in the bound conversation.",
    details: { flow: "ROOT_BOOTSTRAP_V2", stage: "LOAD", extensionVersion: "0.2.2", tabId: 19 },
  } });
  state.commandCapabilities = ["preparation.cancel", "web.inspect"];
  const mutations = [];
  const ui = await dashboard(state, async (url) => { mutations.push(url); return state; });
  assert.equal(ui.elements.get("startProgress").hidden, false);
  assert.equal(ui.elements.get("startProgress").attributes.role, "alert");
  assert.equal(ui.elements.get("startProgress").classList.contains("error"), true);
  assert.equal(ui.elements.get("startProgressTitle").textContent, "ChatGPT 요청에 실패했습니다");
  assert.match(ui.elements.get("startProgressDetail").textContent, /UI_CONTRACT_CHANGED: ChatGPT composer is unavailable/u);
  assert.match(ui.elements.get("startReason").textContent, /현재 준비 요청이 실패했습니다/u);
  assert.doesNotMatch(ui.elements.get("startReason").textContent, /"stage":"LOAD"/u);
  assert.equal(ui.run("preparation.error.details.stage"), "LOAD");
  assert.equal(ui.elements.get("planRun").disabled, true);
  assert.equal(ui.elements.get("newRun").disabled, true);
  assert.equal(ui.elements.get("objective").readOnly, true);
  assert.equal(ui.elements.get("cancelInitialPreparation").hidden, false);
  assert.equal(ui.elements.get("cancelInitialPreparation").disabled, false);
  await ui.run("refresh()");
  assert.equal(ui.elements.get("startProgress").hidden, false);
  assert.deepEqual(mutations, []);
});
test("approval is a single mutation carrying the canonical version", async () => {
  const state = prepared();
  state.workflow.state = "AGREEMENT_READY";
  state.commandCapabilities = ["preparation.approve"];
  const ui = await dashboard(state);
  await ui.elements.get("projectForm").listeners.submit({ preventDefault() {} });
  assert.deepEqual(ui.calls.filter((call) => call.url.startsWith("/api/preparations")), [
    { url: "/api/preparations/p1/approve", body: { requestId: "request-1", expectedVersion:state.workflow.preparationVersion } },
  ]);
});
test("blank conversation URL starts at the ChatGPT root and keeps automatic approval intent", async () => {
  const state = { workflow: { stage: "START", state: "START_IDLE" }, preparation: null,
    run: null, runs: [], preflight: { checks: { extensionAuthenticated: true } },
    runtimeAvailability:{ ready:true }, commandCapabilities: ["preparation.start"] };
  const ui = await dashboard(state);
  ui.elements.get("objective").value = "Make a page";
  ui.elements.get("startRoot").value = "C:/project";
  ui.elements.get("autoApprovePreparation").checked = true;
  ui.elements.get("structuredCodeChange").checked = true;
  await ui.run("beginPreparation()");
  assert.deepEqual(ui.calls.find((call) => call.url === "/api/preparations").body, {
    objective: "Make a page", targetRoot: "C:/project", conversationUrl: "https://chatgpt.com/",
    autoApproveOnReady: true,
    structuredCodeChange: true,
    acceptPlainTextDiscussion: false,
    reviewers:{
      JUDGE:{ provider:"CHATGPT_WEB" },
      CRITIC:{ provider:"CHATGPT_WEB" },
    },
    reuseProjectConversation:false, requestId: "request-1",
  });
});
test("a saved project conversation is selected for the same folder and can be explicitly replaced", async () => {
  const state = { workflow:{ stage:"START", state:"START_IDLE" }, preparation:null, run:null, runs:[],
    preflight:{ checks:{ extensionAuthenticated:true } }, runtimeAvailability:{ ready:true }, commandCapabilities:["preparation.start"],
    projectConversations:[{ targetRoot:"C:/project", conversationUrl:"https://chatgpt.com/c/project-thread",
      conversationId:"project-thread", updatedAt:"2026-09-25T00:00:00Z" }] };
  const ui = await dashboard(state);
  ui.elements.get("objective").value = "Next feature";
  ui.elements.get("startRoot").value = "C:/project";
  ui.elements.get("startRoot").listeners.input();
  assert.equal(ui.elements.get("projectConversationPanel").hidden, false);
  assert.equal(ui.elements.get("reuseProjectConversation").checked, true);
  assert.equal(ui.elements.get("conversationUrl").value, "https://chatgpt.com/c/project-thread");
  await ui.run("beginPreparation()");
  const first = ui.calls.find((item) => item.url === "/api/preparations");
  assert.equal(first.body.reuseProjectConversation, true);
  assert.equal(first.body.conversationUrl, "https://chatgpt.com/c/project-thread");
  ui.elements.get("startRoot").value = "C:/other-project";
  ui.elements.get("startRoot").listeners.input();
  assert.equal(ui.elements.get("projectConversationPanel").hidden, true);
  assert.equal(ui.elements.get("conversationUrl").value, "");
  ui.elements.get("startRoot").value = "C:/project";
  ui.elements.get("startRoot").listeners.input();
  assert.equal(ui.elements.get("reuseProjectConversation").checked, true);
  ui.elements.get("reuseProjectConversation").checked = false;
  ui.elements.get("reuseProjectConversation").listeners.input();
  assert.equal(ui.elements.get("conversationUrl").value, "");
  assert.equal(ui.elements.get("conversationUrl").readOnly, false);
});
test("automatic approval survives UI reload and does not resend after an attempt", async () => {
  const state = prepared(), storage = new Map();
  state.workflow.state = "AGREEMENT_READY";
  state.preparation.lifecycle = "ACTIVE";
  state.preparation.autoApproveOnReady = true;
  state.preparation.agreement = { status: "READY", unresolvedQuestions: [], requirements: [] };
  state.preparation.deliveries = [{}];
  state.commandCapabilities = ["preparation.approve"];
  const first = await dashboard(state, async () => ({}), storage);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(first.calls.filter((call) => call.url.endsWith("/approve")).length, 1);
  const reloaded = await dashboard(state, async () => ({}), storage);
  assert.equal(reloaded.calls.filter((call) => call.url.endsWith("/approve")).length, 0);
});

test("history search and status filter narrow the sidebar without changing the selected project view", async () => {
  const state = { workflow:{ stage:"START", state:"START_IDLE" }, preparation:null, run:null,
    preflight:{ checks:{ extensionAuthenticated:true } }, commandCapabilities:["preparation.start"],
    runs:[
      { runId:"alpha", version:1, phase:"WORKER_RUNNING", objective:"Alpha chat", targetRoot:"C:/work/one" },
      { runId:"beta", version:1, phase:"HOLD", objective:"Beta settings", targetRoot:"C:/work/two" },
      { runId:"done", version:1, phase:"APPLIED", objective:"Release", targetRoot:"C:/work/one" },
      { runId:"archived", version:2, phase:"APPLIED", objective:"Old release", targetRoot:"C:/work/one", archivedAt:"2026-09-01T00:00:00Z" },
    ] };
  const storage = new Map();
  const ui = await dashboard(state, undefined, storage);
  assert.match(ui.elements.get("historyFilterSummary").textContent, /전체 3건 · 보관 1건/u);
  assert.match(renderedText(ui.elements.get("runList")), /Alpha chat/u);
  assert.match(renderedText(ui.elements.get("runList")), /Beta settings/u);
  assert.doesNotMatch(renderedText(ui.elements.get("runList")), /Old release/u);
  ui.run('selectProject("C:/work/one")');
  assert.equal(ui.elements.get("projectOverview").hidden, false);

  ui.elements.get("historySearch").value = "beta";
  ui.elements.get("historySearch").listeners.input();
  assert.doesNotMatch(renderedText(ui.elements.get("runList")), /Alpha chat/u);
  assert.match(renderedText(ui.elements.get("runList")), /Beta settings/u);
  assert.equal(ui.elements.get("projectOverview").hidden, false, "sidebar filtering must not close the main project view");
  assert.equal(storage.get("bridge.history.query"), "beta");

  ui.elements.get("historySearch").value = "";
  ui.elements.get("historySearch").listeners.input();
  ui.elements.get("historyStatusFilter").value = "ATTENTION";
  ui.elements.get("historyStatusFilter").listeners.change();
  assert.match(renderedText(ui.elements.get("runList")), /Beta settings/u);
  assert.doesNotMatch(renderedText(ui.elements.get("runList")), /Release/u);
  assert.match(ui.elements.get("historyFilterSummary").textContent, /3건 중 1건 표시/u);
  assert.equal(storage.get("bridge.history.scope"), "ATTENTION");
  ui.elements.get("historyClearFilters").listeners.click();
  assert.match(ui.elements.get("historyFilterSummary").textContent, /전체 3건 · 보관 1건/u);
  ui.elements.get("historyStatusFilter").value = "ARCHIVED";
  ui.elements.get("historyStatusFilter").listeners.change();
  assert.match(renderedText(ui.elements.get("runList")), /Old release/u);
  assert.doesNotMatch(renderedText(ui.elements.get("runList")), /Release/u);
  assert.match(ui.elements.get("historyFilterSummary").textContent, /1건 중 1건 표시/u);
});

for (const [stage, state] of [["START", "START_IDLE"], ["WORK", "WORKER_RUNNING"],
  ["WORK", "HOLD"], ["WORK", "RECOVERY_REQUIRED"], ["RESULT", "AWAITING_APPLY"]]) {
  test(`fresh UI restores ${stage}/${state} using only the server snapshot`, async () => {
    const run = stage === "START" ? null : { runId: "r1", version: 7, phase: state, objective: "테스트 작업" };
    const workflow = run ? workflowForRun(run) : { stage: "START", state: "START_IDLE" };
    assert.equal(workflow.stage, stage);
    assert.equal(workflow.state, state);
    const snapshot = { workflow,
      preparation: null, run, runs: run ? [run] : [], preflight: {}, commandCapabilities: [] };
    // Each load has a new VM and no retained selection, draft or local storage.
    for (let load = 0; load < 2; load++) {
      const ui = await dashboard(snapshot);
      assert.equal(ui.elements.get("connectionNotice").textContent, "");
      assert.equal(ui.elements.get("startPanel").hidden, stage !== "START");
      assert.equal(ui.elements.get("projectPanel").hidden, true);
      assert.equal(ui.elements.get("runPanel").hidden, stage === "START");
      if (run) {
        assert.equal(ui.elements.get("runObjective").textContent, "테스트 작업");
        assert.equal(ui.elements.get("runStatus").textContent, {WORKER_RUNNING:"구현·수정 중",HOLD:"확인 필요",
          RECOVERY_REQUIRED:"복구 확인 필요",AWAITING_APPLY:"감사 통과·적용 대기"}[state]);
        assert.equal(ui.elements.get("runPanel").dataset.runId, run.runId);
        assert.equal(ui.run("snapshot.run.version"), run.version);
      }
      const step = { START: "stepCollect", WORK: "stepWork", RESULT: "stepResult" }[stage];
      assert.equal(ui.elements.get(step).attributes["aria-current"], "step");
      assert.deepEqual(ui.calls.map((call) => call.url), ["/api/dashboard/session", "/api/state"]);
    }
  });
}
test("the UI rejects RESULT for recoverable work states", () => {
  for (const phase of ["HOLD", "RECOVERY_REQUIRED"]) {
    assert.throws(() => normalizeDashboardState({ workflow: { stage: "RESULT", state: phase },
      run: { runId: "r1", version: 1, phase }, runs: [], commandCapabilities: [] }),
    /workflow.state is invalid/);
  }
});
test("recovery diagnosis uses run identity, shows observations, and cannot bypass discard confirmation", async () => {
  const run = { runId: "r1", version: 7, phase: "RECOVERY_REQUIRED", objective: "작업" };
  const state = { workflow: workflowForRun(run), run, runs: [run], preparation: null,
    preflight: {}, commandCapabilities: ["run.reconcile", "run.abandon"] };
  const ui = await dashboard(state, async () => ({ payload: {
    runId: "r1", classification: "RECOVERY_REQUIRED", observations: [{ source: "controller", stage: "RECOVERY_REQUIRED" }],
    allowedActions: ["run.abandon"], readOnly: true,
  } }));
  assert.equal(ui.elements.get("reconcileRun").disabled, false);
  assert.equal(ui.elements.get("abandonRun").disabled, true);
  await ui.elements.get("reconcileRun").listeners.click();
  assert.deepEqual(ui.calls.filter((call) => call.url === "/api/commands"), [{
    url: "/api/commands", body: { type: "run.reconcile", requestId: "request-1",
      payload: { runId: "r1", expectedVersion: 7 } },
  }]);
  assert.match(ui.elements.get("reconcileResult").textContent, /RECOVERY_REQUIRED/);
  assert.match(ui.elements.get("reconcileResult").textContent, /진단 로그 내보내기/);
  assert.match(ui.run("JSON.stringify(latestRunDiagnostic)"), /controller/);
  assert.equal(ui.elements.get("abandonRun").disabled, true);
  ui.elements.get("recoveryConfirm").checked = true;
  ui.elements.get("recoveryConfirm").listeners.input();
  assert.equal(ui.elements.get("abandonRun").disabled, false);
});

function stateFor(run, capabilities) {
  return { workflow: workflowForRun(run), run, runs: [run], preparation: null,
    preflight: { checks: { extensionAuthenticated: true } }, commandCapabilities: capabilities,
    events: [], messages: [], assessments: [], findings: [], evidence: [] };
}

registerFixedScopeTests({dashboard,stateFor});

import {registerAsyncBoundaryTests} from '../helpers/async-boundary-regressions.js';
registerAsyncBoundaryTests({dashboard});
