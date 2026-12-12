import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findPlainDelivery, listPlainRuns, plainDiffHashMatches, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainRun, recordPlainAttachmentCopy, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyCopiedPlainDraft, verifyUnsentPlainDraft } from "../src/plain-run-history.js";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { runPlainCriticContinuation } from "../src/orchestration/plain-worker-loop.js";
import { createDeliveryRecoveryActions } from "../src/orchestration/delivery-recovery-actions.js";
import { ADVISORY_FORMAT_INSTRUCTIONS } from "../src/orchestration/preparation-plain-text.js";
import { createBridgeServer } from "../src/server.js";
import { computeWebChallengeHmac } from "../src/runtime/web/auth.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { handleDeliveryAcknowledgement } from "../extension/runtime/delivery-ack.js";
import { FakeSocket } from "./helpers/web-runtime-socket.js";

test("Critic continuation accepts the saved Diff hash and retries only its proven pre-dispatch turn", () => {
  const hash = "a".repeat(64), runId = `plain_${randomUUID()}`;
  const judgeTurnId = `plain_turn_${randomUUID()}`, criticTurnId = `plain_turn_${randomUUID()}`;
  const continuation = { status:"UNCONFIRMED", judgeTurnId, criticTurnId, error:"PLAIN_WORKER_DIFF_CHANGED" };
  const run = { runId, status:"FAILED", turns:[], criticContinuation:continuation };

  assert.equal(plainDiffHashMatches(`sha256:${hash}`, hash), true);
  assert.equal(plainDiffHashMatches(`sha256:${hash}`, "b".repeat(64)), false);
  assert.equal(plainDiffHashMatches("sha256:invalid", hash), false);
  assert.strictEqual(retryablePreDispatchCriticContinuation(run, judgeTurnId), continuation);
  assert.equal(retryablePreDispatchCriticContinuation({ ...run, turns:[{ turnId:criticTurnId }] }, judgeTurnId), null);
  assert.equal(retryablePreDispatchCriticContinuation({ ...run, criticContinuation:{ ...continuation, error:"OTHER_FAILURE" } }, judgeTurnId), null);
  assert.equal(retryablePreDispatchCriticContinuation({ ...run, status:"RUNNING" }, judgeTurnId), null);
  assert.equal(retryablePreDispatchCriticContinuation(run, `plain_turn_${randomUUID()}`), null);

  const bindFailure = { runId, role:"CRITIC", turnId:criticTurnId, sessionId:`web_${runId}_CRITIC`,
    receipt:"TURN_FAILED", stage:"OWNERSHIP_BIND", code:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED", diffSha256:`sha256:${hash}`,
    diagnostics:{ stage:"OWNERSHIP_BIND", documentId:randomUUID(), dispatchStatus:"NOT_DISPATCHED",
      sendAttempted:false, browserDispatchStarted:false } };
  const failedBeforeDispatch = { ...run, criticContinuation:{ ...continuation, error:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED", diffSha256:hash },
    turns:[{ runId, role:"JUDGE", turnId:judgeTurnId, receipt:"DISPATCH_PENDING", diffSha256:`sha256:${hash}` }, bindFailure] };
  assert.strictEqual(retryablePreDispatchCriticContinuation(failedBeforeDispatch, judgeTurnId), failedBeforeDispatch.criticContinuation);
  assert.equal(retryablePreDispatchCriticContinuation({ ...failedBeforeDispatch, turns:failedBeforeDispatch.turns.concat(
    { runId, role:"CRITIC", turnId:criticTurnId, receipt:"DISPATCH_PENDING" }) }, judgeTurnId), null);
  assert.equal(retryablePreDispatchCriticContinuation({ ...failedBeforeDispatch, turns:[failedBeforeDispatch.turns[0], {
    ...bindFailure, diagnostics:{ ...bindFailure.diagnostics, browserDispatchStarted:true } }] }, judgeTurnId), null);
  assert.equal(retryablePreDispatchCriticContinuation({ ...failedBeforeDispatch, turns:[failedBeforeDispatch.turns[0], {
    ...bindFailure, runId:`plain_${randomUUID()}` }] }, judgeTurnId), null);
});

test("a restored review draft needs the exact original composer fingerprint on a separate tab and document", () => {
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`, documentId = randomUUID();
  const sent = "Bridge submitted draft\n한국어";
  const sha256 = createHash("sha256").update(sent).digest("hex"), utf8Bytes = Buffer.byteLength(sent);
  const identity = { runId, turnId, role:"CRITIC", sessionId:`web_${runId}_CRITIC` };
  const dispatch = { ...identity, receipt:"DISPATCH_PENDING", tabId:1, frameId:0, documentId,
    sent, sentBodySha256:sha256, sentBodyUtf8Bytes:utf8Bytes };
  const diagnostics = { documentId, stage:"SUBMISSION_CONFIRMATION", observedMessageId:randomUUID(),
    sendAttempted:true, composerBodyMatches:true, observedComposerBodySha256:sha256, observedComposerBodyUtf8Bytes:utf8Bytes };
  const failure = { ...identity, receipt:"TURN_FAILED", code:"PLAIN_PROMPT_MISMATCH", diagnostics };
  const run = { runId, status:"FAILED", turns:[dispatch, failure] };
  const target = { tabId:2, documentId:randomUUID() };
  assert.deepEqual(verifyCopiedPlainDraft(run, turnId, target), {sha256, utf8Bytes});
  assert.equal(verifyCopiedPlainDraft(run, turnId, {...target, tabId:dispatch.tabId}), null);
  assert.equal(verifyCopiedPlainDraft(run, turnId, {...target, documentId}), null);
  assert.equal(verifyCopiedPlainDraft({ ...run, turns:[dispatch, { ...failure,
    diagnostics:{ ...diagnostics, observedComposerBodySha256:"b".repeat(64) } }] }, turnId, target), null);
  const blocked = { ...run, turns:[
    { ...dispatch, conversationUrl:"https://chatgpt.com/", attachment:{ instructions:{sha256:"a".repeat(64)} } },
    { ...failure, code:"ATTACHMENT_INPUT_MISMATCH", diagnostics:{ documentId, stage:"SEND_CONTROL",
      dispatchStatus:"NOT_DISPATCHED", sendAttempted:false, browserDispatchStarted:false } },
  ] };
  assert.deepEqual(verifyCopiedPlainDraft(blocked, turnId, target), {sha256, utf8Bytes});
  blocked.turns[1].diagnostics.observedMessageId = randomUUID();
  assert.equal(verifyCopiedPlainDraft(blocked, turnId, target), null);
});

test("an unsent Bridge draft needs exact stored body, root document and unambiguous no-dispatch proof", () => {
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`, documentId = randomUUID();
  const sent = "Bridge draft\r\n한국어";
  const identity = { runId, turnId, role:"CRITIC", sessionId:`web_${runId}_CRITIC` };
  const dispatch = { ...identity, receipt:"DISPATCH_PENDING", conversationId:null, conversationUrl:"https://chatgpt.com/",
    frameId:0, documentId, sent, sentBodyUtf8Bytes:Buffer.byteLength(sent), sentBodySha256:createHash("sha256").update(sent).digest("hex") };
  const decision = { ...identity, receipt:"TURN_FAILED", code:"MESSAGE_SEND_FAILED", diagnostics:{ documentId,
    reason:"COMPOSER_TEXT_MISMATCH", dispatchStatus:"NOT_DISPATCHED", sendAttempted:false, browserDispatchStarted:false } };
  const run = { runId, status:"FAILED", turns:[dispatch, decision] };
  assert.deepEqual(verifyUnsentPlainDraft(run, turnId), { utf8Bytes:Buffer.byteLength(sent.replace("\r\n","\n")),
    sha256:createHash("sha256").update(sent.replace("\r\n","\n")).digest("hex") });
  for (const patch of [{sendAttempted:true},{browserDispatchStarted:true},{userMessageId:"observed"},{documentId:randomUUID()}]) {
    assert.equal(verifyUnsentPlainDraft({...run,turns:[dispatch,{...decision,diagnostics:{...decision.diagnostics,...patch}}]},turnId),null);
  }
  assert.equal(verifyUnsentPlainDraft({...run,turns:[...run.turns,{...identity,receipt:"RESPONSE_SAVED"}]},turnId),null);
  assert.equal(verifyUnsentPlainDraft({...run,turns:[{...dispatch,sent:sent+"!"},decision]},turnId),null);
});

function persistedEvidence(turnId, rawText, sent, receivedDiff = undefined) {
  const start = "--- Git Diff 시작 ---\n", end = "--- Git Diff 끝 ---";
  const from = sent.indexOf(start), to = sent.indexOf(end, from + start.length);
  const diff = from >= 0 && to >= 0 ? sent.slice(from + start.length, to) : null;
  const actual = receivedDiff ?? (diff ? { utf8Bytes:Buffer.byteLength(diff),
    sha256:createHash("sha256").update(diff).digest("hex") } : undefined);
  return { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
    persistedAt:Date.now(), manifestSha256:"a".repeat(64),
    response:{utf8Bytes:Buffer.byteLength(rawText),sha256:createHash("sha256").update(rawText).digest("hex")},
    ...(actual ? {receivedDiff:actual} : {}) };
}

test("a failed independent Run resolves from its ordered, verified delivery journal after restart", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "bridge-independent-reconciliation-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`;
  const expectedDiff = {utf8Bytes:12, sha256:"a".repeat(64)};
  const attachment = {fileName:"review.diff", ...expectedDiff};
  const review = (role, recovered, received = "review") => {
    const turnId = `plain_turn_${randomUUID()}`, conversationId = randomUUID(), userMessageId = randomUUID();
    const identity = {runId, turnId, role, sessionId:`web_${runId}_${role}`, conversationId,
      conversationUrl:`https://chatgpt.com/c/${conversationId}`};
    const browserReceipt = { ...persistedEvidence(turnId, received, ""), userMessageId };
    return [
      {...identity, receipt:"DISPATCH_PENDING", attachment},
      {...identity, receipt:"RESPONSE_SAVED", received, userMessageId, workerDiffSha256:expectedDiff.sha256,
        attachment, diffMatch:true, ...(recovered ? {} : {browserReceipt}),
        receivedAttachment:{...attachment, turnId, conversationId, userMessageId,
          source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED"}},
      ...(recovered ? [{...identity, receipt:"BROWSER_RECEIPT_PERSISTED", browserReceipt}] : []),
      {...identity, receipt:"ACK_CONFIRMED"},
    ];
  };
  const critic = review("CRITIC", true), judge = review("JUDGE", false);
  const run = {runId, status:"FAILED", evidenceStatus:"INCOMPLETE", independentOnly:true,
    reviewerOrder:"CRITIC_INDEPENDENT_FIRST", error:"PLAIN_BROWSER_RECEIPT_INVALID", expectedDiff,
    judgeContinuation:{failedJudgeTurnId:null, judgeTurnId:judge[0].turnId, status:"UNCONFIRMED"},
    workLedger:{todos:[{todoId:"todo-review",status:"OPEN",ownerRole:"JUDGE"}],auditStatus:"NOT_RUN"},
    applyApproval:{status:"NOT_APPROVED",candidateRevision:"candidate-sha"}};
  await savePlainRun(root, run);
  const directory = plainRunDirectory(root, runId);
  const inspect = async turns => {
    await writeFile(path.join(directory, "transcript.jsonl"), turns.map(JSON.stringify).join("\n") + "\n");
    return readPlainRun(root, runId);
  };
  assert.equal((await inspect([...critic, ...judge.slice(0, -1)])).status, "FAILED");
  assert.equal((await inspect([...critic.slice(0, 2), critic[3], critic[2], ...judge])).status, "FAILED");
  assert.equal((await inspect([...judge, ...critic])).status, "FAILED");
  assert.equal((await inspect([...critic, judge[0], {...judge[1], workerDiffSha256:"b".repeat(64)}, judge[2]])).status, "FAILED");
  const result = await inspect([...critic, ...judge]);
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.evidenceStatus, "VERIFIED");
  assert.equal(result.workLedger.todos[0].status, "OPEN");
  assert.equal(result.workLedger.auditStatus, "NOT_RUN");
  assert.equal(result.applyApproval.status, "NOT_APPROVED");
  assert.equal(result.applied, undefined);
  assert.equal(result.workLedger.todos[0].status, "OPEN");
  assert.equal(result.workLedger.auditStatus, "NOT_RUN");
  assert.equal(result.applyApproval.status, "NOT_APPROVED");
  assert.equal(result.applied, undefined);
  assert.equal(result.recoveredFromError, run.error);
  assert.equal(result.judgeContinuation.phase, "JUDGE_ACKNOWLEDGED");
  assert.equal(JSON.parse(await readFile(path.join(directory, "run.json"), "utf8")).status, "FAILED");
  await savePlainRun(root, {...run, status:"RUNNING", error:undefined});
  assert.equal((await readPlainRun(root, runId)).status, "COMPLETED");
  assert.equal((await inspect([...critic, ...judge.slice(0, -1)])).status, "RUNNING");

  const sourceRunId = `plain_${randomUUID()}`;
  const reused = { runId, role:"WORKER", receipt:"DIFF_REUSED", turnId:randomUUID(), sourceRunId,
    diffSha256:expectedDiff.sha256 };
  const formattedCritic = review("CRITIC", false, "동의\n검토 결과");
  const partialJudge = review("JUDGE", false, "독립 코드 검토 결과\n\n종합 판정: PARTIAL");
  await savePlainRun(root, { ...run, sourceRunId, coverageContractSha256:"a".repeat(64),
    judgeContinuation:undefined, error:"PLAIN_WORKER_FAILED" });
  assert.equal((await inspect([reused, ...formattedCritic, ...partialJudge.slice(0, -1)])).status, "FAILED");
  assert.equal((await inspect([...formattedCritic, ...partialJudge])).status, "FAILED");
  const naturalLanguageJudge = await inspect([reused, ...formattedCritic, ...review("JUDGE", false, "답변")]);
  assert.equal(naturalLanguageJudge.status, "COMPLETED");
  assert.equal(naturalLanguageJudge.evidenceStatus, "VERIFIED");
  assert.equal((await inspect([reused, ...formattedCritic, ...partialJudge])).evidenceStatus, "VERIFIED");
});

test("verified instructions repair stored evidence without recording an ACK or a second response", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "bridge-instructions-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`, role = "CRITIC";
  const conversationId = randomUUID(), userMessageId = randomUUID();
  const identity = { runId, turnId, role, sessionId:`web_${runId}_CRITIC`,
    conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}` };
  const instructions = {fileName:"review-instructions.txt", utf8Bytes:4, sha256:"a".repeat(64)};
  const attachment = {fileName:"review.diff", utf8Bytes:7, sha256:"b".repeat(64), instructions};
  const received = "review";
  const browserReceipt = {status:"PERSISTED", phase:"COMPLETED", captureId:randomUUID(), deliveryId:turnId,
    manifestSha256:"c".repeat(64), persistedAt:Date.now(),
    response:{utf8Bytes:Buffer.byteLength(received), sha256:createHash("sha256").update(received).digest("hex")}};
  await savePlainRun(root, {runId, status:"FAILED"});
  const journal = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
  await writeFile(journal, [
    {...identity, receipt:"DISPATCH_PENDING", tabId:1, attachment},
    {...identity, receipt:"RESPONSE_SAVED", received, userMessageId, browserReceipt, attachment, diffMatch:true,
      workerDiffSha256:attachment.sha256, promptSubmission:{submitted:{matches:true}},
      receivedAttachment:{...attachment, source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
        turnId, conversationId, userMessageId}},
  ].map(turn => JSON.stringify(turn)).join("\n") + "\n");
  const owner = {...identity, currentDeliveryId:turnId};
  const delivery = await findPlainDelivery(root, owner);
  const observation = {result:"FOUND", userMessageId, downloadMatch:true, download:instructions};
  assert.equal(delivery.evidenceVerified, false);
  assert.equal(await recordPlainInstructionsDownload(root, delivery, {...observation, userMessageId:randomUUID()}), false);
  assert.equal(await recordPlainInstructionsDownload(root, delivery,
    {...observation, download:{...instructions, sha256:"d".repeat(64)}}), false);
  assert.equal(await recordPlainInstructionsDownload(root, delivery, observation), true);
  assert.equal(await recordPlainInstructionsDownload(root, delivery, observation), true);
  const verified = await findPlainDelivery(root, owner);
  assert.equal(verified.evidenceVerified, true);
  assert.equal(verified.state, "ACK_PENDING");
  const run = await readPlainRun(root, runId);
  assert.deepEqual(run.turns.map(turn => turn.receipt),
    ["DISPATCH_PENDING", "RESPONSE_SAVED", "INSTRUCTIONS_DOWNLOAD_VERIFIED"]);
});

test("a supplied attachment copy is recorded only for the exact turn and Worker bytes", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-attachment-copy-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`, workerTurnId = randomUUID();
  const role = "JUDGE", sessionId = `web_${runId}_${role}`;
  const bytes = Buffer.from("diff --git a/test b/test\n+new line\n");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const directory = plainRunDirectory(root, runId);
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE" });
  await writeFile(path.join(directory, `${workerTurnId}.diff`), bytes);
  const journal = path.join(directory, "transcript.jsonl");
  const transcript = [
    { runId, role:"WORKER", turnId:workerTurnId, diffSha256:`sha256:${sha256}` },
    { runId, role, sessionId, turnId, diffSha256:`sha256:${sha256}`, receipt:"DISPATCH_PENDING" },
  ].map(turn => JSON.stringify(turn)).join("\n") + "\n";
  await writeFile(journal, transcript);
  const downloadedFile = path.join(root, `${turnId}-roundtrip.txt`);
  const input = { runId, role, turnId, downloadedFile };
  const changed = Buffer.from(bytes);
  changed[0] ^= 1;
  await writeFile(downloadedFile, changed);
  await assert.rejects(recordPlainAttachmentCopy(root, input), /does not match the original/u);
  const receiptPath = path.join(directory, `${turnId}.attachment-copy.json`);
  await assert.rejects(readFile(receiptPath), { code:"ENOENT" });
  await writeFile(downloadedFile, bytes);
  await assert.rejects(recordPlainAttachmentCopy(root, { ...input, role:"CRITIC" }), /dispatch owner/u);
  const receipt = await recordPlainAttachmentCopy(root, input);
  assert.deepEqual(JSON.parse(await readFile(receiptPath, "utf8")), receipt);
  assert.deepEqual(await recordPlainAttachmentCopy(root, input), receipt);
  assert.deepEqual(receipt, { status:"BYTES_MATCHED", source:"SUPPLIED_DOWNLOAD", runId, role, turnId, sessionId,
    fileName:path.basename(downloadedFile), utf8Bytes:bytes.length, sha256 });
  assert.equal(await readFile(journal, "utf8"), transcript);
  assert.equal((await readPlainRun(root, runId)).evidenceStatus, "INCOMPLETE");
});

