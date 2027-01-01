import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createBridgeServer } from "../src/server.js";
import { loadConfig } from "../src/config.js";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { createPlainTodoExecution } from "../src/orchestration/plain-todo-execution.js";
import { classifyLiveTodoApproval } from "../src/domain/plain-todo-ledger.js";
import { readPlainTodoLedger } from "../src/persistence/plain-todo-ledger.js";
import { canonicalJson, sha256Text } from "../src/domain/canonical-json.js";
import { plainRunDirectory, savePlainRun } from "../src/plain-run-history.js";

const hash = value => createHash("sha256").update(value).digest("hex");
const tasks = [
  {ownerRole:"WORKER", title:"Status first-line change", acceptanceCriteria:"Change only line 1 of status.txt from PENDING to READY."},
  {ownerRole:"JUDGE", title:"No unrelated files", acceptanceCriteria:"The current Diff changes status.txt only."},
  {ownerRole:"CRITIC", title:"Add the audit marker", acceptanceCriteria:"The current Diff adds reviewed-by-todo-cycle as line 2."},
];

async function fixture(t, {alwaysNeedsWork = false, insufficientOnly = false, malformedReviews = false} = {}) {
  const root = await mkdtemp(path.join(process.cwd(), ".todo-cycle-test-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const runId = `plain_${randomUUID()}`;
  const run = {runId, provider:"CHATGPT_WEB", status:"RUNNING", evidenceStatus:"PENDING", todoExecutionMode:"LIVE_V1"};
  await savePlainRun(root, run);
  const directory = plainRunDirectory(root, runId);
  const transcript = path.join(directory, "transcript.jsonl");
  const record = entry => appendFile(transcript, `${JSON.stringify(entry)}\n`, {flush:true});
  const objective = "Update status.txt and satisfy the assigned review tasks.";
  const execution = await createPlainTodoExecution(root, runId, objective, tasks);
  const firstDiff = Buffer.from("diff --git a/status.txt b/status.txt\n--- a/status.txt\n+++ b/status.txt\n@@ -1 +1 @@\n-PENDING\n+READY\n");
  const workerDiffs = [firstDiff];
  let workerCount = 0;
  const workerThreadId = randomUUID();
  const workerTurn = async ({text, initial}) => {
    workerCount++;
    assert.equal(initial, workerCount === 1);
    const diff = workerDiffs[workerCount - 1] ?? Buffer.from(`diff --git a/status.txt b/status.txt\n@@ -1,2 +1,2 @@\n-PENDING\n+READY\n+reviewed-by-todo-cycle-${workerCount}\n`);
    const turnId = randomUUID(), received = `Worker round ${workerCount} applied a workspace change.`;
    await writeFile(path.join(directory, `${turnId}.diff`), diff);
    await record({runId, role:"WORKER", threadId:workerThreadId, turnId, sent:text, received,
      diffSha256:`sha256:${hash(diff)}`});
    return {turnId, received, diff:diff.toString("utf8"), diffBytes:diff, diffSha256:`sha256:${hash(diff)}`};
  };
  const submitted = [], acknowledged = [];
  let binding;
  const web = {
    async resume({binding:target}) {
      const role = target.sessionId.split("_").at(-1);
      binding = {...target, conversationId:`conversation-${role}`, conversationUrl:`https://chatgpt.com/c/${role}`};
      return binding;
    },
    async submitTurn(input) {
      const role = binding.sessionId.split("_").at(-1);
      submitted.push({role, turnId:input.turnId, diffSha256:input.attachment?.sha256 ?? null, text:input.text});
      let rawText;
      if (role === "WORKER") rawText = "Worker naturally reports the workspace change.";
      else {
        const isFirstDiff = input.attachment.sha256 === hash(firstDiff);
        const needsWork = alwaysNeedsWork || (isFirstDiff && role === "CRITIC");
        const marker = `판정시작 ${role} ${input.turnId}`;
        assert.ok(input.text.includes(marker));
        const items = [...input.text.matchAll(/TODO ([0-9a-f-]{36}) \((WORKER|JUDGE|CRITIC)\): ([^\n]+)/gu)];
        assert.ok(items.length);
        const rows = items.map(([,id,,title]) => `판정 ${id} ${insufficientOnly ? "근거부족" : alwaysNeedsWork || (title === "Add the audit marker" && needsWork) ? "반려" : "통과"}`);
        rawText = ["Current Diff reviewed.", marker, ...rows].join("\n\n");
        if (malformedReviews) rawText = role === "JUDGE" ? rows.join("\n")
          : [marker, ...rows, rows[0]].join("\n");
      }
      const userMessageId = `user-${input.turnId}`, assistantMessageId = `assistant-${input.turnId}`;
      const receivedAttachment = input.attachment && {status:"BYTES_MATCHED",source:"CHATGPT_MESSAGE_DOWNLOAD",
        turnId:input.turnId,conversationId:binding.conversationId,userMessageId,fileName:input.attachment.fileName,
        utf8Bytes:input.attachment.utf8Bytes,sha256:input.attachment.sha256};
      return {completion:Promise.resolve({turnId:input.turnId,binding,rawText,confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{responseAssociation:"DIRECT_DOM_ORDER",conversationId:binding.conversationId,userMessageId,assistantMessageId,
          ...(receivedAttachment ? {receivedAttachment} : {}),decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",
            deliveryId:input.turnId,runId,turnId:input.turnId,conversationId:binding.conversationId,userMessageId,assistantMessageId,
            captureId:randomUUID(),persistedAt:Date.now(),manifestSha256:"a".repeat(64),
            response:{utf8Bytes:Buffer.byteLength(rawText),sha256:hash(rawText)}}}})};
    },
    async acknowledgeDelivery() { acknowledged.push(binding.sessionId.split("_").at(-1)); return {...binding,currentDeliveryId:null}; },
  };
  return {root,runId,directory,record,execution,objective,workerTurn,web,submitted,acknowledged,workerDiffs,
    addSecondDiff(diff) { workerDiffs[1] = Buffer.from(diff); }, get workerCount() { return workerCount; }};
}

test("normal TODO loop reviews each new Diff, reworks only unresolved TODOs, and ends after both reviewers approve", async t => {
  const f = await fixture(t);
  const result = await runPlainRoleLoop(f.web, f.objective, f.record,
    f.workerTurn, f.runId, {todoExecution:f.execution});
  const ledger = await readPlainTodoLedger(f.root, f.runId);
  assert.equal(result.todoStatus, "RESOLVED");
  assert.equal(ledger.terminal.reasonCode, "ALL_REQUIRED_TODOS_RESOLVED");
  assert.equal(f.workerCount, 2);
  assert.deepEqual(f.submitted.map(item => item.role), ["JUDGE", "CRITIC", "JUDGE", "CRITIC"]);
  const firstHash = hash(f.workerDiffs[0]);
  const secondHash = ledger.candidate.diffSha256.slice(7);
  assert.notEqual(firstHash, secondHash);
  assert.deepEqual(f.submitted.map(item => item.diffSha256), [firstHash, firstHash, secondHash, secondHash]);
  assert.deepEqual(ledger.decisions.map(item => item.candidateDiffSha256), [`sha256:${firstHash}`, `sha256:${secondHash}`]);
  assert.equal(ledger.decisions[0].todos.find(todo => todo.todoId === ledger.todos.find(item => item.title === "Add the audit marker").todoId).outcome, "OPEN");
  assert.equal(ledger.todos.every(todo => todo.status === "RESOLVED"), true);
  assert.deepEqual(f.acknowledged, ["JUDGE", "CRITIC", "JUDGE", "CRITIC"]);
  const followup = (await readFile(path.join(f.directory, "transcript.jsonl"), "utf8")).trim().split("\n").map(JSON.parse)
    .find(item => item.role === "WORKER" && item.turnId === ledger.candidate.workerTurnId);
  assert.match(followup.sent, /Judge 의견 원문 시작[\s\S]*Critic 의견 원문 시작/u);
  const assignment = followup.sent.slice(followup.sent.lastIndexOf("Controller가 할당한 WORKER 작업"));
  assert.match(assignment, /Add the audit marker/u);
  assert.doesNotMatch(assignment, /Status first-line change|No unrelated files/u);
});

test("v5 binds supplied initial review Turn IDs and creates fresh IDs for later rounds", async t => {
  const f = await fixture(t);
  const turnIds = {JUDGE:`plain_turn_${randomUUID()}`, CRITIC:`plain_turn_${randomUUID()}`};
  const result = await runPlainRoleLoop(f.web, f.objective, f.record, f.workerTurn, f.runId,
    {todoExecution:f.execution, turnIds});
  assert.equal(result.todoStatus, "RESOLVED");
  for (const role of ["JUDGE", "CRITIC"]) {
    const turns = f.submitted.filter(item => item.role === role);
    assert.equal(turns[0].turnId, turnIds[role]);
    assert.notEqual(turns[1].turnId, turnIds[role]);
  }
});

test("round limit blocks unresolved work without another Worker submission", async t => {
  const f = await fixture(t, {alwaysNeedsWork:true});
  const result = await runPlainRoleLoop(f.web, f.objective, f.record, f.workerTurn, f.runId,
    {todoExecution:f.execution});
  const ledger = await readPlainTodoLedger(f.root, f.runId);
  assert.equal(result.todoStatus, "BLOCKED");
  assert.equal(ledger.terminal.reasonCode, "ROUND_LIMIT_REACHED");
  assert.equal(ledger.round, 3);
  assert.equal(f.workerCount, 3);
  assert.equal(f.submitted.filter(item => item.role === "JUDGE").length, 3);
  assert.equal(f.submitted.filter(item => item.role === "CRITIC").length, 3);
  assert.equal(ledger.todos.some(todo => todo.status !== "RESOLVED"), true);
});

test("v5 insufficient evidence blocks without granting a follow-up Worker", async t => {
  const f = await fixture(t, {insufficientOnly:true});
  const result = await runPlainRoleLoop(f.web, f.objective, f.record, f.workerTurn, f.runId, {todoExecution:f.execution});
  const ledger = await readPlainTodoLedger(f.root, f.runId);
  assert.equal(result.todoReasonCode, "REVIEW_EVIDENCE_INSUFFICIENT");
  assert.equal(f.workerCount, 1);
  assert.ok(ledger.todos.every(todo => todo.status === "OPEN" && todo.assignedRole === null));
  assert.deepEqual(f.acknowledged, ["JUDGE", "CRITIC"]);
});

test("v5 records distinct verdict diagnostics without changing the decision", async t => {
  const f = await fixture(t, {malformedReviews:true}), diagnostics = [];
  const outcome = {event(name, data) { if (name === "TODO_VERDICT_DIAGNOSTIC") diagnostics.push(data); }};
  const result = await runPlainRoleLoop(f.web, f.objective, f.record, f.workerTurn, f.runId,
    {todoExecution:f.execution, outcome});
  assert.equal(result.todoReasonCode, "REVIEW_EVIDENCE_INSUFFICIENT");
  assert.ok(diagnostics.some(d => d.role === "JUDGE" && d.verdictReason === "MARKER_INVALID"));
  assert.ok(diagnostics.some(d => d.role === "CRITIC" && d.verdictReason === "ID_DUPLICATE"));
});

test("natural-language verdict without a task anchor or with conflicting language stays unresolved", () => {
  const task = {todoId:"123e4567-e89b-42d3-a456-426614174000", title:"Audit marker"};
  assert.equal(classifyLiveTodoApproval("The patch looks good.", task), "INSUFFICIENT");
  assert.equal(classifyLiveTodoApproval("TODO Audit marker approved. TODO Audit marker still needs work.", task), "INSUFFICIENT");
  assert.equal(classifyLiveTodoApproval("TODO Audit marker: the second line is missing.", task), "NEEDS_WORK");
  assert.equal(classifyLiveTodoApproval("TODO Audit marker is not approved.", task), "NEEDS_WORK");
  assert.equal(classifyLiveTodoApproval("TODO Audit marker is 승인되지 않았습니다.", task), "NEEDS_WORK");
});

test("concurrent duplicate role intent publishes only one ledger entry", async t => {
  const f = await fixture(t);
  const prompt = f.execution.decorate("WORKER_INITIAL", "initial");
  const attempts = await Promise.allSettled([f.execution.before("WORKER_INITIAL", prompt), f.execution.before("WORKER_INITIAL", prompt)]);
  assert.equal(attempts.filter(item => item.status === "fulfilled").length, 1);
  assert.equal((await readPlainTodoLedger(f.root, f.runId)).execution.length, 1);
  assert.equal(f.submitted.length, 0);
});

test("dashboard form sends all role TODO inputs through todoTasks", async () => {
  const ui = await readFile(new URL("../public/plain-workspace.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /id="plainWorkerTodoEnabled"/u);
  assert.match(ui, /requestBody\.requestId = requestId/u);
  assert.match(ui, /\.\.\.\(todoTasks \? \{todoTasks\} : \{\}\)/u);
});

test("an uncertain TODO start retry with the same request ID returns its saved Run instead of creating another", async t => {
  const root = await mkdtemp(path.join(process.cwd(), ".todo-cycle-http-test-"));
  const data = path.join(root, "data");
  const token = "fixture-dashboard-token-for-todo-cycle-test";
  const oldMode = process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = "1";
  let bridge;
  t.after(async () => {
    if (oldMode === undefined) delete process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
    else process.env.BRIDGE_ISOLATED_PLAIN_WORKER = oldMode;
    try { await bridge?.close(); } finally { await rm(root, {recursive:true, force:true}); }
  });
  const configured = loadConfig({cwd:root, env:{WORKSPACE:root, CONTROLLER_DATA_DIR:data, PORT:"8878", DASHBOARD_TOKEN:token,
    WEB_EXTENSION_SHARED_SECRET:"fixture-only-secret-0123456789abcdef", WEB_EXTENSION_EXPECTED_IDENTITY:"fixture-extension"}});
  const runtimeConfig = {...configured, port:0, baseUrl:"http://127.0.0.1:0"};
  const objective = "same TODO start";
  const reviewerOrder = "JUDGE_THEN_CRITIC";
  const requestId = randomUUID();
  const requestBody = {objective, targetRoot:root, reviewerOrder, requestId, todoTasks:tasks};
  const clientRequestSha256 = hash(canonicalJson({objective, targetRoot:root, reviewerOrder, todoTasks:tasks}));
  const runId = `plain_${randomUUID()}`;
  await savePlainRun(data, {runId, status:"RUNNING", evidenceStatus:"PENDING", clientRequestId:requestId,
    clientRequestSha256, todoExecutionMode:"LIVE_V1"});
  bridge = createBridgeServer({runtimeConfig});
  const {port} = await bridge.listen();
  const responseFor = async body => {
    const response = await fetch(`http://127.0.0.1:${port}/api/plain-worker-loop`, {method:"POST",
      headers:{authorization:`Bearer ${token}`,origin:runtimeConfig.baseUrl,"content-type":"application/json"},
      body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    return {status:response.status, body:await response.json()};
  };
  const repeated = await responseFor(requestBody);
  assert.equal(repeated.status, 202);
  assert.equal(repeated.body.existing, true);
  assert.equal(repeated.body.run.runId, runId);
  const mismatch = await responseFor({...requestBody, todoTasks:tasks.map((task,index) => index === 0 ? {...task,title:"Changed intent"} : task)});
  assert.equal(mismatch.status, 409);
  assert.equal(mismatch.body.code, "PLAIN_REQUEST_ID_CONFLICT");
  const racingBody = {...requestBody, requestId:randomUUID()};
  const concurrent = await Promise.all([responseFor(racingBody), responseFor(racingBody)]);
  assert.equal(concurrent.filter(item => item.body.code === "PLAIN_REQUEST_START_IN_PROGRESS").length, 1);
  assert.equal(concurrent.filter(item => item.body.code === "EXTENSION_NOT_AUTHENTICATED").length, 1);
  const listed = await fetch(`http://127.0.0.1:${port}/api/plain-worker-loop`, {headers:{authorization:`Bearer ${token}`,
    origin:runtimeConfig.baseUrl},signal:AbortSignal.timeout(5000)}).then(response => response.json());
  assert.equal(listed.runs.length, 1);
});
