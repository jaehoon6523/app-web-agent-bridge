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
  await ui.run("beginPreparation()");
  assert.deepEqual(ui.calls.find((call) => call.url === "/api/preparations").body, {
    objective: "Make a page", targetRoot: "C:/project", conversationUrl: "https://chatgpt.com/",
    autoApproveOnReady: true,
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

test("[데이터 전달/렌더링] normalized id/status reaches snapshot, DOM and command identity without losing response fields", async () => {
  const run = { runId:"A", phase:"WORKER_RUNNING", version:3, objective:"작업 A", extensionField:{retained:true} };
  const state = stateFor(run, ["run.stop"]);
  state.run = { ...run, id:"A", status:run.phase };
  delete state.run.runId; delete state.run.phase;
  state.extensionField = {retained:true};
  const ui = await dashboard(state);
  assert.equal(ui.run("snapshot.run.runId"), "A", "[데이터 전달] snapshot.run.runId 기대=A");
  assert.equal(ui.run("snapshot.run.phase"), "WORKER_RUNNING", "[데이터 전달] snapshot.run.phase 기대=WORKER_RUNNING");
  assert.equal(ui.run("snapshot.run.version"), 3);
  assert.equal(ui.run("snapshot.extensionField.retained && snapshot.run.extensionField.retained"), true);
  assert.equal(ui.elements.get("runObjective").textContent, "작업 A");
  assert.equal(ui.elements.get("runStatus").textContent, "구현·수정 중", "[데이터 렌더링] #runStatus 기대=구현·수정 중");
  assert.equal(ui.run("workflow.runId"), "A");
  await ui.run('command("run.stop")');
  const sent = ui.calls.find(call => call.url === "/api/commands");
  assert.equal(sent.body.payload.runId, "A");
  assert.equal(sent.body.payload.expectedVersion, 3);
});

test("[데이터 로드] selected request rejects a coherent response for another run before display or commands", async () => {
  const state = stateFor({runId:"A",version:3,phase:"WORKER_RUNNING",objective:"작업 A"}, ["run.stop"]);
  const ui = await dashboard(state);
  state.run = {runId:"B",version:2,phase:"APPLIED",objective:"작업 B"};
  state.workflow = workflowForRun(state.run);
  ui.run('selected = "A"');
  await ui.run("refresh()");
  assert.equal(ui.calls.at(-1).url, "/api/state?runId=A");
  assert.equal(ui.run("connected"), false, "[데이터 로드] runId 기대=A, 실제=B를 차단해야 함");
  assert.equal(ui.run("snapshot.run.runId"), "A");
  assert.equal(ui.elements.get("stopRun").disabled, true);
  assert.notEqual(ui.elements.get("runObjective").textContent, "작업 B");
});

test("Studio shell preserves Explorer rows and restores Inspector scroll per selected run", async () => {
  const first = {runId:"studio-first",phase:"WORKER_RUNNING",version:3,objective:"첫 작업",targetRoot:"C:/project"};
  const second = {runId:"studio-second",phase:"FAILED",version:5,objective:"둘째 작업",targetRoot:"C:/project"};
  const state = stateFor(first, []);
  state.runs = [first, second];
  const ui = await dashboard(state);
  const list = ui.elements.get("runList");
  const scroll = ui.elements.get("studioInspectorScroll");
  await ui.run("refresh()");
  const group = list.children[0];
  scroll.scrollTop = 120;
  first.version++;
  state.workflow = workflowForRun(first);
  await ui.run("refresh({background:true})");
  assert.equal(list.children[0],group);
  assert.equal(scroll.scrollTop,120);
  state.run = second;
  state.workflow = workflowForRun(second);
  await ui.run("refresh()");
  assert.equal(ui.elements.get("studioContextIdentity").textContent,second.runId);
  assert.equal(scroll.scrollTop,0);
  scroll.scrollTop = 88;
  state.run = first;
  state.workflow = workflowForRun(first);
  await ui.run("refresh()");
  assert.equal(ui.elements.get("studioContextIdentity").textContent,first.runId);
  assert.equal(scroll.scrollTop,120);
});

test("[로딩 연결] changing selection blocks commands immediately and a failed B read never displays A as B", async () => {
  const state = stateFor({runId:"A",version:3,phase:"WORKER_RUNNING",objective:"작업 A"}, ["run.stop"]);
  const ui = await dashboard(state);
  let rejectRead;
  ui.context.fetch = (url) => new Promise((resolve, reject) => { rejectRead = reject; });
  ui.run('selected = "B"');
  const pending = ui.run("refresh()");
  assert.equal(ui.run("connected"), false, "[로딩 연결] LOADING 중 변경 명령 차단");
  assert.equal(ui.elements.get("runPanel").hidden, true);
  rejectRead(new TypeError("controlled network failure"));
  await pending;
  assert.equal(ui.run("connected"), false);
  assert.equal(ui.elements.get("runPanel").hidden, true);
  assert.equal(ui.elements.get("stopRun").disabled, true);
  assert.match(ui.elements.get("connectionNotice").textContent, /상태 조회 실패|서버 응답 없음/u);
});

function withAvailableReviewers(state) {
  state.reviewerRuntimes = {
    JUDGE:{ availability:"AVAILABLE", provider:"CHATGPT_WEB" },
    CRITIC:{ availability:"AVAILABLE", provider:"CHATGPT_WEB" },
  };
  return state;
}

test("project view groups tasks, surfaces pending action, and opens the selected task", async () => {
  const active = { runId:"active", version:4, phase:"AWAITING_APPLY", objective:"Add greeting",
    projectRef:{ targetRoot:"C:/project" }, createdAt:"2026-09-25T00:00:00Z", updatedAt:"2026-09-25T01:00:00Z" };
  const state = stateFor(active, ["code.apply"]);
  state.runs = [
    { runId:"old", phase:"APPLIED", objective:"Initial app", targetRoot:"C:/project", createdAt:"2026-09-24T00:00:00Z" },
    { ...active, targetRoot:"C:/project", parentRunId:"old" },
    { runId:"archived-child", phase:"APPLIED", objective:"Old branch", targetRoot:"C:/project",
      parentRunId:"old", archivedAt:"2026-09-24T12:00:00Z" },
  ];
  const storage = new Map();
  const ui = await dashboard(state, undefined, storage);
  ui.run('selectProject("C:/project")');
  assert.equal(ui.elements.get("projectOverview").hidden, false);
  assert.match(ui.elements.get("overviewSummary").textContent, /기록 2건 · 확인할 작업 1건/);
  assert.equal(ui.elements.get("newProjectTask").disabled, true);
  assert.equal(ui.elements.get("openProjectBlocker").hidden, false);
  assert.match(renderedText(ui.elements.get("overviewTasks")), /검토 통과 · 적용 대기/u);
  assert.match(renderedText(ui.elements.get("overviewTasks")), /이어짐: Initial app/u);
  assert.match(renderedText(ui.elements.get("overviewTasks")), /후속 작업 2건/u);
  assert.equal(storage.get("bridge.project.view"), "C:/project");
  await ui.elements.get("openProjectBlocker").listeners.click();
  assert.equal(ui.elements.get("projectOverview").hidden, true);
  assert.equal(ui.elements.get("runPanel").hidden, false);
  assert.equal(ui.run("selected"), "active");
});

test("project action starts a new task in its folder after the previous run closes", async () => {
  const done = { runId:"done", version:3, phase:"APPLIED", objective:"Initial app",
    projectRef:{ targetRoot:"C:/project" } };
  const state = stateFor(done, []);
  state.runs = [{ runId:"done", phase:"APPLIED", objective:"Initial app", targetRoot:"C:/project" }];
  const ui = await dashboard(state);
  ui.run('selectProject("C:/project")');
  assert.equal(ui.elements.get("newProjectTask").disabled, false);
  state.workflow = { stage:"START", state:"START_IDLE" }; state.run = null;
  state.commandCapabilities = ["preparation.start"];
  await ui.elements.get("newProjectTask").listeners.click();
  assert.equal(ui.elements.get("projectOverview").hidden, true);
  assert.equal(ui.elements.get("startPanel").hidden, false);
  assert.equal(ui.elements.get("startRoot").value, "C:/project");
  assert.equal(ui.elements.get("objective").value, "");
});

test("continue applied task sends its identity and shows the new approval boundary", async () => {
  const done = { runId:"applied-1", version:4, phase:"APPLIED", objective:"Initial app",
    projectRef:{ targetRoot:"C:/project" } };
  const state = stateFor(done, []);
  const ui = await dashboard(state);
  assert.equal(ui.elements.get("continueProject").disabled, false);
  // The next GET must observe START readiness before refresh captures its response.
  state.workflow = { stage:"START", state:"START_IDLE" }; state.run = null;
  state.runtimeAvailability = { ready:true };
  state.commandCapabilities = ["preparation.start"];
  await ui.elements.get("continueProject").listeners.click();
  assert.equal(ui.elements.get("planRun").disabled, false);
  assert.equal(ui.run("followUpSource?.runId"), "applied-1");
  assert.match(ui.elements.get("followUpSource").textContent, /Initial app · 새 부탁과 요구사항은 다시 승인/u);
  ui.elements.get("objective").value = "Add settings";
  await ui.elements.get("startForm").listeners.submit({ preventDefault() {} });
  const sent = ui.calls.find((call) => call.url === "/api/preparations");
  assert.equal(sent.body.followUpRunId, "applied-1");
  assert.equal(sent.body.targetRoot, "C:/project");
});
test("reopened follow-up preparation shows its source and still requires fresh approval", async () => {
  const state = prepared();
  state.preparation.followUp = { runId:"applied-1", objective:"Initial app", candidateId:"candidate-1" };
  const ui = await dashboard(state);
  assert.match(ui.elements.get("planningFollowUp").textContent, /Initial app · 요구사항은 이번에 다시 승인/u);
  assert.equal(ui.elements.get("saveProject").disabled, true);
});
for (const action of ["continueProject", "newProjectTask"]) {
  test(`${action} initializes the draft before a newer refresh exposes START`, {timeout:2000}, async () => {
    const done = { runId:"applied-1", version:4, phase:"APPLIED", objective:"Initial app",
      projectRef:{targetRoot:"C:/project"} };
    const state = stateFor(done, []);
    state.runs = [{...done, targetRoot:"C:/project"}];
    const ui = await dashboard(state);
    if (action === "newProjectTask") ui.run('selectProject("C:/project")');
    state.workflow = {stage:"START", state:"START_IDLE"}; state.run = null;
    state.runtimeAvailability = {ready:true}; state.commandCapabilities = ["preparation.start"];
    const fetch = ui.context.fetch;
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    let first = true;
    ui.context.fetch = async (...args) => {
      const delay = first; first = false;
      const result = await fetch(...args);
      if (delay) await pending;
      return result;
    };
    const click = ui.elements.get(action).listeners.click();
    await ui.run("refresh()");
    try {
      assert.equal(ui.elements.get("startPanel").hidden, false);
      assert.equal(ui.elements.get("startRoot").value, "C:/project");
      ui.elements.get("objective").value = "Typed after START became visible";
    } finally { release(); await click; }
    assert.equal(ui.elements.get("objective").value, "Typed after START became visible");
    assert.equal(ui.elements.get("startRoot").value, "C:/project");
    assert.equal(ui.calls.some(call => call.url.startsWith("/api/preparations")), false);
  });
  for (const destination of action === "continueProject" ? ["project", "run"] : ["project"]) {
  test(`${action} leaves the other ${destination} and clears its old source`, async () => {
    const done = {runId:"applied-1",version:4,phase:"APPLIED",objective:"Initial app",
      projectRef:{targetRoot:"C:/project"}};
    const state = stateFor(done, []);
    state.runs = [{...done,targetRoot:"C:/project"}, {...done,runId:"other",targetRoot:"C:/other"}];
    const ui = await dashboard(state);
    if (action === "newProjectTask") ui.run('selectProject("C:/project")');
    let release;
    const fetch = ui.context.fetch;
    const pending = new Promise(resolve => { release = resolve; });
    ui.context.fetch = async (...args) => { const result = await fetch(...args); await pending; return result; };
    let focused = 0;
    ui.elements.get("objective").focus = () => { focused++; };
    state.workflow = {stage:"START",state:"START_IDLE"}; state.run = null;
    const click = ui.elements.get(action).listeners.click();
    if (destination === "project") ui.run('selectProject("C:/other")');
    else { state.run={...done,runId:"other",projectRef:{targetRoot:"C:/other"}}; state.workflow=workflowForRun(state.run); ui.run('openRun("other")'); }
    assert.equal(ui.run("followUpSource"), null);
    release(); await click;
    if (destination === "project") assert.equal(ui.run("projectViewRoot"), "C:/other");
    else { await ui.run("refresh()"); assert.equal(ui.run("selected"), "other"); }
    assert.equal(ui.elements.get("startPanel").hidden, true);
    assert.equal(focused, 0);
    assert.equal(ui.run("followUpSource"), null);
    assert.equal(ui.elements.get("followUpSource").hidden, true);
  });
  }
  for (const edit of action === "newProjectTask" ? ["none", "objective", "reuse-selection"] : ["none"]) {
  test(`${action} preserves the ${edit === "none" ? "previous" : "edited"} draft and its view on read failure`, async () => {
    const done = {runId:"applied-1",version:4,phase:"APPLIED",objective:"Initial app",
      projectRef:{targetRoot:"C:/project"}};
    const state = stateFor(done, []);
    state.runs = [{...done,targetRoot:"C:/project"}];
    state.projectConversations = [
      {targetRoot:"C:/project",conversationId:"saved",conversationUrl:"https://chatgpt.com/c/saved"},
      {targetRoot:"C:/draft",conversationId:"draft",conversationUrl:"https://chatgpt.com/c/draft"},
    ];
    if (action === "newProjectTask") { state.workflow = {stage:"START",state:"START_IDLE"}; state.run = null; }
    const ui = await dashboard(state);
    if (action === "newProjectTask") ui.run('selectProject("C:/project")');
    const previous = {startRoot:"C:/draft",objective:"Existing unsent draft",conversationUrl:"https://chatgpt.com/c/draft"};
    for (const [id,value] of Object.entries(previous)) ui.elements.get(id).value = value;
    ui.run("render()");
    ui.elements.get("judgeReviewerProvider").value = "CLAUDE_WEB";
    ui.elements.get("criticReviewerProvider").value = "CLAUDE_WEB";
    const previousView={selected:ui.run("selected"),view:ui.run("requestedView")};
    let reject;
    ui.context.fetch = () => new Promise((resolve,fail) => { reject=fail; });
    const click=ui.elements.get(action).listeners.click();
    if (edit === "objective") ui.elements.get("objective").value="Typed while the read was pending";
    if (edit === "reuse-selection") {
      ui.elements.get("reuseProjectConversation").checked=false; ui.elements.get("reuseProjectConversation").listeners.input();
      ui.elements.get("conversationUrl").value="https://chatgpt.com/c/saved";
    }
    if (edit !== "none") ui.elements.get("startForm").listeners.input?.();
    reject(new TypeError("Injected state read failure")); await click;
    const expected=edit === "none" ? previous : {startRoot:"C:/project",objective:edit === "objective" ? "Typed while the read was pending" : "",conversationUrl:"https://chatgpt.com/c/saved"};
    for (const [id,value] of Object.entries(expected)) assert.equal(ui.elements.get(id).value,value,id);
    assert.equal(ui.run("followUpSource"), null);
    assert.deepEqual({selected:ui.run("selected"),view:ui.run("requestedView")}, edit === "none" ? previousView : {selected:"",view:"start"});
    assert.equal(ui.elements.get("judgeReviewerProvider").value, edit === "none" ? "CLAUDE_WEB" : "CHATGPT_WEB");
    assert.equal(ui.elements.get("criticReviewerProvider").value, edit === "none" ? "CLAUDE_WEB" : "CHATGPT_WEB");
    assert.equal(ui.elements.get("startPanel").hidden, edit === "none");
    assert.equal(ui.run("projectViewRoot"), edit === "none" && action === "newProjectTask" ? "C:/project" : null);
    if (edit === "reuse-selection") assert.equal(ui.elements.get("reuseProjectConversation").checked,false);
    assert.equal(ui.elements.get("planRun").disabled,true);
    assert.equal(ui.elements.get("startForm").listeners.input,undefined);
    assert.equal(ui.calls.some(call => call.url.startsWith("/api/preparations")),false);
  });
  }
}
test("a failed project draft read cannot restore a project the user left", async () => {
  const done = {runId:"applied-1",version:4,phase:"APPLIED",objective:"Initial app",
    projectRef:{targetRoot:"C:/project"}};
  const state = stateFor(done, []);
  state.runs = [{...done,targetRoot:"C:/project"}, {...done,runId:"other",targetRoot:"C:/other"}];
  const ui = await dashboard(state);
  ui.run('selectProject("C:/project")');
  let reject;
  ui.context.fetch = () => new Promise((resolve,fail) => { reject = fail; });
  const click = ui.elements.get("newProjectTask").listeners.click();
  ui.run('selectProject("C:/other")');
  reject(new TypeError("Injected state read failure")); await click;
  assert.equal(ui.run("projectViewRoot"),"C:/other");
});
test("follow-up task can reopen its available source; deleted source stays labelled", async () => {
  const run = { runId:"next", version:2, phase:"APPLIED", objective:"Settings",
    projectRef:{ targetRoot:"C:/project" }, followUp:{ runId:"first", objective:"Initial app" } };
  const state = stateFor(run, []);
  const ui = await dashboard(state);
  assert.equal(ui.elements.get("openFollowUp").disabled, true);
  assert.match(ui.elements.get("runFollowUp").textContent, /first/u);
  state.runs.push({ runId:"first", phase:"APPLIED", objective:"Initial app", targetRoot:"C:/project" });
  await ui.run("refresh()");
  assert.equal(ui.elements.get("openFollowUp").disabled, false);
  await ui.elements.get("openFollowUp").listeners.click();
  assert.equal(ui.run("selected"), "first");
});

test("selected run exposes child tasks and archived applied runs cannot start a new continuation", async () => {
  const run = { runId:"first", version:4, phase:"APPLIED", objective:"Initial app",
    projectRef:{ targetRoot:"C:/project" } };
  const state = stateFor(run, []);
  state.runs = [
    { runId:"first", phase:"APPLIED", objective:"Initial app", targetRoot:"C:/project" },
    { runId:"second", phase:"APPLIED", objective:"Settings", targetRoot:"C:/project", parentRunId:"first" },
    { runId:"old-child", phase:"APPLIED", objective:"Old theme", targetRoot:"C:/project",
      parentRunId:"first", archivedAt:"2026-09-25T00:00:00Z" },
  ];
  const ui = await dashboard(state);
  assert.equal(ui.elements.get("runLineage").hidden,false);
  assert.match(ui.elements.get("runLineageSummary").textContent,/후속 작업 2건/u);
  assert.equal(ui.elements.get("runLineageChildren").children.length,2);
  state.run={...run,runId:"second",objective:"Settings"};
  state.workflow=workflowForRun(state.run);
  await ui.elements.get("runLineageChildren").children[0].listeners.click();
  await ui.run("refresh()");
  assert.equal(ui.run("selected"),"second");
  assert.equal(ui.elements.get("runObjective").textContent,"Settings");

  await ui.run('selected = "first"');
  state.run={...run,archivedAt:"2026-09-26T00:00:00Z"};
  state.workflow=workflowForRun(state.run);
  ui.run('selected = "first"');
  await ui.run("refresh()");
  assert.equal(ui.elements.get("runObjective").textContent,"Initial app");
  assert.equal(ui.elements.get("continueProject").hidden,true);
});

test("operator note records local context without using worker or reviewer messaging",async()=>{
  const run={runId:"run-note",version:8,phase:"AWAITING_APPLY",objective:"Greeting",
    candidate:{candidateId:"candidate-1"},
    operatorNotes:[{noteId:"note-old",actor:"LOCAL_AUTHENTICATED_USER",kind:"NOTE",
      text:"Check deployment separately.",phase:"HOLD",candidateId:"candidate-1",createdAt:"2026-09-26T00:00:00Z"}]};
  const state=stateFor(run,["run.note.add","code.apply"]);
  const ui=await dashboard(state,async(url,options)=>{
    const body=JSON.parse(options.body);
    if(body.type==="run.note.add")return{payload:{runId:body.payload.runId,status:"RECORDED",noteId:"note-new"}};
    return{payload:{}};
  });
  assert.equal(ui.elements.get("operatorNotePanel").hidden,false);
  assert.match(renderedText(ui.elements.get("operatorNoteList")),/Check deployment separately/u);
  ui.elements.get("operatorNoteKind").value="DECISION";
  ui.elements.get("operatorNoteText").value="Apply this candidate, but do not infer deployment success.";
  ui.elements.get("operatorNoteText").listeners.input();
  assert.equal(ui.elements.get("addOperatorNote").disabled,false);
  await ui.elements.get("addOperatorNote").listeners.click();
  assert.equal(ui.elements.get("operatorNoteText").value, "");
  const mutation=ui.calls.find((item)=>item.url==="/api/commands"&&item.body.type==="run.note.add");
  assert.deepEqual(mutation.body.payload,{
    runId:"run-note",expectedVersion:8,kind:"DECISION",
    text:"Apply this candidate, but do not infer deployment success.",
  });
  assert.equal(ui.calls.some((item)=>item.body?.type==="code.worker.intervene"),false);
  assert.equal(ui.calls.some((item)=>item.body?.type==="code.review.discuss"),false);
});

test("a held reviewer question accepts a human answer with the exact run and question identities", async () => {
  const run = { runId:"run-question", version:4, phase:"HOLD", objective:"Implement greeting",
    terminationReason:"USER_DECISION_REQUIRED", candidate:{ candidateId:"candidate-1" },
    missingInformation:[{ requestItemId:"question-1", status:"NEEDS_USER_DECISION", reason:"Which greeting?" }] };
  const state = withAvailableReviewers(stateFor(run, ["code.decision.reply"]));
  const ui = await dashboard(state, async () => ({ payload:{ status:"USER_DECISION_ACCEPTED" } }));
  assert.equal(ui.elements.get("decisionPanel").hidden, false);
  assert.equal(ui.elements.get("submitDecision").disabled, true);
  const answer = ui.elements.get("decisionQuestions").querySelectorAll("textarea")[0];
  assert.equal(answer.dataset.requestItemId, "question-1");
  answer.value = "Use the greeting already specified in R1.";
  answer.listeners.input();
  await ui.elements.get("submitDecision").listeners.click();
  const mutation = ui.calls.find((item) => item.url === "/api/commands");
  assert.equal(mutation.body.type, "code.decision.reply");
  assert.deepEqual(mutation.body.payload, { runId:"run-question", expectedVersion:4,
    responses:[{ requestItemId:"question-1", answer:"Use the greeting already specified in R1." }] });
});

test("reviewer independence status states verified and unverified boundaries without claiming model diversity",async()=>{
  const run={runId:"run-independence",version:7,phase:"AWAITING_APPLY",objective:"Greeting",
    worker:{provider:"codex"},reviews:[{reviewId:"review-1",reviewerIndependence:{
      contractVersion:1,roleSeparation:"VERIFIED",sessionSeparation:"VERIFIED",conversationSeparation:"VERIFIED",
      providerSeparation:"NOT_ENFORCED",modelIdentity:"UNOBSERVED",accountIsolation:"UNVERIFIED",
      round0PeerArtifacts:"NONE",crossReviewPeerArtifacts:"PUBLISHED_ONLY",
      bindings:[
        {role:"JUDGE",bindingId:"binding-judge",sessionId:"session-judge",conversationId:"judge",provider:"CHATGPT_WEB"},
        {role:"CRITIC",bindingId:"binding-critic",sessionId:"session-critic",conversationId:"critic",provider:"CHATGPT_WEB"},
      ],
    }}]};
  const state=stateFor(run,["code.apply"]);
  const ui=await dashboard(state);
  const status=ui.elements.get("reviewIndependenceStatus");
  assert.match(status.textContent,/역할·세션·대화 분리 확인/u);
  assert.match(status.textContent,/provider 분리 미보장/u);
  assert.match(status.textContent,/model identity 관측 불가/u);
  assert.match(status.textContent,/계정 격리 미검증/u);
});

for (const legacy of [false, true]) test(`settled audit exposes discussion from the ${legacy ? "legacy" : "current"} runtime contract`, async () => {
  const run = { runId:"run-chat", version:5, phase:"HOLD", objective:"Implement greeting",
    terminationReason:"REPORT_REPAIR_LIMIT", candidate:{ candidateId:"candidate-1" },
    conversationBindings:[
      { role:"JUDGE", provider:"CHATGPT_WEB", conversationUrl:"https://chatgpt.com/c/judge", conversationId:"judge", activeDeliveryId:null },
      { role:"CRITIC", provider:"CHATGPT_WEB", conversationUrl:"https://chatgpt.com/c/critic", conversationId:"critic", activeDeliveryId:null },
    ], reviewDiscussions:[] };
  const state = withAvailableReviewers(stateFor(run, ["code.review.discuss","code.review.retry","run.stop"]));
  if (legacy) {
    state.reviewerRuntime = state.reviewerRuntimes.JUDGE;
    delete state.reviewerRuntimes;
  }
  const ui = await dashboard(state, async (url, options) => {
    const body=JSON.parse(options.body);
    if(body.type==="code.review.discuss")return{payload:{status:"DELIVERED",discussionId:"discussion-1",role:body.payload.role,response:"Answer"}};
    return{payload:{}};
  });
  assert.equal(ui.elements.get("reviewDiscussionPanel").hidden,false);
  assert.equal(ui.elements.get("sendReviewDiscussion").disabled,true);
  ui.elements.get("reviewDiscussionRole").value="CRITIC";
  ui.elements.get("reviewDiscussionRole").listeners.change();
  ui.elements.get("reviewDiscussionText").value="What evidence is still weak?";
  ui.elements.get("reviewDiscussionText").listeners.input();
  if (legacy) {
    assert.equal(ui.elements.get("sendReviewDiscussion").disabled,true);
    ui.elements.get("reviewDiscussionRole").value="JUDGE";
    ui.elements.get("reviewDiscussionRole").listeners.change();
  }
  assert.equal(ui.elements.get("sendReviewDiscussion").disabled,false);
  await ui.elements.get("sendReviewDiscussion").listeners.click();
  const mutation=ui.calls.find((item)=>item.url==="/api/commands"&&item.body.type==="code.review.discuss");
  assert.deepEqual(mutation.body.payload,{runId:"run-chat",expectedVersion:5,role:legacy ? "JUDGE" : "CRITIC",text:"What evidence is still weak?"});
  assert.equal(ui.elements.get("retryRun").disabled,legacy);
  assert.match(ui.elements.get("reviewDiscussionStatus").textContent,/대화만으로 감사 판정은 바뀌지 않습니다/u);
});

test("ambiguous reviewer binding offers only controller-recorded tab choices before retry",async()=>{
  const run={runId:"run-rebind",version:6,phase:"HOLD",objective:"Greeting",
    terminationReason:"WEB_BINDING_REQUIRED",candidate:{candidateId:"candidate-1"},
    coordination:{phase:"WAITING_FOR_ROLE_BINDING",activeRole:"JUDGE",bindingCode:"AMBIGUOUS",
      bindingCandidates:[
        {tabId:41,windowId:1,provider:"CHATGPT_WEB",url:"https://chatgpt.com/c/judge"},
        {tabId:42,windowId:2,provider:"CHATGPT_WEB",url:"https://chatgpt.com/c/judge"},
      ]},
    conversationBindings:[
      {role:"JUDGE",provider:"CHATGPT_WEB",conversationUrl:"https://chatgpt.com/c/judge",conversationId:"judge",activeDeliveryId:null},
      {role:"CRITIC",provider:"CHATGPT_WEB",conversationUrl:"https://chatgpt.com/c/critic",conversationId:"critic",activeDeliveryId:null},
    ],reviewDiscussions:[]};
  const state=withAvailableReviewers(stateFor(run,["code.review.rebind","run.stop"]));
  const ui=await dashboard(state,async(url,options)=>{
    const body=JSON.parse(options.body);
    if(body.type==="code.review.rebind")return{payload:{status:"REBOUND",role:"JUDGE",tabId:body.payload.selectedTabId}};
    return{payload:{}};
  });
  assert.equal(ui.elements.get("reviewBindingRecoveryPanel").hidden,false);
  assert.equal(ui.elements.get("retryRun").disabled,true);
  const buttons=ui.elements.get("reviewBindingRecoveryCandidates").children;
  assert.equal(buttons.length,2);
  assert.match(buttons[0].textContent,/tab 41/u);
  await buttons[0].listeners.click();
  const mutation=ui.calls.find((item)=>item.url==="/api/commands"&&item.body.type==="code.review.rebind");
  assert.deepEqual(mutation.body.payload,{runId:"run-rebind",expectedVersion:6,role:"JUDGE",selectedTabId:41});
});

test("Studio filters Inspector evidence to the selected object's current candidate and keeps Apply available", async () => {
  const run = { runId:"studio-run", version:4, phase:"AWAITING_APPLY", objective:"Greeting",
    candidate:{ candidateId:"current", changedFiles:["hello.txt", "image.png", "é.txt", "missing.txt"] }, reviews:[{candidateId:"current", decision:"PASS",
      report:{assessments:[{requirementId:"R1", verdict:"SATISFIED", evidenceRefs:["patch", "old"]}]}}],
    requirements:{items:[{requirementId:"R1", required:true, statement:"Greeting"}]} };
  const state = stateFor(run, ["code.apply", "evidence.get"]);
  state.assessments = run.reviews[0].report.assessments;
  state.findings = [{ findingId:"F1", requirementId:"R1", status:"RESOLVED", problem:"Check", history:[],
    evidenceRefs:["snapshot"] }];
  state.evidence = [
    { evidenceId:"patch", candidateId:"current", kind:"PATCH" },
    { evidenceId:"snapshot", candidateId:"current", kind:"CODE_SNAPSHOT", result:{path:"hello.txt"} },
    { evidenceId:"old", candidateId:"old", kind:"PATCH" },
  ];
  const patch = ["diff --git a/hello.txt b/hello.txt", "index 012..034 100644", "@@ -1 +1 @@", "-old", "+Greeting",
    "diff --git a/image.png b/image.png", "new file mode 100644", "GIT binary patch",
    'diff --git "a/\\303\\251.txt" "b/\\303\\251.txt"', "deleted file mode 100644"].join("\n");
  const ui = await dashboard(state, async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.type, "evidence.get");
    if (body.payload.evidenceId === "snapshot") {
      assert.equal(body.payload.startLine, 12);
      assert.equal(body.payload.endLine, 14);
      return {payload:{candidateId:"current",kind:"CODE_SNAPSHOT",content:"recorded range",startLine:12,endLine:14,totalLines:50,omittedAfter:true}};
    }
    assert.equal(body.payload.evidenceId, "patch");
    if (body.payload.patchPath === "image.png") {
      return {payload:{candidateId:"current", kind:"PATCH", patchPath:"image.png", patchLocationFound:false}};
    }
    if (body.payload.patchPath === "hello.txt") {
      if (body.payload.startLine === 208) return {payload:{candidateId:"current", kind:"PATCH", patchPath:"hello.txt",
        patchLocationFound:true, content:"+more", startLine:208, endLine:208, totalLines:210}};
      return {payload:{candidateId:"current", kind:"PATCH", patchPath:"hello.txt", patchLocationFound:true,
        content:"@@ -1 +1 @@\n-old\n+Greeting", startLine:205, endLine:207, totalLines:210, omittedAfter:true}};
    }
    return {payload:{evidenceId:"patch",candidateId:"current", kind:"PATCH", content:patch, startLine:1, endLine:10, totalLines:10}};
  });
  const get = id => ui.elements.get(id);
  const evidenceButtons = () => get("applyInspectorEvidence").querySelectorAll("button");
  assert.equal(evidenceButtons().length, 2);
  get("assessments").querySelectorAll("button").at(-1).listeners.click();
  assert.match(get("applyInspectorSelection").textContent, /R1.*SATISFIED/u);
  assert.deepEqual(evidenceButtons().map(button => button.dataset.evidenceId), ["patch"]);
  await evidenceButtons()[0].listeners.click();
  assert.equal(get("inspectorEvidenceReader").hidden, false);
  assert.equal(get("inspectorEvidenceContent").textContent, patch);
  assert.deepEqual(get("applyInspectorFileList").querySelectorAll("span").map(tag=>tag.textContent), ["수정","추가","삭제","유형 미확인"]);
  let copied;
  ui.context.navigator = {clipboard:{async writeText(value){copied = value;}}};
  await get("copyInspectorEvidence").listeners.click();
  assert.equal(copied, patch);
  assert.equal(get("applyCode").disabled, false);
  const fileButton = path => get("applyInspectorFileList").querySelectorAll("button")
    .find(button => button.dataset.patchPath === path);
  await fileButton("hello.txt").listeners.click();
  assert.match(get("inspectorEvidenceTitle").textContent, /hello\.txt/u);
  assert.match(get("inspectorEvidenceContent").textContent, /^@@/u);
  assert.match(get("inspectorEvidenceRange").textContent, /^205/u);
  await get("nextInspectorEvidence").listeners.click();
  assert.equal(get("inspectorEvidenceContent").textContent, "+more");
  assert.equal(get("nextInspectorEvidence").disabled, true);
  assert.match(get("applyInspectorSelection").textContent, /R1/u);
  assert.equal(get("applyCode").disabled, false);
  await fileButton("image.png").listeners.click();
  assert.match(get("inspectorEvidenceContent").textContent, /텍스트 변경 구간/u);
  assert.equal(get("nextInspectorEvidence").disabled, true);
  get("findings").querySelectorAll("button").at(-1).listeners.click();
  assert.equal(get("inspectorEvidenceReader").hidden, true);
  assert.deepEqual(evidenceButtons().map(button => button.dataset.evidenceId), ["snapshot"]);
  assert.match(renderedText(get("applyInspectorEvidence")), /정확한 코드 범위 기록이 없습니다/u);
  run.supplementResults = [{candidateId:"old",results:[{evidenceId:"snapshot",startLine:1,endLine:2}]},
    {candidateId:"current",results:[{evidenceId:"snapshot",startLine:12,endLine:14}]}];
  await ui.run("refresh()");
  const exactRange = evidenceButtons().filter(button => button.dataset.evidenceStart);
  assert.equal(exactRange.length, 1);
  await exactRange[0].listeners.click();
  assert.equal(get("inspectorEvidenceContent").textContent, "recorded range");
  assert.equal(get("nextInspectorEvidence").disabled, true);
  const pendingDiff = fileButton("hello.txt").listeners.click();
  run.candidate = {candidateId:"old"}; run.version++;
  state.workflow = workflowForRun(run);
  await pendingDiff;
  await ui.run("refresh()");
  assert.equal(get("inspectorEvidenceReader").hidden, true);
  assert.equal(get("applyInspectorSelection").textContent, "");
  assert.equal(get("applyInspectorReview").textContent, "현재 후보의 판정 미확인");
  assert.equal(ui.calls.some(call => call.body?.type === "code.apply"), false);
});

