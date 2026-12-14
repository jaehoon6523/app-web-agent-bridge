import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, appendFile, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { createPlainTodoExecution } from "../src/orchestration/plain-todo-execution.js";
import { inspectPlainTodoLedger, readPlainTodoLedger, startLiveTodoRole, observeLiveTodoRole, assignPlainTodo } from "../src/persistence/plain-todo-ledger.js";
import { validLiveTodoTasks } from "../src/domain/plain-todo-ledger.js";
import { sha256Text } from "../src/domain/canonical-json.js";
import { plainRunDirectory, savePlainRun, readAcknowledgedJudgeCheckpoint, readAcknowledgedCriticCheckpoint } from "../src/plain-run-history.js";
const hash = text => createHash("sha256").update(text).digest("hex");
const answers = {JUDGE:"  Judge **review**\r\n```json\n{\"ok\":true}\n```\n", CRITIC:"Critic review\n\n  "};
const tasks = [
  {ownerRole:"WORKER",title:"WORKER-only-task",acceptanceCriteria:"Change a file."},
  {ownerRole:"JUDGE",title:"JUDGE-only-task",acceptanceCriteria:"Evaluate captured Diff."},
  {ownerRole:"CRITIC",title:"CRITIC-only-task",acceptanceCriteria:"Check overlooked issues."},
];
function fakeWeb({ failAckRole = null, corruptInstructions = false, beforeSubmit = async () => {} } = {}) {
  let binding;
  const submitted = [], acks = [];
  const web = {
    async resume({ binding: target }) {
      const role = target.sessionId.split("_").at(-1);
      binding = { ...target, conversationId:role, conversationUrl:`https://chatgpt.com/c/${role}` };
      return binding;
    },
    async submitTurn(input) {
      assert.equal(input.plainText, true);
      assert.equal(input.outputSchema, undefined);
      const role = binding.conversationId;
      await beforeSubmit(role, input);
      submitted.push({ role, ...input });
      const rawText = answers[role] ?? "Worker natural-language answer";
      const userMessageId = `user-${input.turnId}`;
      const assistantMessageId = `assistant-${input.turnId}`;
      const receivedAttachment = input.attachment && {
        status:"BYTES_MATCHED", source:"CHATGPT_MESSAGE_DOWNLOAD", turnId:input.turnId,
        conversationId:binding.conversationId, userMessageId, fileName:input.attachment.fileName,
        utf8Bytes:input.attachment.utf8Bytes, sha256:input.attachment.sha256,
      };
      const instructions = input.attachment?.instructions;
      const receivedInstructions = instructions && {
        status:"BYTES_MATCHED", source:"CHATGPT_MESSAGE_DOWNLOAD", turnId:input.turnId,
        conversationId:binding.conversationId, userMessageId, fileName:instructions.fileName,
        utf8Bytes:instructions.utf8Bytes, sha256:corruptInstructions ? "0".repeat(64) : instructions.sha256,
      };
      return { completion:Promise.resolve({ turnId:input.turnId, binding, rawText,
        confidence:"CONFIRMED_BY_UI_STATE", evidence:{
          responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId,
          userMessageId, assistantMessageId, ...(receivedAttachment ? {receivedAttachment} : {}),
          ...(receivedInstructions ? {receivedInstructions} : {}),
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:input.turnId,
            captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:hash(rawText) } },
        } }) };
    },
    async acknowledgeDelivery() {
      if (binding.conversationId === failAckRole) throw new Error("test ACK unavailable");
      acks.push(binding.conversationId);
      return { ...binding, currentDeliveryId:null };
    },
  };
  return { web, submitted, acks };
}


