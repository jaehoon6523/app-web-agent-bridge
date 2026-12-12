import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, unlink, appendFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sha256Text, canonicalJson, sha256CanonicalJson } from "../src/domain/canonical-json.js";
import { plainRunDirectory, savePlainRun } from "../src/plain-run-history.js";
import { assignPlainTodo, inspectPlainTodoLedger, readPlainTodoCandidate, readPlainTodoLedger, seedPlainTodoLedger } from "../src/persistence/plain-todo-ledger.js";
import { registerPlainTodoRoutes } from "../src/orchestration/plain-todo-routes.js";

const tasks = [
  {ownerRole:"WORKER",title:"Implement",acceptanceCriteria:"The specified test passes."},
  {ownerRole:"JUDGE",title:"Review",acceptanceCriteria:"Review the same captured Diff."},
  {ownerRole:"CRITIC",title:"Find missed cases",acceptanceCriteria:"Identify unsupported claims."},
];
const diff = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n";
const answer = "  # 완료라고 말한 응답\r\n\r\n```json\n{\"done\":true}\n```\n";
async function fixture(t, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-todo-ledger-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const runId = `plain_${randomUUID()}`, turnId = randomUUID(), threadId = randomUUID();
  const directory = plainRunDirectory(root,runId);
  const run = {runId,status:options.status ?? "COMPLETED",evidenceStatus:"PENDING",startedAt:new Date().toISOString()};
  const worker = {runId,role:"WORKER",threadId,turnId,received:answer,diffSha256:sha256Text(diff),changedFiles:["a.txt"]};
  await savePlainRun(root,run);
  await writeFile(path.join(directory,"transcript.jsonl"),JSON.stringify(worker)+"\n");
  const diffFile = path.join(directory,`${turnId}.diff`);
  await writeFile(diffFile,diff);
  const candidate = {workerTurnId:turnId,workerThreadId:threadId,diffSha256:sha256Text(diff),diffUtf8Bytes:Buffer.byteLength(diff),workerAnswerSha256:sha256Text(answer)};
  const journal = path.join(directory,"todo-ledger-v1");
  return {root,runId,run,directory,worker,diffFile,candidate,journal,
    seed:() => seedPlainTodoLedger(root,runId,candidate,tasks),
    inspect:() => inspectPlainTodoLedger(root,runId),
    assign:(ledger,index=0) => assignPlainTodo(root,runId,{todoId:ledger.todos[index].todoId,expectedRevision:ledger.revision,expectedHeadHash:ledger.headHash})};
}

test("legacy completed Run is readable without creating a TODO ledger or interpreting its free text", async t => {
  const f = await fixture(t);
  assert.deepEqual(await f.inspect(),{ledger:null,currentCandidate:f.candidate,candidateStatus:"UNSEEDED"});
  assert.equal((await readdir(f.directory)).includes("todo-ledger-v1"),false);
});

test("explicit seed stores OPEN tasks with controller IDs and exact saved Worker Diff/answer identity", async t => {
  const f = await fixture(t);
  const metadata = await readFile(path.join(f.directory,"run.json"));
  const transcript = await readFile(path.join(f.directory,"transcript.jsonl"));
  const ledger = await f.seed();
  assert.equal(ledger.revision,1);
  assert.deepEqual(ledger.candidate,f.candidate);
  assert.deepEqual(ledger.todos.map(({ownerRole,status})=>({ownerRole,status})),tasks.map(({ownerRole})=>({ownerRole,status:"OPEN"})));
  assert.equal(new Set(ledger.todos.map(todo=>todo.todoId)).size,tasks.length);
  assert.equal((await f.inspect()).candidateStatus,"CURRENT");
  assert.deepEqual(await readPlainTodoLedger(f.root,f.runId),ledger);
  assert.deepEqual(await readFile(path.join(f.directory,"run.json")),metadata);
  assert.deepEqual(await readFile(path.join(f.directory,"transcript.jsonl")),transcript);
  assert.deepEqual(await readdir(f.journal),["00000001.json"]);
});

test("assignment only changes the named OPEN TODO, never resolves it or changes owner, and replays after restart", async t => {
  const f = await fixture(t);
  const seeded = await f.seed();
  const first = await readFile(path.join(f.journal,"00000001.json"));
  const assigned = await f.assign(seeded,1);
  assert.equal(assigned.revision,2);
  assert.equal(assigned.todos[1].status,"ASSIGNED");
  assert.equal(assigned.todos[1].ownerRole,"JUDGE");
  assert.deepEqual(assigned.todos[0],seeded.todos[0]);
  assert.deepEqual(await readFile(path.join(f.journal,"00000001.json")),first);
  assert.deepEqual(await readPlainTodoLedger(f.root,f.runId),assigned);
  await assert.rejects(f.assign(assigned,1),{code:"TODO_ASSIGNMENT_CONFLICT"});
  await assert.rejects(f.assign(seeded,2),{code:"TODO_REVISION_CONFLICT"});
});