test("Studio destructive confirmation cannot delete a newer run version", async () => {
  const run = {runId:"delete-target",phase:"APPLIED",version:3,objective:"Verify deletion scope"};
  const state = stateFor(run, ["run.delete"]);
  const ui = await dashboard(state);
  const get = id => ui.elements.get(id);
  get("deleteRun").listeners.click();
  assert.equal(get("deleteRunDialog").open,true);
  assert.equal(get("deleteRunIdentity").textContent,run.runId);
  get("cancelDeleteRun").listeners.click();
  assert.equal(get("deleteRunDialog").open,false);
  assert.equal(ui.calls.some(call=>call.body?.type === "run.delete"),false);
  get("deleteRun").listeners.click();
  run.version++;
  state.workflow = workflowForRun(run);
  await ui.run("refresh({background:true})");
  assert.equal(get("deleteRunDialog").open,false);
  await get("confirmDeleteRun").listeners.click();
  assert.equal(ui.calls.some(call=>call.body?.type === "run.delete"),false);
  get("deleteRun").listeners.click();
  await get("confirmDeleteRun").listeners.click();
  const deletes = ui.calls.filter(call=>call.body?.type === "run.delete");
  assert.equal(deletes.length,1);
  assert.equal(deletes[0].body.payload.expectedVersion,run.version);
  assert.equal(deletes[0].body.payload.runId,run.runId);
});

