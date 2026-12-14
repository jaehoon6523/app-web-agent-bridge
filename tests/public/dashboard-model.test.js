import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { dashboard } from "../helpers/dashboard-ui.mjs";
import { workflowForRun } from "../../src/orchestration/preparation-service.js";
import { RunPhase } from "../../src/domain/vocabulary.js";
import { fileURLToPath } from "node:url";
import {
  ACTORS,
  buildCommandEnvelope,
  classifyMessageOrigin,
  deliveryState,
  externalEventRecords,
  filterRunsForHistory,
  groupRunsByProject,
  normalizeDashboardState,
  selectMessagesForActor,
  sessionFieldRows,
} from "../../public/dashboard-model.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(dirname, "../../public");

test("event log projection keeps worker, review and verification records bound to supplied state", () => {
  const run = { worker:{provider:"codex"}, workerTurns:[{status:"completed", turnId:"turn-1"}],
    reviews:[{reviewId:"review-1", candidateId:"candidate-1", decision:"PASS"}] };
  const evidence = [{kind:"EXECUTION", evidenceId:"evidence-1", candidateId:"candidate-1"},
    {kind:"PATCH", evidenceId:"patch-1"}];
  const records = externalEventRecords(run, evidence);
  assert.deepEqual(records.map((item) => item.title), ["WORKER_TURN_COMPLETED", "REVIEW_RESULT", "VERIFICATION_EXECUTION"]);
  assert.equal(JSON.parse(records[0].content).provider, "codex");
  assert.equal(JSON.parse(records[1].content).candidateId, "candidate-1");
  assert.equal(JSON.parse(records[2].content).evidenceId, "evidence-1");
  assert.deepEqual(externalEventRecords(null, evidence), []);
});

test("history groups runs by exact project root, keeping newest first", () => {
  const groups = groupRunsByProject([
    { runId:"a", targetRoot:"C:/work/one" },
    { runId:"b", targetRoot:"C:/work/two" },
    { runId:"c", targetRoot:"C:/work/one" },
  ]);
  assert.deepEqual(groups.map((group) => [group.targetRoot, group.runs.map((run) => run.runId)]),
    [["C:/work/one", ["c", "a"]], ["C:/work/two", ["b"]]]);
});

test("history search and status filters are deterministic and preserve run order", () => {
  const runs = [
    { runId:"run-alpha", phase:"WORKER_RUNNING", objective:"Alpha chat", targetRoot:"C:/work/one" },
    { runId:"run-beta", phase:"HOLD", objective:"Beta settings", targetRoot:"C:/work/two" },
    { runId:"run-release", phase:"APPLIED", objective:"Release", targetRoot:"C:/work/one" },
    { runId:"run-failed", phase:"FAILED", objective:"Broken build", targetRoot:"C:/work/three" },
    { runId:"run-archived", phase:"APPLIED", objective:"Old release", targetRoot:"C:/work/one", archivedAt:"2026-09-01T00:00:00Z" },
  ];
  assert.deepEqual(filterRunsForHistory(runs, { query:"beta" }).map((run) => run.runId), ["run-beta"]);
  assert.deepEqual(filterRunsForHistory(runs, { query:"C:/WORK/TWO" }).map((run) => run.runId), ["run-beta"]);
  assert.deepEqual(filterRunsForHistory(runs, { query:"run-release" }).map((run) => run.runId), ["run-release"]);
  assert.deepEqual(filterRunsForHistory([{ runId:"child", phase:"APPLIED", parentRunId:"parent-42" }],
    { query:"parent-42" }).map((run) => run.runId), ["child"]);
  assert.deepEqual(filterRunsForHistory(runs, { scope:"ACTIVE" }).map((run) => run.runId),
    ["run-alpha", "run-beta"]);
  assert.deepEqual(filterRunsForHistory(runs, { scope:"ATTENTION" }).map((run) => run.runId),
    ["run-beta"]);
  assert.deepEqual(filterRunsForHistory(runs, { scope:"CLOSED" }).map((run) => run.runId),
    ["run-release", "run-failed"]);
  assert.deepEqual(filterRunsForHistory(runs, { scope:"ARCHIVED" }).map((run) => run.runId),
    ["run-archived"]);
  assert.deepEqual(filterRunsForHistory(runs, { scope:"UNKNOWN" }).map((run) => run.runId),
    ["run-alpha", "run-beta", "run-release", "run-failed"]);
});