test("duplicate seed and concurrent assignment at the same revision cannot overwrite each other", async t => {
  const f = await fixture(t);
  const seeds = await Promise.allSettled([f.seed(),f.seed()]);
  assert.equal(seeds.filter(result=>result.status==="fulfilled").length,1);
  assert.equal(seeds.find(result=>result.status==="rejected").reason.code,"TODO_REVISION_CONFLICT");
  const ledger = await readPlainTodoLedger(f.root,f.runId);
  const assignments = await Promise.allSettled([f.assign(ledger,0),f.assign(ledger,1)]);
  assert.equal(assignments.filter(result=>result.status==="fulfilled").length,1);
  assert.equal(assignments.find(result=>result.status==="rejected").reason.code,"TODO_REVISION_CONFLICT");
  const reloaded = await readPlainTodoLedger(f.root,f.runId);
  assert.equal(reloaded.revision,2);
  assert.equal(reloaded.todos.filter(todo=>todo.status==="ASSIGNED").length,1);
  assert.deepEqual((await readdir(f.journal)).sort(),["00000001.json","00000002.json"]);
});

test("a wrong candidate, unknown field, supplied status, invalid role, or approval cannot seed a ledger", async t => {
  const f = await fixture(t);
  await assert.rejects(seedPlainTodoLedger(f.root,f.runId,{...f.candidate,diffSha256:"sha256:"+"f".repeat(64)},tasks),{code:"TODO_CANDIDATE_UNAVAILABLE"});
  for(const invalid of [[{...tasks[0],status:"RESOLVED"}],[{...tasks[0],ownerRole:"ADMIN"}],[{...tasks[0],approval:true}],[]]) {
    await assert.rejects(seedPlainTodoLedger(f.root,f.runId,f.candidate,invalid),{code:"TODO_INPUT_INVALID"});
  }
  assert.equal(await readPlainTodoLedger(f.root,f.runId),null);
});

test("changed/missing diff bytes make ledger unavailable and prevent mutation", async t => {
  const f = await fixture(t);
  const ledger = await f.seed();
  await writeFile(f.diffFile,diff+"changed");
  assert.equal((await f.inspect()).candidateStatus,"UNAVAILABLE");
  await assert.rejects(f.assign(ledger),{code:"TODO_CANDIDATE_UNAVAILABLE"});
  await unlink(f.diffFile);
  assert.equal(await readPlainTodoCandidate(f.root,f.runId),null);
  assert.deepEqual(await readPlainTodoLedger(f.root,f.runId),ledger);
});

test("a later Worker capture with different bytes makes older ledger stale, not a review of the new candidate", async t => {
  const f = await fixture(t);
  const ledger = await f.seed();
  const nextDiff = diff+"another change\n";
  const next = {...f.worker,turnId:randomUUID(),diffSha256:sha256Text(nextDiff)};
  await appendFile(path.join(f.directory,"transcript.jsonl"),JSON.stringify(next)+"\n");
  await writeFile(path.join(f.directory,`${next.turnId}.diff`),nextDiff);
  const inspected = await f.inspect();
  assert.equal(inspected.candidateStatus,"STALE");
  assert.equal(inspected.currentCandidate.workerTurnId,next.turnId);
  assert.deepEqual(inspected.ledger,ledger);
  await assert.rejects(f.assign(ledger),{code:"TODO_CANDIDATE_UNAVAILABLE"});
});

test("active Run, reused Diff, ambiguous Worker capture, and invalid Run ID are refused", async t => {
  const f = await fixture(t,{status:"RUNNING"});
  await assert.rejects(f.seed(),{code:"TODO_CANDIDATE_UNAVAILABLE"});
  await savePlainRun(f.root,{...f.run,status:"COMPLETED"});
  const file = path.join(f.directory,"transcript.jsonl");
  await writeFile(file,JSON.stringify({...f.worker,receipt:"DIFF_REUSED"})+"\n");
  assert.equal(await readPlainTodoCandidate(f.root,f.runId),null);
  await writeFile(file,JSON.stringify(f.worker)+"\n"+JSON.stringify(f.worker)+"\n");
  assert.equal(await readPlainTodoCandidate(f.root,f.runId),null);
  await assert.rejects(readPlainTodoLedger(f.root,"plain_../../.."),{code:"TODO_INPUT_INVALID"});
});