test("Studio keeps a delayed role report out of a replacement candidate", async () => {
  const run = {runId:"role-run",phase:"AWAITING_APPLY",version:4,objective:"Role review",
    candidate:{candidateId:"candidate-1"}, reviews:[{reviewId:"review-1",candidateId:"candidate-1",auditManifestHash:"manifest-1"}],
    coordination:{auditManifestHash:"manifest-1"},requirements:{items:[{requirementId:"R1",statement:"Example"}]}};
  const state = stateFor(run, []);
  let release;
  const response = new Promise(resolve=>{release=resolve;});
  const ui = await dashboard(state, url=>{
    assert.equal(url,"/api/review-assessments?runId=role-run&candidateId=candidate-1&reviewId=review-1");
    return response;
  });
  const open = ui.elements.get("loadRoleReviews");
  assert.equal(open.disabled,false);
  const pending = open.listeners.click();
  run.candidate = {candidateId:"candidate-2"};
  run.version++;
  state.workflow = workflowForRun(run);
  await ui.run("refresh({background:true})");
  release({runId:run.runId,candidateId:"candidate-1",reviewId:"review-1",auditManifestHash:"manifest-1",status:"AVAILABLE",roles:[]});
  await pending;
  assert.equal(ui.elements.get("roleReviewPanel").hidden,true);
  assert.equal(ui.elements.get("roleReviewResults").children.length,0);
});

