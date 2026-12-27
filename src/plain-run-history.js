import { persistedReviewBody } from "./review-prompt.js";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { recoverBatch07RunFromSavedEvidence } from "./plain-run-recovery-batch07.js";
import { setTimeout as delay } from "node:timers/promises";
import { canonicalWebConversationUrl, extractWebConversationId, webConversationProviderForUrl } from "./runtime/web/provider-registry.js";
import { responseCaptureProvenance } from "./orchestration/response-capture-provenance.js";

const validId = /^plain_[0-9a-f-]{36}$/u;

export function plainRunDirectory(root, runId) {
  if (!validId.test(runId)) throw new TypeError("Invalid plain Run ID.");
  return path.join(root, `plain-worker-${runId}`);
}

export async function readReusablePlainDiff(root, sourceRunId, expectedDiff, coverageContractSha256) {
  if (!validId.test(sourceRunId) || !expectedDiff || !coverageContractSha256) return null;
  const run = await readPlainRun(root, sourceRunId);
  const workers = run?.turns.filter(turn => turn.role === "WORKER") ?? [];
  if (!["FAILED", "COMPLETED"].includes(run?.status) || run.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST"
    || run.coverageContractSha256 !== coverageContractSha256 || workers.length !== 1
    || run.expectedDiff?.sha256 !== expectedDiff.sha256 || run.expectedDiff?.utf8Bytes !== expectedDiff.utf8Bytes) return null;
  const [worker] = workers;
  if (!/^[a-f0-9-]{36}$/u.test(worker.turnId ?? "") || worker.diffSha256?.replace(/^sha256:/u, "") !== expectedDiff.sha256) return null;
  const diffBytes = await readFile(path.join(plainRunDirectory(root, sourceRunId), `${worker.turnId}.diff`))
    .catch(error => { if (error.code === "ENOENT") return null; throw error; });
  if (!diffBytes || diffBytes.length !== expectedDiff.utf8Bytes
    || createHash("sha256").update(diffBytes).digest("hex") !== expectedDiff.sha256
    || !Buffer.from(diffBytes.toString("utf8")).equals(diffBytes)) return null;
  return { worker, diffBytes };
}

export async function readReusablePlainDiffSubset(root, sourceRunId, expectedDiff, sourceFiles) {
  if (!expectedDiff || !Array.isArray(sourceFiles) || !sourceFiles.length || new Set(sourceFiles).size !== sourceFiles.length
    || sourceFiles.some(file => typeof file !== "string" || !/^review-input\/(?:[\w.-]+\/)*[\w.-]+$/u.test(file)
      || file.split("/").some(part => part === "." || part === ".."))) return null;
  const source = await readPlainRun(root, sourceRunId);
  const original = source && await readReusablePlainDiff(root, sourceRunId, source.expectedDiff, source.coverageContractSha256);
  if (!original) return null;
  const sections = original.diffBytes.toString("utf8").split(/(?=^diff --git a\/)/mu);
  const selected = sections.filter(section => sourceFiles.some(file =>
    section.startsWith(`diff --git a/${file} b/${file}\nnew file mode `)));
  const diffBytes = Buffer.from(selected.join(""), "utf8");
  const hash = createHash("sha256").update(diffBytes).digest("hex");
  if (selected.length !== sourceFiles.length || !sourceFiles.every(file =>
    selected.some(section => section.startsWith(`diff --git a/${file} b/${file}\n`)))
    || diffBytes.length !== expectedDiff.utf8Bytes || hash !== expectedDiff.sha256) return null;
  return { worker:{ ...original.worker, diffSha256:`sha256:${hash}`, changedFiles:sourceFiles }, diffBytes, subset:true };
}

export async function savePlainRun(root, run) {
  const directory = plainRunDirectory(root, run.runId);
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, "run.json.tmp");
  await writeFile(temporary, JSON.stringify(run));
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(temporary, path.join(directory, "run.json"));
      break;
    } catch (error) {
      if (process.platform !== "win32" || !["EPERM", "EBUSY"].includes(error.code) || attempt === 3) throw error;
      await delay(25 * (attempt + 1));
    }
  }
}

async function readOptional(file) {
  try { return await readFile(file, "utf8"); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

function validTurns(runId, turns) {
  if (typeof runId !== "string" || !validId.test(runId)
    || !turns.every(turn => turn && turn.runId === runId && ["WORKER", "JUDGE", "CRITIC"].includes(turn.role))) return false;
  const workerSessions = [...new Set(turns.filter(turn => turn.role === "WORKER" && turn.threadId).map(turn => turn.threadId))];
  if (workerSessions.length > 1) return false;
  const responses = new Map();
  for (const turn of turns) {
    if (turn.receipt === "RESPONSE_SAVED") {
      if (typeof turn.turnId !== "string" || !turn.turnId) return false;
      responses.set(`${turn.role}:${turn.turnId}`, turn);
    }
    if (turn.browserReceipt?.status === "PERSISTED"
      && (turn.browserReceipt.deliveryId !== turn.turnId
        || !/^[a-f0-9-]{36}$/u.test(turn.browserReceipt.captureId ?? ""))) return false;
    if (turn.receipt === "ACK_CONFIRMED") {
      if (typeof turn.turnId !== "string" || typeof turn.sessionId !== "string" || !turn.sessionId
        || typeof turn.conversationId !== "string" || !turn.conversationId) return false;
      const response = responses.get(`${turn.role}:${turn.turnId}`);
      if (!response || response.conversationId !== turn.conversationId
        || response.sessionId !== turn.sessionId) return false;
    }
    if (turn.receipt === "BROWSER_RECEIPT_PERSISTED") {
      const response = responses.get(`${turn.role}:${turn.turnId}`);
      if (!response || response.sessionId !== turn.sessionId || response.conversationId !== turn.conversationId
        || turn.browserReceipt?.userMessageId !== response.userMessageId
        || turn.browserReceipt?.assistantMessageId !== response.assistantMessageId
        || turn.browserReceipt?.status !== "PERSISTED" || turn.browserReceipt.phase !== "COMPLETED"
        || turn.browserReceipt.deliveryId !== turn.turnId) return false;
    }
  }
  return true;
}

function invalidRun(run, runId, error) {
  return { ...(run ?? {}), runId, status: "INVALID", error, turns: [] };
}

function initialUnsentJudge(dispatch, failure, runId) {
  const evidence = failure?.diagnostics;
  return dispatch?.role === "JUDGE" && dispatch.receipt === "DISPATCH_PENDING"
    && dispatch.runId === runId && dispatch.sessionId === `web_${runId}_JUDGE`
    && /^plain_turn_[0-9a-f-]{36}$/u.test(dispatch.turnId ?? "")
    && Number.isSafeInteger(dispatch.tabId) && /^[a-f0-9-]{36}$/u.test(dispatch.documentId ?? "")
    && dispatch.frameId === 0 && dispatch.conversationUrl === "https://chatgpt.com/" && dispatch.conversationId === null
    && typeof dispatch.sent === "string" && dispatch.sent.trim()
    && Buffer.byteLength(dispatch.sent) === dispatch.sentBodyUtf8Bytes
    && createHash("sha256").update(dispatch.sent).digest("hex") === dispatch.sentBodySha256
    && failure?.runId === runId && failure.role === "JUDGE" && failure.turnId === dispatch.turnId
    && failure.sessionId === dispatch.sessionId && failure.diffSha256 === dispatch.diffSha256
    && failure.receipt === "TURN_FAILED" && failure.code === "MESSAGE_SEND_FAILED" && failure.stage === "SEND_CONTROL"
    && evidence?.dispatchStatus === "NOT_DISPATCHED" && evidence.sendAttempted === false
    && evidence.browserDispatchStarted === false && evidence.documentId === dispatch.documentId && evidence.frameId === 0
    && !evidence.userMessageId && !evidence.observedMessageId && !failure.userMessageId && !failure.assistantMessageId;
}

function safeInitialJudgeBindFailure(turn, runId, turnId, sessionId) {
  const diagnostics = turn?.diagnostics ?? {};
  return turn?.runId === runId && turn.role === "JUDGE" && turn.turnId === turnId
    && turn.sessionId === sessionId && turn.receipt === "TURN_FAILED"
    && turn.stage === "OWNERSHIP_BIND" && turn.code === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
    && (diagnostics.dispatchStatus === undefined || diagnostics.dispatchStatus === "NOT_DISPATCHED")
    && (diagnostics.sendAttempted === undefined || diagnostics.sendAttempted === false)
    && (diagnostics.browserDispatchStarted === undefined || diagnostics.browserDispatchStarted === false)
    && !diagnostics.userMessageId && !diagnostics.observedMessageId
    && !turn.userMessageId && !turn.assistantMessageId;
}

export async function readInitialJudgeRecovery(root, runId, turnId) {
  const run = await readPlainRun(root, runId);
  if (run?.status !== "FAILED" || run.error !== "MESSAGE_SEND_FAILED" || run.reviewerOrder !== "JUDGE_THEN_CRITIC"
    || run.judgeContinuation || run.todoExecutionMode || run.independentOnly) return null;
  const [worker, dispatch, failure, cleanup] = run.turns;
  const recovery = run.firstJudgeRecovery;
  const recoveryFailures = run.turns.slice(cleanup?.receipt === "TAB_CLEANUP" ? 4 : 3);
  const retryingSafeBindFailure = recovery?.turnId === turnId && recovery.status === "RECOVERY_REQUIRED"
    && recovery.error === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED" && (recovery.attempt ?? 1) === 1
    && recoveryFailures.length === 1
    && safeInitialJudgeBindFailure(recoveryFailures[0], runId, turnId, dispatch?.sessionId);
  if (recovery && !retryingSafeBindFailure) return null;
  if (!worker || run.turns.length < 3 || run.turns.length > (retryingSafeBindFailure ? 5 : 4)
    || (cleanup && (cleanup.receipt !== "TAB_CLEANUP" || cleanup.role !== "JUDGE"
      || cleanup.turnId !== turnId || cleanup.tabId !== dispatch?.tabId || cleanup.status !== "SKIPPED"))
    || !initialUnsentJudge(dispatch, failure, runId) || dispatch.turnId !== turnId
    || worker.role !== "WORKER" || worker.receipt || typeof worker.received !== "string" || !worker.received.trim()
    || !/^[a-f0-9-]{36}$/u.test(worker.turnId ?? "") || !/^[a-f0-9-]{36}$/u.test(worker.threadId ?? "")
    || dispatch.diffSha256 !== worker.diffSha256 || dispatch.attachment?.fileName !== "review.diff"
    || dispatch.attachment.instructions) return null;
  const directory = plainRunDirectory(root, runId);
  const [diffBytes, savedThread] = await Promise.all([
    readFile(path.join(directory, `${worker.turnId}.diff`)).catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    }),
    readOptional(path.join(directory, "worker-thread.json")),
  ]);
  const attachment = dispatch.attachment;
  if (!Buffer.isBuffer(diffBytes) || !diffBytes.length || attachment.utf8Bytes !== diffBytes.length
    || attachment.sha256 !== worker.diffSha256.replace(/^sha256:/u, "")
    || attachment.sha256 !== createHash("sha256").update(diffBytes).digest("hex")
    || !savedThread || JSON.parse(savedThread).threadId !== worker.threadId) return null;
  return { run, worker, dispatch, diffBytes };
}