test("dashboard uses only canonical actor names and removes legacy completion controls", async () => {
  const sources = await Promise.all([
    "index.html",
    "app.js",
    "styles.css",
    "dashboard-model.js",
  ].map((name) => readFile(path.join(publicDir, name), "utf8")));
  const combined = sources.join("\n");

  assert.match(combined, /CODEX_AGENT/);
  assert.match(combined, /CHATGPT_WEB_AGENT/);
  assert.doesNotMatch(combined, /APP_AGENT/);
  assert.doesNotMatch(combined, /(?<!CHATGPT_)WEB_AGENT/);
  assert.doesNotMatch(combined, /\[\[DONE\]\]/);
  assert.doesNotMatch(combined, /stopOnDone/);
  assert.doesNotMatch(combined, /firstActor/);
  assert.deepEqual(ACTORS, ["CODEX_AGENT", "CHATGPT_WEB_AGENT"]);
});

test("every run-bound dashboard command is tied to runId and expectedVersion", () => {
  const envelope = buildCommandEnvelope({
    type: "run.pause",
    requestId: "ui_1",
    run: { runId: "run_1", version: 7 },
    payload: { reason: "operator" },
  });

  assert.deepEqual(envelope, {
    type: "run.pause",
    requestId: "ui_1",
    payload: {
      reason: "operator",
      runId: "run_1",
      expectedVersion: 7,
    },
  });
  assert.throws(
    () => buildCommandEnvelope({ type: "run.pause", requestId: "ui_2", run: null }),
    /requires a canonical run/,
  );
});

test("run creation and state read use an explicit zero expectedVersion", () => {
  const envelope = buildCommandEnvelope({
    type: "run.start",
    requestId: "ui_start",
    run: null,
    payload: { mode: "DISCUSSION", objective: "review" },
    allowWithoutRun: true,
  });
  assert.equal(envelope.payload.expectedVersion, 0);
  assert.equal(envelope.payload.mode, "DISCUSSION");
});

test("dashboard state rejects missing version and duplicate actor sessions", () => {
  assert.throws(
    () => normalizeDashboardState({ run: { runId: "run_1" } }),
    /run.version/,
  );
  assert.throws(
    () => normalizeDashboardState({
      run: null,
      sessions: [
        { actor: "CODEX_AGENT", sessionId: "session_1" },
        { actor: "CODEX_AGENT", sessionId: "session_2" },
      ],
    }),
    /Duplicate session/,
  );
});

test("dashboard accepts separate Judge and Critic bindings for the same web actor", () => {
  const sessions = normalizeDashboardState({
    sessions: [
      { actor: "CHATGPT_WEB_AGENT", bindingId: "binding_run_1_judge", role: "JUDGE" },
      { actor: "CHATGPT_WEB_AGENT", bindingId: "binding_run_1_critic", role: "CRITIC" },
    ],
  }).sessions;
  assert.equal(sessions.size, 2);
  assert.equal(sessions.get("binding_run_1_judge").role, "JUDGE");
  assert.equal(sessions.get("binding_run_1_critic").role, "CRITIC");
  assert.throws(() => normalizeDashboardState({ sessions: [
    { actor: "CHATGPT_WEB_AGENT", bindingId: "binding_run_1_judge" },
    { actor: "CHATGPT_WEB_AGENT", bindingId: "binding_run_1_judge" },
  ] }), /Duplicate session/);
});