test("stored transcripts and receipts remain bound to each Run ID after a fresh read", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-history-"));
  try {
    const first = `plain_${randomUUID()}`, second = `plain_${randomUUID()}`;
    for (const [runId, startedAt] of [[first, "2026-01-01"], [second, "2026-01-02"]]) {
      await savePlainRun(root, { runId, startedAt, status: "COMPLETED" });
      const turnId = `turn-${runId}`, conversationId = `conversation-${runId}`, sessionId = `session-${runId}`;
      await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"),
        JSON.stringify({ runId, role: "JUDGE", turnId, sessionId, conversationId, receipt: "RESPONSE_SAVED", diffSha256: runId }) + "\n"
        + JSON.stringify({ runId, role: "JUDGE", turnId, sessionId, conversationId, receipt: "ACK_CONFIRMED" }) + "\n");
    }
    const reopened = await listPlainRuns(root);
    assert.deepEqual(reopened.map(run => run.runId), [second, first]);
    assert.deepEqual(reopened.map(run => run.turns[0].diffSha256), [second, first]);
    assert.equal((await readPlainRun(root, first)).turns[1].receipt, "ACK_CONFIRMED");
    assert.equal(await readPlainRun(root, `plain_${randomUUID()}`), null);
    assert.throws(() => plainRunDirectory(root, "../other"), TypeError);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("malformed run.json is invalid without hiding a valid sibling Run", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-history-malformed-"));
  try {
    const malformedId = "plain_00000000-0000-0000-0000-000000000001";
    const validId = "plain_00000000-0000-0000-0000-000000000002";
    await mkdir(plainRunDirectory(root, malformedId));
    await writeFile(path.join(plainRunDirectory(root, malformedId), "run.json"), '{"runId":');
    await savePlainRun(root, { runId: validId, status: "COMPLETED" });

    const listed = await listPlainRuns(root);
    assert.equal(listed.length, 2);
    assert.deepEqual(listed.find(run => run.runId === malformedId),
      { runId: malformedId, status: "INVALID", error: "RUN_INVALID_JSON", turns: [] });
    assert.equal(listed.find(run => run.runId === validId).status, "COMPLETED");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a Run ID mismatch is isolated without hiding a valid sibling Run", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-history-id-mismatch-"));
  try {
    const mismatchedId = "plain_00000000-0000-0000-0000-000000000011";
    const claimedId = "plain_00000000-0000-0000-0000-000000000012";
    const validId = "plain_00000000-0000-0000-0000-000000000013";
    const mismatchedDirectory = plainRunDirectory(root, mismatchedId);
    await mkdir(mismatchedDirectory);
    await writeFile(path.join(mismatchedDirectory, "run.json"), JSON.stringify({ runId:claimedId, status:"FAILED" }));
    await savePlainRun(root, { runId:validId, status:"COMPLETED" });

    const listed = await listPlainRuns(root);
    assert.deepEqual(listed.find(run => run.runId === mismatchedId),
      { runId:mismatchedId, status:"INVALID", error:"RUN_ID_MISMATCH", turns:[] });
    assert.equal(listed.find(run => run.runId === validId).status, "COMPLETED");
    assert.equal(listed.some(run => run.runId === claimedId), false);
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("a transcript copied from another Run is exposed as invalid, never attributed to its folder", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-run-mixup-"));
  try {
    const first = `plain_${randomUUID()}`, second = `plain_${randomUUID()}`;
    for (const runId of [first, second]) {
      await savePlainRun(root, { runId, status: "COMPLETED", startedAt: runId });
      await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"),
        JSON.stringify({ runId, role: "WORKER", turnId: `turn-${runId}` }) + "\n");
    }
    await writeFile(path.join(plainRunDirectory(root, first), "transcript.jsonl"),
      await readFile(path.join(plainRunDirectory(root, second), "transcript.jsonl"), "utf8"));
    const listed = await listPlainRuns(root);
    assert.equal(listed.find(run => run.runId === first).status, "INVALID");
    assert.equal(listed.find(run => run.runId === first).error, "TRANSCRIPT_RUN_INTEGRITY_FAILED");
    assert.deepEqual(listed.find(run => run.runId === first).turns, []);
    assert.equal((await readPlainRun(root, first)).status, "INVALID");
    assert.equal((await readPlainRun(root, second)).turns[0].runId, second);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a Run marked evidence-verified is invalid when reviewer receipts are absent", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-run-evidence-state-"));
  try {
    const runId = `plain_${randomUUID()}`;
    await savePlainRun(root, { runId, status:"COMPLETED", evidenceStatus:"VERIFIED" });
    await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"),
      JSON.stringify({ runId, role:"WORKER", threadId:"worker-session", turnId:"worker-first" }) + "\n"
      + JSON.stringify({ runId, role:"WORKER", threadId:"worker-session", turnId:"worker-last" }) + "\n");
    const run = await readPlainRun(root, runId);
    assert.equal(run.status, "INVALID");
    assert.equal(run.error, "RUN_EVIDENCE_INTEGRITY_FAILED");
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("a fully linked verified Run remains readable after restart-style disk reload", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-run-verified-"));
  try {
    const runId = `plain_${randomUUID()}`, workerSession = "worker-session", diff = "diff --git a/a b/a\n";
    const diffHash = createHash("sha256").update(diff).digest("hex"), turns = [
      { runId, role:"WORKER", threadId:workerSession, turnId:"worker-first" },
      { runId, role:"WORKER", threadId:workerSession, turnId:"worker-last" },
    ];
    for (const role of ["JUDGE", "CRITIC"]) {
      const turnId = `plain_turn_${randomUUID()}`, sessionId = `${role.toLowerCase()}-session`;
      const conversationId = `${role.toLowerCase()}-conversation`, received = `${role} reply`;
      const response = { utf8Bytes:Buffer.byteLength(received), sha256:createHash("sha256").update(received).digest("hex") };
      const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
        persistedAt:Date.now(), manifestSha256:"a".repeat(64), response,
        receivedDiff:{utf8Bytes:Buffer.byteLength(diff),sha256:diffHash} };
      turns.push({ runId, role, turnId, sessionId, conversationId, received,
        workerDiffSha256:role === "JUDGE" ? `sha256:${diffHash}` : diffHash,
        browserReceivedDiffSha256:diffHash, browserReceivedDiffUtf8Bytes:Buffer.byteLength(diff), diffMatch:true,
        receipt:"RESPONSE_SAVED", browserReceipt:receipt });
      turns.push({ runId, role, turnId, sessionId, conversationId, receipt:"ACK_CONFIRMED" });
    }
    await savePlainRun(root, { runId, status:"COMPLETED", evidenceStatus:"VERIFIED" });
    await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.map(JSON.stringify).join("\n") + "\n");
    const loaded = await readPlainRun(root, runId);
    assert.equal(loaded.status, "COMPLETED");
    assert.equal(loaded.evidenceStatus, "VERIFIED");
    assert.equal(loaded.turns.length, turns.length);
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("verified attachment Run requires the conversation download, response receipt and ACK to be linked", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-run-attachment-verified-"));
  try {
    const runId = `plain_${randomUUID()}`, bytes = Buffer.from("diff --git a/a b/a\n+ok\n");
    const diffSha = createHash("sha256").update(bytes).digest("hex"), turns = [
      { runId, role:"WORKER", threadId:"worker-session", turnId:"worker-first" },
      { runId, role:"WORKER", threadId:"worker-session", turnId:"worker-last" },
    ];
    for (const role of ["JUDGE", "CRITIC"]) {
      const turnId = `plain_turn_${randomUUID()}`, sessionId = `web_${runId}_${role}`;
      const conversationId = `${role.toLowerCase()}-conversation`, userMessageId = `${role}-user`;
      const received = `${role} response`, response = { utf8Bytes:Buffer.byteLength(received),
        sha256:createHash("sha256").update(received).digest("hex") };
      const attachment = { fileName:"review.diff", utf8Bytes:bytes.length, sha256:diffSha };
      turns.push({ runId, role, turnId, sessionId, conversationId, receipt:"DISPATCH_PENDING",
        diffSha256:diffSha, attachment });
      turns.push({ runId, role, turnId, sessionId, conversationId, userMessageId,
        assistantMessageId:`${role}-assistant`, received, workerDiffSha256:diffSha,
        attachment, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId,
          conversationId, userMessageId, ...attachment }, diffMatch:true, receipt:"RESPONSE_SAVED",
        browserReceipt:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
          persistedAt:Date.now(), manifestSha256:"a".repeat(64), response } });
      turns.push({ runId, role, turnId, sessionId, conversationId, receipt:"ACK_CONFIRMED" });
    }
    await savePlainRun(root, { runId, status:"COMPLETED", evidenceStatus:"VERIFIED" });
    const transcript = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
    await writeFile(transcript, turns.map(JSON.stringify).join("\n") + "\n");
    assert.equal((await readPlainRun(root, runId)).status, "COMPLETED");
    const tampered = turns.map(item => item.receipt === "RESPONSE_SAVED" && item.role === "CRITIC"
      ? { ...item, receivedAttachment:{ ...item.receivedAttachment, sha256:"b".repeat(64) } } : item);
    await writeFile(transcript, tampered.map(JSON.stringify).join("\n") + "\n");
    assert.equal((await readPlainRun(root, runId)).error, "RUN_EVIDENCE_INTEGRITY_FAILED");
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("Critic continuation checkpoint requires the same failed Run's persisted and acknowledged Judge evidence", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-critic-checkpoint-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`;
  const workerTurnId = randomUUID(), sessionId = `web_${runId}_JUDGE`, conversationId = `judge-conversation`;
  const bytes = Buffer.from("diff --git a/a b/a\n+safe\n"), hash = createHash("sha256").update(bytes).digest("hex");
  const objective = "review this exact change";
  const workerSent = `넌 이 작업의 구현 담당이야.\n사용자 요구사항 원문:\n${objective}\n\n이 요구사항을 할당된 작업 공간에서 직접 수행해. 실제 변경 결과와 검증 결과를 자연어로 보고하고, 계획이나 방법만 설명하고 멈추지 마. 커밋, 푸시, Apply는 하지 마.`;
  const received = "동의\nJudge response";
  const responseFingerprint = { utf8Bytes:Buffer.byteLength(received), sha256:createHash("sha256").update(received).digest("hex") };
  const attachment = { fileName:"review.diff", utf8Bytes:bytes.length, sha256:hash };
  const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(), persistedAt:Date.now(),
    manifestSha256:"a".repeat(64), response:responseFingerprint, receivedDiff:{ utf8Bytes:bytes.length, sha256:hash } };
  const turns = [
    { runId, role:"WORKER", turnId:workerTurnId, threadId:"worker-thread", sent:workerSent,
      received:"Worker answer", diffSha256:`sha256:${hash}` },
    { runId, role:"JUDGE", turnId, sessionId, conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}`,
      diffSha256:`sha256:${hash}`, attachment, receipt:"DISPATCH_PENDING" },
    { runId, role:"JUDGE", turnId, sessionId, conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}`,
      userMessageId:"user-message", assistantMessageId:"assistant-message", received, workerDiffSha256:`sha256:${hash}`,
      attachment, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId, conversationId,
        userMessageId:"user-message", ...attachment }, diffMatch:true, receipt:"RESPONSE_SAVED" },
    { runId, role:"JUDGE", turnId, sessionId, conversationId, receipt:"BROWSER_RECEIPT_PERSISTED",
      browserReceipt:{ ...receipt, userMessageId:"user-message", assistantMessageId:"assistant-message" } },
    { runId, role:"JUDGE", turnId, sessionId, conversationId, receipt:"ACK_CONFIRMED" },
  ];
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE" });
  await writeFile(path.join(plainRunDirectory(root, runId), `${workerTurnId}.diff`), bytes);
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.map(JSON.stringify).join("\n") + "\n");
  const checkpoint = await readAcknowledgedJudgeCheckpoint(root, runId, turnId);
  assert.equal(checkpoint.objective, "review this exact change");
  assert.equal(checkpoint.workerAnswer, "Worker answer");
  assert.equal(checkpoint.worker.threadId, "worker-thread");
  assert.deepEqual(checkpoint.diffBytes, bytes);
  assert.equal(checkpoint.judgeAnswer, received);
  assert.equal(await readAcknowledgedJudgeCheckpoint(root, runId, `plain_turn_${randomUUID()}`), null);
  const failedCriticTurnId = `plain_turn_${randomUUID()}`;
  const bindFailure = { runId, role:"CRITIC", turnId:failedCriticTurnId, sessionId:`web_${runId}_CRITIC`,
    receipt:"TURN_FAILED", stage:"OWNERSHIP_BIND", code:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED", diffSha256:`sha256:${hash}`,
    diagnostics:{ stage:"OWNERSHIP_BIND", documentId:randomUUID(), dispatchStatus:"NOT_DISPATCHED",
      sendAttempted:false, browserDispatchStarted:false } };
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE", criticContinuation:{
    status:"UNCONFIRMED", judgeTurnId:turnId, criticTurnId:failedCriticTurnId, diffSha256:hash, error:"PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
  } });
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.concat(bindFailure).map(JSON.stringify).join("\n") + "\n");
  const sameTurnCheckpoint = await readAcknowledgedJudgeCheckpoint(root, runId, turnId);
  assert.equal(sameTurnCheckpoint.judgeAnswer, received, "a proven pre-dispatch ownership failure can reuse the saved Judge reply");
  const directory = plainRunDirectory(root, runId);
  const saved = await readPlainRun(root, runId);
  const continuation = { ...saved.criticContinuation, error:"PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE" };
  await savePlainRun(root, { ...saved, criticContinuation:continuation });
  const recoveredCheckpoint = await readAcknowledgedJudgeCheckpoint(root, runId, turnId);
  assert.equal(recoveredCheckpoint?.judgeAnswer, received);
  await savePlainRun(root, { ...saved, criticContinuation:{ ...continuation, status:"RUNNING", error:undefined } });
  assert.equal(await readAcknowledgedJudgeCheckpoint(root, runId, turnId), null, "a second request cannot open a running continuation");
  const options = { directory, runId, judgeTurnId:turnId, criticTurnId:failedCriticTurnId, checkpoint:recoveredCheckpoint,
    web:{}, config:{} };
  await assert.rejects(runPlainCriticContinuation(options), { code:"PLAIN_WORKER_THREAD_UNAVAILABLE" });
  await assert.rejects(runPlainCriticContinuation({ ...options, judgeTurnId:`plain_turn_${randomUUID()}` }),
    { code:"PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE" });
  await savePlainRun(root, { ...saved, criticContinuation:continuation });
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.concat({ ...bindFailure,
    diagnostics:{ ...bindFailure.diagnostics, sendAttempted:true } }).map(JSON.stringify).join("\n") + "\n");
  assert.equal(await readAcknowledgedJudgeCheckpoint(root, runId, turnId), null, "any send attempt blocks retry");
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.map(JSON.stringify).join("\n") + "\n");
  const receiptEntry = turns.find(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED");
  const ackEntry = turns.find(turn => turn.receipt === "ACK_CONFIRMED");
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.filter(turn => turn !== receiptEntry && turn !== ackEntry)
    .concat(ackEntry, receiptEntry).map(JSON.stringify).join("\n") + "\n");
  assert.equal(await readAcknowledgedJudgeCheckpoint(root, runId, turnId), null, "ACK before PERSISTED is not a usable checkpoint");
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), turns.concat({ runId, role:"CRITIC", receipt:"DISPATCH_PENDING" }).map(JSON.stringify).join("\n") + "\n");
  assert.equal(await readAcknowledgedJudgeCheckpoint(root, runId, turnId), null, "an existing Critic owner must prevent a second start");
  const criticTurnId = `plain_turn_${randomUUID()}`, criticSession = `web_${runId}_CRITIC`;
  const criticConversation = "critic-conversation", criticRaw = "일부 반박할게 있습니다.\nIndependent Critic";
  const criticReceipt = persistedEvidence(criticTurnId, criticRaw, "Critic prompt");
  const criticTurns = turns.concat(
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSession, conversationId:criticConversation,
      conversationUrl:`https://chatgpt.com/c/${criticConversation}`, diffSha256:`sha256:${hash}`, attachment, receipt:"DISPATCH_PENDING" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSession, conversationId:criticConversation,
      conversationUrl:`https://chatgpt.com/c/${criticConversation}`, userMessageId:"critic-user", assistantMessageId:"critic-assistant",
      received:criticRaw, workerDiffSha256:`sha256:${hash}`, attachment,
      receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:criticTurnId,
        conversationId:criticConversation, userMessageId:"critic-user", ...attachment }, diffMatch:true,
      browserReceipt:{ ...criticReceipt, userMessageId:"critic-user", assistantMessageId:"critic-assistant" }, receipt:"RESPONSE_SAVED" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSession, conversationId:criticConversation, receipt:"ACK_CONFIRMED" },
  );
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), criticTurns.map(JSON.stringify).join("\n") + "\n");
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"VERIFIED" });
  const completedEvidence = await readPlainRun(root, runId);
  assert.equal(completedEvidence.status, "FAILED", "the original FAILED outcome remains preserved");
  assert.equal(completedEvidence.evidenceStatus, "VERIFIED", "a recovered same-Run Critic can complete the evidence record");
});