function resolveInitialJudgeRebind(run, turns) {
  const rebounds = turns.filter(turn => turn.receipt === "REBOUND_DISPATCH_PENDING");
  if (!rebounds.length) return turns;
  const [rebound] = rebounds, [, dispatch, failure, cleanup] = turns;
  const target = run.firstJudgeRecovery?.startTab;
  const originalEnd = cleanup?.receipt === "TAB_CLEANUP" ? 4 : 3;
  const priorFailures = turns.slice(originalEnd, turns.indexOf(rebound));
  const retryingAfterSafeBindFailure = run.firstJudgeRecovery?.attempt === 2
    && priorFailures.length === 1
    && safeInitialJudgeBindFailure(priorFailures[0], run.runId, dispatch?.turnId, dispatch?.sessionId);
  if (rebounds.length !== 1 || !initialUnsentJudge(dispatch, failure, run.runId)
    || (!retryingAfterSafeBindFailure && priorFailures.length !== 0)
    || turns.indexOf(rebound) !== originalEnd + priorFailures.length
    || rebound.role !== "JUDGE" || rebound.turnId !== dispatch.turnId || rebound.sessionId !== dispatch.sessionId
    || rebound.tabId !== target?.tabId || rebound.documentId !== target?.documentId
    || rebound.tabId === dispatch.tabId || rebound.documentId === dispatch.documentId
    || rebound.conversationUrl !== dispatch.conversationUrl || rebound.conversationId !== null || rebound.frameId !== 0
    || rebound.sent !== dispatch.sent || rebound.sentBodySha256 !== dispatch.sentBodySha256
    || rebound.sentBodyUtf8Bytes !== dispatch.sentBodyUtf8Bytes || rebound.diffSha256 !== dispatch.diffSha256
    || JSON.stringify(rebound.attachment) !== JSON.stringify(dispatch.attachment)) return null;
  return turns.map(turn => turn === dispatch ? { ...turn, receipt:"SUPERSEDED_UNSENT_DISPATCH" }
    : turn === rebound ? { ...turn, receipt:"DISPATCH_PENDING" } : turn);
}

export function validVerifiedReceipt(turn, dispatch) {
  if (turn?.promptEvidenceInvalid === true) return false;
  const receipt = turn.browserReceipt;
  const matchesWhenPresent = (key, expected) => receipt?.[key] === undefined || receipt[key] === expected;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== turn.turnId
    || !matchesWhenPresent("runId", turn.runId) || !matchesWhenPresent("turnId", turn.turnId)
    || !matchesWhenPresent("conversationId", turn.conversationId)
    || !matchesWhenPresent("userMessageId", turn.userMessageId)
    || !matchesWhenPresent("assistantMessageId", turn.assistantMessageId)
    || !matchesWhenPresent("documentId", turn.documentId ?? dispatch?.documentId)
    || !/^[a-f0-9-]{36}$/u.test(receipt.captureId ?? "") || !Number.isSafeInteger(receipt.persistedAt)
    || receipt.persistedAt <= 0 || !/^[a-f0-9]{64}$/u.test(receipt.manifestSha256 ?? "")
    || !Number.isSafeInteger(receipt.response?.utf8Bytes) || receipt.response.utf8Bytes !== Buffer.byteLength(turn.received ?? "")
    || receipt.response.sha256 !== createHash("sha256").update(turn.received ?? "").digest("hex")) return false;
  if (!turn.workerDiffSha256) return turn.diffMatch === null;
  if (dispatch?.attachment) return verifiedSavedAttachment(turn, dispatch);
  return Number.isSafeInteger(receipt.receivedDiff?.utf8Bytes) && receipt.receivedDiff.utf8Bytes > 0
    && receipt.receivedDiff.sha256 === turn.workerDiffSha256.replace(/^sha256:/u, "")
    && receipt.receivedDiff.utf8Bytes === turn.browserReceivedDiffUtf8Bytes
    && turn.browserReceivedDiffSha256 === receipt.receivedDiff.sha256 && turn.diffMatch === true;
}

export function verifiedSavedAttachment(response, dispatch) {
  if (!dispatch?.attachment) return true;
  const verifies = (expected, recorded, received) => recorded?.fileName === expected.fileName
    && recorded.utf8Bytes === expected.utf8Bytes && recorded.sha256 === expected.sha256
    && received?.source === "CHATGPT_MESSAGE_DOWNLOAD" && received.status === "BYTES_MATCHED"
    && received.turnId === response.turnId && received.conversationId === response.conversationId
    && received.userMessageId === response.userMessageId && received.fileName === expected.fileName
    && received.utf8Bytes === expected.utf8Bytes && received.sha256 === expected.sha256;
  const expected = dispatch.attachment;
  return verifies(expected, response?.attachment, response?.receivedAttachment)
    && (!expected.instructions || verifies(expected.instructions, response.attachment.instructions, response.receivedInstructions))
    && response.diffMatch === true;
}

const instructionsRecoveryReceipt = "INSTRUCTIONS_DOWNLOAD_VERIFIED";
const diffRecoveryReceipt = "DIFF_DOWNLOAD_VERIFIED";

function recoverDiffDownload(turns, entry) {
  const matches = turn => turn.role === entry.role && turn.sessionId === entry.sessionId && turn.turnId === entry.turnId;
  const responses = turns.filter(turn => matches(turn) && turn.receipt === "RESPONSE_SAVED");
  const dispatches = turns.filter(turn => matches(turn) && turn.receipt === "DISPATCH_PENDING");
  const [response] = responses;
  const attachment = dispatches[0]?.attachment;
  const received = entry.receivedAttachment;
  if (responses.length !== 1 || dispatches.length !== 1 || entry.runId !== response?.runId
    || dispatches[0]?.runId !== response?.runId || attachment?.fileName !== "review.diff"
    || turns.some(turn => matches(turn) && ["ACK_CONFIRMED", "RECOVERY_DISCARDED"].includes(turn.receipt))
    || response.conversationUrl !== entry.conversationUrl || response.conversationId !== entry.conversationId
    || response.userMessageId !== received?.userMessageId || response.assistantMessageId !== entry.assistantMessageId
    || typeof response.assistantMessageId !== "string" || response.promptSubmission?.submitted?.matches !== true
    || response.workerDiffSha256?.replace(/^sha256:/u, "") !== attachment.sha256
    || !Number.isSafeInteger(attachment.utf8Bytes) || attachment.utf8Bytes < 1
    || !/^[a-f0-9]{64}$/u.test(attachment.sha256)
    || received?.source !== "CHATGPT_MESSAGE_DOWNLOAD" || received.status !== "BYTES_MATCHED"
    || received.turnId !== response.turnId || received.conversationId !== response.conversationId
    || received.fileName !== attachment.fileName || received.sha256 !== attachment.sha256
    || received.utf8Bytes !== attachment.utf8Bytes || response.attachment?.sha256 !== attachment.sha256
    || response.attachment.fileName !== attachment.fileName || response.attachment.utf8Bytes !== attachment.utf8Bytes
    || (response.receivedAttachment?.status === "BYTES_MATCHED"
      && (response.receivedAttachment.sha256 !== received.sha256 || response.receivedAttachment.utf8Bytes !== received.utf8Bytes))) return null;
  return { ...response, receivedAttachment:received, diffMatch:true,
    browserReceivedDiffSha256:received.sha256, browserReceivedDiffUtf8Bytes:received.utf8Bytes };
}

function recoverInstructions(turns, entry) {
  const matches = turn => turn.turnId === entry.turnId && turn.sessionId === entry.sessionId && turn.role === entry.role;
  const responses = turns.filter(turn => matches(turn) && turn.receipt === "RESPONSE_SAVED");
  const dispatches = turns.filter(turn => matches(turn) && turn.receipt === "DISPATCH_PENDING");
  const [response] = responses;
  if (responses.length !== 1 || dispatches.length !== 1 || !dispatches[0].attachment?.instructions
    || turns.some(turn => matches(turn) && ["ACK_CONFIRMED", "RECOVERY_DISCARDED"].includes(turn.receipt))
    || response.conversationUrl !== entry.conversationUrl
    || response.conversationId !== entry.conversationId || response.userMessageId !== entry.receivedInstructions?.userMessageId
    || response.browserReceipt?.captureId !== entry.captureId
    || (response.receivedInstructions?.status === "BYTES_MATCHED"
      && JSON.stringify(response.receivedInstructions) !== JSON.stringify(entry.receivedInstructions))) return null;
  const recovered = { ...response, receivedInstructions:entry.receivedInstructions };
  return validVerifiedReceipt(recovered, dispatches[0]) ? recovered : null;
}