async function fixture(t, {optIn = true, status = "RUNNING"} = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "bridge-live-todo-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const runId = `plain_${randomUUID()}`;
  const run = {runId,status,evidenceStatus:"PENDING",...(optIn ? {todoExecutionMode:"LIVE_V1"} : {})};
  await savePlainRun(root,run);
  const dir = plainRunDirectory(root,runId), transcript = path.join(dir,"transcript.jsonl");
  const threadId = randomUUID();
  const record = turn => appendFile(transcript,JSON.stringify(turn)+"\n",{flush:true});
  const read = () => readPlainTodoLedger(root,runId);
  const seed = () => createPlainTodoExecution(root,runId,"fixture objective",tasks);
  const diff = Buffer.from("diff --git a/status.txt b/status.txt\n-PENDING\n+READY\n");
  const calls = [];
  const worker = async ({runId:actualRunId,text,initial}, override = {}) => {
    assert.equal(actualRunId,runId);
    const ledger = await read();
    assert.equal(ledger.execution.at(-1).status,"STARTED");
    assert.equal(ledger.execution.at(-1).phase,initial ? "WORKER_INITIAL" : "WORKER_FOLLOWUP");
    assert.ok(text.includes("WORKER-only-task"));
    assert.ok(!text.includes("JUDGE-only-task") && !text.includes("CRITIC-only-task"));
    calls.push({initial,text});
    const turnId = randomUUID(), patch = override.diff ?? diff;
    const received = "  Worker says PASS, but this is not approval.\r\n";
    await writeFile(path.join(dir,`${turnId}.diff`),patch);
    await record({runId,role:"WORKER",turnId,threadId,received,sent:override.sent ?? text,diffSha256:`sha256:${hash(patch)}`});
    return {turnId,received,diff:patch.toString(),diffBytes:patch,diffSha256:`sha256:${hash(patch)}`};
  };
  return {root,runId,run,dir,transcript,record,read,seed,worker,calls,diff};
}

test("fresh opt-in real role loop assigns before dispatch and durably observes each role without resolving TODOs", async t => {
  const f = await fixture(t), todoExecution = await f.seed();
  const initial = await f.read();
  assert.equal(initial.candidate,null);
  assert.ok(initial.todos.every(task=>task.status === "OPEN"));
  const {web,submitted,acks} = fakeWeb({beforeSubmit:async(role,input)=>{
    const ledger = await f.read();
    assert.equal(ledger.execution.at(-1).role,role);
    assert.equal(ledger.execution.at(-1).status,"STARTED");
    assert.equal(ledger.execution.at(-1).turnId,input.turnId);
    const body = input.attachment.instructions ? Buffer.from(input.attachment.instructions.base64,"base64").toString() : input.text;
    assert.ok(body.includes(`${role}-only-task`));
    assert.ok(!body.includes("WORKER-only-task"));
    assert.ok(!body.includes(`${role === "JUDGE" ? "CRITIC" : "JUDGE"}-only-task`));
    assert.equal(input.outputSchema,undefined);
  }});
  await runPlainRoleLoop(web,"fixture objective",f.record,f.worker,f.runId,{todoExecution});
  const ledger = await f.read();
  assert.equal(ledger.decisions.length,1);
  assert.equal(ledger.terminal.status,"BLOCKED");
  assert.equal(ledger.terminal.reasonCode,"NO_DIFF_PROGRESS");
  assert.equal(ledger.round,1);
  assert.equal(ledger.revision,initial.revision + 2 * ledger.execution.length + ledger.decisions.length + 1);
  assert.deepEqual(ledger.execution.map(item=>[item.phase,item.status]),[["WORKER_INITIAL","RETURNED"],["JUDGE","RETURNED"],["CRITIC","RETURNED"],["WORKER_FOLLOWUP","RETURNED"]]);
  assert.ok(ledger.todos.every(task=>task.status === "ASSIGNED"));
  assert.deepEqual(acks,["JUDGE","CRITIC"]);
  assert.equal(ledger.candidate.diffSha256,`sha256:${hash(f.diff)}`);
  assert.equal(ledger.execution[1].evidence.responseSha256,sha256Text(answers.JUDGE));
  assert.equal(ledger.execution[2].evidence.responseSha256,sha256Text(answers.CRITIC));
  assert.equal(ledger.execution[1].evidence.turnId,submitted[0].turnId);
  assert.ok(f.calls[1].text.includes(answers.JUDGE) && f.calls[1].text.includes(answers.CRITIC));
  assert.notEqual(ledger.execution[3].evidence.workerTurnId,ledger.candidate.workerTurnId);
  assert.equal((await inspectPlainTodoLedger(f.root,f.runId)).candidateStatus,"STALE");
  assert.deepEqual(await f.read(),ledger);
  assert.equal((JSON.parse(await readFile(path.join(f.dir,"run.json"),"utf8"))).status,"RUNNING");
  await assert.rejects(assignPlainTodo(f.root,f.runId,{todoId:ledger.todos[0].todoId,expectedRevision:ledger.revision,expectedHeadHash:ledger.headHash}),{code:"TODO_ASSIGNMENT_CONFLICT"});
});