test("a durable saved free-form answer and ACK do not mutate the TODO journal", async t => {
  const f = await fixture(t);
  const ledger = await f.seed();
  const reviewer = {runId:f.runId,role:"JUDGE",turnId:`plain_turn_${randomUUID()}`,sessionId:`web_${f.runId}_JUDGE`,conversationId:"fixture-conversation"};
  await appendFile(path.join(f.directory,"transcript.jsonl"),JSON.stringify({...reviewer,receipt:"RESPONSE_SAVED",received:"PASS. All done!"})+"\n"+JSON.stringify({...reviewer,receipt:"ACK_CONFIRMED"})+"\n");
  assert.deepEqual((await f.inspect()).ledger,ledger);
  assert.equal((await f.inspect()).candidateStatus,"CURRENT");
});

test("corrupt, cross-Run, or fabricated transition events are rejected rather than silently repaired", async t => {
  const f = await fixture(t);
  const ledger = await f.seed();
  const file = path.join(f.journal,"00000001.json");
  const original = await readFile(file,"utf8");
  const bad = JSON.parse(original);
  bad.payload.todos[0].title = "modified";
  await writeFile(file,canonicalJson(bad)+"\n");
  await assert.rejects(f.inspect(),{code:"TODO_LEDGER_INVALID"});
  await assert.rejects(f.assign(ledger),{code:"TODO_LEDGER_INVALID"});
  const {hash,...foreign} = JSON.parse(original);
  foreign.runId = `plain_${randomUUID()}`;
  await writeFile(file,canonicalJson({...foreign,hash:sha256CanonicalJson(foreign)})+"\n");
  await assert.rejects(f.inspect(),{code:"TODO_LEDGER_INVALID"});
  await writeFile(file,original);
  const event = {schemaVersion:1,runId:f.runId,revision:2,previousHash:ledger.headHash,actor:"CONTROLLER_OPERATOR",type:"RESOLVE",payload:{todoId:ledger.todos[0].todoId},createdAt:new Date().toISOString()};
  await writeFile(path.join(f.journal,"00000002.json"),canonicalJson({...event,hash:sha256CanonicalJson(event)})+"\n");
  await assert.rejects(f.inspect(),{code:"TODO_LEDGER_INVALID"});
});

test("a crash before publication leaves only ignored temporary data; missing interior revision fails closed", async t => {
  const f = await fixture(t);
  await mkdir(f.journal);
  await writeFile(path.join(f.journal,`.pending-${randomUUID()}`),"unfinished");
  assert.equal(await readPlainTodoLedger(f.root,f.runId),null);
  const seeded = await f.seed();
  await f.assign(seeded);
  await unlink(path.join(f.journal,"00000001.json"));
  await assert.rejects(f.inspect(),{code:"TODO_LEDGER_INVALID"});
});

test("route registration uses existing guards; invalid commands cannot resolve or authorize Apply", async t => {
  const f = await fixture(t);
  const routes = {};
  const readGuard = ()=>{}, mutationGuard = ()=>{};
  registerPlainTodoRoutes({app:{get:(...args)=>{routes.get=args;},post:(...args)=>{routes.post=args;}},root:f.root,requireDashboardRead:readGuard,requireDashboardMutation:mutationGuard});
  assert.equal(routes.get[0],"/api/plain-worker-loop/:runId/todos");
  assert.equal(routes.get[1],readGuard);
  assert.equal(routes.post[1],mutationGuard);
  async function invoke(method,body) {
    let status=200,data;
    const res = {status(value){status=value;return this;},json(value){data=value;return this;}};
    await routes[method][2]({params:{runId:f.runId},body},res);
    return {status,data};
  }
  assert.equal((await invoke("get")).data.candidateStatus,"UNSEEDED");
  const seeded = await invoke("post",{command:"SEED",candidate:f.candidate,todos:tasks});
  assert.equal(seeded.status,201);
  const ledger = seeded.data.ledger;
  assert.equal((await invoke("post",{command:"RESOLVE",todoId:ledger.todos[0].todoId})).status,400);
  assert.equal((await invoke("post",{command:"ASSIGN",todoId:ledger.todos[0].todoId,expectedRevision:ledger.revision,expectedHeadHash:ledger.headHash,approval:true})).status,400);
  const assigned = await invoke("post",{command:"ASSIGN",todoId:ledger.todos[0].todoId,expectedRevision:ledger.revision,expectedHeadHash:ledger.headHash});
  assert.equal(assigned.status,200);
  assert.equal(assigned.data.ledger.todos[0].status,"ASSIGNED");
  assert.equal((await invoke("post",{command:"ASSIGN",todoId:ledger.todos[1].todoId,expectedRevision:ledger.revision,expectedHeadHash:ledger.headHash})).status,409);
});