test("Studio keeps the long log DOM when a run refresh changes only its version", async t => {
  const run = {runId:"log-run", version:3, phase:"WORKER_RUNNING", objective:"Review events"};
  const state = stateFor(run, []);
  state.events = Array.from({length:600}, (_, index) => ({eventId:`event-${index}`, type:"WORKER_OUTPUT",
    createdAt:"2026-11-24T01:00:00Z", payload:{line:"Worker output ".repeat(64)}}));
  const started = performance.now();
  const ui = await dashboard(state);
  const initialMs = performance.now() - started;
  const log = ui.elements.get("eventLog");
  const row = log.children[0];
  assert.ok(row);
  assert.equal(log.children.length, 600);
  run.version++;
  state.workflow = workflowForRun(run);
  const refreshStarted = performance.now();
  await ui.run("refresh()");
  const refreshMs = performance.now() - refreshStarted;
  assert.equal(log.children[0], row);
  state.events.push({eventId:"event-new", type:"WORKER_OUTPUT", createdAt:"2026-11-24T01:01:00Z", payload:{line:"latest"}});
  await ui.run("refresh()");
  assert.equal(log.children.length, 601);
  t.diagnostic(`600 synthetic records: first fixture render ${initialMs.toFixed(1)} ms, version-only refresh ${refreshMs.toFixed(1)} ms`);
});

