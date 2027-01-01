import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, readFile, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { canonicalJson, sha256Text } from "../domain/canonical-json.js";
import { buildTodoEvent, exactTodoKeys, isTodoRunId, replayTodoEvent, sameTodoCandidate, seedTodoPayload, todoError,
  TODO_LIMIT, validTodoCandidate, validWorkerObservation, seedLiveTodoPayload, classifyLiveTodoApproval, parseLiveTodoVerdicts, summarizeLiveTodoApprovals } from "../domain/plain-todo-ledger.js";
import { plainRunDirectory, readPlainRun, reviewerCheckpoint } from "../plain-run-history.js";

const eventName = revision => `${String(revision).padStart(8, "0")}.json`;
const temporaryName = /^\.pending-[0-9a-f-]{36}$/u;
function ledgerDirectory(root, runId) {
  if (!isTodoRunId(runId)) throw todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.");
  return path.join(plainRunDirectory(root, runId), "todo-ledger-v1");
}

async function statOptional(file) {
  try { return await lstat(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

/** A missing ledger is normal for legacy Runs; an invalid ledger is not. */
export async function readPlainTodoLedger(root, runId) {
  const directory = ledgerDirectory(root, runId);
  const stat = await statOptional(directory);
  if (!stat) return null;
  if (!stat.isDirectory()) throw todoError("TODO_LEDGER_INVALID", "TODO ledger directory is not a directory.");
  const names = (await readdir(directory)).filter(name => !temporaryName.test(name)).sort();
  if (names.length > 512) throw todoError("TODO_LEDGER_INVALID", "TODO journal exceeds its v1 limit.");
  let ledger = null;
  for (const [index, name] of names.entries()) {
    const file = path.join(directory, name);
    if (name !== eventName(index + 1) || !(await statOptional(file))?.isFile()) {
      throw todoError("TODO_LEDGER_INVALID", "TODO journal has a gap or unexpected entry.");
    }
    let event;
    try {
      const stored = await readFile(file, "utf8");
      event = JSON.parse(stored);
      if (stored !== canonicalJson(event) + "\n") throw new Error("Noncanonical event");
      ledger = replayTodoEvent(runId, ledger, event);
    } catch (error) {
      throw todoError("TODO_LEDGER_INVALID", `Invalid TODO event ${name}.`);
    }
  }
  return ledger;
}

/** This v1 foundation binds a saved Worker diff, not a complete frozen source tree. */
export async function readPlainTodoCandidate(root, runId) {
  if (!isTodoRunId(runId)) throw todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.");
  const run = await readPlainRun(root, runId);
  if (!run || run.status !== "COMPLETED" || run.runId !== runId) return null;
  return readLatestTodoCapture(root, run, false);
}

async function readLatestTodoCapture(root, run, allowEmpty) {
  const runId = run.runId;
  const workers = run.turns.filter(turn => turn.role === "WORKER" && turn.receipt !== "WORKER_CLEANUP");
  const worker = workers.at(-1);
  if (!worker || worker.receipt || typeof worker.turnId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(worker.turnId)
    || typeof worker.received !== "string" || !worker.received.trim()
    || typeof worker.threadId !== "string" || !worker.threadId.trim()
    || typeof worker.diffSha256 !== "string" || !/^(?:sha256:)?[0-9a-f]{64}$/u.test(worker.diffSha256)
    || workers.filter(turn => turn.turnId === worker.turnId).length !== 1) return null;
  const file = path.join(plainRunDirectory(root, runId), `${worker.turnId}.diff`);
  if (!(await statOptional(file))?.isFile()) return null;
  const bytes = await readFile(file);
  const hash = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
  if (hash !== `sha256:${worker.diffSha256.replace(/^sha256:/u, "")}` || !Buffer.from(bytes.toString("utf8")).equals(bytes)) return null;
  const candidate = { workerTurnId:worker.turnId, workerThreadId:worker.threadId, diffSha256:hash,
    diffUtf8Bytes:bytes.length, workerAnswerSha256:sha256Text(worker.received) };
  return (allowEmpty ? validWorkerObservation(candidate) : validTodoCandidate(candidate)) ? candidate : null;
}

export async function inspectPlainTodoLedger(root, runId) {
  const ledger = await readPlainTodoLedger(root, runId);
  const liveRun = ledger?.mode === "LIVE" ? await readPlainRun(root, runId) : null;
  const currentCandidate = ledger?.mode === "LIVE"
    ? (liveRun && ["RUNNING", "COMPLETED", "FAILED"].includes(liveRun.status) ? await readLatestTodoCapture(root, liveRun, true) : null)
    : await readPlainTodoCandidate(root, runId);
  const candidateStatus = !currentCandidate ? "UNAVAILABLE" : !ledger ? "UNSEEDED"
    : sameTodoCandidate(ledger.candidate, currentCandidate) ? "CURRENT" : "STALE";
  return { ledger, currentCandidate, candidateStatus };
}

/** Publish a flushed immutable file, atomically refusing an occupied revision (including another process). */
async function publish(root, runId, event) {
  const directory = ledgerDirectory(root, runId);
  await mkdir(directory, { recursive:false }).catch(error => { if (error.code !== "EEXIST") throw error; });
  if (!(await lstat(directory)).isDirectory()) throw todoError("TODO_LEDGER_INVALID", "Invalid TODO ledger directory.");
  const temp = path.join(directory, `.pending-${randomUUID()}`);
  const handle = await open(temp, "wx");
  try {
    try {
      await handle.writeFile(canonicalJson(event) + "\n");
      await handle.sync();
    } finally { await handle.close(); }
    try { await link(temp, path.join(directory, eventName(event.revision))); }
    catch (error) {
      if (error.code === "EEXIST") throw todoError("TODO_REVISION_CONFLICT", "Another operation published this TODO revision.");
      throw error;
    }
  } finally {
    // The published revision is already immutable. A failed temp cleanup is harmless to replay.
    await unlink(temp).catch(() => {});
  }
}

export async function seedPlainTodoLedger(root, runId, candidate, tasks) {
  const payload = seedTodoPayload(candidate, tasks);
  const snapshot = await inspectPlainTodoLedger(root, runId);
  if (snapshot.ledger) throw todoError("TODO_REVISION_CONFLICT", "TODO ledger already exists.");
  if (!sameTodoCandidate(snapshot.currentCandidate, candidate)) throw todoError("TODO_CANDIDATE_UNAVAILABLE", "Saved Worker candidate changed or is unavailable.");
  const event = buildTodoEvent(runId, null, "SEED", payload);
  await publish(root, runId, event);
  return replayTodoEvent(runId, null, event);
}

export async function assignPlainTodo(root, runId, input) {
  if (!exactTodoKeys(input, ["todoId", "expectedRevision", "expectedHeadHash"])) {
    throw todoError("TODO_INPUT_INVALID", "Unexpected assignment fields.");
  }
  const {todoId, expectedRevision, expectedHeadHash} = input;
  if (typeof todoId !== "string" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1
    || typeof expectedHeadHash !== "string" || !/^sha256:[0-9a-f]{64}$/u.test(expectedHeadHash)) {
    throw todoError("TODO_INPUT_INVALID", "Assignment requires exact TODO ID and expected revision/hash.");
  }
  const snapshot = await inspectPlainTodoLedger(root, runId);
  const ledger = snapshot.ledger;
  if (!ledger || ledger.revision !== expectedRevision || ledger.headHash !== expectedHeadHash) {
    throw todoError("TODO_REVISION_CONFLICT", "TODO ledger revision changed or is missing.");
  }
  if (ledger.mode === "LIVE") throw todoError("TODO_ASSIGNMENT_CONFLICT", "Live assignments are owned by the executing Controller.");
  if (snapshot.candidateStatus !== "CURRENT") throw todoError("TODO_CANDIDATE_UNAVAILABLE", "TODO candidate changed or is unavailable.");
  if (!ledger.todos.some(todo => todo.todoId === todoId && todo.status === "OPEN")) {
    throw todoError("TODO_ASSIGNMENT_CONFLICT", "Only an existing OPEN TODO can be assigned to its recorded role.");
  }
  const event = buildTodoEvent(runId, ledger, "ASSIGN", {todoId});
  await publish(root, runId, event);
  return replayTodoEvent(runId, ledger, event);
}

/** Internal-only entry points. The dashboard mutation route never accepts live events. */
export async function seedLivePlainTodoLedger(root, runId, objective, tasks) {
  const run = await readPlainRun(root, runId);
  const {verdictProtocol, ...legacyPayload} = seedLiveTodoPayload(sha256Text(objective), tasks);
  const payload = run?.provider === "CHATGPT_WEB" ? {...legacyPayload, verdictProtocol} : legacyPayload;
  if (run?.status !== "RUNNING" || run.todoExecutionMode !== "LIVE_V1" || run.turns.length !== 0) {
    throw todoError("TODO_LIVE_RUN_INVALID", "A fresh opt-in Run is required.");
  }
  const prior = await readPlainTodoLedger(root, runId);
  if (run.todoPreDispatchRecovery) {
    const priorTasks = prior?.todos?.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria}));
    if (!prior || prior.mode !== "LIVE" || prior.revision !== 1 || prior.execution.length || prior.candidate || prior.terminal
      || prior.objectiveSha256 !== payload.objectiveSha256
      || canonicalJson(priorTasks) !== canonicalJson(tasks)) {
      throw todoError("TODO_LIVE_RUN_INVALID", "The pre-dispatch TODO seed cannot be resumed.");
    }
    return prior;
  }
  if (prior) throw todoError("TODO_LIVE_RUN_INVALID", "A fresh opt-in Run is required.");
  const event = buildTodoEvent(runId, null, "LIVE_SEED", payload);
  await publish(root, runId, event);
  return replayTodoEvent(runId, null, event);
}