test("Judge continuation checkpoint binds an acknowledged independent Critic to one confirmed pre-dispatch failure", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-judge-checkpoint-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, workerTurnId = randomUUID();
  const failedJudgeTurnId = `plain_turn_${randomUUID()}`, criticTurnId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_CRITIC`, conversationId = "critic-independent";
  const bytes = Buffer.from("diff --git a/source.js b/source.js\n+verified baseline\n");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const objective = "Review this baseline";
  const worker = { runId, role:"WORKER", threadId:"worker-thread", turnId:workerTurnId,
    sent:`넌 이 작업의 구현 담당이야.\n${objective} 라는 명령을 받았는데 어떻게 해야할까.`,
    answer:"Worker answer", diffSha256:`sha256:${hash}` };
  const attachment = { fileName:"review.diff", utf8Bytes:bytes.length, sha256:hash };
  const criticText = "넌 이 작업의 비판 담당이야.\nReview this baseline\n첨부된 코드만 직접 읽고 독립적으로 검토해.";
  const criticAnswer = "동의\nIndependent Critic";
  const criticReceipt = persistedEvidence(criticTurnId, criticAnswer, criticText);
  const judgeConversationUrl = "https://chatgpt.com/";
  const turns = [worker,
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId, conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}`,
      diffSha256:hash, attachment, sent:criticText, sentBodySha256:createHash("sha256").update(criticText).digest("hex"), receipt:"DISPATCH_PENDING" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId, conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}`,
      userMessageId:"critic-user", assistantMessageId:"critic-assistant", received:criticAnswer, workerDiffSha256:hash,
      attachment, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:criticTurnId,
        conversationId, userMessageId:"critic-user", ...attachment }, diffMatch:true,
      browserReceipt:{ ...criticReceipt, userMessageId:"critic-user", assistantMessageId:"critic-assistant" }, receipt:"RESPONSE_SAVED" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId, conversationId, receipt:"ACK_CONFIRMED" },
    { runId, role:"JUDGE", turnId:failedJudgeTurnId, sessionId:`web_${runId}_JUDGE`,
      conversationUrl:judgeConversationUrl, conversationId:null, tabId:72, documentId:"judge-document", frameId:0,
      diffSha256:hash, attachment, sent:"same independent Judge body", sentBodySha256:"c".repeat(64), receipt:"DISPATCH_PENDING" },
    { runId, role:"JUDGE", turnId:failedJudgeTurnId, sessionId:`web_${runId}_JUDGE`, receipt:"TURN_FAILED",
      code:"COMPOSER_NOT_EMPTY", stage:"RESPONSE_COMPLETION", diagnostics:{ stage:"COMPOSER_INPUT", dispatchStatus:"NOT_DISPATCHED",
        sendAttempted:false, browserDispatchStarted:false, documentId:"judge-document", frameId:0 } },
  ];
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE", reviewerOrder:"CRITIC_INDEPENDENT_FIRST" });
  await writeFile(path.join(plainRunDirectory(root, runId), `${workerTurnId}.diff`), bytes);
  const transcriptFile = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
  await writeFile(transcriptFile, turns.slice(0, 4).map(JSON.stringify).join("\n") + "\n");
  assert.equal((await readAcknowledgedCriticCheckpoint(root, runId, null)).judgeMode, "READY");
  await writeFile(transcriptFile, turns.slice(0, 3).map(JSON.stringify).join("\n") + "\n");
  assert.equal(await readAcknowledgedCriticCheckpoint(root, runId, null), null);
  await writeFile(transcriptFile, turns.map(JSON.stringify).join("\n") + "\n");
  assert.equal(await readAcknowledgedCriticCheckpoint(root, runId, null), null);

  const checkpoint = await readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId);
  assert.equal(checkpoint.objective, objective);
  assert.equal(checkpoint.judgeMode, "READY");
  assert.equal(checkpoint.criticAnswer, criticAnswer);
  assert.deepEqual(checkpoint.diffBytes, bytes);
  assert.equal(checkpoint.criticBinding.bindingStatus, "NEEDS_REBIND");
  assert.equal(checkpoint.criticBinding.tabId, null);
  assert.equal(checkpoint.criticBinding.windowId, null);
  assert.equal(checkpoint.criticBinding.conversationId, conversationId);

  const continuation = { failedJudgeTurnId, judgeTurnId:`plain_turn_${randomUUID()}`, crossReviewTurnId:`plain_turn_${randomUUID()}` };
  const continuationPending = { runId, role:"JUDGE", turnId:continuation.judgeTurnId, sessionId:`web_${runId}_JUDGE`,
    conversationId:"judge-bound", conversationUrl:"https://chatgpt.com/c/judge-bound", tabId:73,
    documentId:"judge-continuation-document", frameId:0, diffSha256:hash, attachment,
    sentBodySha256:"d".repeat(64), receipt:"DISPATCH_PENDING" };
  await writeFile(transcriptFile, turns.concat(continuationPending).map(JSON.stringify).join("\n") + "\n");
  const uncertain = await readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId, continuation);
  assert.equal(uncertain.judgeMode, "UNCERTAIN");
  assert.equal(uncertain.pendingJudge.turnId, continuation.judgeTurnId);
  assert.equal(uncertain.crossMode, "READY");

  const judgeConversationId = "judge-continuation", judgeSessionId = `web_${runId}_JUDGE`;
  const judgeAnswer = "동의\nSaved Judge";
  const judgeTurn = { runId, role:"JUDGE", turnId:continuation.judgeTurnId, sessionId:judgeSessionId,
    conversationId:judgeConversationId, conversationUrl:`https://chatgpt.com/c/${judgeConversationId}`,
    diffSha256:hash, attachment, sent:"Independent Judge prompt", sentBodySha256:"e".repeat(64), receipt:"DISPATCH_PENDING" };
  const judgeReceipt = persistedEvidence(continuation.judgeTurnId, judgeAnswer, judgeTurn.sent);
  const judgeResponse = { ...judgeTurn, userMessageId:"judge-user", assistantMessageId:"judge-assistant", received:judgeAnswer,
    workerDiffSha256:hash, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
      turnId:continuation.judgeTurnId, conversationId:judgeConversationId, userMessageId:"judge-user", ...attachment },
    diffMatch:true, browserReceipt:{ ...judgeReceipt, userMessageId:"judge-user", assistantMessageId:"judge-assistant" },
    receipt:"RESPONSE_SAVED" };
  const crossTurn = { runId, role:"CRITIC", turnId:continuation.crossReviewTurnId, sessionId,
    conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}`, diffSha256:hash, attachment,
    sent:"Critic cross-review prompt", sentBodySha256:"f".repeat(64), receipt:"DISPATCH_PENDING" };
  const contradictoryCrossResponse = { ...crossTurn, userMessageId:"cross-user", assistantMessageId:"cross-assistant",
    received:"동의\nSaved text without verified persistence", workerDiffSha256:hash, diffMatch:false,
    browserReceipt:{ status:"FAILED", code:"EVIDENCE_DISCONNECTED" }, receipt:"RESPONSE_SAVED" };
  const notSentMarker = { runId, role:"CRITIC", turnId:continuation.crossReviewTurnId, sessionId, receipt:"TURN_FAILED",
    code:"MESSAGE_SEND_FAILED", diagnostics:{ dispatchStatus:"NOT_DISPATCHED", sendAttempted:false, browserDispatchStarted:false } };
  await writeFile(transcriptFile, turns.concat(judgeTurn, judgeResponse,
    { runId, role:"JUDGE", turnId:continuation.judgeTurnId, sessionId:judgeSessionId,
      conversationId:judgeConversationId, receipt:"ACK_CONFIRMED" }, crossTurn, contradictoryCrossResponse, notSentMarker)
    .map(JSON.stringify).join("\n") + "\n");
  const contradictory = await readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId, continuation);
  assert.equal(contradictory.judgeMode, "ACKNOWLEDGED");
  assert.equal(contradictory.crossMode, "UNCERTAIN", "an invalid response cannot be downgraded to a safe pre-send retry");

  const crossAnswer = "Cross review saved";
  const crossReceipt = persistedEvidence(continuation.crossReviewTurnId, crossAnswer, crossTurn.sent);
  const crossResponse = { ...crossTurn, userMessageId:"cross-user", assistantMessageId:"cross-assistant",
    received:crossAnswer, workerDiffSha256:hash, diffMatch:true,
    receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:continuation.crossReviewTurnId,
      conversationId, userMessageId:"cross-user", ...attachment },
    browserReceipt:{ ...crossReceipt, userMessageId:"cross-user", assistantMessageId:"cross-assistant" }, receipt:"RESPONSE_SAVED" };
  await writeFile(transcriptFile, turns.concat(judgeTurn, judgeResponse,
    { runId, role:"JUDGE", turnId:continuation.judgeTurnId, sessionId:judgeSessionId,
      conversationId:judgeConversationId, receipt:"ACK_CONFIRMED" },
    { runId, role:"JUDGE", turnId:continuation.judgeTurnId,
      sessionId:judgeSessionId, conversationId:judgeConversationId, userMessageId:"judge-user",
      assistantMessageId:"judge-assistant", browserReceipt:{ ...judgeReceipt, userMessageId:"judge-user", assistantMessageId:"judge-assistant" },
      receipt:"BROWSER_RECEIPT_PERSISTED" })
    .map(JSON.stringify).join("\n") + "\n");
  const orderedRun = await readPlainRun(root, runId);
  assert.equal(orderedRun.status, "FAILED", orderedRun.error);
  const judgeReceiptAfterAck = await readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId, continuation);
  assert.equal(judgeReceiptAfterAck.judgeMode, "UNCERTAIN", "Judge ACK cannot precede its persisted receipt event");

  await writeFile(transcriptFile, turns.concat(judgeTurn, judgeResponse,
    { runId, role:"JUDGE", turnId:continuation.judgeTurnId, sessionId:judgeSessionId,
      conversationId:judgeConversationId, receipt:"ACK_CONFIRMED" }, crossTurn, crossResponse,
    { runId, role:"CRITIC", turnId:continuation.crossReviewTurnId, sessionId,
      conversationId, receipt:"ACK_CONFIRMED" },
    { runId, role:"CRITIC", turnId:continuation.crossReviewTurnId,
      sessionId, conversationId, userMessageId:"cross-user", assistantMessageId:"cross-assistant",
      browserReceipt:{ ...crossReceipt, userMessageId:"cross-user", assistantMessageId:"cross-assistant" },
      receipt:"BROWSER_RECEIPT_PERSISTED" })
    .map(JSON.stringify).join("\n") + "\n");
  const receiptAfterAck = await readAcknowledgedCriticCheckpoint(root, runId, failedJudgeTurnId, continuation);
  assert.equal(receiptAfterAck.judgeMode, "ACKNOWLEDGED");
  assert.equal(receiptAfterAck.crossMode, "UNCERTAIN", "PERSISTED must be recorded before ACK_CONFIRMED");
});

test("transcript-only Runs use the recorded ID and keep their original turns", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-legacy-"));
  try {
    const locations = ["plain-worker-old", "plain-worker-dashboard-live/plain-worker-old", "plain-role-loop-live"];
    const legacy = [];
    for (const location of locations) {
      const runId = `plain_${randomUUID()}`;
      const turn = { runId, role: "WORKER", turnId: randomUUID(), received: "저장된 응답" };
      legacy.push({ runId, status: "LEGACY", startedAt: null, turns: [turn] });
      const directory = path.join(root, location);
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, "transcript.jsonl"), JSON.stringify(turn) + "\r\n");
    }
    const runId = `plain_${randomUUID()}`;
    await savePlainRun(root, { runId, status: "COMPLETED", startedAt: "2026-01-03" });
    const listed = await listPlainRuns(root);
    assert.equal(listed[0].runId, runId);
    assert.equal(listed.length, 4);
    for (const run of legacy) assert.deepEqual(await readPlainRun(root, run.runId), run);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("reviewer receipts show saved Diff before exact ACK and Worker session stays stable", async () => {
  const turns = [];
  const responses = ["동의\n의견", "자료를 요청합니다.\n비판 의견"];
  const receipts = [];
  let binding;
  const web = {
    async resume({ binding: target }) {
      binding = { ...target, conversationId: target.sessionId, conversationUrl: `https://example.test/${target.sessionId}` };
      return binding;
    },
    async submitTurn({ turnId, text }) {
      const rawText = responses.shift();
      const decisionEvidence = persistedEvidence(turnId, rawText, text);
      receipts.push(decisionEvidence);
      return { completion: Promise.resolve({ turnId, binding, rawText, confidence: "CONFIRMED_BY_UI_STATE",
        evidence: { responseAssociation: "DIRECT_DOM_ORDER", conversationId: binding.conversationId, decisionEvidence } }) };
    },
    async acknowledgeDelivery({ turnId }) {
      assert.equal(turns.at(-1).turnId, turnId);
      assert.deepEqual(turns.at(-1).browserReceipt, receipts.at(-1));
      return { ...binding, currentDeliveryId: null };
    },
  };
  const runId = `plain_${randomUUID()}`;
  const diff = "diff --git a/a b/a\n+```\n+Use `status`.\n+```\n";
  const diffSha256 = createHash("sha256").update(diff).digest("hex");
  await runPlainRoleLoop(web, "task", turn => turns.push(turn), async ({ initial }) => {
    turns.push({ runId, role: "WORKER", threadId: "same-thread", receipt: "RESPONSE_SAVED" });
    return { received: "done", diff: initial ? diff : "", diffSha256:`sha256:${diffSha256}` };
  }, runId);
  assert.deepEqual(turns.filter(turn => turn.role === "JUDGE" || turn.role === "CRITIC")
    .map(turn => turn.receipt), ["DISPATCH_PENDING", "RESPONSE_SAVED", "ACK_CONFIRMED", "DISPATCH_PENDING", "RESPONSE_SAVED", "ACK_CONFIRMED"]);
  for (const turn of turns.filter(turn => turn.receipt === "DISPATCH_PENDING")) {
    assert.match(turn.sent, /^다음 코드 블록의 검토 요청에 답하세요\.\n\n````text\n/u);
    assert.ok(turn.sent.includes(diff));
  }
  assert.ok(turns.filter(turn => ["JUDGE", "CRITIC"].includes(turn.role) && turn.receipt === "RESPONSE_SAVED")
    .every(turn => turn.workerDiffSha256 === `sha256:${diffSha256}` && turn.browserReceivedDiffSha256 === diffSha256
      && turn.diffMatch === true && turn.runId === runId && turn.conversationId === turn.sessionId
      && turn.browserReceipt.deliveryId === turn.turnId));
  assert.equal(turns.filter(turn => turn.role === "WORKER")[0].threadId,
    turns.filter(turn => turn.role === "WORKER").at(-1).threadId);
});