export function reviewerCheckpoint(turns, response, requireOrderedDispatch = false) {
  const sameTurn = item => item.turnId === response.turnId && item.runId === response.runId
    && item.role === response.role && item.sessionId === response.sessionId;
  const dispatches = turns.filter(item => sameTurn(item) && item.receipt === "DISPATCH_PENDING");
  const conversationMatches = item => sameTurn(item) && item.conversationId === response.conversationId;
  const persisted = turns.filter(item => conversationMatches(item) && item.receipt === "BROWSER_RECEIPT_PERSISTED");
  const acks = turns.filter(item => conversationMatches(item) && item.receipt === "ACK_CONFIRMED");
  const [dispatch] = dispatches, [ack] = acks;
  if (acks.length !== 1 || persisted.length > 1 || ((requireOrderedDispatch || response.attachment
    || dispatches.some(item => item.attachment)) && dispatches.length !== 1)) return null;
  const ackIndex = turns.indexOf(ack), responseIndex = turns.indexOf(response);
  if (persisted.length && turns.indexOf(persisted[0]) >= ackIndex) return null;
  const receipt = response.browserReceipt ?? persisted[0]?.browserReceipt;
  if (!receipt || !validVerifiedReceipt({ ...response, browserReceipt:receipt }, dispatch)) return null;
  if (requireOrderedDispatch && (turns.indexOf(dispatch) >= responseIndex || responseIndex >= ackIndex
    || (persisted.length && (response.browserReceipt || turns.indexOf(persisted[0]) <= responseIndex))
    || ack.conversationUrl !== response.conversationUrl
    || turns.some(item => sameTurn(item) && (item.receipt === "RECOVERY_DISCARDED"
      || (item.receipt === "TURN_FAILED" && turns.indexOf(item) > ackIndex))))) return null;
  return { response, dispatch, ackIndex };
}

function recoveredIndependentRun(run, turns) {
  const legacyAdvisoryFailure = run.status === "FAILED" && run.error === "PLAIN_WORKER_FAILED"
    && validId.test(run.sourceRunId ?? "") && /^[a-f0-9]{64}$/u.test(run.coverageContractSha256 ?? "");
  if (!["RUNNING", "FAILED"].includes(run.status) || run.independentOnly !== true || run.taggedReview
    || run.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || !run.expectedDiff
    || (run.status === "FAILED" && !legacyAdvisoryFailure && !["CODEX_TRANSPORT_CLOSED", "PLAIN_BROWSER_RECEIPT_INVALID",
      "PLAIN_ATTACHMENT_RECEIVED_MISMATCH", "WEB_TURN_AMBIGUOUS"].includes(run.error))) return null;
  const deliveries = turns.filter(item => item.role === "CRITIC" || item.role === "JUDGE");
  const dispatches = deliveries.filter(item => item.receipt === "DISPATCH_PENDING");
  const replies = deliveries.filter(item => item.receipt === "RESPONSE_SAVED");
  if (dispatches.length !== 2 || replies.length !== 2 || deliveries.filter(item => item.receipt === "ACK_CONFIRMED").length !== 2
    || deliveries.some(item => item.receipt === "RECOVERY_DISCARDED")
    || dispatches[0].role !== "CRITIC" || dispatches[1].role !== "JUDGE") return null;
  const critic = reviewerCheckpoint(turns, replies[0], true);
  const judge = reviewerCheckpoint(turns, replies[1], true);
  if (critic?.dispatch !== dispatches[0] || judge?.dispatch !== dispatches[1]
    || critic.ackIndex >= turns.indexOf(judge.dispatch)
    || !critic.response.conversationId || !judge.response.conversationId
    || critic.response.conversationId === judge.response.conversationId
    || [critic, judge].some(({ dispatch, response }) => dispatch.sessionId !== `web_${run.runId}_${dispatch.role}`
      || dispatch.attachment?.sha256 !== run.expectedDiff.sha256 || dispatch.attachment?.utf8Bytes !== run.expectedDiff.utf8Bytes
      || response.workerDiffSha256?.replace(/^sha256:/u, "") !== run.expectedDiff.sha256)) return null;
  const continuation = run.judgeContinuation;
  if (continuation && (continuation.failedJudgeTurnId !== null || continuation.judgeTurnId !== judge.dispatch.turnId)) return null;
  if (legacyAdvisoryFailure && !turns.some(turn => turn.role === "WORKER" && turn.receipt === "DIFF_REUSED"
      && turn.sourceRunId === run.sourceRunId && turn.diffSha256?.replace(/^sha256:/u, "") === run.expectedDiff.sha256)) return null;
  const { error, ...saved } = run;
  return { ...saved, status:"COMPLETED", evidenceStatus:"VERIFIED", reconciledFromJournal:true,
    ...(error ? { recoveredFromError:error } : {}),
    ...(continuation ? { judgeContinuation:{ ...continuation, status:"COMPLETED", phase:"JUDGE_ACKNOWLEDGED",
      error:undefined, judgeAnswerSha256:createHash("sha256").update(judge.response.received).digest("hex") } } : {}) };
}

export async function readDirectory(directory, expectedId) {
  const metadata = expectedId ? await readOptional(path.join(directory, "run.json")) : null;
  let run;
  try { run = metadata === null ? null : JSON.parse(metadata); }
  catch { return invalidRun(null, expectedId, "RUN_INVALID_JSON"); }
  if (run && run.runId !== expectedId) return invalidRun(null, expectedId, "RUN_ID_MISMATCH");
  const file = path.join(directory, "transcript.jsonl");
  const journal = await lstat(file).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const transcript = journal?.isFile() ? await readOptional(file) : null;
  let turns;
  try { turns = transcript?.trim().split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line)) ?? []; }
  catch (error) { if (run) return invalidRun(run, expectedId, "TRANSCRIPT_INVALID_JSON"); return null; }
  if (run) {
    if (!validTurns(expectedId, turns)) return invalidRun(run, expectedId, "TRANSCRIPT_RUN_INTEGRITY_FAILED");
    turns = resolveInitialJudgeRebind(run, turns);
    if (!turns) return invalidRun(run, expectedId, "JUDGE_REBIND_EVIDENCE_INVALID");
    for (const [index, entry] of turns.entries()) {
      if (![instructionsRecoveryReceipt, diffRecoveryReceipt].includes(entry.receipt)) continue;
      if (entry.receipt === diffRecoveryReceipt && turns.slice(0, index).some(previous => previous.receipt === diffRecoveryReceipt
        && previous.runId === entry.runId && previous.role === entry.role && previous.sessionId === entry.sessionId
        && previous.turnId === entry.turnId)) return invalidRun(run, expectedId, "RUN_EVIDENCE_INTEGRITY_FAILED");
      const recover = entry.receipt === diffRecoveryReceipt ? recoverDiffDownload : recoverInstructions;
      const recovered = recover(turns.slice(0, index), entry);
      if (!recovered) return invalidRun(run, expectedId, "RUN_EVIDENCE_INTEGRITY_FAILED");
      const responseIndex = turns.findIndex(turn => turn.receipt === "RESPONSE_SAVED" && turn.turnId === recovered.turnId
        && turn.sessionId === recovered.sessionId && turn.role === recovered.role);
      turns[responseIndex] = recovered;
    }
    run = recoverBatch07RunFromSavedEvidence(run, turns) ?? recoveredIndependentRun(run, turns) ?? run;
    if (run.evidenceStatus === "VERIFIED") {
      const reviewers = turns.filter(turn => ["JUDGE", "CRITIC"].includes(turn.role) && turn.receipt === "RESPONSE_SAVED");
      const rolesPresent = run.crossReviewSourceRunId
        ? reviewers.length === 1 && reviewers[0].role === "CRITIC"
        : reviewers.some(turn => turn.role === "JUDGE") && reviewers.some(turn => turn.role === "CRITIC");
      if (!rolesPresent || reviewers.some(turn => !reviewerCheckpoint(turns, turn))) {
        return invalidRun(run, expectedId, "RUN_EVIDENCE_INTEGRITY_FAILED");
      }
    }
    return { ...run, turns };
  }
  const runId = turns[0]?.runId;
  if ((expectedId && runId !== expectedId) || typeof runId !== "string" || !validId.test(runId)
    || !turns.every(turn => turn && turn.runId === runId && ["WORKER", "JUDGE", "CRITIC"].includes(turn.role))) return null;
  return { runId, startedAt: null, status: "LEGACY", turns };
}

export async function readPlainRun(root, runId) {
  const current = await readDirectory(plainRunDirectory(root, runId), runId);
  if (current) return current;
  return (await listPlainRuns(root)).find(run => run.runId === runId) ?? null;
}