/** Returns only seed-only failures where no role intent, response, or candidate could have been dispatched. */
export async function inspectPreDispatchLiveTodoRecovery(root, runId) {
  const run = await readPlainRun(root, runId);
  if (!run || run.status !== "FAILED" || run.error !== "PLAIN_WORKER_FAILED"
    || run.todoExecutionMode !== "LIVE_V1" || run.turns.length !== 0 || run.todoPreDispatchRecovery) return null;
  const directory = plainRunDirectory(root, runId);
  const names = (await readdir(directory)).sort();
  const allowedNames = ["run.json", "todo-ledger-v1"];
  if (names.includes("artifacts")) {
    const artifacts = await statOptional(path.join(directory, "artifacts"));
    if (!artifacts?.isDirectory() || (await readdir(path.join(directory, "artifacts"))).length) return null;
    allowedNames.push("artifacts");
  }
  allowedNames.sort();
  if (canonicalJson(names) !== canonicalJson(allowedNames)) return null;
  const eventNames = (await readdir(path.join(directory, "todo-ledger-v1"))).sort();
  if (canonicalJson(eventNames) !== canonicalJson([eventName(1)])) return null;
  const ledger = await readPlainTodoLedger(root, runId);
  if (!ledger || ledger.mode !== "LIVE" || ledger.revision !== 1 || ledger.execution.length
    || ledger.candidate || ledger.terminal || ledger.round !== 1) return null;
  return {run, ledger};
}