for (const independentCritic of [false,true]) test(`Critic continuation submits only Critic (${independentCritic ? "independent" : "with Judge answer"})`, async () => {
  const runId = `plain_${randomUUID()}`, calls = [], turns = [];
  const diffBytes = Buffer.from("diff --git a/a b/a\n+review me\n"), diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const checkpoint = { runId, diffBytes, diffSha256, objective:"review exact change", workerAnswer:"saved Worker answer", judgeAnswer:"saved Judge answer" };
  let binding;
  const web = {
    async resume({ binding:target }) {
      binding = { ...target, conversationId:"critic-conversation", conversationUrl:"https://chatgpt.com/c/critic-conversation",
        tabId:9, documentId:"doc-critic", frameId:0 };
      return binding;
    },
    async submitTurn(input) {
      calls.push(input);
      const rawText = "일부 반박할게 있습니다.\n독립 Critic response";
      const receipt = persistedEvidence(input.turnId, rawText, input.text);
      const userMessageId = "critic-user", assistantMessageId = "critic-assistant";
      return { completion:Promise.resolve({ turnId:input.turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId, userMessageId, assistantMessageId,
          documentId:binding.documentId, frameId:0, decisionEvidence:receipt,
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:input.turnId,
            conversationId:binding.conversationId, userMessageId, fileName:"review.diff", utf8Bytes:diffBytes.length, sha256:diffSha256 } } }) };
    },
    async acknowledgeDelivery({ turnId }) { return { ...binding, currentDeliveryId:null, acked:turnId }; },
  };
  const result = await runPlainRoleLoop(web, checkpoint.objective, turn => turns.push(turn), null, runId, { resumeCritic:checkpoint, independentCritic });
  assert.equal(result.critic, "일부 반박할게 있습니다.\n독립 Critic response");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].runId, runId);
  assert.equal(calls[0].plainText, true);
  if (independentCritic) {
    assert.doesNotMatch(calls[0].text, /saved Judge answer|saved Worker answer/u);
    assert.match(calls[0].text, /review exact change/u);
  } else assert.match(calls[0].text, /saved Judge answer/u);
  assert.deepEqual(Buffer.from(calls[0].attachment.base64, "base64"), diffBytes);
  assert.deepEqual(turns.filter(turn => ["WORKER", "JUDGE", "CRITIC"].includes(turn.role)).map(turn => turn.role), ["CRITIC", "CRITIC", "CRITIC"]);
  assert.deepEqual(turns.filter(turn => turn.role === "CRITIC").map(turn => turn.receipt), ["DISPATCH_PENDING", "RESPONSE_SAVED", "ACK_CONFIRMED"]);
});