test("Critic ACK failure leaves its intent unresolved, no follow-up dispatch and no auto-resume",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,acks} = fakeWeb({failAckRole:"CRITIC"});
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,f.worker,f.runId,{todoExecution}),/test ACK unavailable/);
  const ledger = await f.read();
  assert.deepEqual(ledger.execution.map(x=>x.status),["RETURNED","RETURNED","STARTED"]);
  assert.deepEqual(acks,["JUDGE"]);
  assert.equal(f.calls.length,1);
  await assert.rejects(observeLiveTodoRole(f.root,f.runId,"CRITIC",ledger.execution.at(-1).turnId,sha256Text(answers.CRITIC)),{code:"TODO_EXECUTION_EVIDENCE_INVALID"});
  await assert.rejects(f.seed(),{code:"TODO_LIVE_RUN_INVALID"});
});

test("saved Worker prompt mismatch blocks all reviewer dispatch",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,input=>f.worker(input,{sent:"different"}),f.runId,{todoExecution}),{code:"TODO_EXECUTION_EVIDENCE_INVALID"});
  assert.equal(submitted.length,0);
  assert.equal((await f.read()).execution[0].status,"STARTED");
});

test("out-of-order, duplicate and concurrent role intent cannot dispatch twice",async t=>{
  const f = await fixture(t), execution = await f.seed();
  await assert.rejects(execution.before("JUDGE","premature",`plain_turn_${randomUUID()}`),{code:"TODO_LEDGER_INVALID"});
  const results = await Promise.allSettled([execution.before("WORKER_INITIAL","one"),execution.before("WORKER_INITIAL","two")]);
  assert.equal(results.filter(x=>x.status === "fulfilled").length,1);
  assert.equal((await f.read()).execution.length,1);
  await assert.rejects(execution.before("WORKER_INITIAL","again"),{code:"TODO_LEDGER_INVALID"});
});

test("changed saved candidate prevents the next reviewer from starting",async t=>{
  const f = await fixture(t), execution = await f.seed();
  const text = execution.decorate("WORKER_INITIAL","initial");
  await execution.before("WORKER_INITIAL",text);
  const captured = await f.worker({runId:f.runId,text,initial:true});
  await execution.after("WORKER_INITIAL",captured.turnId,captured.received);
  await writeFile(path.join(f.dir,`${captured.turnId}.diff`),"changed");
  await assert.rejects(execution.before("JUDGE","review",`plain_turn_${randomUUID()}`,{sha256:hash(f.diff)}),{code:"TODO_CANDIDATE_UNAVAILABLE"});
});

test("live seed rejects completed or non-opted-in Runs, and validates explicit tasks for every role",async t=>{
  const f = await fixture(t,{optIn:false});
  await assert.rejects(f.seed(),{code:"TODO_LIVE_RUN_INVALID"});
  const g = await fixture(t,{status:"COMPLETED"});
  await assert.rejects(g.seed(),{code:"TODO_LIVE_RUN_INVALID"});
  assert.equal(validLiveTodoTasks(tasks),true);
  assert.equal(validLiveTodoTasks(tasks.slice(0,2)),false);
  assert.equal(validLiveTodoTasks([...tasks,{...tasks[0],status:"RESOLVED"}]),false);
});

test("unsupported live mode rejects Web Worker and independent/continuation routes before dispatch",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,null,f.runId,{todoExecution}),{code:"TODO_LIVE_RUN_INVALID"});
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,f.worker,f.runId,{todoExecution,reviewerOrder:"CRITIC_INDEPENDENT_FIRST"}),{code:"TODO_LIVE_RUN_INVALID"});
  assert.equal(submitted.length,0);
  assert.equal((await f.read()).revision,1);
});

test("empty final Diff is a saved follow-up observation, never the reviewed candidate or resolved task",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web} = fakeWeb();
  await runPlainRoleLoop(web,"fixture objective",f.record,input=>f.worker(input,input.initial?{}:{diff:Buffer.alloc(0)}),f.runId,{todoExecution});
  const ledger = await f.read();
  assert.equal(ledger.execution[3].evidence.diffUtf8Bytes,0);
  assert.equal(ledger.execution[3].evidence.diffSha256,sha256Text(""));
  assert.equal(ledger.candidate.workerTurnId,ledger.execution[0].evidence.workerTurnId);
  assert.equal(ledger.terminal.reasonCode,"NO_REWORK_DIFF");
  assert.equal(ledger.terminal.status,"BLOCKED");
  assert.equal(ledger.round,1);
  assert.deepEqual(await f.read(),ledger);
  assert.equal(ledger.candidate.diffUtf8Bytes,f.diff.length);
  assert.ok(ledger.todos.every(task=>task.status === "ASSIGNED"));
});