export async function readPlainCrossReviewSource(root, runId) {
  const run = await readPlainRun(root, runId);
  if (!["COMPLETED", "FAILED"].includes(run?.status) || run.taggedReview
    || run.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST") return null;
  const replies = run.turns.filter(turn => turn.receipt === "RESPONSE_SAVED");
  if (replies.length !== 2 || replies[0].role !== "CRITIC" || replies[1].role !== "JUDGE"
    || replies[0].conversationId === replies[1].conversationId) return null;
  let previousAck = -1;
  const verifiedReplies = [];
  for (const reply of replies) {
    const checkpoint = reviewerCheckpoint(run.turns, reply, true);
    const { dispatch, ackIndex } = checkpoint ?? {};
    if (!checkpoint || reply.runId !== runId || run.turns.indexOf(dispatch) <= previousAck
      || run.turns.indexOf(reply) <= run.turns.indexOf(dispatch) || ackIndex <= run.turns.indexOf(reply)
      || !reply.conversationId || !reply.userMessageId || !reply.assistantMessageId || !reply.received?.trim()
      || dispatch.attachment?.sha256 !== run.expectedDiff?.sha256
      || dispatch.attachment?.utf8Bytes !== run.expectedDiff?.utf8Bytes || !dispatch.attachment?.instructions
      || reply.workerDiffSha256?.replace(/^sha256:/u, "") !== run.expectedDiff.sha256
      || !verifiedSavedAttachment(reply, dispatch)
      || run.turns.some(item => item.runId === runId && item.role === reply.role
        && item.turnId === reply.turnId && item.sessionId === reply.sessionId
        && item.receipt === "RECOVERY_DISCARDED")) return null;
    previousAck = ackIndex;
    verifiedReplies.push(reply);
  }
  if (!run.independentOnly) {
    const tail = run.turns.slice(previousAck + 1);
    const [failure] = tail;
    if (run.status !== "FAILED" || tail.length !== 1 || failure?.receipt !== "TURN_FAILED"
      || failure.role !== "CRITIC" || failure.stage !== "BINDING"
      || replies.some(reply => reply.turnId === failure.turnId)
      || run.turns.some(turn => turn.turnId === failure.turnId && turn.receipt === "DISPATCH_PENDING")) return null;
  }
  const source = await readReusablePlainDiff(root, runId, run.expectedDiff, run.coverageContractSha256);
  return source && { ...source, provider:run.provider, replies:verifiedReplies };
}

export function verifyUnsentPlainDraft(run, turnId) {
  if (run?.status !== "FAILED") return null;
  const records = run.turns.filter(turn => turn.turnId === turnId);
  const [dispatch, failure] = records;
  const details = failure?.diagnostics;
  if (records.length !== 2 || dispatch.receipt !== "DISPATCH_PENDING" || failure?.receipt !== "TURN_FAILED"
    || !["CRITIC", "JUDGE"].includes(dispatch.role) || dispatch.role !== failure.role
    || dispatch.sessionId !== `web_${run.runId}_${dispatch.role}` || failure.sessionId !== dispatch.sessionId
    || dispatch.conversationUrl !== "https://chatgpt.com/" || dispatch.conversationId !== null
    || dispatch.frameId !== 0 || !dispatch.documentId || details?.documentId !== dispatch.documentId
    || failure.code !== "MESSAGE_SEND_FAILED" || details.reason !== "COMPOSER_TEXT_MISMATCH"
    || details.dispatchStatus !== "NOT_DISPATCHED" || details.sendAttempted !== false || details.browserDispatchStarted !== false
    || details.userMessageId || details.observedMessageId
    || typeof dispatch.sent !== "string" || !dispatch.sent.trim()
    || Buffer.byteLength(dispatch.sent) !== dispatch.sentBodyUtf8Bytes
    || createHash("sha256").update(dispatch.sent).digest("hex") !== dispatch.sentBodySha256) return null;
  const draft = dispatch.sent.replace(/\r\n?/gu, "\n");
  return { sha256:createHash("sha256").update(draft).digest("hex"), utf8Bytes:Buffer.byteLength(draft) };
}

export function verifyCopiedPlainDraft(run, turnId, target) {
  if (run?.status !== "FAILED") return null;
  const records = run.turns.filter(turn => turn.turnId === turnId);
  const [dispatch, failure] = records;
  const response = records.find(turn => turn.receipt === "RESPONSE_SAVED");
  const ack = records.find(turn => turn.receipt === "ACK_CONFIRMED");
  const persisted = records.find(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED");
  if (dispatch?.receipt === "DISPATCH_PENDING" && ack && response && records.indexOf(ack) > records.indexOf(persisted ?? response)
    && (!persisted || records.indexOf(persisted) > records.indexOf(response))
    && [response, ack, ...(persisted ? [persisted] : [])].every(turn => turn.role === dispatch.role && turn.sessionId === dispatch.sessionId)
    && response.conversationId && ack.conversationId === response.conversationId
    && Number.isSafeInteger(dispatch.tabId) && dispatch.tabId !== target.tabId && dispatch.frameId === 0
    && dispatch.documentId && dispatch.documentId !== target.documentId
    && validVerifiedReceipt({ ...response, browserReceipt:persisted?.browserReceipt ?? response.browserReceipt }, dispatch)
    && typeof dispatch.sent === "string" && dispatch.sent.trim()) {
    const sha256 = createHash("sha256").update(dispatch.sent).digest("hex"), utf8Bytes = Buffer.byteLength(dispatch.sent);
    return sha256 === dispatch.sentBodySha256 && utf8Bytes === dispatch.sentBodyUtf8Bytes ? { sha256, utf8Bytes } : null;
  }
  const details = failure?.diagnostics;
  if (records.length !== 2 || dispatch.receipt !== "DISPATCH_PENDING" || failure?.receipt !== "TURN_FAILED"
    || !["CRITIC", "JUDGE"].includes(dispatch.role) || dispatch.role !== failure.role
    || dispatch.sessionId !== `web_${run.runId}_${dispatch.role}` || failure.sessionId !== dispatch.sessionId
    || !Number.isSafeInteger(dispatch.tabId) || dispatch.tabId === target.tabId
    || !dispatch.documentId || dispatch.documentId === target.documentId
    || dispatch.frameId !== 0 || details?.documentId !== dispatch.documentId
    || typeof dispatch.sent !== "string" || !dispatch.sent.trim()) return null;
  const sha256 = createHash("sha256").update(dispatch.sent).digest("hex");
  const utf8Bytes = Buffer.byteLength(dispatch.sent);
  const submitted = failure.code === "PLAIN_PROMPT_MISMATCH" && details.stage === "SUBMISSION_CONFIRMATION"
    && details.sendAttempted === true && details.observedMessageId && details.composerBodyMatches === true
    && sha256 === details.observedComposerBodySha256 && utf8Bytes === details.observedComposerBodyUtf8Bytes;
  const attachmentBlocked = failure.code === "ATTACHMENT_INPUT_MISMATCH" && details.stage === "SEND_CONTROL"
    && details.dispatchStatus === "NOT_DISPATCHED" && details.sendAttempted === false
    && details.browserDispatchStarted === false && !details.observedMessageId && !details.userMessageId
    && dispatch.conversationUrl === "https://chatgpt.com/" && dispatch.attachment?.instructions?.sha256;
  return sha256 === dispatch.sentBodySha256 && utf8Bytes === dispatch.sentBodyUtf8Bytes && (submitted || attachmentBlocked)
    ? { sha256, utf8Bytes } : null;
}

// The adjacent completed review can veto cleanup, never authorize it on its own.
export async function adjacentPlainCopyConflict(root, current, workspace, fingerprint) {
  const started = Date.parse(current.startedAt);
  const candidates = [];
  for (const name of await directories(root)) {
    const id = name.slice("plain-worker-".length);
    if (!name.startsWith("plain-worker-") || !validId.test(id) || id === current.runId) continue;
    const run = JSON.parse(await readOptional(path.join(root, name, "run.json")) ?? "null");
    if (!run?.targetRoot || await realpath(run.targetRoot).catch(() => null) !== workspace) continue;
    const time = Date.parse(run.startedAt);
    if (run.runId !== id || !Number.isFinite(started) || !Number.isFinite(time) || time === started) return "COMPOSER_SOURCE_ORDER_UNKNOWN";
    if (time < started) candidates.push({id,time});
  }
  const [previous, second] = candidates.sort((a,b) => b.time - a.time);
  if (!previous) return null;
  if (second?.time === previous.time) return "COMPOSER_SOURCE_ORDER_UNKNOWN";
  const prior = await readDirectory(plainRunDirectory(root, previous.id), previous.id);
  if (!prior || prior.status === "INVALID" || Date.parse(prior.startedAt) !== previous.time) return "COMPOSER_SOURCE_ORDER_UNKNOWN";
  if (prior.status !== "COMPLETED") return null;
  for (const response of prior.turns) {
    if (response.receipt !== "RESPONSE_SAVED" || !["CRITIC","JUDGE"].includes(response.role)) continue;
    const dispatch = reviewerCheckpoint(prior.turns, response, true)?.dispatch;
    if (dispatch?.sentBodySha256 === fingerprint.sha256 && dispatch.sentBodyUtf8Bytes === fingerprint.utf8Bytes) return "COMPOSER_SOURCE_AMBIGUOUS";
  }
  return null;
}

export function verifiedAcknowledgedPlainDraft(run, turnId, target) {
  const dispatch = run?.turns.find(turn => turn.turnId === turnId && turn.receipt === "DISPATCH_PENDING");
  if (!dispatch || !["CRITIC", "JUDGE"].includes(dispatch.role)
    || dispatch.sessionId !== `web_${run.runId}_${dispatch.role}`) return null;
  const matches = run.turns.filter(turn => turn.receipt === "DISPATCH_PENDING"
    && turn.sentBodySha256 === dispatch.sentBodySha256 && turn.sentBodyUtf8Bytes === dispatch.sentBodyUtf8Bytes)
    .filter(turn => {
      const events = run.turns.filter(event => event.turnId === turn.turnId);
      return ["DISPATCH_PENDING","RESPONSE_SAVED","ACK_CONFIRMED"].every(type =>
        events.filter(event => event.receipt === type && event.runId === run.runId && event.sessionId === turn.sessionId
          && event.role === turn.role).length === 1)
        && !events.some(event => event.receipt === "RECOVERY_DISCARDED")
        && verifyCopiedPlainDraft(run, turn.turnId, target);
    });
  if (matches.length > 1) return { code:"COMPOSER_SOURCE_AMBIGUOUS" };
  if (matches[0]?.turnId !== turnId) return null;
  return { fingerprint:verifyCopiedPlainDraft(run, turnId, target), role:dispatch.role };
}

export async function readAcknowledgedJudgeCheckpoint(root, runId, turnId) {
  const run = await readPlainRun(root, runId);
  if (!run || run.todoExecutionMode === "LIVE_V1" || run.taggedReview || run.status !== "FAILED" || run.runId !== runId || typeof turnId !== "string") return null;
  const turns = run.turns ?? [];
  if (turns.some(turn => turn.role === "CRITIC") && !retryablePreDispatchCriticContinuation(run, turnId, false)) return null;
  const dispatches = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === turnId && turn.receipt === "DISPATCH_PENDING");
  const responses = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === turnId && turn.receipt === "RESPONSE_SAVED");
  const [dispatch] = dispatches, [response] = responses;
  const acks = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === turnId && turn.receipt === "ACK_CONFIRMED"
    && turn.runId === runId && turn.sessionId === response?.sessionId && turn.conversationId === response?.conversationId);
  const persisted = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === turnId
    && turn.receipt === "BROWSER_RECEIPT_PERSISTED" && turn.runId === runId
    && turn.sessionId === response?.sessionId && turn.conversationId === response?.conversationId);
  const hash = typeof dispatch?.diffSha256 === "string" ? dispatch.diffSha256.replace(/^sha256:/u, "") : null;
  const receiptEvent = persisted[0] ?? response;
  if (dispatches.length !== 1 || responses.length !== 1 || acks.length !== 1 || persisted.length > 1
    || turns.indexOf(dispatch) >= turns.indexOf(response) || turns.indexOf(response) > turns.indexOf(receiptEvent)
    || turns.indexOf(receiptEvent) >= turns.indexOf(acks[0])
    || dispatch.runId !== runId || dispatch.sessionId !== `web_${runId}_JUDGE`
    || response.sessionId !== dispatch.sessionId || (dispatch.conversationId && response.conversationId !== dispatch.conversationId)
    || !response.conversationId || !response.userMessageId || !response.assistantMessageId
    || response.workerDiffSha256?.replace(/^sha256:/u, "") !== hash
    || !validVerifiedReceipt({ ...response, browserReceipt:receiptEvent.browserReceipt }, dispatch)
    || !/^[a-f0-9]{64}$/u.test(hash ?? "")) return null;
  const worker = turns.slice(0, turns.indexOf(dispatch)).find(turn => turn.role === "WORKER"
    && [hash, `sha256:${hash}`].includes(turn.diffSha256) && typeof turn.turnId === "string");
  const prefix = "넌 이 작업의 구현 담당이야.\n", suffix = " 라는 명령을 받았는데 어떻게 해야할까.";
  const directPrefix = "넌 이 작업의 구현 담당이야.\n사용자 요구사항 원문:\n";
  const directSuffix = "\n\n이 요구사항을 할당된 작업 공간에서 직접 수행해. 실제 변경 결과와 검증 결과를 자연어로 보고하고, 계획이나 방법만 설명하고 멈추지 마. 커밋, 푸시, Apply는 하지 마.";
  const workerAnswer = worker?.answer ?? worker?.received;
  const objective = worker?.sent?.startsWith(prefix) && worker.sent.endsWith(suffix)
    ? worker.sent.slice(prefix.length, -suffix.length)
    : worker?.sent?.startsWith(directPrefix) && worker.sent.endsWith(directSuffix)
      ? worker.sent.slice(directPrefix.length, -directSuffix.length) : null;
  if (!objective || typeof workerAnswer !== "string" || !workerAnswer.trim()) return null;
  if (!objective.trim()) return null;
  const diffBytes = await readFile(path.join(plainRunDirectory(root, runId), `${worker.turnId}.diff`)).catch(() => null);
  if (!diffBytes?.length || createHash("sha256").update(diffBytes).digest("hex") !== hash
    || diffBytes.length !== dispatch.attachment?.utf8Bytes || dispatch.attachment?.sha256 !== hash
    || dispatch.attachment?.fileName !== "review.diff") return null;
  return Object.freeze({ runId, turnId, diffBytes, diffSha256:hash, objective, workerAnswer,
    worker: Object.freeze({ ...worker }),
    judgeAnswer:response.received, judgeConversationId:response.conversationId,
    judgeUserMessageId:response.userMessageId, judgeAssistantMessageId:response.assistantMessageId });
}