test("missing persistence receipt stays distinct from a confirmed ACK and fails the review loop", async () => {
  const turns = [];
  let submits = 0, ackCalls = 0, binding;
  const web = {
    async resume({ binding: target }) {
      binding = { ...target, conversationId: "judge", conversationUrl: "https://example.test/judge" };
      return binding;
    },
    async submitTurn({ turnId }) {
      submits++;
      return { completion: Promise.resolve({ turnId, binding, rawText: "동의\n의견",
        confidence: "CONFIRMED_BY_UI_STATE", evidence: { responseAssociation: "DIRECT_DOM_ORDER",
          conversationId: binding.conversationId, decisionEvidence: { status: "PERSISTED", phase: "COMPLETED",
            deliveryId: "another-turn" } } }) };
    },
    async acknowledgeDelivery() { ackCalls++; return { ...binding, currentDeliveryId:null }; },
  };
  await assert.rejects(runPlainRoleLoop(web, "task", turn => turns.push(turn), async () =>
    ({ received: "done", diff: "diff --git a/a b/a\n", diffSha256: "a".repeat(64) })), /receipt is missing or invalid/u);
  assert.equal(submits, 1);
  assert.equal(ackCalls, 0);
  assert.equal(turns.filter(turn => turn.role === "JUDGE" && turn.receipt === "RESPONSE_SAVED").length, 1);
  assert.equal(turns.find(turn => turn.receipt === "RESPONSE_SAVED").browserReceipt, null);
  assert.equal(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").length, 0);
});

test("browser-observed Diff mismatch is recorded without ACK and fails the review loop", async () => {
  const turns = [];
  let binding, ackCalls = 0;
  const web = {
    async resume({ binding:target }) { binding = { ...target, conversationId:"judge", conversationUrl:"https://example.test/judge" }; return binding; },
    async submitTurn({ turnId, text }) {
      const rawText = "동의\n의견";
      const evidence = persistedEvidence(turnId, rawText, text,
        { utf8Bytes:3, sha256:"b".repeat(64) });
      return { completion:Promise.resolve({ turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{responseAssociation:"DIRECT_DOM_ORDER",conversationId:binding.conversationId,decisionEvidence:evidence} }) };
    },
    async acknowledgeDelivery() { ackCalls++; return { ...binding, currentDeliveryId:null }; },
  };
  const expected = "a".repeat(64);
  await assert.rejects(runPlainRoleLoop(web, "task", turn => turns.push(turn), async () =>
    ({ received:"done", diff:"diff --git a/a b/a\n", diffSha256:expected })), /does not match/u);
  assert.equal(ackCalls, 0);
  const saved = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  assert.equal(saved.workerDiffSha256, expected);
  assert.equal(saved.browserReceivedDiffSha256, "b".repeat(64));
  assert.equal(saved.diffMatch, false);
  assert.equal(saved.browserReceipt.status, "PERSISTED");
  assert.equal(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").length, 0);
});

test("a recorded composer mismatch before sending remains a non-dispatch after reopening", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-composer-"));
  try {
    const runId = `plain_${randomUUID()}`, currentDeliveryId = `plain_turn_${randomUUID()}`;
    const sessionId = `web_${runId}_JUDGE`, conversationUrl = "https://chatgpt.com/";
    const owner = { runId, sessionId, currentDeliveryId, conversationUrl, tabId:7, documentId:"doc", frameId:0 };
    const turn = { ...owner, turnId:currentDeliveryId, role:"JUDGE" };
    await savePlainRun(root, { runId, status:"FAILED" });
    await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), [
      { ...turn, receipt:"DISPATCH_PENDING" },
      { ...turn, receipt:"TURN_FAILED", code:"MESSAGE_SEND_FAILED", diagnostics:{
        stage:"SEND_CONTROL", reason:"COMPOSER_TEXT_MISMATCH", sendAttempted:false, dispatchStatus:"STARTED_UNCONFIRMED",
      } },
    ].map(JSON.stringify).join("\n"));
    const recovered = await findPlainDelivery(root, owner);
    assert.equal(recovered.state, "NOT_DISPATCHED");
    assert.equal(recovered.active, false);
    assert.equal(recovered.unsentOwnerVerified, true);
    assert.equal((await findPlainDelivery(root, { ...owner, documentId:"other" })).unsentOwnerVerified, false);
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("recovery can display a saved Plain delivery while its extension is unavailable", async () => {
  const expected = { runId:"plain_fixture", sessionId:"judge-session", currentDeliveryId:"judge-turn",
    conversationUrl:"https://chatgpt.com/" };
  const observedConversation = { conversationUrl:"https://chatgpt.com/c/6b0afeec-7bf0-83e8-b25b-793060b39407",
    userMessageId:"user-message" };
  const actions = createDeliveryRecoveryActions({
    web:{ async inspectDelivery() { throw new Error("Extension disconnected"); } },
    getSources:async () => ({ contexts:[], runs:[], plainDelivery:{
      ...expected, deliveryId:expected.currentDeliveryId, kind:"PLAIN", active:true, observedConversation,
    } }),
  });
  const report = await actions.inspect(expected);
  assert.equal(report.server.status, "MATCHED");
  assert.deepEqual(report.server.records[0].observedConversation, observedConversation);
  assert.equal(report.extension.available, false);
  assert.equal(report.canAcknowledge, false);
});

test("a failed Judge dispatch remains findable after reopening and exact ownership can be discarded", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-dispatch-"));
  try {
    const runId = `plain_${randomUUID()}`;
    const rootUrl = "https://chatgpt.com/";
    const owner = { runId, sessionId: `web_${runId}_JUDGE`,
      conversationUrl: "https://chatgpt.com/c/fixture-judge", tabId: 7, frameId: 0, documentId: "fixture-document" };
    await savePlainRun(root, { runId, status: "RUNNING", startedAt: "2026-01-01" });
    const transcript = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
    const record = turn => appendFile(transcript, JSON.stringify(turn) + "\n", { flush: true });
    const web = {
      async resume({ binding }) {
        return { ...binding, tabId: 7, frameId: 0, documentId: "fixture-document",
          conversationUrl: rootUrl, bindingStatus: "ROOT_READY" };
      },
      async submitTurn({ turnId }) {
        owner.currentDeliveryId = turnId;
        assert.equal((await findPlainDelivery(root, owner)).state, "UNRESOLVED");
        return { completion: Promise.reject(Object.assign(new Error("Ambiguous user message"), {
          code: "MANUAL_INTERVENTION_DETECTED", details: {
            stage: "SUBMISSION_CONFIRMATION", sendAttempted: true,
            evidence: { reason: "UNEXPECTED_USER_MESSAGE_DURING_SUBMIT", observedMessageId: "unexpected", rawText: "private" },
          },
        })) };
      },
      async inspectDelivery() { return { ...owner, hasCompletedDelivery: false, pageReachable: false }; },
      async discardDelivery(input) {
        assert.equal(input.currentDeliveryId, owner.currentDeliveryId);
        assert.deepEqual(input.ownerSnapshot, { tabId: 7, frameId: 0, documentId: "fixture-document" });
        const { currentDeliveryId, ...binding } = owner;
        web.inspectDelivery = async () => ({ ...binding, currentDeliveryId: null, hasCompletedDelivery: false,
          lastDeliveryDiscard: { ...binding, deliveryId: currentDeliveryId } });
      },
    };
    await assert.rejects(runPlainRoleLoop(web, "task", record, async () => ({ received: "done" }), runId),
      { code: "MANUAL_INTERVENTION_DETECTED" });
    await savePlainRun(root, { runId, status: "FAILED", startedAt: "2026-01-01" });
    const reopened = await readPlainRun(root, runId);
    assert.deepEqual(reopened.turns.map(turn => [turn.role, turn.receipt]),
      [["JUDGE", "DISPATCH_PENDING"], ["JUDGE", "TURN_FAILED"]]);
    const recovery = createDeliveryRecoveryActions({
      web, getSources: async target => ({ contexts: [], runs: [], plainDelivery: await findPlainDelivery(root, target) }),
      getServices: async () => ({}),
      recordPlainDiscard: (input, role) => recordPlainDiscard(root, input, role),
    });
    const inspected = await recovery.inspect(owner);
    assert.equal(inspected.server.status, "MATCHED");
    assert.deepEqual(inspected.server.records[0].failure, {
      stage: "SUBMISSION_CONFIRMATION", code: "MANUAL_INTERVENTION_DETECTED", diagnostics: {
        stage: "SUBMISSION_CONFIRMATION", reason: "UNEXPECTED_USER_MESSAGE_DURING_SUBMIT", sendAttempted: true,
        observedMessageId: "unexpected",
      },
    });
    assert.equal((await findPlainDelivery(root, { ...owner, tabId: 9 })).conversationUrl, rootUrl);
    await recovery.discard({ ...owner, reason: "Confirmed", unresolvedResultConfirmed: true,
      noAutomaticResendConfirmed: true, pageStateUnconfirmedConfirmed: true });
    assert.equal((await findPlainDelivery(root, owner)).state, "RECOVERY_DISCARDED");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("the Plain DOM probe routes a stored root submission by its proven conversation URL", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-dom-route-"));
  const token = "plain-dom-dashboard-test-0123456789";
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_JUDGE`, conversationId = randomUUID();
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const owner = { runId, sessionId, currentDeliveryId: turnId, conversationUrl:"https://chatgpt.com/" };
  const identity = { runId, sessionId, turnId, role:"JUDGE", conversationUrl:"https://chatgpt.com/" };
  const bridge = createBridgeServer({ runtimeConfig: {
    host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{ databasePath:path.join(root, "controller.sqlite") }, dashboard:{ token },
    webExtension:{ enabled:false },
  } });
  try {
    await savePlainRun(root, { runId, status:"RUNNING", startedAt:"2026-01-01" });
    const turns = [
      { ...identity, receipt:"DISPATCH_PENDING", tabId:7, frameId:0, documentId:"same-doc", sent:"Review request" },
      { ...identity, receipt:"TURN_FAILED", code:"PLAIN_PROMPT_MISMATCH", diagnostics:{
        stage:"SUBMISSION_CONFIRMATION", documentId:"same-doc", frameId:0, sendAttempted:true,
        observedId:conversationId, observedUrl:conversationUrl, observedMessageId:randomUUID(),
      } },
    ];
    const transcript = turns.map(turn => JSON.stringify(turn)).join("\n") + "\n";
    const transcriptFile = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
    await writeFile(transcriptFile, transcript);
    const { port } = await bridge.listen();
    const probe = details => fetch(`http://127.0.0.1:${port}/api/message-dom-inspection?${new URLSearchParams(details)}`,
      { headers:{ Authorization:`Bearer ${token}` } });

    const accepted = await probe(owner);
    assert.equal(accepted.status, 503);
    assert.equal((await accepted.json()).code, "EXTENSION_NOT_AUTHENTICATED");
    const rejected = await probe({ ...owner, conversationUrl });
    assert.equal(rejected.status, 404);
    assert.equal((await rejected.json()).code, "PLAIN_OBSERVATION_UNAVAILABLE");
    assert.equal(await readFile(transcriptFile, "utf8"), transcript);
  } finally {
    await bridge.close();
    await rm(root, { recursive:true, force:true });
  }
});

test("an uncertain Critic continuation is looked up on retry and cannot start a second turn", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-critic-continuation-dedupe-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const token = "plain-critic-dashboard-test-0123456789";
  const runId = `plain_${randomUUID()}`, judgeTurnId = `plain_turn_${randomUUID()}`;
  const bridge = createBridgeServer({ runtimeConfig: {
    host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{ databasePath:path.join(root, "controller.sqlite") }, dashboard:{ token },
    webExtension:{ enabled:true, expectedExtensionIdentity:"critic-continuation-test", sharedSecret:"critic-continuation-secret-0123456789" },
    relay:{ webResponseTimeoutMs:1000 },
  } });
  try {
    await savePlainRun(root, { runId, status:"FAILED", startedAt:"2026-01-01",
      criticContinuation:{ status:"RUNNING", judgeTurnId, diffSha256:"a".repeat(64), startedAt:"2026-01-01T00:00:00.000Z" } });
    assert.equal((await readPlainRun(root, runId)).status, "FAILED");
    const { port } = await bridge.listen();
    const headers = { Authorization:`Bearer ${token}`, Origin:"http://127.0.0.1:0", "Content-Type":"application/json" };
    const url = `http://127.0.0.1:${port}/api/plain-worker-loop/${runId}/critic-continuation`;
    const retry = () => fetch(url, { method:"POST", headers, body:JSON.stringify({ judgeTurnId }) });

    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await retry();
      const payload = await response.json();
      assert.equal(response.status, 409, JSON.stringify(payload));
      assert.equal(payload.code, "CRITIC_CONTINUATION_UNCERTAIN");
    }
    const conflict = await fetch(url, { method:"POST", headers, body:JSON.stringify({ judgeTurnId:`plain_turn_${randomUUID()}` }) });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).code, "CRITIC_CONTINUATION_CONFLICT");

    const run = await readPlainRun(root, runId);
    assert.equal(run.status, "FAILED");
    assert.equal(run.criticContinuation.status, "RUNNING");
    assert.equal(run.criticContinuation.judgeTurnId, judgeTurnId);
    assert.deepEqual(run.turns, []);
  } finally { await bridge.close(); }
});

