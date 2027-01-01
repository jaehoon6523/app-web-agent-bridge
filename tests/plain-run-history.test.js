import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findActivePlainDeliveryByScope, findPlainDelivery, listPlainRuns, plainDiffHashMatches, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainRun, recordPlainAckFromAcknowledgement, recordPlainAttachmentCopy, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyCopiedPlainDraft, verifyUnsentPlainDraft } from "../src/plain-run-history.js";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { runPlainCriticContinuation } from "../src/orchestration/plain-worker-loop.js";
import { createDeliveryRecoveryActions } from "../src/orchestration/delivery-recovery-actions.js";
import { ADVISORY_FORMAT_INSTRUCTIONS } from "../src/orchestration/preparation-plain-text.js";
import { createBridgeServer } from "../src/server.js";
import { computeWebChallengeHmac } from "../src/runtime/web/auth.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { handleDeliveryAcknowledgement } from "../extension/runtime/delivery-ack.js";
import { FakeSocket } from "./helpers/web-runtime-socket.js";

test("scope conflict policy rejects an active delivery when either validated scope identifier overlaps", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-scope-overlap-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const primaryRunId = `plain_${randomUUID()}`;
  const primaryDocumentId = randomUUID(), primaryConversationId = randomUUID();
  const otherDocumentId = randomUUID(), otherConversationId = randomUUID();
  const primary = { runId:primaryRunId, status:"FAILED", turns:[{ runId:primaryRunId, role:"CRITIC",
    sessionId:`web_${primaryRunId}_CRITIC`, turnId:`plain_turn_${randomUUID()}`, receipt:"DISPATCH_PENDING",
    documentId:primaryDocumentId, conversationUrl:`https://chatgpt.com/c/${primaryConversationId}` }] };
  const secondaryRunId = `plain_${randomUUID()}`;
  const secondary = { runId:secondaryRunId, status:"FAILED", turns:[{ runId:secondaryRunId, role:"JUDGE",
    sessionId:`web_${secondaryRunId}_JUDGE`, turnId:`plain_turn_${randomUUID()}`, receipt:"DISPATCH_PENDING",
    documentId:otherDocumentId, conversationUrl:`https://chatgpt.com/c/${otherConversationId}` }] };
  await savePlainRun(root, primary);
  await savePlainRun(root, secondary);
  for (const run of [primary, secondary]) {
    await writeFile(path.join(plainRunDirectory(root, run.runId), "transcript.jsonl"),
      JSON.stringify(run.turns[0]) + "\n");
  }
  assert.equal((await listPlainRuns(root)).length, 2);
  assert.equal((await findActivePlainDeliveryByScope(root, {
    documentId:primaryDocumentId, conversationId:randomUUID(),
  })).conflictReason, "DOCUMENT_ID_MATCH");
  assert.equal((await findActivePlainDeliveryByScope(root, {
    documentId:randomUUID(), conversationId:otherConversationId,
  })).conflictReason, "CONVERSATION_ID_MATCH");
  assert.equal(await findActivePlainDeliveryByScope(root, {
    documentId:randomUUID(), conversationId:randomUUID(),
  }), null);
});