export function plainDiffHashMatches(actual, expected) {
  const normalize = value => typeof value === "string" ? value.replace(/^sha256:/u, "") : null;
  const actualHash = normalize(actual), expectedHash = normalize(expected);
  return /^[a-f0-9]{64}$/u.test(actualHash ?? "") && actualHash === expectedHash;
}

export function retryablePreDispatchCriticContinuation(run, judgeTurnId, independent = false) {
  const continuation = run?.criticContinuation;
  if (run?.status !== "FAILED" || continuation?.status !== "UNCONFIRMED"
    || !["PLAIN_WORKER_DIFF_CHANGED", "PREPARATION_TAB_OWNERSHIP_BIND_FAILED", "PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE"].includes(continuation.error)
    || continuation.judgeTurnId !== judgeTurnId
    || Boolean(continuation.independent) !== independent
    || !/^plain_turn_[0-9a-f-]{36}$/u.test(continuation.criticTurnId ?? "")) return null;
  const turns = run.turns ?? [];
  const criticTurns = turns.filter(turn => turn.role === "CRITIC");
  if (continuation.error === "PLAIN_WORKER_DIFF_CHANGED") {
    if (criticTurns.length || turns.some(turn => turn.turnId === continuation.criticTurnId)) return null;
    return continuation;
  }
  const [failure] = criticTurns;
  const diagnostics = failure?.diagnostics ?? {};
  const turnEvents = turns.filter(turn => turn.turnId === continuation.criticTurnId);
  const judgeDispatch = turns.find(turn => turn.role === "JUDGE" && turn.turnId === judgeTurnId && turn.receipt === "DISPATCH_PENDING");
  const diffHash = typeof judgeDispatch?.diffSha256 === "string" ? judgeDispatch.diffSha256.replace(/^sha256:/u, "") : null;
  const continuationHash = typeof continuation.diffSha256 === "string" ? continuation.diffSha256.replace(/^sha256:/u, "") : null;
  if (criticTurns.length !== 1 || turnEvents.length !== 1 || turns.at(-1) !== failure
    || failure?.runId !== run.runId || failure.sessionId !== `web_${run.runId}_CRITIC`
    || failure.turnId !== continuation.criticTurnId || failure.receipt !== "TURN_FAILED"
    || failure.stage !== "OWNERSHIP_BIND" || failure.code !== "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
    || diagnostics.stage !== "OWNERSHIP_BIND" || !/^[a-f0-9-]{36}$/iu.test(diagnostics.documentId ?? "")
    || diagnostics.dispatchStatus !== "NOT_DISPATCHED" || diagnostics.sendAttempted !== false
    || diagnostics.browserDispatchStarted !== false || diagnostics.observedMessageId || diagnostics.userMessageId
    || failure.userMessageId || failure.assistantMessageId || failure.observedMessageId
    || !/^[a-f0-9]{64}$/u.test(diffHash ?? "") || continuationHash !== diffHash) return null;
  return continuation;
}