test("a completed Judge continuation without verified receipts cannot be replayed as success", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-judge-continuation-idempotent-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const token = "plain-judge-dashboard-test-0123456789";
  const runId = `plain_${randomUUID()}`, failedJudgeTurnId = `plain_turn_${randomUUID()}`;
  const judgeContinuation = { status:"COMPLETED", phase:"COMPLETED", failedJudgeTurnId,
    judgeTurnId:`plain_turn_${randomUUID()}`, crossReviewTurnId:`plain_turn_${randomUUID()}`,
    diffSha256:"a".repeat(64), judgeAnswerSha256:"b".repeat(64), crossReviewAnswerSha256:"c".repeat(64) };
  const bridge = createBridgeServer({ runtimeConfig: {
    host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{ databasePath:path.join(root, "controller.sqlite") }, dashboard:{ token },
    webExtension:{ enabled:true, expectedExtensionIdentity:"judge-continuation-test", sharedSecret:"judge-continuation-secret-0123456789" },
    relay:{ webResponseTimeoutMs:1000 },
  } });
  try {
    await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE", reviewerOrder:"CRITIC_INDEPENDENT_FIRST",
      judgeContinuation });
    const { port } = await bridge.listen();
    const headers = { Authorization:`Bearer ${token}`, Origin:"http://127.0.0.1:0", "Content-Type":"application/json" };
    const url = `http://127.0.0.1:${port}/api/plain-worker-loop/${runId}/judge-continuation`;
    const submit = turnId => fetch(url, { method:"POST", headers, body:JSON.stringify({ failedJudgeTurnId:turnId }) });
    const duplicate = await submit(failedJudgeTurnId);
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).code, "PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE");
    const conflict = await submit(`plain_turn_${randomUUID()}`);
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).code, "JUDGE_CONTINUATION_CONFLICT");
    const saved = await readPlainRun(root, runId);
    assert.deepEqual(saved.judgeContinuation, judgeContinuation);
    assert.equal(saved.turns.length, 0);
  } finally { await bridge.close(); }
});