test("scope conflict policy fails closed when an active dispatch has incomplete scope identity", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-scope-incomplete-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`;
  const dispatch = { runId, role:"CRITIC", sessionId:`web_${runId}_CRITIC`, turnId:`plain_turn_${randomUUID()}`,
    receipt:"DISPATCH_PENDING", documentId:randomUUID(), conversationUrl:"https://chatgpt.com/" };
  await savePlainRun(root, { runId, status:"FAILED", turns:[dispatch] });
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), JSON.stringify(dispatch) + "\n");
  assert.equal((await findActivePlainDeliveryByScope(root, {
    documentId:randomUUID(), conversationId:randomUUID(),
  })).conflictReason, "SCOPE_IDENTITY_INCOMPLETE");
});

test("ACK_PENDING crash recovery appends one ACK from durable extension acknowledgement history after a later ACK overwrites the legacy slot", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-ack-history-recovery-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`, sessionId = `web_${runId}_CRITIC`;
  const deliveryId = `plain_turn_${randomUUID()}`, conversationId = randomUUID();
  const documentId = randomUUID();
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const responseText = "persisted response";
  const responseHash = createHash("sha256").update(responseText).digest("hex");
  const browserReceipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId,
    captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64),
    runId, turnId:deliveryId, conversationId, documentId,
    userMessageId:randomUUID(), assistantMessageId:randomUUID(),
    response:{ utf8Bytes:Buffer.byteLength(responseText), sha256:responseHash } };
  const dispatch = { runId, sessionId, turnId:deliveryId, role:"CRITIC", conversationUrl,
    documentId, frameId:0, receipt:"DISPATCH_PENDING" };
  const response = { runId, sessionId, turnId:deliveryId, role:"CRITIC", conversationUrl, conversationId,
    documentId:dispatch.documentId, userMessageId:browserReceipt.userMessageId, assistantMessageId:browserReceipt.assistantMessageId,
    received:responseText, diffMatch:null, browserReceipt, receipt:"RESPONSE_SAVED" };
  const persisted = { runId, sessionId, turnId:deliveryId, role:"CRITIC", conversationUrl, conversationId,
    userMessageId:response.userMessageId, assistantMessageId:response.assistantMessageId,
    browserReceipt, receipt:"BROWSER_RECEIPT_PERSISTED" };
  await savePlainRun(root, { runId, status:"FAILED", turns:[] });
  await writeFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"),
    [dispatch, response, persisted].map(JSON.stringify).join("\n") + "\n");
  const recoveredDelivery = await findPlainDelivery(root, { runId, sessionId, currentDeliveryId:deliveryId });
  assert.equal(recoveredDelivery?.evidenceVerified, true, JSON.stringify(recoveredDelivery));

  const area = { values:{}, async get(keys) {
    return Object.fromEntries(keys.filter(key => Object.hasOwn(this.values, key))
      .map(key => [key, structuredClone(this.values[key])]));
  }, async set(value) { Object.assign(this.values, structuredClone(value)); } };
  const store = createExtensionStateStore(area);
  await store.update({ lastBoundSessionId:sessionId, lastBoundRunId:runId, conversationUrl, conversationId,
    tabId:1, windowId:1, documentId:dispatch.documentId, frameId:0, bindingStatus:"BOUND",
    currentDeliveryId:deliveryId, completedDelivery:{ turnId:deliveryId,
      binding:{ sessionId, runId, conversationUrl, conversationId }, rawText:responseText,
      evidence:{ savedResponseRecovery:true, recoveryCaptureId:browserReceipt.captureId,
        userMessageId:response.userMessageId, assistantMessageId:response.assistantMessageId,
        decisionEvidence:browserReceipt } } });
  const ackMessages=[];
  const acknowledge=async(id,owner)=>handleDeliveryAcknowledgement({store,
    turnGate:{reserve:()=>true,release:()=>{}},message:{requestId:id,payload:{sessionId:owner.sessionId,
      expected:{runId:owner.runId,conversationUrl:owner.conversationUrl,conversationId:owner.conversationId}}},
    send:message=>ackMessages.push(message),broadcastPopupState:()=>{}});
  await acknowledge(deliveryId,{sessionId,runId,conversationUrl,conversationId});
  const ack = await store.getAcknowledgedDelivery(deliveryId);
  assert.equal(ack.conversationId, conversationId);

  const laterId = `plain_turn_${randomUUID()}`, laterRunId = `plain_${randomUUID()}`;
  const laterSessionId = `web_${laterRunId}_JUDGE`, laterConversationId = randomUUID();
  const laterConversationUrl = `https://chatgpt.com/c/${laterConversationId}`;
  await store.update({ lastBoundSessionId:laterSessionId, lastBoundRunId:laterRunId,
    conversationUrl:laterConversationUrl, conversationId:laterConversationId, currentDeliveryId:laterId,
    completedDelivery:{ turnId:laterId,
      binding:{ sessionId:laterSessionId, runId:laterRunId, conversationUrl:laterConversationUrl,
        conversationId:laterConversationId }, rawText:"later" } });
  await acknowledge(laterId,{sessionId:laterSessionId,runId:laterRunId,
    conversationUrl:laterConversationUrl,conversationId:laterConversationId});
  assert.deepEqual(ackMessages.map(message=>message.type),["web.delivery.acknowledged","web.delivery.acknowledged"]);
  assert.equal((await store.read()).lastAcknowledgedDelivery.deliveryId, laterId);
  await assert.rejects(store.clearDelivery(deliveryId, null, {runId,conversationUrl,conversationId}),
    {code:"DELIVERY_ACK_MISMATCH"});
  await store.clearDelivery(deliveryId, sessionId, { runId, conversationUrl, conversationId });

  const owner = { runId, sessionId, role:"CRITIC", currentDeliveryId:deliveryId, conversationUrl, conversationId };
  assert.equal((await recordPlainAckFromAcknowledgement(root, owner, ack)).status, "RECORDED");
  assert.equal((await recordPlainAckFromAcknowledgement(root, owner, ack)).status, "ALREADY_RECORDED");
  const turns = (await readPlainRun(root, runId)).turns;
  assert.equal(turns.filter(turn => turn.receipt === "RESPONSE_SAVED").length, 1);
  assert.equal(turns.filter(turn => turn.receipt === "BROWSER_RECEIPT_PERSISTED").length, 1);
  assert.equal(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").length, 1);
});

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