test("audit hold → retry → pass → apply: commands use one run and the reviewed candidate", async () => {
  const run = { runId: "run-trace", version: 4, phase: "HOLD", objective: "Greeting",
    candidate: { candidateId: "candidate-1" }, capture: { artifact: { sha256: "patch-1" } },
    reviews: [{ reviewId: "review-1" }], baseCommit: "base-1" };
  const state = withAvailableReviewers(stateFor(run, ["code.review.retry"]));
  const effects = [];
  const ui = await dashboard(state, async (url, options) => {
    assert.equal(url, "/api/commands");
    const { type, payload, requestId } = JSON.parse(options.body);
    assert.equal(payload.runId, run.runId);
    assert.equal(payload.expectedVersion, run.version);
    assert.equal(typeof requestId, "string");
    effects.push(type);
    if (type === "code.review.retry") {
      assert.equal(run.phase, "HOLD");
      run.phase = "REVIEW_RUNNING"; run.version++;
      state.workflow = workflowForRun(run); state.commandCapabilities = ["run.stop"];
      return { payload: { status: "REVIEW_RETRY_ACCEPTED", candidateId: run.candidate.candidateId } };
    }
    if (type === "code.apply") {
      assert.equal(run.phase, "AWAITING_APPLY");
      assert.deepEqual(payload, { runId: run.runId, expectedVersion: run.version,
        candidateId: "candidate-1", reviewId: "review-2", artifactHash: "patch-1", baseCommit: "base-1" });
      run.phase = "APPLIED"; run.version++;
      state.workflow = workflowForRun(run); state.commandCapabilities = [];
      return { payload: { stage: "APPLIED" } };
    }
    throw new Error(`Unexpected command ${type}`);
  });
  assert.equal(ui.elements.get("retryRun").disabled, false);
  await ui.elements.get("retryRun").listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(run.phase, "REVIEW_RUNNING");
  assert.equal(ui.elements.get("applyCode").disabled, true);
  assert.deepEqual(effects, ["code.review.retry"]);

  // The audit outcome is supplied by the controller snapshot, not inferred from a button click.
  run.phase = "AWAITING_APPLY"; run.version++; run.reviews.push({ reviewId: "review-2" });
  state.workflow = workflowForRun(run); state.commandCapabilities = ["code.apply"];
  await ui.run("refresh()");
  assert.equal(ui.elements.get("applyCode").disabled, false, JSON.stringify({ calls: ui.calls, workflow: ui.run("workflow"), connected: ui.run("connected"), cap: ui.run("[...capabilities()]") }));
  await ui.elements.get("applyCode").listeners.click();
  assert.equal(ui.elements.get("applyDecisionDialog").open, true);
  assert.deepEqual(effects, ["code.review.retry"]);
  ui.elements.get("cancelApplyDecision").listeners.click();
  assert.deepEqual(effects, ["code.review.retry"]);
  await ui.elements.get("applyCode").listeners.click();
  run.version++;
  state.workflow = workflowForRun(run);
  await ui.run("refresh({ background:true })");
  assert.equal(ui.elements.get("applyDecisionDialog").open, false);
  await ui.elements.get("confirmApplyDecision").listeners.click();
  assert.deepEqual(effects, ["code.review.retry"]);
  await ui.elements.get("applyCode").listeners.click();
  await ui.elements.get("confirmApplyDecision").listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(ui.elements.get("runStatus").textContent, "적용됨");
  assert.deepEqual(effects, ["code.review.retry", "code.apply"]);
  assert.equal(ui.elements.get("applyCode").disabled, true);
});