test("restarted Judge continuation inspects the dispatched Judge once and submits only Critic cross-review", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-judge-continuation-restart-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const token = "plain-judge-restart-dashboard-test-0123456789";
  const secret = "plain-judge-restart-extension-secret-0123456789";
  const identity = "plain-judge-restart-extension";
  const runId = `plain_${randomUUID()}`, workerTurnId = `plain_turn_${randomUUID()}`;
  const criticTurnId = `plain_turn_${randomUUID()}`, failedJudgeTurnId = `plain_turn_${randomUUID()}`;
  const judgeTurnId = `plain_turn_${randomUUID()}`, crossTurnId = `plain_turn_${randomUUID()}`;
  const criticSessionId = `web_${runId}_CRITIC`, judgeSessionId = `web_${runId}_JUDGE`;
  const objective = "Review this baseline independently";
  const diffBytes = Buffer.from("diff --git a/a.js b/a.js\n+const answer = 42;\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const attachment = { fileName:"review.diff", utf8Bytes:diffBytes.length, sha256:diffSha256 };
  const criticConversationId = randomUUID(), criticConversationUrl = `https://chatgpt.com/c/${criticConversationId}`;
  const judgeConversationId = randomUUID(), judgeConversationUrl = `https://chatgpt.com/c/${judgeConversationId}`;
  const judgeBinding = { runId, sessionId:judgeSessionId, bindingStatus:"BOUND", tabId:91, windowId:2,
    conversationId:judgeConversationId, conversationUrl:judgeConversationUrl, title:null, documentId:"judge-doc",
    frameId:0, lastObservedUserMessageId:"judge-user", lastObservedAssistantMessageId:"judge-assistant" };
  const criticBinding = { runId, sessionId:criticSessionId, bindingStatus:"BOUND", tabId:92, windowId:2,
    conversationId:criticConversationId, conversationUrl:criticConversationUrl, title:null, documentId:"critic-doc",
    frameId:0, lastObservedUserMessageId:"critic-user", lastObservedAssistantMessageId:"critic-assistant" };
  const workerText = `넌 이 작업의 구현 담당이야.\n${objective} 라는 명령을 받았는데 어떻게 해야할까.`;
  const worker = { runId, role:"WORKER", turnId:workerTurnId, sent:workerText, answer:"Worker baseline copy",
    diffSha256, receipt:"RESPONSE_SAVED" };
  const criticPrompt = `넌 이 작업의 비판 담당이야.\n${objective}\n\n첨부된 코드만 직접 읽고 독립적으로 검토해.`;
  const criticAnswer = "일부 반박할게 있습니다.\nCritic independent review";
  const criticReceipt = { ...persistedEvidence(criticTurnId, criticAnswer, criticPrompt),
    runId, turnId:criticTurnId, conversationId:criticConversationId, userMessageId:"critic-user",
    assistantMessageId:"critic-assistant", documentId:"critic-doc" };
  const failedJudgeSent = "Original Judge dispatch was blocked before send";
  const judgePrompt = `넌 이 작업의 의견 담당이야.\n${objective}\n\n첨부된 코드만 직접 읽고 독립적으로 검토해. Worker와 다른 검토자의 답변은 검토 근거로 사용하지 마.`
    + `\n\n${ADVISORY_FORMAT_INSTRUCTIONS}\n\n첨부된 review.diff 파일만을 코드 변경 원본으로 검토하세요. 첨부를 읽을 수 없으면 그렇게 보고하고 추측하지 마세요.`;
  const judgeSentBodySha256 = createHash("sha256").update(judgePrompt).digest("hex");
  const continuation = { status:"RUNNING", phase:"JUDGE_DISPATCHED", failedJudgeTurnId, judgeTurnId,
    crossReviewTurnId:crossTurnId, diffSha256, startedAt:new Date().toISOString() };
  const baseTurns = [worker,
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSessionId, conversationId:criticConversationId,
      conversationUrl:criticConversationUrl, tabId:92, windowId:2, title:null, documentId:"critic-doc", frameId:0,
      diffSha256, attachment, sent:criticPrompt,
      sentBodySha256:createHash("sha256").update(criticPrompt).digest("hex"), receipt:"DISPATCH_PENDING" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSessionId, conversationId:criticConversationId,
      conversationUrl:criticConversationUrl, documentId:"critic-doc", userMessageId:"critic-user",
      assistantMessageId:"critic-assistant", received:criticAnswer, workerDiffSha256:diffSha256, attachment,
      receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:criticTurnId,
        conversationId:criticConversationId, userMessageId:"critic-user", ...attachment },
      diffMatch:true, browserReceipt:criticReceipt, receipt:"RESPONSE_SAVED" },
    { runId, role:"CRITIC", turnId:criticTurnId, sessionId:criticSessionId,
      conversationId:criticConversationId, receipt:"ACK_CONFIRMED" },
    { runId, role:"JUDGE", turnId:failedJudgeTurnId, sessionId:judgeSessionId,
      diffSha256, attachment, sent:failedJudgeSent, sentBodySha256:createHash("sha256").update(failedJudgeSent).digest("hex"),
      receipt:"DISPATCH_PENDING" },
    { runId, role:"JUDGE", turnId:failedJudgeTurnId, sessionId:judgeSessionId, receipt:"TURN_FAILED",
      code:"COMPOSER_NOT_EMPTY", diagnostics:{ stage:"COMPOSER_INPUT", dispatchStatus:"NOT_DISPATCHED",
        sendAttempted:false, browserDispatchStarted:false } },
    { runId, role:"JUDGE", turnId:judgeTurnId, sessionId:judgeSessionId, conversationId:judgeConversationId,
      conversationUrl:judgeConversationUrl, tabId:91, windowId:2, documentId:"judge-doc", frameId:0,
      diffSha256, attachment, sent:judgePrompt, sentBodyUtf8Bytes:Buffer.byteLength(judgePrompt),
      sentBodySha256:judgeSentBodySha256, receipt:"DISPATCH_PENDING" },
  ];
  await savePlainRun(root, { runId, status:"FAILED", evidenceStatus:"INCOMPLETE",
    reviewerOrder:"CRITIC_INDEPENDENT_FIRST", judgeContinuation:continuation });
  await writeFile(path.join(plainRunDirectory(root, runId), `${workerTurnId}.diff`), diffBytes);
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), baseTurns.map(JSON.stringify).join("\n") + "\n");

  const runtimeConfig = { host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{ databasePath:path.join(root, "controller.sqlite") }, dashboard:{ token },
    webExtension:{ enabled:true, expectedExtensionIdentity:identity, sharedSecret:secret }, relay:{ webResponseTimeoutMs:2000 } };
  const bridge = createBridgeServer({ runtimeConfig, createLiveRuntime:async () => ({
    codeChanges:{ list:() => [], jobs:new Map(), workers:new Map(), reviewerWebBusy:() => false },
    store:{ getDelivery:() => null, listRuns:() => [], listAgentSessions:() => [] }, close:async () => {},
  }) });
  const socket = new FakeSocket();
  const outgoing = [];
  let activeDelivery = judgeTurnId;
  const judgeAnswer = "동의\nIndependent Judge review";
  const judgeDecisionEvidence = { ...persistedEvidence(judgeTurnId, judgeAnswer, judgePrompt, { utf8Bytes:diffBytes.length, sha256:diffSha256 }),
    runId, turnId:judgeTurnId, conversationId:judgeConversationId, userMessageId:"judge-user",
    assistantMessageId:"judge-assistant", documentId:"judge-doc" };
  const reply = (message, type, payload) => socket.receive({ protocolVersion:2, type,
    requestId:message.requestId, payload });
  const rawSend = socket.send.bind(socket);
  socket.send = wire => {
    rawSend(wire);
    const message = JSON.parse(wire);
    outgoing.push(message);
    if (message.type === "controller.diagnostics.inspect") {
      reply(message, "extension.diagnostics.inspected", { tabs:[{ tabId:92, documentId:"critic-doc", url:criticConversationUrl,
        pageStatus:"READY", composerPresent:true, composerEmpty:true, attachmentsPresent:false, busy:false, generating:false,
        frameId:0, transport:{status:"RESPONDED"}, pageState:{visibilityState:"visible",hasFocus:true} }],
      delivery:{ currentDeliveryId:null, scopedDeliveries:[] } });
    } else if (message.type === "web.session.prepare" || message.type === "web.session.rebind") {
      const sessionId = message.payload.sessionId;
      const returned = sessionId === judgeSessionId ? judgeBinding : criticBinding;
      reply(message, "web.session.ready", { session:returned });
    } else if (message.type === "web.delivery.inspect") {
      const isJudgePending = activeDelivery === judgeTurnId;
      reply(message, "web.delivery.inspected", { runId:message.payload?.runId ?? judgeBinding.runId,
        sessionId:message.payload?.sessionId ?? judgeBinding.sessionId,
        conversationId:judgeConversationId, conversationUrl:judgeConversationUrl,
        currentDeliveryId:activeDelivery, extensionBusy:false, pageReachable:true,
        completedDelivery:isJudgePending ? { turnId:judgeTurnId, binding:judgeBinding, rawText:judgeAnswer,
          confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:judgeConversationId,
            conversationUrl:judgeConversationUrl, documentId:"judge-doc", frameId:0,
            userMessageId:"judge-user", assistantMessageId:"judge-assistant",
            receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:judgeTurnId,
              conversationId:judgeConversationId, userMessageId:"judge-user", ...attachment },
            decisionEvidence:judgeDecisionEvidence } } : null });
    } else if (message.type === "web.delivery.ack") {
      activeDelivery = null;
      const ackBinding = message.payload.sessionId === judgeSessionId ? judgeBinding : criticBinding;
      reply(message, "web.delivery.acknowledged", { currentDeliveryId:null, sessionId:ackBinding.sessionId,
        runId, conversationId:ackBinding.conversationId, conversationUrl:ackBinding.conversationUrl });
    } else if (message.type === "web.session.close-preparation") {
      reply(message, "web.session.preparation-closed", { status:"SKIPPED", reason:"TAB_NOT_BRIDGE_OWNED" });
    } else if (message.type === "web.prompt.plain") {
      assert.equal(message.payload.sessionId, criticSessionId, "recovery must not submit the dispatched Judge again");
      const criticCrossAnswer = "일부 반박할게 있습니다.\nCross-review findings";
      const criticCrossDecisionEvidence = { ...persistedEvidence(message.requestId, criticCrossAnswer, message.payload.text,
        { utf8Bytes:diffBytes.length, sha256:diffSha256 }), runId, turnId:message.requestId,
        conversationId:criticConversationId, userMessageId:"cross-user", assistantMessageId:"cross-assistant",
        documentId:"critic-doc" };
      reply(message, "web.prompt.result", { text:criticCrossAnswer, confidence:"CONFIRMED_BY_UI_STATE",
        session:criticBinding, evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:criticConversationId,
          conversationUrl:criticConversationUrl, documentId:"critic-doc", frameId:0,
          userMessageId:"cross-user", assistantMessageId:"cross-assistant",
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:message.requestId,
            conversationId:criticConversationId, userMessageId:"cross-user", ...attachment },
          decisionEvidence:criticCrossDecisionEvidence } });
    }
  };
  try {
    const { port } = await bridge.listen();
    bridge.extensionTransport.attach(socket);
    const challenge = socket.sent[0];
    socket.receive({ protocolVersion:2, type:"extension.auth.response", challengeId:challenge.challengeId,
      extensionIdentity:identity, hmacSha256:computeWebChallengeHmac(challenge.nonce, secret) });
    assert.equal(bridge.extensionTransport.authenticated, true);

    const headers = { Authorization:`Bearer ${token}`, Origin:runtimeConfig.baseUrl, "Content-Type":"application/json" };
    const url = `http://127.0.0.1:${port}/api/plain-worker-loop/${runId}/judge-continuation`;
    const continueRun = () => fetch(url, { method:"POST", headers, body:JSON.stringify({ failedJudgeTurnId }) });
    const started = await continueRun();
    assert.equal(started.status, 202, JSON.stringify(await started.json()));
    for (let attempt = 0; attempt < 100; attempt++) {
      const ackCount = outgoing.filter(message => message.type === "web.delivery.ack").length;
      const criticPromptCount = outgoing.filter(message => message.type === "web.prompt.plain"
        && message.payload.sessionId === criticSessionId).length;
      if (ackCount >= 2 && criticPromptCount === 1) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    let completed = await readPlainRun(root, runId);
    const completionDeadline = Date.now() + 3000;
    while (completed.judgeContinuation.status === "RUNNING" && Date.now() < completionDeadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
      completed = await readPlainRun(root, runId);
    }
    assert.equal(completed.judgeContinuation.status, "COMPLETED", JSON.stringify({ error:completed.judgeContinuation.error,
      turns:completed.turns.map(turn => ({ role:turn.role, turnId:turn.turnId, receipt:turn.receipt, code:turn.code, stage:turn.stage })) }));
    assert.equal(completed.evidenceStatus, "VERIFIED");
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === judgeSessionId).length, 0);
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === criticSessionId).length, 1);
    assert.equal(completed.turns.filter(turn => turn.role === "JUDGE" && turn.turnId === judgeTurnId && turn.receipt === "DISPATCH_PENDING").length, 1);
    assert.equal(completed.turns.filter(turn => turn.role === "CRITIC" && turn.turnId === crossTurnId && turn.receipt === "DISPATCH_PENDING").length, 1);
    const duplicate = await continueRun();
    assert.equal(duplicate.status, 200, JSON.stringify(await duplicate.json()));
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === judgeSessionId).length, 0);
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === criticSessionId).length, 1);

    const ackedBeforeFinalSave = await readPlainRun(root, runId);
    ackedBeforeFinalSave.judgeContinuation.status = "RUNNING";
    ackedBeforeFinalSave.judgeContinuation.phase = "CROSS_REVIEW_DISPATCHED";
    await savePlainRun(root, ackedBeforeFinalSave);
    const ackCheckpointRecovery = await continueRun();
    assert.equal(ackCheckpointRecovery.status, 200, JSON.stringify(await ackCheckpointRecovery.json()));
    const restoredCompletion = await readPlainRun(root, runId);
    assert.equal(restoredCompletion.judgeContinuation.status, "COMPLETED");
    assert.equal(restoredCompletion.evidenceStatus, "VERIFIED");
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === judgeSessionId).length, 0);
    assert.equal(outgoing.filter(message => message.type === "web.prompt.plain" && message.payload.sessionId === criticSessionId).length, 1);
  } finally {
    await bridge.close();
  }
});