export async function verifyPreDispatchLiveTodoRecovery(root, runId, {objective, tasks}) {
  if (typeof objective !== "string" || !objective.trim() || !Array.isArray(tasks)) return null;
  const state = await inspectPreDispatchLiveTodoRecovery(root, runId);
  if (!state || state.ledger.objectiveSha256 !== sha256Text(objective)) return null;
  const storedTasks = state.ledger.todos.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria}));
  return canonicalJson(storedTasks) === canonicalJson(tasks) ? state : null;
}

async function liveSnapshot(root, runId) {
  const run = await readPlainRun(root, runId);
  const ledger = await readPlainTodoLedger(root, runId);
  if (run?.status !== "RUNNING" || run.todoExecutionMode !== "LIVE_V1" || ledger?.mode !== "LIVE")
    throw todoError("TODO_LIVE_RUN_INVALID", "Live Run and ledger are not available.");
  return {run, ledger};
}

export async function startLiveTodoRole(root, runId, payload) {
  const {run, ledger} = await liveSnapshot(root, runId);
  if (ledger.candidate && !sameTodoCandidate(ledger.candidate, await readLatestTodoCapture(root, run, false)))
    throw todoError("TODO_CANDIDATE_UNAVAILABLE", "Worker candidate changed before role execution.");
  const event = buildTodoEvent(runId, ledger, "ROLE_STARTED", payload);
  await publish(root, runId, event);
}