export async function readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId, continuation = null) {
  const run = await readPlainRun(root, runId);
  const firstJudge = failedJudgeTurnId === null;
  if (!run || run.todoExecutionMode === "LIVE_V1" || run.taggedReview || run.status !== "FAILED" || run.runId !== runId || run.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST"
    || (!firstJudge && typeof failedJudgeTurnId !== "string")) return null;
  const turns = run.turns ?? [];
  const failedDispatches = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === failedJudgeTurnId && turn.receipt === "DISPATCH_PENDING");
  if (firstJudge) {
    const priorJudge = turns.filter(turn => turn.role === "JUDGE" && turn.turnId !== continuation?.judgeTurnId);
    if (priorJudge.length && !(run.independentOnly && priorJudge.length === 1
      && priorJudge[0].receipt === "TURN_FAILED" && priorJudge[0].stage === "BINDING"
      && priorJudge[0].code === "PLAIN_START_TAB_NOT_VERIFIED")) return null;
  } else if (failedDispatches.length !== 1) return null;
  const [failedDispatch] = failedDispatches;
  const failedJudgeResponses = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === failedJudgeTurnId
    && ["RESPONSE_SAVED", "BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED"].includes(turn.receipt));
  const failedJudgeFailures = turns.filter(turn => turn.role === "JUDGE" && turn.turnId === failedJudgeTurnId && turn.receipt === "TURN_FAILED");
  const [judgeFailure] = failedJudgeFailures;
  const diagnostic = judgeFailure?.diagnostics;
  if (!firstJudge && (failedJudgeResponses.length || failedJudgeFailures.length !== 1 || judgeFailure?.code !== "COMPOSER_NOT_EMPTY" || diagnostic?.stage !== "COMPOSER_INPUT"
    || diagnostic.dispatchStatus !== "NOT_DISPATCHED" || diagnostic.sendAttempted !== false
    || diagnostic.browserDispatchStarted !== false || diagnostic.observedMessageId || diagnostic.userMessageId)) return null;

  const initialCriticDispatches = (firstJudge ? turns : turns.slice(0, turns.indexOf(failedDispatch))).filter(turn => turn.role === "CRITIC"
    && turn.sessionId === `web_${runId}_CRITIC` && turn.receipt === "DISPATCH_PENDING");
  const [dispatch] = initialCriticDispatches;
  const criticResponses = turns.filter(turn => turn.role === "CRITIC" && turn.turnId === dispatch?.turnId && turn.receipt === "RESPONSE_SAVED");
  const [response] = criticResponses;
  const hash = dispatch?.diffSha256?.replace(/^sha256:/u, "");
  const persistedEntries = turns.filter(turn => turn.role === "CRITIC" && turn.turnId === dispatch?.turnId
    && turn.receipt === "BROWSER_RECEIPT_PERSISTED" && turn.runId === runId
    && turn.sessionId === response?.sessionId && turn.conversationId === response?.conversationId);
  const acks = turns.filter(turn => turn.role === "CRITIC" && turn.turnId === dispatch?.turnId
    && turn.receipt === "ACK_CONFIRMED" && turn.runId === runId
    && turn.sessionId === response?.sessionId && turn.conversationId === response?.conversationId);
  const persistedReceipt = persistedEntries[0]?.browserReceipt ?? response?.browserReceipt;
  const persistedIndex = persistedEntries.length ? turns.indexOf(persistedEntries[0]) : turns.indexOf(response);
  if (initialCriticDispatches.length !== 1 || criticResponses.length !== 1 || persistedEntries.length > 1
    || !persistedReceipt || persistedIndex < 0 || acks.length !== 1 || persistedIndex >= turns.indexOf(acks[0]) || dispatch.runId !== runId
    || dispatch.sessionId !== `web_${runId}_CRITIC` || response.sessionId !== dispatch.sessionId
    || response.workerDiffSha256?.replace(/^sha256:/u, "") !== hash || !response.received?.trim()
    || !validVerifiedReceipt({ ...response, browserReceipt:persistedReceipt }, dispatch)
    || !/^[a-f0-9]{64}$/u.test(hash ?? "")) return null;
  const worker = turns.slice(0, turns.indexOf(dispatch)).find(turn => turn.role === "WORKER"
    && [hash, `sha256:${hash}`].includes(turn.diffSha256) && typeof turn.turnId === "string");
  const prefix = "넌 이 작업의 구현 담당이야.\n", suffix = " 라는 명령을 받았는데 어떻게 해야할까.";
  if (!worker?.sent?.startsWith(prefix) || !worker.sent.endsWith(suffix) || !worker.answer?.trim()) return null;
  const objective = worker.sent.slice(prefix.length, -suffix.length);
  const diffBytes = await readFile(path.join(plainRunDirectory(root, runId), `${worker.turnId}.diff`)).catch(() => null);
  if (!objective.trim() || !diffBytes?.length || createHash("sha256").update(diffBytes).digest("hex") !== hash
    || dispatch.attachment?.fileName !== "review.diff" || dispatch.attachment?.utf8Bytes !== diffBytes.length
    || dispatch.attachment?.sha256 !== hash || dispatch.sessionId !== `web_${runId}_CRITIC`
    || (run.expectedDiff && (run.expectedDiff.utf8Bytes !== diffBytes.length || run.expectedDiff.sha256 !== hash))) return null;
  const judgeDispatches = continuation?.judgeTurnId
    ? turns.filter(turn => turn.role === "JUDGE" && turn.turnId === continuation.judgeTurnId && turn.receipt === "DISPATCH_PENDING") : [];
  if (judgeDispatches.length > 1) return null;
  const [judgeDispatch] = judgeDispatches;
  const judgeResponses = judgeDispatch ? turns.filter(turn => turn.role === "JUDGE" && turn.turnId === judgeDispatch.turnId
    && turn.receipt === "RESPONSE_SAVED") : [];
  const [judgeResponse] = judgeResponses;
  const judgePersisted = judgeDispatch ? turns.filter(turn => turn.role === "JUDGE" && turn.turnId === judgeDispatch.turnId
    && turn.receipt === "BROWSER_RECEIPT_PERSISTED") : [];
  const judgeFailures = judgeDispatch ? turns.filter(turn => turn.role === "JUDGE" && turn.turnId === judgeDispatch.turnId && turn.receipt === "TURN_FAILED") : [];
  const judgeAcks = judgeResponse ? turns.filter(turn => turn.role === "JUDGE" && turn.turnId === judgeDispatch.turnId
    && turn.receipt === "ACK_CONFIRMED" && turn.runId === runId && turn.sessionId === judgeResponse.sessionId
    && turn.conversationId === judgeResponse.conversationId) : [];
  if (judgeResponses.length > 1) return null;
  const judgeEvidence = judgePersisted.length === 1 ? { ...judgeResponse, browserReceipt:judgePersisted[0].browserReceipt } : judgeResponse;
  const judgeReceiptConflict = judgePersisted.length === 1 && judgeResponse?.browserReceipt
    && JSON.stringify(judgeResponse.browserReceipt) !== JSON.stringify(judgePersisted[0].browserReceipt);
  const judgePersistedIndex = judgePersisted.length === 1 ? turns.indexOf(judgePersisted[0]) : turns.indexOf(judgeResponse);
  const judgeAckIndex = judgeAcks.length === 1 ? turns.indexOf(judgeAcks[0]) : -1;
  const judgeReceiptValid = Boolean(!judgeReceiptConflict && judgeDispatch?.runId === runId && judgeDispatch.sessionId === `web_${runId}_JUDGE`
    && judgeDispatch.diffSha256?.replace(/^sha256:/u, "") === hash && judgeDispatch.attachment?.sha256 === hash
    && judgeDispatch.attachment?.utf8Bytes === diffBytes.length && judgeResponse?.runId === runId
    && judgeEvidence?.sessionId === judgeDispatch.sessionId && judgeEvidence.workerDiffSha256?.replace(/^sha256:/u, "") === hash
    && (judgePersisted.length <= 1) && judgeEvidence.browserReceipt && validVerifiedReceipt(judgeEvidence, judgeDispatch));
  if (continuation?.judgeTurnId === failedJudgeTurnId || (!judgeDispatch && continuation?.judgeTurnId
    && turns.some(turn => turn.role === "JUDGE" && turn.turnId === continuation.judgeTurnId
      && ["RESPONSE_SAVED", "ACK_CONFIRMED"].includes(turn.receipt)))) return null;
  const judgeExplicitlyNotDispatched = !judgeResponse && !judgePersisted.length && !judgeAcks.length && judgeFailures.length === 1
    && judgeFailures[0].diagnostics?.dispatchStatus === "NOT_DISPATCHED" && judgeFailures[0].diagnostics?.sendAttempted === false
    && judgeFailures[0].diagnostics?.browserDispatchStarted === false && !judgeFailures[0].diagnostics?.observedMessageId
    && !judgeFailures[0].diagnostics?.userMessageId;
  const judgeFailureRecovered = firstJudge && judgeFailures.length > 0
    && judgeFailures.every(failure => ["PLAIN_ATTACHMENT_RECEIVED_MISMATCH", "PLAIN_BROWSER_RECEIPT_INVALID",
      "WEB_TURN_AMBIGUOUS"].includes(failure.code) && turns.indexOf(failure) < judgeAckIndex);
  const judgeMode = !judgeDispatch ? "READY" : judgeResponse && judgeAcks.length === 1
    && (!judgeFailures.length || judgeFailureRecovered) && judgeReceiptValid
    && judgePersistedIndex >= 0 && judgeAckIndex > judgePersistedIndex ? "ACKNOWLEDGED"
    : judgeResponse && !judgeAcks.length && !judgePersisted.length && !judgeFailures.length && judgeReceiptValid ? "RESPONSE_SAVED"
    : judgeExplicitlyNotDispatched ? "NOT_DISPATCHED" : "UNCERTAIN";
  const crossDispatches = continuation?.crossReviewTurnId
    ? turns.filter(turn => turn.role === "CRITIC" && turn.turnId === continuation.crossReviewTurnId && turn.receipt === "DISPATCH_PENDING") : [];
  if (crossDispatches.length > 1) return null;
  const [crossDispatch] = crossDispatches;
  const crossResponses = crossDispatch ? turns.filter(turn => turn.role === "CRITIC" && turn.turnId === crossDispatch.turnId
    && turn.receipt === "RESPONSE_SAVED") : [];
  const [crossResponse] = crossResponses;
  const crossPersisted = crossDispatch ? turns.filter(turn => turn.role === "CRITIC" && turn.turnId === crossDispatch.turnId
    && turn.receipt === "BROWSER_RECEIPT_PERSISTED") : [];
  const crossFailures = crossDispatch ? turns.filter(turn => turn.role === "CRITIC" && turn.turnId === crossDispatch.turnId && turn.receipt === "TURN_FAILED") : [];
  if (crossResponses.length > 1) return null;
  const crossEvidence = crossPersisted.length === 1 ? { ...crossResponse, browserReceipt:crossPersisted[0].browserReceipt } : crossResponse;
  const crossAcks = crossResponse ? turns.filter(turn => turn.role === "CRITIC" && turn.turnId === crossDispatch.turnId
    && turn.receipt === "ACK_CONFIRMED" && turn.runId === runId && turn.sessionId === crossResponse.sessionId
    && turn.conversationId === crossResponse.conversationId) : [];
  const crossReceiptConflict = crossPersisted.length === 1 && crossResponse?.browserReceipt
    && JSON.stringify(crossResponse.browserReceipt) !== JSON.stringify(crossPersisted[0].browserReceipt);
  const crossPersistedIndex = crossPersisted.length === 1 ? turns.indexOf(crossPersisted[0]) : turns.indexOf(crossResponse);
  const crossAckIndex = crossAcks.length === 1 ? turns.indexOf(crossAcks[0]) : -1;
  const crossReceiptValid = Boolean(!crossReceiptConflict && crossDispatch?.runId === runId && crossDispatch.sessionId === `web_${runId}_CRITIC`
    && crossDispatch.diffSha256?.replace(/^sha256:/u, "") === hash && crossDispatch.attachment?.sha256 === hash
    && crossDispatch.attachment?.utf8Bytes === diffBytes.length && crossEvidence?.runId === runId
    && crossEvidence.sessionId === crossDispatch.sessionId && crossEvidence.workerDiffSha256?.replace(/^sha256:/u, "") === hash
    && crossPersisted.length <= 1 && crossEvidence.browserReceipt && validVerifiedReceipt(crossEvidence, crossDispatch));
  if (!judgeDispatch && continuation?.crossReviewTurnId && turns.some(turn => turn.role === "CRITIC"
    && turn.turnId === continuation.crossReviewTurnId && ["RESPONSE_SAVED", "ACK_CONFIRMED"].includes(turn.receipt))) return null;
  if (crossDispatch && judgeMode !== "ACKNOWLEDGED") return null;
  const crossExplicitlyNotDispatched = !crossResponse && !crossPersisted.length && !crossAcks.length && crossFailures.length === 1
    && crossFailures[0].diagnostics?.dispatchStatus === "NOT_DISPATCHED" && crossFailures[0].diagnostics?.sendAttempted === false
    && crossFailures[0].diagnostics?.browserDispatchStarted === false && !crossFailures[0].diagnostics?.observedMessageId
    && !crossFailures[0].diagnostics?.userMessageId;
  const crossMode = !crossDispatch ? "READY" : crossResponse && crossAcks.length === 1 && !crossFailures.length && crossReceiptValid
    && crossPersistedIndex >= 0 && crossAckIndex > crossPersistedIndex ? "ACKNOWLEDGED"
    : crossResponse && !crossAcks.length && !crossPersisted.length && !crossFailures.length && crossReceiptValid ? "RESPONSE_SAVED"
    : crossExplicitlyNotDispatched ? "NOT_DISPATCHED" : "UNCERTAIN";
  const pendingValue = turn => turn && ({ turnId:turn.turnId, sessionId:turn.sessionId, tabId:turn.tabId,
    windowId:turn.windowId ?? null, conversationId:turn.conversationId, conversationUrl:turn.conversationUrl,
    title:turn.title ?? null, documentId:turn.documentId, frameId:turn.frameId, sentBodySha256:turn.sentBodySha256,
    diffSha256:turn.diffSha256, attachment:turn.attachment });
  return Object.freeze({ runId, failedJudgeTurnId, diffBytes, diffSha256:hash, objective, workerAnswer:worker.answer,
    criticAnswer:response.received, judgeMode, judgeAnswer:judgeMode === "ACKNOWLEDGED" ? judgeResponse.received : null,
    judgeSavedResponse:judgeMode === "RESPONSE_SAVED" ? Object.freeze({ dispatch:judgeDispatch, response:judgeResponse }) : null,
    criticBinding:Object.freeze({ sessionId:dispatch.sessionId, runId,
      bindingStatus:dispatch.windowId == null ? "NEEDS_REBIND" : "BOUND", tabId:dispatch.tabId ?? null,
      windowId:dispatch.windowId ?? null, conversationId:response.conversationId, conversationUrl:response.conversationUrl,
      title:dispatch.title ?? null, documentId:dispatch.documentId, frameId:dispatch.frameId,
      lastObservedUserMessageId:response.userMessageId, lastObservedAssistantMessageId:response.assistantMessageId }),
    pendingJudge:["UNCERTAIN", "RESPONSE_SAVED"].includes(judgeMode) ? pendingValue(judgeDispatch) : null,
    crossMode, crossReviewAnswer:crossMode === "ACKNOWLEDGED" ? crossResponse.received : null,
    crossReviewSavedResponse:crossMode === "RESPONSE_SAVED" ? Object.freeze({ dispatch:crossDispatch, response:crossResponse }) : null,
    pendingCrossReview:["UNCERTAIN", "RESPONSE_SAVED"].includes(crossMode) ? pendingValue(crossDispatch) : null });
}

