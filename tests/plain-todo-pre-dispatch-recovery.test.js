import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { ArtifactStore } from "../src/evidence/artifact-store.js";
import { inspectPreDispatchLiveTodoRecovery, readPlainTodoLedger, seedLivePlainTodoLedger,
  verifyPreDispatchLiveTodoRecovery } from "../src/persistence/plain-todo-ledger.js";
import { plainRunDirectory, savePlainRun } from "../src/plain-run-history.js";
import { GitChangeWorkspace } from "../src/repository/git-change-workspace.js";

const objective = "Change only the first line from PENDING to READY in the isolated worktree.";
const tasks = [
  {ownerRole:"WORKER", title:"Change first line", acceptanceCriteria:"status.txt starts with READY."},
  {ownerRole:"JUDGE", title:"Check first line", acceptanceCriteria:"The current diff proves the first line is READY."},
  {ownerRole:"CRITIC", title:"Check scope", acceptanceCriteria:"Only status.txt changed."},
];

async function failedSeedFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-todo-seed-recovery-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const runId = `plain_${randomUUID()}`;
  const run = {runId, status:"RUNNING", evidenceStatus:"PENDING", reviewerOrder:"JUDGE_THEN_CRITIC",
    todoExecutionMode:"LIVE_V1", turns:[], startTabs:{JUDGE:{tabId:123, documentId:randomUUID()}}};
  await savePlainRun(root, run);
  const seed = await seedLivePlainTodoLedger(root, runId, objective, tasks);
  run.status = "FAILED";
  run.evidenceStatus = "INCOMPLETE";
  run.error = "PLAIN_WORKER_FAILED";
  await savePlainRun(root, run);
  return {root, runId, run, seed};
}

test("dirty source evidence stays untouched while worker gets an isolated HEAD worktree", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-dirty-target-worktree-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const target = path.join(root, "target");
  fs.mkdirSync(target);
  const git = (...args) => execFileSync("git", ["-C", target, ...args], {windowsHide:true});
  git("init", "--quiet");
  git("config", "core.autocrlf", "false");
  fs.writeFileSync(path.join(target, "status.txt"), "PENDING\n");
  git("add", "status.txt");
  git("-c", "user.name=Bridge Test", "-c", "user.email=bridge@example.invalid", "-c", "core.hooksPath=", "commit", "--quiet", "-m", "base");
  const evidence = "preserve this untracked evidence\n";
  fs.writeFileSync(path.join(target, "existing-evidence.txt"), evidence);
  const beforeStatus = git("status", "--porcelain=v1", "--untracked-files=all").toString("utf8");
  const worktree = path.join(root, "worker");
  const worker = GitChangeWorkspace.create({targetRoot:target, workspaceRoot:worktree,
    artifactStore:new ArtifactStore(path.join(root, "artifacts"))});
  t.after(() => worker.cleanup());

  assert.equal(fs.existsSync(path.join(worktree, "existing-evidence.txt")), false);
  assert.equal(fs.readFileSync(path.join(worktree, "status.txt"), "utf8"), "PENDING\n");
  fs.writeFileSync(path.join(worktree, "status.txt"), "READY\n");
  const capture = worker.capture();
  assert.deepEqual(capture.changedFiles, ["status.txt"]);
  assert.equal(fs.readFileSync(path.join(target, "status.txt"), "utf8"), "PENDING\n");
  assert.equal(fs.readFileSync(path.join(target, "existing-evidence.txt"), "utf8"), evidence);
  assert.equal(git("status", "--porcelain=v1", "--untracked-files=all").toString("utf8"), beforeStatus);
});

test("pre-dispatch recovery accepts only the exact seed-only failed TODO Run", async (t) => {
  const {root, runId} = await failedSeedFixture(t);
  const observed = await inspectPreDispatchLiveTodoRecovery(root, runId);
  assert.ok(observed);
  assert.equal(observed.ledger.revision, 1);
  assert.equal(observed.ledger.execution.length, 0);
  assert.ok(await verifyPreDispatchLiveTodoRecovery(root, runId, {objective, tasks}));
  assert.equal(await verifyPreDispatchLiveTodoRecovery(root, runId, {objective:`${objective} `, tasks}), null);
  assert.equal(await verifyPreDispatchLiveTodoRecovery(root, runId, {objective, tasks:tasks.slice(0, 2)}), null);
});

test("an empty per-run artifacts directory does not hide a seed-only recovery candidate", async (t) => {
  const {root, runId} = await failedSeedFixture(t);
  fs.mkdirSync(path.join(plainRunDirectory(root, runId), "artifacts"));
  assert.ok(await inspectPreDispatchLiveTodoRecovery(root, runId));
  fs.writeFileSync(path.join(plainRunDirectory(root, runId), "artifacts", "receipt.json"), "evidence");
  assert.equal(await inspectPreDispatchLiveTodoRecovery(root, runId), null);
});

test("transcript, dispatch artifacts, or a consumed retry marker disable seed-only recovery", async (t) => {
  for (const name of ["transcript.jsonl", "worker-thread.json", "turn.diff"]) {
    await t.test(name, async t2 => {
      const {root, runId} = await failedSeedFixture(t2);
      const target = path.join(plainRunDirectory(root, runId), name);
      fs.writeFileSync(target, "evidence");
      assert.equal(await inspectPreDispatchLiveTodoRecovery(root, runId), null);
    });
  }
  await t.test("retry marker", async t2 => {
    const {root, runId, run} = await failedSeedFixture(t2);
    run.todoPreDispatchRecovery = {attempt:1, status:"STARTED", requestFingerprint:"a".repeat(64)};
    await savePlainRun(root, run);
    assert.equal(await inspectPreDispatchLiveTodoRecovery(root, runId), null);
  });
});

test("the authorized retry reuses the immutable seed without adding a second seed", async (t) => {
  const {root, runId, run, seed} = await failedSeedFixture(t);
  run.status = "RUNNING";
  run.todoPreDispatchRecovery = {attempt:1, status:"STARTED", requestFingerprint:"b".repeat(64)};
  await savePlainRun(root, run);
  const resumed = await seedLivePlainTodoLedger(root, runId, objective, tasks);
  assert.equal(resumed.revision, seed.revision);
  assert.equal(resumed.headHash, seed.headHash);
  assert.equal((await readPlainTodoLedger(root, runId)).revision, 1);
});