export async function observeLiveTodoRole(root, runId, phase, turnId, responseSha256, diffBytes) {
  const {run, ledger} = await liveSnapshot(root, runId);
  const started = ledger.execution.at(-1);
  const invalid = () => todoError("TODO_EXECUTION_EVIDENCE_INVALID", "Saved turn does not match the active TODO execution intent.");
  if (!started || started.phase !== phase || started.status !== "STARTED") throw invalid();
  let evidence;
  if (started.role === "WORKER") {
    const captures = run.turns.filter(turn => turn.role === "WORKER" && !turn.receipt);
    const worker = captures.at(-1);
    const capture = await readLatestTodoCapture(root, run, phase === "WORKER_FOLLOWUP");
    evidence = capture && {...capture, workerCount:captures.length};
    if (!evidence || (phase === "WORKER_FOLLOWUP" && (!Buffer.isBuffer(diffBytes)
      || diffBytes.length !== evidence.diffUtf8Bytes || `sha256:${createHash("sha256").update(diffBytes).digest("hex")}` !== evidence.diffSha256))
      || evidence.workerAnswerSha256 !== responseSha256 || worker.turnId !== turnId || evidence.workerTurnId !== turnId
      || typeof worker.sent !== "string" || sha256Text(worker.sent) !== started.promptSha256
      || captures.length !== ledger.execution.filter(item => item.role === "WORKER").length) throw invalid();
  } else {
    if (turnId !== started.turnId || !sameTodoCandidate(ledger.candidate, await readLatestTodoCapture(root, run, false))) throw invalid();
    const replies = run.turns.filter(turn => turn.role === started.role && turn.turnId === turnId && turn.receipt === "RESPONSE_SAVED");
    const response = replies[0];
    const verified = replies.length === 1 && reviewerCheckpoint(run.turns, response, true);
    const dispatch = verified && verified.dispatch;
    const receipt = response?.browserReceipt;
    if (!dispatch || !receipt || typeof dispatch.sent !== "string" || sha256Text(dispatch.sent) !== started.promptSha256
      || response.sent !== dispatch.sent || dispatch.attachment?.sha256 !== started.diffSha256.slice(7)
      || dispatch.attachment?.utf8Bytes !== ledger.candidate.diffUtf8Bytes
      || (dispatch.attachment?.instructions ? `sha256:${dispatch.attachment.instructions.sha256}` : null) !== started.instructionsSha256
      || response.workerDiffSha256?.replace(/^sha256:/u, "") !== started.diffSha256.slice(7)
      || typeof response.received !== "string" || !response.received.trim() || sha256Text(response.received) !== responseSha256) throw invalid();
    evidence = {turnId, sessionId:response.sessionId, conversationId:response.conversationId,
      userMessageId:response.userMessageId, assistantMessageId:response.assistantMessageId,
      captureId:receipt.captureId, responseSha256:sha256Text(response.received)};
  }
  const observationOnly = phase === "WORKER_FOLLOWUP"
    && (evidence.diffUtf8Bytes === 0 || evidence.diffSha256 === ledger.candidate.diffSha256);
  const event = buildTodoEvent(runId, ledger, observationOnly ? "FOLLOWUP_OBSERVED" : "ROLE_RETURNED", {phase, evidence});
  await publish(root, runId, event);
}