test("missing follow-up capture cannot be recorded as a verified empty Diff",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,acks} = fakeWeb();
  const worker = async input => {
    const result = await f.worker(input);
    if (!input.initial) delete result.diffBytes;
    return result;
  };
  const result = await runPlainRoleLoop(web,"fixture objective",f.record,worker,f.runId,{todoExecution});
  const ledger = await f.read();
  assert.equal(ledger.terminal.status,"BLOCKED");
  assert.equal(ledger.terminal.reasonCode,"EXECUTION_FAILED");
  assert.equal(ledger.execution.at(-1).status,"STARTED");
  assert.equal(ledger.execution.at(-1).evidence,undefined);
  assert.equal(ledger.candidate.workerTurnId,ledger.execution[0].evidence.workerTurnId);
  assert.deepEqual(acks,["JUDGE","CRITIC"]);
  assert.equal(result.todoStatus,"BLOCKED");
});

test("a different returned Worker answer cannot be relayed even when the saved capture is valid",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,async input=>({...await f.worker(input),received:"different returned answer"}),f.runId,{todoExecution}),{code:"TODO_EXECUTION_EVIDENCE_INVALID"});
  assert.equal(submitted.length,0);
  assert.equal((await f.read()).execution[0].status,"STARTED");
});

test("execution handle cannot be used with another Run or objective",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,f.worker,`plain_${randomUUID()}`,{todoExecution}),{code:"TODO_LIVE_RUN_INVALID"});
  await assert.rejects(runPlainRoleLoop(web,"different objective",f.record,f.worker,f.runId,{todoExecution}),{code:"TODO_LIVE_RUN_INVALID"});
  assert.equal(submitted.length,0);
  assert.equal(f.calls.length,0);
  assert.equal((await f.read()).revision,1);
});


for (const role of ["JUDGE", "CRITIC"]) {
  for (const boundary of ["binding", "preflight"]) {
    test(`${role} ${boundary} failure records no false TODO intent and does not submit`, async t => {
      const f = await fixture(t), todoExecution = await f.seed();
      const {web, submitted, acks} = fakeWeb();
      const resume = web.resume;
      const lastExpected = role === "JUDGE" ? "WORKER_INITIAL" : "JUDGE";
      const beforeIntent = async () => {
        const ledger = await f.read();
        assert.equal(ledger.execution.at(-1).phase,lastExpected);
        assert.equal(ledger.execution.at(-1).status,"RETURNED");
        assert.equal(ledger.todos.find(task=>task.ownerRole===role).status,"OPEN");
      };
      web.resume = async input => {
        if (boundary === "binding" && input.binding.sessionId.endsWith(`_${role}`)) {
          await beforeIntent();
          throw Object.assign(new Error("fixture binding blocked"),{code:"FIXTURE_BINDING_BLOCKED"});
        }
        return resume(input);
      };
      const verifyStartTab = async (_tab,binding) => {
        if (boundary === "preflight" && binding.sessionId.endsWith(`_${role}`)) {
          await beforeIntent();
          throw Object.assign(new Error("fixture preflight blocked"),{code:"COMPOSER_EXISTING_DRAFT_PROTECTED"});
        }
      };
      await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,f.worker,f.runId,{todoExecution,verifyStartTab}),/fixture (binding|preflight) blocked/);
      await beforeIntent();
      assert.deepEqual(submitted.map(item=>item.role),role === "JUDGE" ? [] : ["JUDGE"]);
      assert.deepEqual(acks,role === "JUDGE" ? [] : ["JUDGE"]);
      assert.equal(f.calls.length,1);
      const turns = (await readFile(f.transcript,"utf8")).trim().split("\n").map(JSON.parse);
      const failed = turns.filter(turn=>turn.role===role);
      assert.equal(failed.length,1);
      assert.equal(failed[0].receipt,"TURN_FAILED");
      assert.equal(failed[0].stage,"BINDING");
      assert.equal(failed[0].diagnostics.todoIntent,"NOT_REQUESTED");
      assert.equal(failed[0].diagnostics.localSubmitInvoked,false);
    });
  }
}