for (const [browserAlreadyAcknowledged, attachmentFailure, evidenceRecovery, scopeConflict, attachmentRecovery, parkedTarget] of [[false, false, false, null, false], [true, false, false, null, false], [false, true, false, null, false], [false, false, true, null, false], [false, false, true, "overlap", false], [false, false, true, null, true], [false, false, "retained", null, true], [false, false, false, null, false, true], [false, false, true, null, true, true]]) {
  test(`PLAIN ACK recovery ${parkedTarget ? (evidenceRecovery ? "recaptures a verified parked attachment response" : "restores a verified parked response") : attachmentFailure ? "blocks an unverified attachment" : evidenceRecovery === "retained" ? "uses the retained receipt without recapturing the browser tab" : evidenceRecovery ? `recaptures the exact response ${scopeConflict ? "but blocks an overlapping owner" : attachmentRecovery ? "with its verified attachment" : "before ACK"}` : `survives restart ${browserAlreadyAcknowledged ? "after browser ACK" : "after saving the response"}`}`,
    async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), "plain-ack-restart-"));
      const token = "plain-ack-dashboard-test-0123456789";
      const secret = "plain-ack-extension-test-0123456789";
      const extensionIdentity = "plain-ack-extension";
      const runtimeConfig = { host: "127.0.0.1", port: 0, baseUrl: "http://127.0.0.1:0", workspace: root, demoMode: false,
        persistence: { databasePath: path.join(root, "controller.sqlite") }, dashboard: { token },
        webExtension: { enabled: true, expectedExtensionIdentity: extensionIdentity, sharedSecret: secret },
        relay: { webResponseTimeoutMs: 1000 } };
      const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`;
      const sessionId = `web_${runId}_JUDGE`, conversationId = "ack-fixture";
      const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
      const owner = { runId, sessionId, currentDeliveryId: turnId, conversationUrl };
      const binding = { runId, sessionId, conversationId, conversationUrl, tabId: 7, frameId: 0, documentId: "fixture-document" };
      const rawText = "저장된 Judge 응답";
      const identity = { ...binding, role: "JUDGE", turnId, userMessageId:"user-message", assistantMessageId:"assistant-message" };
      const browserReceipt = { status: "PERSISTED", phase: "COMPLETED", deliveryId: turnId,
        captureId: randomUUID(), persistedAt: Date.now(), manifestSha256: "a".repeat(64),
        response: { utf8Bytes: Buffer.byteLength(rawText), sha256: createHash("sha256").update(rawText).digest("hex") } };
      const attachment = { fileName:"review.diff", utf8Bytes:32, sha256:"b".repeat(64) };
      let saved = { lastBoundRunId: runId, lastBoundSessionId: sessionId, conversationId, conversationUrl,
        tabId: 7, frameId: 0, documentId: "fixture-document", currentDeliveryId: turnId,
        completedDelivery: { turnId, binding, rawText, evidence:{userMessageId:"user-message",assistantMessageId:"assistant-message",
          conversationId,documentId:"fixture-document",
          ...(evidenceRecovery === "retained" ? { decisionEvidence:persistedEvidence(turnId,rawText,"") } : {}) } } };
      if (parkedTarget) {
        saved = { currentDeliveryId:null, deliveryScopes:{ [sessionId]:saved,
          unrelated:{currentDeliveryId:"other-delivery", lastBoundRunId:"other-run", tabId:9,
            documentId:"other-document", conversationUrl:"https://chatgpt.com/c/other"} } };
      }
      const parkedScopes = evidenceRecovery ? [{ sessionId:"parked_batch01", runId:"plain_629f158b-3bfb-4f75-9808-f436e34d19c4",
        deliveryId:"plain_turn_parked_01", tabId:scopeConflict === "overlap" ? 7 : 8,
        documentId:"parked-document-01", conversationUrl:"https://chatgpt.com/c/parked01" },
        { sessionId:"parked_dd53", runId:"plain_dd53b9c3-4243-47b1-a3e1-f09fcfcaf008",
          deliveryId:"plain_turn_parked_dd53", tabId:9, documentId:"parked-document-dd53", conversationUrl:"https://chatgpt.com/c/parkeddd53" }] : [];
      const store = createExtensionStateStore({
        get: async () => structuredClone(saved), set: async value => { saved = structuredClone(value); },
      });
      let bridge, ackRequests = 0, refreshRequests = 0;
      async function boot() {
        bridge = createBridgeServer({ runtimeConfig, createLiveRuntime: async () => ({
          store: { getDelivery: () => null }, close: async () => {},
        }) });
        const address = await bridge.listen();
        const socket = new FakeSocket();
        const send = reply => socket.receive({ protocolVersion: 2, ...reply });
        const capture = socket.send.bind(socket);
        socket.send = wire => {
          capture(wire);
          const message = JSON.parse(wire);
          if (message.type === "web.delivery.ack") {
            ackRequests++;
            void handleDeliveryAcknowledgement({ store, message, send, broadcastPopupState() {} });
          }
          if (message.type === "web.delivery.focus" && evidenceRecovery) {
            assert.equal(message.payload.currentDeliveryId,turnId);
            assert.equal(message.payload.conversationUrl,conversationUrl);
            send({ type:"web.delivery.focused", requestId:message.requestId, payload:{} });
          }
          if (message.type === "web.delivery.recover" && parkedTarget) {
            const payload = message.payload;
            void store.selectDeliveryScope({sessionId:payload.sessionId, deliveryId:payload.currentDeliveryId,
              savedResponse:{...payload.savedResponse, runId:payload.runId, conversationUrl:payload.conversationUrl}})
              .then(() => send({type:"web.delivery.recovered", requestId:message.requestId, payload:owner}))
              .catch(error => send({type:"web.session.error", requestId:message.requestId, payload:{code:error.code,message:error.message}}));
          }
          if (message.type === "web.delivery.inspect") {
            const refresh = evidenceRecovery && message.payload?.refreshCompleted;
            if (refresh) refreshRequests++;
            const refreshReceipt = refresh ? persistedEvidence(turnId,rawText,"") : null;
            const prepared = refresh ? store.update({ completedDelivery:{ ...saved.completedDelivery,
              evidence:{ userMessageId:"user-message",assistantMessageId:"assistant-message",conversationId,documentId:"fixture-document" },
              decisionEvidence:refreshReceipt } }) : Promise.resolve();
            void prepared.then(()=>store.read()).then(state => send({ type: "web.delivery.inspected", requestId: message.requestId,
              payload: { ...binding, currentDeliveryId: state.currentDeliveryId,
                completedDelivery: state.completedDelivery?.turnId === state.currentDeliveryId ? state.completedDelivery : null,
                lastAcknowledgedDelivery: state.lastAcknowledgedDelivery, hasCompletedDelivery: Boolean(state.completedDelivery),
                scopedDeliveries:parkedTarget ? Object.entries(state.deliveryScopes).map(([sessionId, slot]) => ({
                  sessionId, deliveryId:slot.currentDeliveryId, runId:slot.lastBoundRunId, tabId:slot.tabId,
                  documentId:slot.documentId, conversationUrl:slot.conversationUrl })) : parkedScopes,
                parkedResponseRecoveryProtocol:1, pageReachable: false, extensionBusy: false } }));
          }
        };
        bridge.extensionTransport.attach(socket);
        const challenge = socket.sent[0];
        send({ type: "extension.auth.response", challengeId: challenge.challengeId, extensionIdentity,
          hmacSha256: computeWebChallengeHmac(challenge.nonce, secret) });
        assert.equal(bridge.extensionTransport.authenticated, true);
        assert.equal((await bridge.webSession.inspect()).binding, null);
        return `http://127.0.0.1:${address.port}`;
      }
      try {
        await boot();
        await savePlainRun(root, { runId, status: "RUNNING", startedAt: "2026-01-01" });
        const hasAttachment = attachmentFailure || attachmentRecovery;
        const turns = [{ ...identity, ...(hasAttachment ? { attachment, diffSha256:attachment.sha256 } : {}), receipt: "DISPATCH_PENDING" },
          { ...identity, ...(hasAttachment ? { attachment, workerDiffSha256:attachment.sha256, diffMatch:!attachmentFailure,
            receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MISMATCHED", turnId,
              conversationId, userMessageId:"user-message", fileName:attachment.fileName, utf8Bytes:attachment.utf8Bytes,
              sha256:attachmentFailure ? "c".repeat(64) : attachment.sha256,
              ...(attachmentRecovery ? {status:"BYTES_MATCHED"}: {}) } } : {}), receipt: "RESPONSE_SAVED", received: rawText,
          diffMatch:hasAttachment ? !attachmentFailure : null,
          browserReceipt:evidenceRecovery ? null : browserReceipt }];
        const transcript = path.join(plainRunDirectory(root, runId), "transcript.jsonl");
        const saveTurns = entries => writeFile(transcript, entries.map(turn => JSON.stringify(turn)).join("\n") + "\n");
        await saveTurns(turns);
        if (browserAlreadyAcknowledged) {
          await bridge.webSession.acknowledgeDelivery({ turnId, expected: binding });
        }
        await bridge.close(); bridge = null;
        const base = await boot();
        const headers = { Authorization: `Bearer ${token}`, Origin: runtimeConfig.baseUrl, "Content-Type": "application/json" };
        const inspect = async () => {
          const response = await fetch(`${base}/api/delivery-review?${new URLSearchParams(owner)}`, { headers });
          assert.equal(response.status, 200);
          return response.json();
        };
        const acknowledge = () => fetch(`${base}/api/delivery-review/ack`, { method: "POST", headers, body: JSON.stringify(owner) });
        const pending = await inspect();
        assert.equal(pending.server.records[0].runStatus, "INTERRUPTED");
        assert.equal(pending.server.records[0].state, "ACK_PENDING");
        assert.equal(pending.extension.ackConfirmed, browserAlreadyAcknowledged);
        assert.equal(pending.canAcknowledge, !attachmentFailure && scopeConflict !== "overlap");
        if (attachmentFailure) {
          assert.equal(pending.server.records[0].evidenceVerified, false);
          assert.equal((await acknowledge()).status, 409);
          assert.equal(ackRequests, 0);
        } else {
          if (evidenceRecovery && scopeConflict === "overlap") {
            assert.equal(pending.canAcknowledge, false);
            assert.equal((await acknowledge()).status, 409);
            assert.equal(ackRequests, 0);
            assert.equal((await readPlainRun(root, runId)).turns.some(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED"), false);
            return;
          }
          if (!evidenceRecovery) {
          const tamperedReceipt = { ...browserReceipt, response: { ...browserReceipt.response, sha256: "b".repeat(64) } };
          await saveTurns([turns[0], { ...turns[1], browserReceipt: tamperedReceipt }]);
          assert.equal((await inspect()).canAcknowledge, false);
          assert.equal((await acknowledge()).status, 409);
          await saveTurns(turns);
          if (parkedTarget) {
            const slot = saved.deliveryScopes[sessionId];
            saved.deliveryScopes[sessionId] = {...slot, completedDelivery:{...slot.completedDelivery, rawText:"different"}};
            const before = await store.read();
            assert.equal((await acknowledge()).status, 409);
            assert.equal(ackRequests, 0);
            assert.deepEqual(await store.read(), before);
            saved.deliveryScopes[sessionId] = slot;
          } else if (!browserAlreadyAcknowledged) {
            const completedDelivery = (await store.read()).completedDelivery;
            await store.update({ completedDelivery: { ...completedDelivery, rawText: "different" } });
            assert.equal((await inspect()).canAcknowledge, false);
            assert.equal((await acknowledge()).status, 409);
            assert.equal(ackRequests, 0);
            await store.update({ completedDelivery: completedDelivery });
          }
          }
          const result = await acknowledge();
          if (evidenceRecovery === "retained") assert.equal(refreshRequests, 0);
          assert.equal(result.status, 200, await result.text());
          assert.equal((await inspect()).server.records[0].state, "ACKNOWLEDGED");
          if (attachmentRecovery) assert.equal((await inspect()).server.records[0].evidenceVerified, true);
          assert.equal((await inspect()).extension.ackConfirmed, true);
          assert.equal((await acknowledge()).status, 200);
          assert.equal(ackRequests, 1);
          if (parkedTarget) assert.deepEqual(Object.keys((await store.read()).deliveryScopes), ["unrelated"]);
          const recovered = await readPlainRun(root, runId);
          if (!evidenceRecovery) assert.deepEqual(recovered.turns.slice(0, 2), turns);
          assert.equal(recovered.turns.filter(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED").length,evidenceRecovery ? 1 : 0);
          assert.equal(recovered.turns.filter(turn => turn.receipt === "ACK_CONFIRMED").length, 1);
          if (evidenceRecovery) assert.deepEqual(parkedScopes.map(scope=>scope.deliveryId),["plain_turn_parked_01","plain_turn_parked_dd53"]);
        }
      } finally {
        await bridge?.close();
        await rm(root, { recursive: true, force: true });
      }
    });
}


test("a verified Diff download restores only the exact saved attachment before PERSISTED and ACK", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "bridge-diff-recapture-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`, role = "CRITIC";
  const conversationId = randomUUID(), userMessageId = randomUUID(), assistantMessageId = randomUUID();
  const identity = { runId, turnId, role, sessionId:`web_${runId}_CRITIC`,
    conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}` };
  const attachment = {fileName:"review.diff",utf8Bytes:25,sha256:"a".repeat(64)};
  await savePlainRun(root,{runId,status:"FAILED"});
  const transcript = path.join(plainRunDirectory(root,runId),"transcript.jsonl");
  const events = [{...identity,receipt:"DISPATCH_PENDING",tabId:1,attachment},
    {...identity,receipt:"RESPONSE_SAVED",received:"saved response",userMessageId,assistantMessageId,
      attachment,workerDiffSha256:attachment.sha256,diffMatch:false,promptSubmission:{submitted:{matches:true}}}];
  await writeFile(transcript, events.map(event => JSON.stringify(event)).join("\n") + "\n");
  const owner = {...identity,currentDeliveryId:turnId};
  const original = await findPlainDelivery(root,owner);
  const probe = {result:"FOUND",userMessageId,downloadMatch:true,download:attachment};
  assert.equal(await recordPlainDiffDownload(root,original,{...probe,userMessageId:randomUUID()}),false);
  assert.equal(await recordPlainDiffDownload(root,original,{...probe,download:{...attachment,utf8Bytes:26}}),false);
  assert.equal(await recordPlainDiffDownload(root,original,probe),true);
  assert.equal(await recordPlainDiffDownload(root,original,probe),true);
  const recovered = await findPlainDelivery(root,owner);
  assert.equal(recovered.attachmentVerified,true);
  assert.equal(recovered.evidenceVerified,false);
  assert.equal(recovered.state,"ACK_PENDING");
  const run = await readPlainRun(root,runId);
  assert.deepEqual(run.turns.map(event => event.receipt),["DISPATCH_PENDING","RESPONSE_SAVED","DIFF_DOWNLOAD_VERIFIED"]);
});
