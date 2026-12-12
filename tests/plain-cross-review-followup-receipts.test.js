import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readPlainCrossReviewSource, readPlainRun, readReusablePlainDiff } from "../src/plain-run-history.js";

import { createHash, randomUUID } from "node:crypto";

async function isolatedSource(mutateTranscript) {
  const runId = `plain_${randomUUID()}`;
  const sha256 = createHash("sha256").update("fixture diff").digest("hex");
  const instructionText = "instructions";
  const instructions = { fileName:"review-instructions.txt", utf8Bytes:Buffer.byteLength(instructionText), sha256:createHash("sha256").update(instructionText).digest("hex") };
  const diffText = "fixture diff";
  const expectedDiff = { fileName:"review.diff", utf8Bytes:Buffer.byteLength(diffText), sha256 };
  const coverageContractSha256 = "a".repeat(64);
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "plain-followup-receipt-"));
  const copiedDir = path.join(tempRoot, `plain-worker-${runId}`);
  await mkdir(copiedDir, { recursive:true });
  const turns = [{ runId, role:"WORKER", turnId:randomUUID(), receipt:"DIFF_REUSED", diffSha256:sha256 }];
  for (const role of ["CRITIC", "JUDGE"]) {
    const turnId = `plain_turn_${randomUUID()}`, sessionId = `web_${runId}_${role}`;
    const conversationId = `conversation-${role.toLowerCase()}`;
    const userMessageId = `user-${role.toLowerCase()}`, assistantMessageId = `assistant-${role.toLowerCase()}`;
    const response = `natural language ${role} response`;
    const responseSha256 = createHash("sha256").update(response).digest("hex");
    const dispatch = { runId, role, turnId, sessionId, receipt:"DISPATCH_PENDING", conversationUrl:`https://chatgpt.com/c/${conversationId}`,
      conversationId, documentId:`doc-${role.toLowerCase()}`, attachment:{ ...expectedDiff, instructions } };
    const saved = { runId, role, turnId, sessionId, receipt:"RESPONSE_SAVED", conversationUrl:dispatch.conversationUrl,
      conversationId, userMessageId, assistantMessageId, documentId:dispatch.documentId, received:response, workerDiffSha256:sha256,
      browserReceivedDiffSha256:sha256,browserReceivedDiffUtf8Bytes:expectedDiff.utf8Bytes,
      attachment:{ ...expectedDiff,instructions }, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId,
        conversationId,userMessageId,...expectedDiff }, receivedInstructions:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
        turnId,conversationId,userMessageId,...instructions }, diffMatch:true };
    const browserReceipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
      runId,turnId,conversationId,userMessageId,assistantMessageId,documentId:dispatch.documentId,
      persistedAt:Date.now(),manifestSha256:"b".repeat(64),response:{utf8Bytes:Buffer.byteLength(response),sha256:responseSha256},
      receivedDiff:{utf8Bytes:expectedDiff.utf8Bytes,sha256} };
    turns.push(dispatch,saved,{ runId,role,turnId,sessionId,receipt:"BROWSER_RECEIPT_PERSISTED",conversationId,browserReceipt },
      { runId,role,turnId,sessionId,receipt:"ACK_CONFIRMED",conversationId,conversationUrl:dispatch.conversationUrl });
  }
  const run = { runId,status:"FAILED",error:"CODEX_TRANSPORT_CLOSED",independentOnly:true,reviewerOrder:"CRITIC_INDEPENDENT_FIRST",expectedDiff,
    coverageContractSha256,turns };
  await writeFile(path.join(copiedDir,"run.json"),JSON.stringify(run));
  await writeFile(path.join(copiedDir,"transcript.jsonl"),turns.map(entry=>JSON.stringify(entry)).join("\n")+"\n");
  await writeFile(path.join(copiedDir,`${turns[0].turnId}.diff`),diffText);
  if (mutateTranscript) {
    const file = path.join(copiedDir, "transcript.jsonl");
    const entries = (await readFile(file, "utf8")).trim().split(/\r?\n/u).map(line => JSON.parse(line));
    mutateTranscript(entries);
    await writeFile(file, entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
  }
  return { runId, tempRoot, expectedDiff, cleanup:() => rm(tempRoot, { recursive:true, force:true }) };
}

function insertDiffRecoveryReceipt(entries, mutateReceipt = () => {}) {
  const dispatch = entries.find(entry => entry.receipt === "DISPATCH_PENDING" && entry.role === "JUDGE");
  const response = entries.find(entry => entry.receipt === "RESPONSE_SAVED" && entry.role === "JUDGE");
  delete response.receivedAttachment;
  response.promptSubmission = { submitted:{ matches:true } };
  const receipt = { runId:response.runId, role:response.role, sessionId:response.sessionId, turnId:response.turnId,
    receipt:"DIFF_DOWNLOAD_VERIFIED", conversationUrl:response.conversationUrl, conversationId:response.conversationId,
    assistantMessageId:response.assistantMessageId, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
      turnId:response.turnId, conversationId:response.conversationId, userMessageId:response.userMessageId,
      fileName:dispatch.attachment.fileName, utf8Bytes:dispatch.attachment.utf8Bytes, sha256:dispatch.attachment.sha256 } };
  mutateReceipt(receipt);
  entries.splice(entries.indexOf(response) + 1, 0, receipt);
}