export async function decideLiveTodoRound(root, runId, { judgeAnswer, criticAnswer, diagnose }) {
  const {run, ledger} = await liveSnapshot(root, runId);
  const critic = ledger.execution.at(-1), judge = ledger.execution.at(-2);
  const invalid = () => todoError("TODO_REVIEW_EVIDENCE_INVALID", "Both acknowledged reviews must match the current Diff and round.");
  if (!judge || !critic || judge.phase !== "JUDGE" || critic.phase !== "CRITIC"
    || judge.status !== "RETURNED" || critic.status !== "RETURNED" || judge.round !== ledger.round || critic.round !== ledger.round
    || typeof judgeAnswer !== "string" || typeof criticAnswer !== "string"
    || sha256Text(judgeAnswer) !== judge.evidence?.responseSha256 || sha256Text(criticAnswer) !== critic.evidence?.responseSha256
    || !sameTodoCandidate(ledger.candidate, await readLatestTodoCapture(root, run, false))) throw invalid();
  const pending = ledger.todos.filter(todo => todo.status !== "RESOLVED");
  const judgeVerdicts = ledger.verdictProtocol === 2 ? parseLiveTodoVerdicts(judgeAnswer, "JUDGE", judge.turnId, pending) : null;
  const criticVerdicts = ledger.verdictProtocol === 2 ? parseLiveTodoVerdicts(criticAnswer, "CRITIC", critic.turnId, pending) : null;
  const rows = pending.map((todo, index) => {
    const judgeApproval = judgeVerdicts ? judgeVerdicts[index].approval : classifyLiveTodoApproval(judgeAnswer, todo);
    const criticApproval = criticVerdicts ? criticVerdicts[index].approval : classifyLiveTodoApproval(criticAnswer, todo);
    const outcome = judgeApproval === "APPROVED" && criticApproval === "APPROVED" ? "RESOLVED" : "OPEN";
    const reasonCode = outcome === "RESOLVED" ? "BOTH_REVIEWERS_APPROVED"
      : judgeApproval === "INSUFFICIENT" || criticApproval === "INSUFFICIENT" ? "REVIEW_EVIDENCE_INSUFFICIENT" : "REVIEW_REQUIRES_WORK";
    return {todoId:todo.todoId, judgeApproval, criticApproval, outcome, reasonCode};
  });
  const event = buildTodoEvent(runId, ledger, "ROUND_DECIDED", {round:ledger.round, candidateDiffSha256:ledger.candidate.diffSha256,
    judge:{turnId:judge.turnId, responseSha256:judge.evidence.responseSha256,
      approval:summarizeLiveTodoApprovals(rows.map(row => row.judgeApproval))},
    critic:{turnId:critic.turnId, responseSha256:critic.evidence.responseSha256,
      approval:summarizeLiveTodoApprovals(rows.map(row => row.criticApproval))}, todos:rows});
  await publish(root, runId, event);
  // Diagnostics are observational and must never change the persisted decision.
  for (const [role, turnId, verdicts] of [["JUDGE", judge.turnId, judgeVerdicts], ["CRITIC", critic.turnId, criticVerdicts]]) {
    if (!verdicts || typeof diagnose !== "function") continue;
    const counts = new Map();
    for (const verdict of verdicts) if (verdict.reason) counts.set(verdict.reason, (counts.get(verdict.reason) ?? 0) + 1);
    for (const [reason, count] of counts) {
      try { diagnose({role, turnId, verdictReason:reason, count}); } catch { /* Best effort only. */ }
    }
  }
  return replayTodoEvent(runId, ledger, event);
}

export async function terminateLiveTodoRun(root, runId, reasonCode) {
  const {ledger} = await liveSnapshot(root, runId);
  if (ledger.terminal) return ledger;
  const openTodoIds = ledger.todos.filter(todo => todo.status !== "RESOLVED").map(todo => todo.todoId);
  const status = reasonCode === "ALL_REQUIRED_TODOS_RESOLVED" && openTodoIds.length === 0 ? "RESOLVED" : "BLOCKED";
  const event = buildTodoEvent(runId, ledger, "RUN_TERMINATED", {round:ledger.round, status, reasonCode,
    openTodoIds:status === "RESOLVED" ? [] : openTodoIds});
  await publish(root, runId, event);
  return replayTodoEvent(runId, ledger, event);
}
