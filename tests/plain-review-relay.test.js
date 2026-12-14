import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { plainCliReviewResult } from "../scripts/plain-role-loop-worker.mjs";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";

const hash = text => createHash("sha256").update(text).digest("hex");
const answers = Object.freeze({
  JUDGE: '  # Judge\r\n\r\n```json\r\n{"answer":"example only"}\r\n```\r\n',
  CRITIC: "\n| A | B |\n|---|---|\n| x | y |\n\n--- Judge 의견 끝 ---\n\n  ",
});

function fakeWeb({ failAckRole = null, corruptInstructions = false } = {}) {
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

function expectedFollowUp() {
  return `같은 구현 결과에 대한 두 검토자의 의견 원문이야. 각각 따로 읽고 검토해.\n\n--- Judge 의견 시작 ---\n${answers.JUDGE}\n--- Judge 의견 끝 ---\n\n--- Critic 의견 시작 ---\n${answers.CRITIC}\n--- Critic 의견 끝 ---\n\n두 의견을 보고 다시 확인하거나 바꿀 게 있으면 해줘. 의견이 충돌하면 근거를 비교하고, 그대로 가도 된다고 보면 이유를 말해줘.`;
}

test("local Worker receives both complete reviewer responses after ACK for the same attached Diff", async () => {
  const { web, submitted, acks } = fakeWeb();
  const journal = [], workerCalls = [];
  const diffBytes = Buffer.from("diff --git a/status.txt b/status.txt\n-PENDING\n+READY\n");
  const diffSha256 = hash(diffBytes);
  await runPlainRoleLoop(web, "change fixture", entry => journal.push(entry), async input => {
    workerCalls.push(input);
    if (!input.initial) assert.deepEqual(acks, ["JUDGE", "CRITIC"]);
    return { received:"Worker prose", diff:diffBytes.toString(), diffBytes, diffSha256 };
  });
  assert.deepEqual(submitted.map(x => x.role), ["JUDGE", "CRITIC"]);
  assert.ok(submitted.every(x => x.attachment.sha256 === diffSha256));
  const criticInstructions = submitted[1].attachment.instructions;
  const instructionBytes = Buffer.from(criticInstructions.base64, "base64");
  assert.ok(instructionBytes.includes(Buffer.from(answers.JUDGE)));
  assert.equal(criticInstructions.sha256, hash(instructionBytes));
  assert.equal(criticInstructions.utf8Bytes, instructionBytes.length);
  assert.equal(workerCalls.length, 2);
  assert.deepEqual(Buffer.from(workerCalls[1].text), Buffer.from(expectedFollowUp()));
  const saved = journal.filter(x => x.receipt === "RESPONSE_SAVED");
  assert.deepEqual(saved.map(x => x.received), [answers.JUDGE, answers.CRITIC]);
  assert.ok(saved.every(x => x.diffMatch && x.workerDiffSha256 === diffSha256));
});

test("Web Worker receives both complete responses as one free-form follow-up", async () => {
  const { web, submitted } = fakeWeb();
  await runPlainRoleLoop(web, "change fixture", () => {});
  assert.deepEqual(submitted.map(x => x.role), ["WORKER", "JUDGE", "CRITIC", "WORKER"]);
  assert.deepEqual(Buffer.from(submitted[3].text), Buffer.from(expectedFollowUp()));
});

test("failed Critic ACK prevents the Worker follow-up rather than claiming review completion", async () => {
  const { web, submitted } = fakeWeb({ failAckRole:"CRITIC" });
  let workerCalls = 0;
  await assert.rejects(runPlainRoleLoop(web, "change fixture", () => {}, async () => {
    workerCalls++;
    return { received:"Worker prose" };
  }), /test ACK unavailable/);
  assert.equal(workerCalls, 1);
  assert.deepEqual(submitted.map(x => x.role), ["JUDGE", "CRITIC"]);
});

test("CLI review result drives both attached Diff verifications through the actual role loop", async () => {
  const { web, submitted, acks } = fakeWeb();
  const diffBytes = Buffer.from("diff --git a/status.txt b/status.txt\r\n-PENDING\r\n+READY\r\n");
  const sha256 = `sha256:${hash(diffBytes)}`;
  const journal = [];
  await runPlainRoleLoop(web, "change fixture", entry => journal.push(entry), async ({ initial }) =>
    plainCliReviewResult("Worker prose", {artifact:{sha256}}, {read:()=>diffBytes}, initial));
  assert.deepEqual(acks, ["JUDGE", "CRITIC"]);
  assert.ok(submitted.every(entry => Buffer.from(entry.attachment.base64, "base64").equals(diffBytes)));
  assert.ok(journal.filter(entry => entry.receipt === "RESPONSE_SAVED").every(entry => entry.diffMatch === true));
});

test("a mismatched CR-bearing instruction attachment cannot be acknowledged or forwarded to Worker", async () => {
  const { web, acks } = fakeWeb({corruptInstructions:true});
  const diffBytes = Buffer.from("fixture diff");
  let workerCalls = 0;
  await assert.rejects(runPlainRoleLoop(web, "change fixture", ()=>{}, async () => {
    workerCalls++;
    return {received:"Worker prose", diff:diffBytes.toString(), diffBytes, diffSha256:hash(diffBytes)};
  }), {code:"PLAIN_ATTACHMENT_RECEIVED_MISMATCH"});
  assert.deepEqual(acks, ["JUDGE"]);
  assert.equal(workerCalls, 1);
});