test("same-turn persisted receipts after RESPONSE_SAVED are accepted from an isolated fixture", async () => {
  const fixture = await isolatedSource();
  try {
    const source = await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId);
    const run = await readPlainRun(fixture.tempRoot,fixture.runId);
    const worker = run.turns.find(turn => turn.role === "WORKER");
    const bytes = await readFile(path.join(fixture.tempRoot,`plain-worker-${fixture.runId}`,`${worker.turnId}.diff`));
    assert.ok(source, "the isolated source should be approved");
    assert.deepEqual(source.replies.map(reply => reply.role), ["CRITIC", "JUDGE"]);
    assert.ok(source.replies.every(reply => reply.conversationId && reply.userMessageId && reply.assistantMessageId));
  } finally { await fixture.cleanup(); }
});

test("a persisted receipt assigned to another turn is rejected", async () => {
  const fixture = await isolatedSource(entries => {
    const receipt = entries.find(entry => entry.receipt === "BROWSER_RECEIPT_PERSISTED" && entry.role === "JUDGE");
    receipt.browserReceipt.turnId = "plain_turn_00000000-0000-4000-8000-000000000000";
  });
  try { assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null); }
  finally { await fixture.cleanup(); }
});

test("ACK before the follow-up persisted receipt is rejected", async () => {
  const fixture = await isolatedSource(entries => {
    const persistedIndex = entries.findIndex(entry => entry.receipt === "BROWSER_RECEIPT_PERSISTED" && entry.role === "JUDGE");
    const ackIndex = entries.findIndex(entry => entry.receipt === "ACK_CONFIRMED" && entry.role === "JUDGE");
    [entries[persistedIndex], entries[ackIndex]] = [entries[ackIndex], entries[persistedIndex]];
  });
  try { assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null); }
  finally { await fixture.cleanup(); }
});

test("a follow-up receipt with a mismatched response hash is rejected", async () => {
  const fixture = await isolatedSource(entries => {
    const receipt = entries.find(entry => entry.receipt === "BROWSER_RECEIPT_PERSISTED" && entry.role === "JUDGE");
    receipt.browserReceipt.response.sha256 = "0".repeat(64);
  });
  try { assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null); }
  finally { await fixture.cleanup(); }
});

test("same-turn DIFF_DOWNLOAD_VERIFIED after the response recovers the Judge attachment", async () => {
  const fixture = await isolatedSource(entries => insertDiffRecoveryReceipt(entries));
  try {
    const source = await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId);
    assert.ok(source);
    const judge = source.replies.find(reply => reply.role === "JUDGE");
    assert.equal(judge.receivedAttachment.status, "BYTES_MATCHED");
    assert.equal(judge.receivedAttachment.sha256, fixture.expectedDiff.sha256);
    assert.equal(judge.receivedAttachment.utf8Bytes, fixture.expectedDiff.utf8Bytes);
  } finally { await fixture.cleanup(); }
});

for (const [field, value] of [
  ["runId", "plain_foreign_run"], ["role", "CRITIC"], ["turnId", "plain_turn_foreign"],
  ["sessionId", "web_foreign_session"], ["conversationId", "foreign-conversation"],
  ["userMessageId", "foreign-user-message"], ["assistantMessageId", "foreign-assistant-message"],
]) {
  test(`DIFF_DOWNLOAD_VERIFIED with a foreign ${field} is rejected`, async () => {
    const fixture = await isolatedSource(entries => insertDiffRecoveryReceipt(entries, receipt => {
      if (field === "userMessageId") receipt.receivedAttachment[field] = value;
      else receipt[field] = value;
    }));
    try { assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null); }
    finally { await fixture.cleanup(); }
  });
}

test("DIFF_DOWNLOAD_VERIFIED with a mismatched Diff hash is rejected", async () => {
  const fixture = await isolatedSource(entries => insertDiffRecoveryReceipt(entries, receipt => {
    receipt.receivedAttachment.sha256 = "0".repeat(64);
  }));
  try { assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null); }
  finally { await fixture.cleanup(); }
});

test("duplicate same-turn DIFF_DOWNLOAD_VERIFIED receipts are rejected", async () => {
  const fixture = await isolatedSource(entries => insertDiffRecoveryReceipt(entries));
  try {
    const file = path.join(fixture.tempRoot, `plain-worker-${fixture.runId}`, "transcript.jsonl");
    const entries = (await readFile(file, "utf8")).trim().split(/\r?\n/u).map(line => JSON.parse(line));
    const receipt = entries.find(entry => entry.receipt === "DIFF_DOWNLOAD_VERIFIED");
    entries.splice(entries.indexOf(receipt) + 1, 0, structuredClone(receipt));
    await writeFile(file, entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
    assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null);
  } finally { await fixture.cleanup(); }
});

test("DIFF_DOWNLOAD_VERIFIED before RESPONSE_SAVED is rejected", async () => {
  const fixture = await isolatedSource(entries => insertDiffRecoveryReceipt(entries));
  try {
    const file = path.join(fixture.tempRoot, `plain-worker-${fixture.runId}`, "transcript.jsonl");
    const entries = (await readFile(file, "utf8")).trim().split(/\r?\n/u).map(line => JSON.parse(line));
    const receipt = entries.find(entry => entry.receipt === "DIFF_DOWNLOAD_VERIFIED");
    entries.splice(entries.indexOf(receipt), 1);
    const dispatch = entries.find(entry => entry.receipt === "DISPATCH_PENDING" && entry.role === "JUDGE");
    entries.splice(entries.indexOf(dispatch) + 1, 0, receipt);
    await writeFile(file, entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
    assert.equal(await readPlainCrossReviewSource(fixture.tempRoot, fixture.runId), null);
  } finally { await fixture.cleanup(); }
});
