import test from "node:test";
import assert from "node:assert/strict";
import { workflowForRun } from "../../src/orchestration/preparation-service.js";
import { dashboard } from "../helpers/dashboard-ui.mjs";

export function registerRunTests({ prepared, renderedText }) {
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
}