test("recovery diagnosis cannot authorize discard and disconnected state sends no command", async () => {
  const run = { runId: "run-recovery", version: 2, phase: "RECOVERY_REQUIRED", objective: "Greeting" };
  const state = stateFor(run, ["run.reconcile", "run.abandon"]);
  let calls = 0;
  const ui = await dashboard(state, async (url, options) => {
    assert.equal(url, "/api/commands"); calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.type, "run.reconcile");
    assert.equal(body.payload.expectedVersion, 2);
    return { payload: { runId: run.runId, classification: "RECOVERY_REQUIRED",
      observations: [{ source: "controller", localJob: false }], allowedActions: ["run.abandon"], readOnly: true } };
  });
  await ui.elements.get("reconcileRun").listeners.click();
  assert.equal(calls, 1);
  assert.equal(ui.elements.get("abandonRun").disabled, true);
  state.commandCapabilities = [];
  await ui.run("refresh()");
  assert.equal(ui.elements.get("reconcileRun").disabled, true);
  await ui.elements.get("reconcileRun").listeners.click();
  assert.equal(calls, 1);
  assert.equal(ui.elements.get("abandonRun").disabled, true);
  state.commandCapabilities = ["run.reconcile", "run.abandon"];
  ui.run("connected = false; render()");
  assert.equal(ui.elements.get("reconcileRun").disabled, true);
  await ui.elements.get("reconcileRun").listeners.click();
  assert.equal(calls, 1);
});

test("uncertain audit retry is not sent twice without a settled receipt", async () => {
  const run = { runId: "run-timeout", version: 3, phase: "HOLD", objective: "Greeting" };
  const state = stateFor(run, ["code.review.retry"]);
  const ui = await dashboard(state, async () => {
    throw Object.assign(new Error("request timed out"), { name: "TimeoutError" });
  });
  await ui.elements.get("retryRun").listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(ui.elements.get("retryRun").disabled, true);
  await ui.elements.get("retryRun").listeners.click();
  assert.equal(ui.calls.filter(({ url }) => url === "/api/commands").length, 1);
  assert.ok(ui.calls.some(({ url }) => url === "/api/state?requestId=request-1"), JSON.stringify({ calls: ui.calls, connected: ui.run("connected"), state: ui.run("operations.runCommand") }));
  assert.match(ui.elements.get("commandResult").textContent, /같은 요청을 자동으로 다시 보내지 않습니다/u);
});


registerFixedScopeTests({dashboard,stateFor});

import {registerAsyncBoundaryTests} from '../helpers/async-boundary-regressions.js';
registerAsyncBoundaryTests({dashboard});