test("intent persistence failure stops submission and records uncertainty rather than guessing",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  const before = todoExecution.before;
  todoExecution.before = async (...args) => {
    if (args[0] !== "JUDGE") return before(...args);
    await before(...args);
    throw new Error("fixture lost intent publication result");
  };
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",f.record,f.worker,f.runId,{todoExecution}),/lost intent publication result/);
  assert.equal(submitted.length,0);
  const ledger = await f.read();
  assert.equal(ledger.execution.at(-1).status,"STARTED");
  const turns = (await readFile(f.transcript,"utf8")).trim().split("\n").map(JSON.parse);
  const failed = turns.at(-1);
  assert.equal(failed.receipt,"TURN_FAILED");
  assert.equal(failed.stage,"TODO_EXECUTION_INTENT");
  assert.equal(failed.diagnostics.todoIntent,"PERSISTENCE_UNCONFIRMED");
  assert.equal(failed.diagnostics.localSubmitInvoked,false);
  await assert.rejects(before("JUDGE","retry",`plain_turn_${randomUUID()}`,{sha256:hash(f.diff)}),{code:"TODO_LEDGER_INVALID"});
});

test("dispatch journal failure after durable intent never submits or auto-retries",async t=>{
  const f = await fixture(t), todoExecution = await f.seed();
  const {web,submitted} = fakeWeb();
  const record = async turn => {
    if (turn.receipt === "DISPATCH_PENDING") throw new Error("fixture dispatch journal failure");
    await f.record(turn);
  };
  await assert.rejects(runPlainRoleLoop(web,"fixture objective",record,f.worker,f.runId,{todoExecution}),/dispatch journal failure/);
  assert.equal(submitted.length,0);
  const ledger = await f.read();
  assert.equal(ledger.execution.at(-1).status,"STARTED");
  const turns = (await readFile(f.transcript,"utf8")).trim().split("\n").map(JSON.parse);
  assert.equal(turns.at(-1).diagnostics.todoIntent,"RECORDED");
  assert.equal(turns.at(-1).diagnostics.localSubmitInvoked,false);
  assert.equal(turns.at(-1).stage,"DISPATCH_RECORD");
});

for (const role of ["JUDGE", "CRITIC"]) {
  test(`legacy ${role} checkpoint cannot resume a LIVE_V1 Run outside the TODO ledger`,async t=>{
    const f = await fixture(t,{optIn:false,status:"FAILED"});
    const turnId = `plain_turn_${randomUUID()}`, workerTurnId = randomUUID();
    const sessionId = `web_${f.runId}_${role}`, conversationId = "fixture-conversation";
    const hashValue = hash(f.diff), received = "Review result", userMessageId = "fixture-user";
    const attachment = {fileName:"review.diff",utf8Bytes:f.diff.length,sha256:hashValue};
    const worker = {runId:f.runId,role:"WORKER",threadId:"fixture-thread",turnId:workerTurnId,
      sent:"넌 이 작업의 구현 담당이야.\nfixture objective 라는 명령을 받았는데 어떻게 해야할까.",answer:"Worker answer",diffSha256:`sha256:${hashValue}`};
    const identity = {runId:f.runId,role,turnId,sessionId,conversationId,conversationUrl:`https://chatgpt.com/c/${conversationId}`};
    const entries = [worker,{...identity,receipt:"DISPATCH_PENDING",diffSha256:hashValue,attachment},
      {...identity,receipt:"RESPONSE_SAVED",userMessageId,assistantMessageId:"fixture-assistant",received,workerDiffSha256:hashValue,
        attachment,receivedAttachment:{...attachment,source:"CHATGPT_MESSAGE_DOWNLOAD",status:"BYTES_MATCHED",turnId,conversationId,userMessageId},diffMatch:true,
        browserReceipt:{status:"PERSISTED",phase:"COMPLETED",deliveryId:turnId,captureId:randomUUID(),persistedAt:Date.now(),manifestSha256:"a".repeat(64),response:{utf8Bytes:Buffer.byteLength(received),sha256:hash(received)}}},
      {...identity,receipt:"ACK_CONFIRMED"}];
    await writeFile(path.join(f.dir,`${workerTurnId}.diff`),f.diff);
    for (const entry of entries) await f.record(entry);
    const metadata = {...f.run,reviewerOrder:role === "CRITIC" ? "CRITIC_INDEPENDENT_FIRST" : "JUDGE_THEN_CRITIC"};
    await savePlainRun(f.root,metadata);
    const readCheckpoint = () => role === "JUDGE" ? readAcknowledgedJudgeCheckpoint(f.root,f.runId,turnId) : readAcknowledgedCriticCheckpoint(f.root,f.runId,null);
    assert.ok(await readCheckpoint(),"legacy fixture must actually be eligible before opting in");
    await savePlainRun(f.root,{...metadata,todoExecutionMode:"LIVE_V1"});
    assert.equal(await readCheckpoint(),null);
  });
}