export async function recordPlainAttachmentCopy(root, { runId, turnId, role, downloadedFile }) {
  const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
  if (!["JUDGE", "CRITIC"].includes(role) || !new RegExp(`^plain_turn_${uuid}$`, "u").test(turnId)
    || path.basename(downloadedFile) !== `${turnId}-roundtrip.txt`) {
    throw new Error("The downloaded copy must be named for the exact Judge or Critic turn.");
  }
  const directory = plainRunDirectory(root, runId);
  const run = await readDirectory(directory, runId);
  if (!run || ["INVALID", "LEGACY"].includes(run.status)) throw new Error("Plain Run evidence is unavailable.");
  const sessionId = `web_${runId}_${role}`;
  const dispatches = run.turns.filter(turn => turn.turnId === turnId && turn.receipt === "DISPATCH_PENDING");
  const [dispatch] = dispatches;
  const sha256 = typeof dispatch?.diffSha256 === "string" ? dispatch.diffSha256.replace(/^sha256:/u, "") : null;
  if (dispatches.length !== 1 || dispatch.role !== role || dispatch.sessionId !== sessionId
    || !/^[0-9a-f]{64}$/u.test(sha256 ?? "")) throw new Error("The recorded dispatch owner or Diff fingerprint does not match.");
  const worker = run.turns.slice(0, run.turns.indexOf(dispatch)).find(turn => turn.role === "WORKER"
    && [sha256, `sha256:${sha256}`].includes(turn.diffSha256) && new RegExp(`^${uuid}$`, "u").test(turn.turnId));
  if (!worker) throw new Error("The Worker Diff artifact is unavailable.");
  const artifact = path.join(directory, `${worker.turnId}.diff`);
  const [originalStat, downloadedStat] = await Promise.all([lstat(artifact), lstat(downloadedFile)]);
  if (!originalStat.isFile() || !downloadedStat.isFile()) throw new Error("Both copies must be regular files.");
  const original = await readFile(artifact);
  if (!original.length || createHash("sha256").update(original).digest("hex") !== sha256
    || downloadedStat.size !== original.length
    || !original.equals(await readFile(downloadedFile))) throw new Error("The copy does not match the original Worker Diff bytes.");
  const receipt = { status:"BYTES_MATCHED", source:"SUPPLIED_DOWNLOAD", runId, role, turnId, sessionId,
    fileName:path.basename(downloadedFile), utf8Bytes:original.length, sha256 };
  const file = path.join(directory, `${turnId}.attachment-copy.json`);
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(receipt) + "\n", { flag:"wx", flush:true });
  try { await rename(temp, file); }
  finally { await unlink(temp).catch(error => { if (error.code !== "ENOENT") throw error; }); }
  return receipt;
}