test("dashboard normalizes legacy Judge runtime without filling missing current roles", () => {
  const judge = {provider:"CHATGPT_WEB", availability:"AVAILABLE"};
  const critic = {provider:"CLAUDE_WEB", availability:"UNAVAILABLE"};
  assert.deepEqual(normalizeDashboardState({reviewerRuntime:judge}).reviewerRuntimes, {JUDGE:judge,CRITIC:null});
  assert.deepEqual(normalizeDashboardState({reviewerRuntime:judge,reviewerRuntimes:{CRITIC:critic}}).reviewerRuntimes,
    {JUDGE:null,CRITIC:critic});
  assert.deepEqual(normalizeDashboardState({reviewerRuntime:judge,reviewerRuntimes:null}).reviewerRuntimes,
    {JUDGE:null,CRITIC:null});
  assert.deepEqual(normalizeDashboardState({reviewerRuntime:{provider:"CHATGPT_WEB"}}).reviewerRuntimes,
    {JUDGE:{provider:"CHATGPT_WEB"},CRITIC:null});
  assert.throws(() => normalizeDashboardState({reviewerRuntimes:{JUDGE:[]}}), /reviewerRuntimes.JUDGE/);
});

test("human input, controller relay, and agent output remain visually distinguishable", () => {
  assert.equal(classifyMessageOrigin({ source: "HUMAN" }).label, "HUMAN INPUT");
  assert.equal(classifyMessageOrigin({ source: "CONTROLLER_RELAY" }).label, "CONTROLLER RELAY");
  assert.equal(classifyMessageOrigin({ fromActor: "CODEX_AGENT" }).label, "AGENT OUTPUT");
  assert.equal(classifyMessageOrigin({ source: "mystery" }).label, "UNCLASSIFIED");
});

test("transcripts include outgoing agent messages and incoming controller relays for one actor", () => {
  const selected = selectMessagesForActor([
    { messageId: "m3", runId: "run_1", sequence: 3, fromActor: "CHATGPT_WEB_AGENT", toActor: "CODEX_AGENT" },
    { messageId: "m1", runId: "run_1", sequence: 1, actor: "CODEX_AGENT" },
    { messageId: "m2", runId: "run_other", sequence: 2, actor: "CODEX_AGENT" },
  ], "CODEX_AGENT", "run_1");
  assert.deepEqual(selected.map((message) => message.messageId), ["m1", "m3"]);
});

test("delivery states fail closed and both session headers expose required facts", () => {
  assert.equal(deliveryState({ state: "RESPONSE_COMPLETED" }), "RESPONSE_COMPLETED");
  assert.equal(deliveryState({ state: "invented" }), "UNKNOWN");

  const codexLabels = sessionFieldRows("CODEX_AGENT", null).map(([label]) => label);
  const webLabels = sessionFieldRows("CHATGPT_WEB_AGENT", null).map(([label]) => label);
  assert.deepEqual(codexLabels, ["thread ID", "active turn ID", "sandbox", "approval policy", "last resumed"]);
  assert.deepEqual(webLabels, [
    "conversation ID",
    "conversation URL",
    "tab / window",
    "login",
    "binding confidence",
    "last message ID",
  ]);
});