export async function findPlainDelivery(root, expected, { compareCopy = false } = {}) {
  if (!validId.test(expected.runId)) return null;
  const run = await readDirectory(plainRunDirectory(root, expected.runId), expected.runId);
  if (run?.status === "INVALID") throw new Error("Plain Run delivery history could not be verified.");
  const turns = run?.turns.filter(turn => turn.runId === expected.runId
    && turn.turnId === expected.currentDeliveryId && turn.sessionId === expected.sessionId) ?? [];
  const pending = turns.find(turn => turn.receipt === "DISPATCH_PENDING");
  if (!pending) return null;
  const response = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  const recovered = turns.findLast(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED");
  const verifiedResponse = response && recovered ? { ...response, browserReceipt:recovered.browserReceipt } : response;
  const ack = turns.find(turn => turn.receipt === "ACK_CONFIRMED");
  const discarded = turns.find(turn => turn.receipt === "RECOVERY_DISCARDED");
  const failure = turns.find(turn => turn.receipt === "TURN_FAILED");
  const saved = typeof response?.received === "string" && response.received.length > 0;
  const attachmentExpected = Boolean(pending.attachment);
  const attachmentVerified = !attachmentExpected || verifiedSavedAttachment(response, pending);
  const diagnostics = failure?.diagnostics;
  const observedProvider = webConversationProviderForUrl(pending.conversationUrl);
  const observedConversation = ["PLAIN_PROMPT_MISMATCH", "MANUAL_INTERVENTION_DETECTED"].includes(failure?.code)
    && diagnostics?.stage === "SUBMISSION_CONFIRMATION"
    && diagnostics.sendAttempted === true && typeof pending.documentId === "string"
    && pending.documentId === diagnostics.documentId && pending.frameId === diagnostics.frameId
    && typeof diagnostics.observedMessageId === "string" && typeof diagnostics.observedId === "string"
    && observedProvider && canonicalWebConversationUrl(diagnostics.observedUrl, observedProvider.provider) === diagnostics.observedUrl
    && extractWebConversationId(diagnostics.observedUrl, observedProvider.provider) === diagnostics.observedId
    ? { conversationUrl:diagnostics.observedUrl, conversationId:diagnostics.observedId,
        userMessageId:diagnostics.observedMessageId, tabId:pending.tabId } : null;
  const sentBody = observedConversation && typeof pending.sent === "string" ? pending.sent : null;
  const literalBody = sentBody ? persistedReviewBody(sentBody) : undefined;
  const expectedBodySha256 = sentBody ? [sentBody, ...(literalBody ? [literalBody] : [])]
    .map(text => createHash("sha256").update(text).digest("hex")) : [];
  const notDispatched = !response && !diagnostics?.observedMessageId && !diagnostics?.userMessageId
    && diagnostics?.sendAttempted !== true && (diagnostics?.dispatchStatus === "NOT_DISPATCHED"
      || (failure?.code === "MESSAGE_SEND_FAILED" && diagnostics?.stage === "SEND_CONTROL"
        && diagnostics.reason === "COMPOSER_TEXT_MISMATCH" && diagnostics.sendAttempted === false));
  const unsentOwnerVerified = notDispatched && Number.isSafeInteger(pending.tabId) && pending.frameId === 0
    && typeof pending.documentId === "string" && pending.documentId.length > 0
    && ((expected.legacyUnsentScope === true && ["JUDGE", "CRITIC"].includes(pending.role)
      && pending.sessionId === `web_${pending.runId}_${pending.role}`) || (expected.tabId === pending.tabId && expected.documentId === pending.documentId
      && expected.frameId === pending.frameId && expected.conversationUrl === pending.conversationUrl));
  const state = discarded ? "RECOVERY_DISCARDED" : ack ? "ACKNOWLEDGED" : saved ? "ACK_PENDING"
    : notDispatched ? "NOT_DISPATCHED" : "UNRESOLVED";
  let conversationUrl = discarded?.conversationUrl ?? response?.conversationUrl ?? pending.conversationUrl;
  const provider = webConversationProviderForUrl(conversationUrl);
  // A new conversation has no URL before submission. Only the same extension tab can confirm its promotion.
  if (!response && !discarded && provider?.rootUrl === conversationUrl && Number.isSafeInteger(pending.tabId)
    && expected.tabId === pending.tabId && expected.documentId === pending.documentId
    && Number.isSafeInteger(pending.frameId) && expected.frameId === pending.frameId
    && typeof pending.documentId === "string" && canonicalWebConversationUrl(expected.conversationUrl, provider.provider) === expected.conversationUrl
    && extractWebConversationId(expected.conversationUrl, provider.provider)) {
    conversationUrl = expected.conversationUrl;
  }
  const conversationId = extractWebConversationId(conversationUrl);
  const evidenceVerified = saved && verifiedResponse.role === pending.role && verifiedResponse.runId === pending.runId
    && verifiedResponse.turnId === pending.turnId && verifiedResponse.sessionId === pending.sessionId
    && verifiedResponse.conversationUrl === conversationUrl && verifiedResponse.conversationId === conversationId
    && validVerifiedReceipt(verifiedResponse, pending);
  const responseFingerprint = saved && verifiedResponse.role === pending.role && verifiedResponse.conversationUrl === conversationUrl
    && conversationId && verifiedResponse.conversationId === conversationId && evidenceVerified
    ? { bytes: verifiedResponse.browserReceipt.response.utf8Bytes, sha256: verifiedResponse.browserReceipt.response.sha256 } : null;
  const storedResponseFingerprint = saved
    ? { bytes:Buffer.byteLength(response.received), sha256:createHash("sha256").update(response.received).digest("hex") } : null;
  return { kind: "PLAIN", deliveryId: pending.turnId, runId: pending.runId, sessionId: pending.sessionId,
    role: pending.role, conversationUrl, runStatus: run.status,
    userMessageId:response?.userMessageId ?? null, assistantMessageId:response?.assistantMessageId ?? null,
    active: ["UNRESOLVED", "ACK_PENDING"].includes(state), state, responseStored: saved,
    processingState: saved ? state : null, conversationId, responseFingerprint, storedResponseFingerprint,
    attachmentExpected, attachmentVerified, browserReceiptPresent:Boolean(recovered || response?.browserReceipt),
    browserReceiptPersisted:Boolean(recovered), evidenceVerified, unsentOwnerVerified,
    failure: failure ? { stage: failure.stage, code: failure.code, diagnostics: failure.diagnostics } : null,
    ...(pending.attachment ? { expectedAttachment:pending.attachment } : {}),
    ...(response?.conversationId && response?.userMessageId && Number.isSafeInteger(pending.tabId) ? {
      savedConversation:{ conversationUrl:response.conversationUrl, conversationId:response.conversationId,
        userMessageId:response.userMessageId, tabId:pending.tabId },
    } : {}),
    ...(observedConversation ? { observedConversation, expectedBodySha256, expectedDiffSha256:pending.diffSha256,
      ...(compareCopy && sentBody ? { expectedCopyBody:sentBody } : {}) } : {}) };
}

async function recordDeliveryOutcome(root, owner, role, receipt, conversationId) {
  const file = path.join(plainRunDirectory(root, owner.runId), "transcript.jsonl");
  const turn = { runId: owner.runId, sessionId: owner.sessionId, turnId: owner.currentDeliveryId,
    conversationUrl: owner.conversationUrl, role, receipt, ...(conversationId ? { conversationId } : {}) };
  await appendFile(file, JSON.stringify(turn) + "\n", { flush: true });
}

export function recordPlainDiscard(root, owner, role) {
  return recordDeliveryOutcome(root, owner, role, "RECOVERY_DISCARDED");
}

export function recordPlainAck(root, owner, role, conversationId) {
  return recordDeliveryOutcome(root, owner, role, "ACK_CONFIRMED", conversationId);
}

export async function recordPlainDiffDownload(root, delivery, observed) {
  if (observed?.result !== "FOUND" || observed.downloadMatch !== true || !delivery?.savedConversation
    || observed.userMessageId !== delivery.userMessageId || delivery.state !== "ACK_PENDING") return false;
  const directory = plainRunDirectory(root, delivery.runId);
  const run = await readDirectory(directory, delivery.runId);
  if (run?.status !== "FAILED") return false;
  const entry = { runId:delivery.runId, turnId:delivery.deliveryId, sessionId:delivery.sessionId, role:delivery.role,
    receipt:diffRecoveryReceipt, conversationId:delivery.conversationId, conversationUrl:delivery.conversationUrl,
    assistantMessageId:delivery.assistantMessageId, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD",
      status:"BYTES_MATCHED", turnId:delivery.deliveryId, conversationId:delivery.conversationId,
      userMessageId:observed.userMessageId, fileName:"review.diff",
      utf8Bytes:observed.download?.utf8Bytes, sha256:observed.download?.sha256 } };
  if (!recoverDiffDownload(run.turns, entry)) return false;
  if (!run.turns.some(turn => turn.receipt === entry.receipt && turn.turnId === entry.turnId
    && turn.sessionId === entry.sessionId && turn.role === entry.role)) {
    await appendFile(path.join(directory,"transcript.jsonl"), JSON.stringify(entry) + "\n", { flush:true });
  }
  return true;
}

export async function recordPlainInstructionsDownload(root, delivery, observed) {
  if (observed?.result !== "FOUND" || observed.downloadMatch !== true || !delivery?.savedConversation
    || observed.userMessageId !== delivery.userMessageId) return false;
  const directory = plainRunDirectory(root, delivery.runId);
  const run = await readDirectory(directory, delivery.runId);
  if (run?.status !== "FAILED" || delivery.state !== "ACK_PENDING") return false;
  const response = run.turns.find(turn => turn.receipt === "RESPONSE_SAVED" && turn.turnId === delivery.deliveryId
    && turn.sessionId === delivery.sessionId && turn.role === delivery.role);
  if (!response?.browserReceipt || response.promptSubmission?.submitted?.matches !== true) return false;
  const entry = { runId:delivery.runId, turnId:delivery.deliveryId, sessionId:delivery.sessionId, role:delivery.role,
    receipt:instructionsRecoveryReceipt, conversationId:delivery.conversationId, conversationUrl:delivery.conversationUrl,
    captureId:response.browserReceipt.captureId,
    receivedInstructions:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:delivery.deliveryId,
      conversationId:delivery.conversationId, userMessageId:observed.userMessageId, fileName:"review-instructions.txt",
      utf8Bytes:observed.download?.utf8Bytes, sha256:observed.download?.sha256 } };
  if (!recoverInstructions(run.turns, entry)) return false;
  if (!run.turns.some(turn => turn.receipt === entry.receipt && turn.turnId === entry.turnId
    && turn.sessionId === entry.sessionId && turn.role === entry.role)) {
    await appendFile(path.join(directory,"transcript.jsonl"), JSON.stringify(entry) + "\n", { flush:true });
  }
  return true;
}

export async function recordPlainEvidence(root, owner, role, evidence) {
  if (!owner || !["JUDGE", "CRITIC"].includes(role) || evidence?.status !== "PERSISTED"
    || evidence.phase !== "COMPLETED" || evidence.deliveryId !== owner.currentDeliveryId
    || !/^[a-f0-9-]{36}$/u.test(evidence.captureId ?? "")) throw new Error("Plain evidence recovery receipt is invalid.");
  const directory = plainRunDirectory(root, owner.runId);
  const run = await readDirectory(directory, owner.runId);
  const turns = run?.turns ?? [];
  const response = turns.find(turn => turn.receipt === "RESPONSE_SAVED" && turn.role === role
    && turn.turnId === owner.currentDeliveryId && turn.sessionId === owner.sessionId);
  const dispatch = turns.find(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === role
    && turn.turnId === owner.currentDeliveryId && turn.sessionId === owner.sessionId);
  if (!response || response.conversationUrl !== owner.conversationUrl || response.conversationId !== owner.conversationId
    || evidence.userMessageId !== response.userMessageId || evidence.assistantMessageId !== response.assistantMessageId
    || !verifiedSavedAttachment(response, dispatch)
    || typeof response.received !== "string" || evidence.response?.utf8Bytes !== Buffer.byteLength(response.received)
    || evidence.response?.sha256 !== createHash("sha256").update(response.received).digest("hex")) {
    throw new Error("Plain evidence receipt does not match the saved response.");
  }
  const browserReceipt = { ...evidence };
  const entry = { runId:owner.runId, sessionId:owner.sessionId, turnId:owner.currentDeliveryId,
    conversationUrl:owner.conversationUrl, conversationId:owner.conversationId, role,
    receipt:"BROWSER_RECEIPT_PERSISTED", browserReceipt,
    responseCapture:responseCaptureProvenance(response.received, response.responseCapture ?? {}) };
  const previous = turns.find(turn => turn.receipt === entry.receipt && turn.role === role
    && turn.turnId === owner.currentDeliveryId && turn.sessionId === owner.sessionId);
  if (previous) {
    if (previous.browserReceipt?.captureId !== browserReceipt.captureId
      || JSON.stringify(previous.browserReceipt) !== JSON.stringify(browserReceipt)) {
      throw new Error("Plain evidence recovery conflicts with an existing receipt.");
    }
    return previous.browserReceipt;
  }
  await appendFile(path.join(directory,"transcript.jsonl"), JSON.stringify(entry) + "\n", { flush:true });
  return browserReceipt;
}


async function directories(root) {
  try { return (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
}

export async function listPlainRuns(root) {
  const runs = new Map();
  for (const name of (await directories(root)).filter(name => /^plain-(worker|role-loop)-/u.test(name)).sort()) {
    const directory = path.join(root, name);
    const expectedId = name.slice("plain-worker-".length);
    if (name.startsWith("plain-worker-") && validId.test(expectedId)) {
      const run = await readDirectory(directory, expectedId);
      if (run) runs.set(run.runId, run);
      continue;
    }
    const candidates = [directory, ...(await directories(directory)).filter(child => child.startsWith("plain-worker-"))
      .map(child => path.join(directory, child))];
    for (const candidate of candidates) {
      const run = await readDirectory(candidate, null);
      if (run && !runs.has(run.runId)) runs.set(run.runId, run);
    }
  }
  return [...runs.values()].sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? "")
    || a.runId.localeCompare(b.runId));
}

export { recordPlainAckFromAcknowledgement, findUnconfirmedCaptureByDelivery, recordPlainPromotedResponse, findActivePlainDeliveryByScope } from "./plain-run-promotion-history.js";