test("dashboard starts mutation controls disabled until a canonical state arrives", async () => {
  const html = await readFile(path.join(publicDir, "index.html"), "utf8");
  for (const id of [
    "startRun",
    "stopRun",
    "exportEvidence",
    "applyCode",
  ]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*disabled`));
  }
  assert.match(html, /대시보드 인증과 작업 상태를 확인하고 있습니다/);
  assert.doesNotMatch(html, /id="(?:pauseRun|resumeRun|reviewThreshold|targetRoot)"/);
});

test("ambiguous delivery is never wired to the direct retry command", async () => {
  const source = (await Promise.all(["app.js","dashboard-render.js"].map(file=>readFile(path.join(publicDir,file),"utf8")))).join("\n");
  assert.match(source, /자동 재전송하지 않습니다/u);
  assert.doesNotMatch(source, /command\("delivery\.retry"/u);
  assert.doesNotMatch(source, /\["FAILED",\s*"AMBIGUOUS"\].*delivery\.retry/su);
  const run = {runId:"retry-worker", version:7, phase:"RECOVERY_REQUIRED", objective:"Retry failed worker"};
  const state = {run, runs:[run], workflow:workflowForRun(run), preparation:null,
    commandCapabilities:["run.retry"], preflight:{checks:{extensionAuthenticated:true}}};
  const ui = await dashboard(state);
  assert.equal(ui.elements.get("retryRun").disabled, false);
  await ui.elements.get("retryRun").listeners.click();
  const command = ui.calls.find(call => call.url === "/api/commands");
  assert.equal(command.body.type, "run.retry");
  assert.equal(command.body.payload.runId, run.runId);
  assert.equal(command.body.payload.expectedVersion, run.version);
  state.commandCapabilities = [];
  await ui.run("refresh()");
  assert.equal(ui.elements.get("retryRun").disabled, true);
  await ui.elements.get("retryRun").listeners.click();
  assert.equal(ui.calls.filter(call => call.url === "/api/commands").length, 1);
});

test("contract: dashboard state preserves canonical workflow identity and versions", () => {
  const value = normalizeDashboardState({
    workflow: {
      stage: "PREPARE", state: "DISCUSSING", preparationId: "prep_1",
      preparationVersion: 4, runId: null, runVersion: null,
    },
    preparation: { preparationId: "prep_1", version: 4 },
    run: null, sessions: [], deliveries: [], approvals: [], events: [], messages: [],
    commandCapabilities: ["preparation.reply"],
  });
  assert.deepEqual(value.workflow, {
    stage: "PREPARE", state: "DISCUSSING", preparationId: "prep_1",
    preparationVersion: 4, runId: null, runVersion: null,
  });
});

test("[데이터 검증] workflow and run must describe one identity, version and legal phase projection", () => {
  const valid = {workflow:{stage:"WORK",state:"WORKER_RUNNING",runId:"A",runVersion:3},
    run:{runId:"A",version:3,phase:"WORKER_RUNNING",objective:"작업 A"}};
  for (const [name, change] of [
    ["run ID", s => {s.run.runId="B";}],
    ["run version", s => {s.run.version=2;}],
    ["phase mapping", s => {s.run.phase="APPLIED";}],
    ["unknown phase", s => {s.run.phase="INVENTED";}],
    ["missing phase", s => {delete s.run.phase;}],
    ["wrong phase type", s => {s.run.phase={};}],
    ["missing run", s => {s.run=null;}],
    ["missing objective", s => {delete s.run.objective;}],
    ["wrong objective type", s => {s.run.objective=12;}],
  ]) {
    const input=structuredClone(valid); change(input);
    assert.throws(() => normalizeDashboardState(input), /run|workflow|phase|objective/i, `[데이터 검증] ${name} 오류를 거부해야 함`);
  }
  for (const [phase,state] of [["CREATED","RUN_CREATED"],["CANDIDATE_CAPTURE","VERIFYING"],
    ["REPORT_REPAIR","REVIEW_RUNNING"],["EVIDENCE_SUPPLEMENT","REVIEW_RUNNING"]]) {
    assert.equal(normalizeDashboardState({...valid,workflow:{...valid.workflow,state},run:{...valid.run,phase}}).run.phase,phase);
  }
});

test("[데이터 검증] preparation pointers require the matching object and positive version even during START", () => {
  const valid={workflow:{stage:"START",state:"WAITING_WEB_RESPONSE",preparationId:"P",preparationVersion:2},
    preparation:{preparationId:"P",version:2}};
  for(const change of [s=>{s.preparation=null;},s=>{s.workflow.preparationVersion=0;s.preparation.version=0;},
    s=>{s.workflow.preparationId=null;},s=>{s.preparation.preparationId="Q";}]) {
    const input=structuredClone(valid);change(input);
    assert.throws(()=>normalizeDashboardState(input),/preparation/i);
  }
});

test("[데이터 검증] accepted run phases use the actual server workflowForRun projection", () => {
  const phases = new Set([...Object.values(RunPhase), "PROVISIONING", "WORKER_RUNNING", "CANDIDATE_CAPTURE", "VERIFYING",
    "REVIEW_RUNNING", "REPORT_REPAIR", "EVIDENCE_SUPPLEMENT", "REWORK", "APPLYING", "STOPPING", "HOLD", "AWAITING_APPLY", "APPLIED", "INCONCLUSIVE"]);
  for (const phase of phases) {
    const run = {runId:"A",version:3,phase,objective:"Server projection contract"};
    const workflow = workflowForRun(run), normalized = normalizeDashboardState({run,workflow});
    assert.equal(normalized.workflow.state, workflow.state, phase);
    assert.equal(normalized.workflow.stage, workflow.stage, phase);
  }
});

test("contract: invalid workflow stage/state combinations fail closed", () => {
  assert.throws(() => normalizeDashboardState({
    workflow: {
      stage: "START", state: "DISCUSSING", preparationId: null,
      preparationVersion: null, runId: null, runVersion: null,
    },
    run: null, sessions: [], deliveries: [], approvals: [], events: [], messages: [],
    commandCapabilities: [],
  }), /workflow|stage|state|DISCUSSING/i);
});

test("contract: workflow version projection is mandatory for mutable PREPARE state", () => {
  assert.throws(() => normalizeDashboardState({
    workflow: {
      stage: "PREPARE", state: "DISCUSSING", preparationId: "prep_1",
      runId: null, runVersion: null,
    },
    run: null, sessions: [], deliveries: [], approvals: [], events: [], messages: [],
    commandCapabilities: [],
  }), /preparationVersion|version/i);
});

test("contract: acknowledged delivery is retained while IDLE is not a delivery record state", () => {
  assert.equal(deliveryState({ state: "ACKNOWLEDGED" }), "ACKNOWLEDGED");
  assert.equal(deliveryState({ state: "IDLE" }), "UNKNOWN");
});

test("contract: preparation capabilities remain separate from run capabilities", () => {
  const value = normalizeDashboardState({
    workflow: {
      stage: "PREPARE", state: "AGREEMENT_READY", preparationId: "prep_1",
      preparationVersion: 9, runId: null, runVersion: null,
    },
    preparation: { preparationId: "prep_1", version: 9 },
    run: null, sessions: [], deliveries: [], approvals: [], events: [], messages: [],
    commandCapabilities: ["preparation.approve", "web.inspect", "web.stop", "web.reconcile"],
  });
  assert.equal(value.commandCapabilities.has("preparation.approve"), true);
  assert.equal(value.commandCapabilities.has("web.inspect"), true);
  assert.equal(value.commandCapabilities.has("web.reconcile"), true);
  assert.equal(value.commandCapabilities.has("run.start"), false);
});


for (const variant of ['identity', 'version']) {
  test(`fixed scope 1: rejects workflow/run ${variant} mismatch before projection`, () => {
    const run = {objective:'test',runId:variant === 'identity' ? 'B' : 'A', version:variant === 'version' ? 4 : 3, phase:'WORKER_RUNNING'};
    assert.throws(() => normalizeDashboardState({
      workflow:{stage:'WORK',state:'WORKER_RUNNING',runId:'A',runVersion:3}, run,
    }), /run identity\/version does not match workflow/);
  });
}
test('fixed scope 1: matching workflow/run identities and versions remain usable', () => {
  for (const [stage,state] of [['WORK','WORKER_RUNNING'],['RESULT','APPLIED']]) {
    const value = normalizeDashboardState({workflow:{stage,state,runId:'A',runVersion:3},
      run:{objective:'test',runId:'A',version:3,phase:state}});
    assert.equal(value.run.runId,value.workflow.runId);
    assert.equal(value.run.version,value.workflow.runVersion);
  }
});
