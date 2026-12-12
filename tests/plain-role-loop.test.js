import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { runPlainCrossReview } from "../src/orchestration/plain-worker-loop.js";
import { verifiedSavedAttachment } from "../src/plain-run-history.js";

test("cross-only Run sends saved opinions to one Critic without an independent resubmission", async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "bridge-cross-only-"));
  t.after(() => rm(directory, { recursive:true, force:true }));
  const runId = `plain_${randomUUID()}`;
  const sourceRunId = `plain_${randomUUID()}`;
  const diffBytes = Buffer.from("baseline snapshot");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const startTab = { tabId:4, documentId:"cross-document", conversationUrl:"https://chatgpt.com/" };
  const attempts = [];
  const web = {
    async rebind({ binding, tabId }) {
      return { ...binding, bindingStatus:"ROOT_READY", tabId, windowId:2, documentId:startTab.documentId,
        frameId:0, conversationUrl:startTab.conversationUrl };
    },
    async submitTurn(value) {
      attempts.push(value);
      throw Object.assign(new Error("stop fake browser after recording dispatch"), { code:"TEST_DISPATCH_STOP" });
    },
  };
  await assert.rejects(runPlainCrossReview({web, directory, runId, startTab,
    coverageContract:"caller evidence", verifyStartTab:async () => {},
    source:{ diffBytes, worker:{ role:"WORKER", runId:sourceRunId, turnId:randomUUID(),
      answer:"Saved Worker", diffSha256 }, replies:[{ received:"Saved Critic" }, { received:"Saved Judge" }] },
  }), { code:"TEST_DISPATCH_STOP" });
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].attachment.sha256, diffSha256);
  const instructions = Buffer.from(attempts[0].attachment.instructions.base64, "base64").toString();
  assert.match(instructions, /Saved Critic/);
  assert.match(instructions, /Saved Judge/);
  assert.match(instructions, /caller evidence/);
  const turns = (await readFile(path.join(directory, "transcript.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
  assert.deepEqual(turns.filter(turn => turn.receipt === "DISPATCH_PENDING").map(turn => turn.role), ["CRITIC"]);
});

test("a stored review requires received byte proof for both the Diff and the instructions", () => {
  const instructions = {fileName:"review-instructions.txt", utf8Bytes:34, sha256:"b".repeat(64)};
  const attachment = {fileName:"review.diff", utf8Bytes:52, sha256:"a".repeat(64), instructions};
  const identity = {turnId:"turn", conversationId:"conversation", userMessageId:"user"};
  const receipt = { ...identity, source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED" };
  const response = { ...identity, attachment, diffMatch:true, receivedAttachment:{ ...attachment, ...receipt } };
  assert.equal(verifiedSavedAttachment(response, {attachment}), false);
  response.receivedInstructions = { ...instructions, ...receipt, sha256:"c".repeat(64) };
  assert.equal(verifiedSavedAttachment(response, {attachment}), false);
  response.receivedInstructions.sha256 = instructions.sha256;
  assert.equal(verifiedSavedAttachment(response, {attachment}), true);
});

test("connection loss recovers the exact browser-persisted Judge response without resubmission", async () => {
  let binding, completed, recoveredAck = false;
  const submitted = [], turns = [];
  const web = {
    async resume({ binding:target }) {
      const role = target.sessionId.split("_").at(-1);
      binding = { ...target, conversationId:role, conversationUrl:"https://chatgpt.com/c/" + role,
        tabId:1, documentId:"browser-document", frameId:0 };
      return binding;
    },
    async submitTurn({ turnId }) {
      const role = binding.conversationId;
      submitted.push(role);
      const rawText = "동의\n" + role;
      completed = { turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ ...binding, userMessageId:"user", assistantMessageId:"assistant", responseAssociation:"DIRECT_DOM_ORDER",
          decisionEvidence:{ phase:"COMPLETED", status:"PERSISTED", deliveryId:turnId, captureId:randomUUID(),
            persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:createHash("sha256").update(rawText).digest("hex") } } } };
      return { completion:role === "JUDGE" ? Promise.reject(Object.assign(new Error("disconnected"), { code:"WEB_TURN_AMBIGUOUS" }))
        : Promise.resolve(completed) };
    },
    async inspectDelivery() {
      return { ...binding, currentDeliveryId:completed.turnId, extensionBusy:false, completedDelivery:completed };
    },
    async acknowledgeDelivery({ expected }) {
      if (binding.conversationId === "JUDGE") assert.deepEqual(expected, binding);
      return { ...binding, currentDeliveryId:null };
    },
    async confirmDeliveryAcknowledgement({ turnId }) {
      assert.equal(turnId, completed.turnId);
      recoveredAck = true;
    },
  };
  await runPlainRoleLoop(web, "review", turn => turns.push(turn), async () => ({ received:"Worker" }));
  assert.deepEqual(submitted, ["JUDGE", "CRITIC"]);
  assert.equal(recoveredAck, true);
  const recovered = turns.filter(turn => turn.recoveredAfterDisconnect === true);
  assert.deepEqual(recovered.map(turn => [turn.role, turn.receipt]), [["JUDGE", "RESPONSE_SAVED"]]);
  assert.deepEqual(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").map(turn => turn.role), ["JUDGE", "CRITIC"]);
});

test("an independent response survives a disconnect before its browser receipt, without ACK or another submission", async () => {
  const turns = [], submissions = [];
  const diff = "diff --git a/file b/file\n";
  const diffSha256 = createHash("sha256").update(diff).digest("hex");
  const runId = `plain_${randomUUID()}`;
  let binding, completed, ackCalls = 0;
  const web = {
    async resume({ binding:target }) {
      binding = { ...target, conversationId:"critic", conversationUrl:"https://chatgpt.com/c/critic",
        tabId:1, documentId:"browser-document", frameId:0 };
      return binding;
    },
    async submitTurn({ turnId }) {
      submissions.push(turnId);
      completed = { turnId, binding, rawText:"Review", confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ ...binding, userMessageId:"user", assistantMessageId:"assistant", responseAssociation:"DIRECT_DOM_ORDER" } };
      return { completion:Promise.reject(Object.assign(new Error("disconnected"), {code:"WEB_TURN_AMBIGUOUS"})) };
    },
    async inspectDelivery() {
      return { ...binding, currentDeliveryId:completed.turnId, extensionBusy:false, completedDelivery:completed };
    },
    async acknowledgeDelivery() { ackCalls++; },
    async confirmDeliveryAcknowledgement() {},
  };
  await assert.rejects(runPlainRoleLoop(web, "review", turn => turns.push(turn), async () => ({
    received:"Worker", diff, diffBytes:Buffer.from(diff), diffSha256,
  }), runId, { reviewerOrder:"CRITIC_INDEPENDENT_FIRST", independentOnly:true }), {code:"PLAIN_BROWSER_RECEIPT_INVALID"});
  assert.equal(submissions.length, 1);
  assert.equal(ackCalls, 0);
  assert.deepEqual(turns.map(({ role, receipt }) => [role, receipt]), [
    ["CRITIC", "DISPATCH_PENDING"], ["CRITIC", "RESPONSE_SAVED"], ["CRITIC", "TURN_FAILED"],
  ]);
  assert.equal(turns[1].recoveredAfterDisconnect, true);
});

test("records the failing substage when composer protection blocks before dispatch", async () => {
  const turns = [];
  const web = {
    async resume({ binding }) { return { ...binding, conversationId:"judge", conversationUrl:"https://chatgpt.com/c/judge" }; },
    async submitTurn() { throw Object.assign(new Error("composer protected"), { code:"COMPOSER_NOT_EMPTY",
      details:{ stage:"COMPOSER_INPUT", dispatchStatus:"NOT_DISPATCHED", sendAttempted:false } }); },
  };
  await assert.rejects(runPlainRoleLoop(web, "review", turn => turns.push(turn), async () => ({ received:"Worker" })),
    { code:"COMPOSER_NOT_EMPTY" });
  const failed = turns.find(turn => turn.receipt === "TURN_FAILED");
  assert.equal(failed.stage, "COMPOSER_INPUT");
  assert.equal(failed.diagnostics.dispatchStatus, "NOT_DISPATCHED");
  assert.equal(failed.diagnostics.sendAttempted, false);
});

test("records tab cleanup returned by a failed Bridge bootstrap without starting a turn", async () => {
  const turns=[];
  const web={ resume:async()=>{ throw Object.assign(new Error("bootstrap failed"),{code:"PREPARATION_TAB_OWNERSHIP_WRITE_FAILED",
    details:{tabId:44,tabCleanup:{status:"CLOSED",tabId:44,reason:"UNSENT_EMPTY_BRIDGE_CREATED"}} }); } };
  await assert.rejects(runPlainRoleLoop(web,"test",turn=>turns.push(turn),null,"plain_test"),
    {code:"PREPARATION_TAB_OWNERSHIP_WRITE_FAILED"});
  assert.equal(turns.some(turn=>turn.receipt==="DISPATCH_PENDING"),false);
  assert.deepEqual(turns.filter(turn=>turn.receipt==="TAB_CLEANUP").map(({status,tabId,reason})=>({status,tabId,reason})),
    [{status:"CLOSED",tabId:44,reason:"UNSENT_EMPTY_BRIDGE_CREATED"}]);
});

test("Judge continuation forwards the verified start tab before any prompt dispatch", async () => {
  const bytes = Buffer.from("verified source snapshot");
  const startTab = { tabId:799, documentId:"a5293530-25e3-49bb-a821-ce9ddc66bd29" };
  let observed, verified, submitted = 0;
  const turns = [];
  const web = {
    async rebind(input) {
      observed = input;
      return { ...input.binding, bindingStatus:"ROOT_READY", tabId:startTab.tabId, windowId:4,
        documentId:startTab.documentId, frameId:0, conversationUrl:"https://chatgpt.com/", conversationId:null };
    },
    async submitTurn() { submitted++; throw new Error("must not submit"); },
  };
  await assert.rejects(runPlainRoleLoop(web, "Batch 08", turn => turns.push(turn), null, "plain_selected",
    { resumeJudge:{ runId:"plain_selected", criticAnswer:"saved Critic opinion", workerAnswer:"Worker objective",
      diffBytes:bytes, diffSha256:createHash("sha256").update(bytes).digest("hex") },
      turnIds:{ JUDGE:"plain_turn_selected" }, startTabs:{ JUDGE:startTab }, verifyStartTab:async (target,binding) => {
        verified = { target, tabId:binding.tabId, documentId:binding.documentId };
        throw Object.assign(new Error("selected tab state changed"), { code:"PLAIN_START_TAB_OWNED" });
      } }),
  { code:"PLAIN_START_TAB_OWNED" });
  assert.equal(observed.tabId, startTab.tabId);
  assert.deepEqual(observed.binding, { runId:"plain_selected", sessionId:"web_plain_selected_JUDGE", bindingStatus:"NEEDS_REBIND",
    tabId:null, windowId:null, conversationId:null, conversationUrl:null, title:null, documentId:null, frameId:null,
    lastObservedUserMessageId:null, lastObservedAssistantMessageId:null });
  assert.equal(observed.focus, true);
  assert.deepEqual(verified, { target:startTab, tabId:startTab.tabId, documentId:startTab.documentId });
  assert.equal(submitted, 0);
  assert.equal(turns.some(turn => turn.receipt === "DISPATCH_PENDING"), false);
});

test("an acknowledged Judge resumes Critic and the original Worker without a second Judge dispatch", async () => {
  const runId = `plain_${randomUUID()}`;
  const diffBytes = Buffer.from("diff --git a/status.txt b/status.txt\n-PENDING\n+READY\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const judgeAnswer = "Judge finding\n```text\nkeep\n```";
  const workerAnswer = "Worker changed status.txt";
  const criticAnswer = "Critic finding\nsecond line";
  const judgeConversationId = "prior-judge-conversation";
  const checkpoint = { runId, turnId:`plain_turn_${randomUUID()}`, diffBytes, diffSha256, workerAnswer,
    judgeAnswer, judgeConversationId };
  const startTab = { tabId:90, documentId:randomUUID(), conversationUrl:"https://chatgpt.com/" };
  const submitted = [], workerCalls = [], recorded = [];
  let binding;
  const web = {
    async rebind({ binding:target, tabId }) {
      binding = { ...target, bindingStatus:"BOUND", tabId, windowId:3, documentId:startTab.documentId,
        frameId:0, conversationId:null, conversationUrl:"https://chatgpt.com/" };
      return binding;
    },
    async submitTurn(request) {
      submitted.push(request);
      const rawText = criticAnswer;
      const responseBinding = { ...binding, conversationId:"new-critic-conversation",
        conversationUrl:"https://chatgpt.com/c/new-critic-conversation" };
      binding = responseBinding;
      const responseHash = createHash("sha256").update(rawText).digest("hex");
      const userMessageId = "critic-user-message", assistantMessageId = "critic-assistant-message";
      return { completion:Promise.resolve({ turnId:request.turnId, binding:responseBinding, rawText,
        confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER",
          conversationId:responseBinding.conversationId, userMessageId,
          assistantMessageId, documentId:startTab.documentId,
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:request.turnId,
            captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:responseHash },
            receivedDiff:{ utf8Bytes:diffBytes.length, sha256:diffSha256 } },
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:request.turnId,
            conversationId:responseBinding.conversationId, userMessageId, fileName:"review.diff",
            utf8Bytes:diffBytes.length, sha256:diffSha256 } } }) };
    },
    async acknowledgeDelivery({ turnId }) { return { ...binding, currentDeliveryId:null, turnId }; },
  };
  const result = await runPlainRoleLoop(web, "change status.txt", turn => recorded.push(turn), async value => {
    workerCalls.push(value);
    return { received:"Worker follow-up", turnId:"worker-followup-turn" };
  }, runId, { acknowledgedJudge:checkpoint,
    savedWorker:{ received:workerAnswer, diffBytes, diffSha256 },
    startTabs:{ CRITIC:startTab }, verifyStartTab:async (target, checked) => {
      assert.equal(target.tabId, startTab.tabId);
      assert.equal(checked.documentId, startTab.documentId);
    } });
  assert.equal(result.judge, judgeAnswer);
  assert.equal(result.critic, criticAnswer);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].turnId, recorded.find(turn => turn.role === "CRITIC" && turn.receipt === "DISPATCH_PENDING").turnId);
  assert.match(submitted[0].text, /Judge finding\n```text\nkeep\n```/u);
  assert.equal(workerCalls.length, 1);
  assert.equal(workerCalls[0].initial, false);
  assert.match(workerCalls[0].text, /--- Judge 의견 시작 ---\nJudge finding\n```text\nkeep\n```\n--- Judge 의견 끝 ---/u);
  assert.match(workerCalls[0].text, /--- Critic 의견 시작 ---\nCritic finding\nsecond line\n--- Critic 의견 끝 ---/u);
  assert.equal(recorded.filter(turn => turn.role === "JUDGE" && turn.receipt === "DISPATCH_PENDING").length, 0);
  assert.equal(recorded.filter(turn => turn.role === "CRITIC" && turn.receipt === "ACK_CONFIRMED").length, 1);
});

test("cross-review continuation rebinds the exact saved Critic conversation before dispatch", async () => {
  const bytes = Buffer.from("verified source snapshot");
  const conversationId = "critic-saved-conversation";
  const startTab = { tabId:801, documentId:"critic-existing-document",
    conversationUrl:`https://chatgpt.com/c/${conversationId}`, conversationId };
  let observed, verified, submitted = 0;
  const web = {
    async rebind(input) {
      observed = input;
      return { ...input.binding, bindingStatus:"BOUND", tabId:startTab.tabId, windowId:4,
        documentId:startTab.documentId, frameId:0, conversationUrl:startTab.conversationUrl, conversationId };
    },
    async submitTurn() { submitted++; throw new Error("verification must stop before dispatch"); },
  };
  await assert.rejects(runPlainRoleLoop(web, "Batch 08", turn => assert.fail(JSON.stringify(turn)), null, "plain_critic_continue",
    { resumeJudge:{ runId:"plain_critic_continue", criticAnswer:"saved independent Critic opinion",
      judgeAnswer:"saved independent Judge opinion", workerAnswer:"Worker objective", diffBytes:bytes,
      diffSha256:createHash("sha256").update(bytes).digest("hex"),
      criticBinding:{ sessionId:"web_plain_critic_continue_CRITIC", runId:"plain_critic_continue",
        bindingStatus:"NEEDS_REBIND", tabId:startTab.tabId, windowId:null, conversationUrl:startTab.conversationUrl,
        conversationId, documentId:startTab.documentId, frameId:0 } },
      turnIds:{ CRITIC:"plain_turn_critic_cross" }, startTabs:{ CRITIC:startTab },
      verifyStartTab:async (target,binding) => { verified={target,tabId:binding.tabId,documentId:binding.documentId,
        conversationId:binding.conversationId}; throw Object.assign(new Error("selected Critic state changed"), {code:"PLAIN_START_TAB_NOT_VERIFIED"}); } }),
  { code:"PLAIN_START_TAB_NOT_VERIFIED" });
  assert.equal(observed.tabId, startTab.tabId);
  assert.equal(observed.focus, true);
  assert.equal(observed.binding.bindingStatus, "NEEDS_REBIND");
  assert.deepEqual(verified, {target:startTab,tabId:startTab.tabId,documentId:startTab.documentId,conversationId});
  assert.equal(submitted,0);
});

test("plain role loop preserves raw Markdown responses without a format retry", async () => {
  const responses = ["구현 답변", "  # 의견\n\n```js\nconst x = 1;\n```\n", "[USER]\nCritic의 자유 형식 의견", "다시 확인했습니다."];
  const turns = [];
  let binding;
  const adapter = {
    async resume({ binding: target, createNewConversation }) {
      const role = target.sessionId.split("_").at(-1);
      assert.equal(createNewConversation, !target.conversationId);
      binding = { ...target, conversationId: role, conversationUrl: `https://chatgpt.com/c/${role}` };
      return binding;
    },
    async submitTurn({ turnId, text, plainText }) {
      assert.equal(plainText, true);
      const rawText = responses.shift();
      const body = createHash("sha256").update(text).digest("hex");
      const bodyBytes = Buffer.byteLength(text);
      const decisionEvidence = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
        persistedAt:Date.now(), manifestSha256:"a".repeat(64),
        response:{utf8Bytes:Buffer.byteLength(rawText),sha256:createHash("sha256").update(rawText).digest("hex")} };
      return { completion: Promise.resolve({ turnId, binding, rawText,
        confidence: "CONFIRMED_BY_UI_STATE", evidence: { responseAssociation: "DIRECT_DOM_ORDER",
          conversationId:binding.conversationId, decisionEvidence,
          promptSubmission:{
            composer:{ expectedBodySha256:body, expectedBodyUtf8Bytes:bodyBytes,
              composerBodySha256:body, composerBodyUtf8Bytes:bodyBytes, composerBodyMatches:true,
              composerBodySource:"COMPOSER_TEXT" },
            submitted:{ expectedBodySha256:body, expectedBodyUtf8Bytes:bodyBytes,
              submittedBodySha256:body, submittedBodyUtf8Bytes:bodyBytes, submittedBodyMatches:true,
              submittedBodySource:"MESSAGE_SNAPSHOT" },
          } } }) };
    },
    async acknowledgeDelivery() {
      return { ...binding, currentDeliveryId: null };
    },
  };

  const runId = await runPlainRoleLoop(adapter, "사용자 요청", turn => turns.push(turn));
  const replies = turns.filter(turn => turn.receipt === "RESPONSE_SAVED");
  assert.deepEqual(replies.map(turn => turn.role), ["WORKER", "JUDGE", "CRITIC", "WORKER"]);
  assert.ok(turns.every(turn => turn.runId === runId));
  assert.match(replies[1].sent, /구현 답변/u);
  assert.equal(replies[1].sentBodySha256, createHash("sha256").update(replies[1].sent).digest("hex"));
  assert.deepEqual(replies[1].promptSubmission, {
    composer:{ expectedBody:{sha256:replies[1].sentBodySha256,utf8Bytes:Buffer.byteLength(replies[1].sent)},
      observedBody:{sha256:replies[1].sentBodySha256,utf8Bytes:Buffer.byteLength(replies[1].sent)},
      matches:true,source:"COMPOSER_TEXT" },
    submitted:{ expectedBody:{sha256:replies[1].sentBodySha256,utf8Bytes:Buffer.byteLength(replies[1].sent)},
      observedBody:{sha256:replies[1].sentBodySha256,utf8Bytes:Buffer.byteLength(replies[1].sent)},
      matches:true,source:"MESSAGE_SNAPSHOT" },
  });
  assert.equal(replies[1].received, "  # 의견\n\n```js\nconst x = 1;\n```\n");
  assert.notEqual(replies[2].conversationId, replies[1].conversationId);
  assert.match(replies[2].sent, /# 의견/u);
  assert.match(replies[2].sent, /const x = 1/u);
  assert.equal(replies[3].conversationId, replies[0].conversationId);
  const expectedFollowUp = `같은 구현 결과에 대한 두 검토자의 의견 원문이야. 각각 따로 읽고 검토해.\n\n--- Judge 의견 시작 ---\n${replies[1].received}\n--- Judge 의견 끝 ---\n\n--- Critic 의견 시작 ---\n${replies[2].received}\n--- Critic 의견 끝 ---\n\n두 의견을 보고 다시 확인하거나 바꿀 게 있으면 해줘. 의견이 충돌하면 근거를 비교하고, 그대로 가도 된다고 보면 이유를 말해줘.`;
  assert.equal(replies[3].sent, expectedFollowUp);
  assert.ok(replies[3].sent.includes(replies[1].received));
  assert.ok(replies[3].sent.includes(replies[2].received));
  const dispatches = turns.filter(turn => turn.receipt === "DISPATCH_PENDING");
  const rawResponse = replies[1].received;
  const forwardedDispatch = dispatches.find(turn => turn.role === "CRITIC");
  assert.ok(forwardedDispatch.sent.includes(rawResponse));
  assert.equal(replies[1].browserReceipt.response.utf8Bytes, Buffer.byteLength(rawResponse));
  assert.equal(replies[1].browserReceipt.response.sha256, createHash("sha256").update(rawResponse).digest("hex"));
  await mkdir("artifacts", {recursive:true});
  await writeFile("artifacts/free-form-flow-evidence.json", JSON.stringify({
    kind:"ISOLATED_FAKE_WEB_ADAPTER_FLOW", externalSubmission:false,
    dispatches:dispatches.map(({role,turnId,sent,sentBodyUtf8Bytes,sentBodySha256}) =>
      ({role,turnId,prompt:sent,utf8Bytes:sentBodyUtf8Bytes,sha256:sentBodySha256})),
    response:{role:replies[1].role,turnId:replies[1].turnId,received:rawResponse,
      utf8Bytes:replies[1].browserReceipt.response.utf8Bytes,sha256:replies[1].browserReceipt.response.sha256,
      savedSha256:createHash("sha256").update(replies[1].received).digest("hex"),
      downstreamPromptContainsExactResponse:forwardedDispatch.sent.includes(rawResponse)},
  }, null, 2) + "\n");
});

for (const { independentOnly } of [{independentOnly:false}, {independentOnly:true}]) test(
  `Critic first sends separate opinions ${independentOnly ? "and stops after Judge" : "before cross-review"}`, async () => {
  const submitted = [], acknowledged = [], workerTurns = [], verified = [], closed = [];
  const timeline = [];
  const coverageContract = "Batch 08 common coverage: each listed file requires a verdict, caller trace, and test evidence.\n" + "Neutral path coverage.\n".repeat(6);
  const diffBytes = Buffer.from("diff --git a/source.js b/source.js\n+source evidence\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  let binding;
  const web = {
    async resume({ binding:target }) {
      const role = target.sessionId.split("_").at(-1);
      binding = { ...target, tabId:role === "CRITIC" ? 71 : 72, documentId:`${role}-document`, frameId:0,
        conversationId:role, conversationUrl:`https://chatgpt.com/c/${role}` };
      return binding;
    },
    async rebind({binding:target,tabId}) {
      binding = { ...target, tabId, documentId:"CRITIC-document", frameId:0, conversationId:null,
        conversationUrl:"https://chatgpt.com/" };
      return binding;
    },
    async submitTurn({ turnId, text, attachment }) {
      const role = binding.sessionId.split("_").at(-1);
      if (!binding.conversationId) binding = { ...binding, conversationId:role, conversationUrl:`https://chatgpt.com/c/${role}` };
      submitted.push({ role, text, attachment, conversationId:binding.conversationId });
      const rawText = independentOnly && role === "JUDGE"
        ? "독립 코드 검토 결과\n\n종합 판정: PARTIAL\n\n외부 호출부는 미확인입니다."
        : `동의\n${role} 판정`;
      timeline.push(`submit:${role}`);
      return { completion:Promise.resolve({ turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId,
          userMessageId:`${role}-user`, assistantMessageId:`${role}-assistant`,
          receivedAttachment: { source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId,
            conversationId:binding.conversationId, userMessageId:`${role}-user`, fileName:"review.diff",
            utf8Bytes:diffBytes.length, sha256:diffSha256 },
          ...(attachment?.instructions ? { receivedInstructions:{
            source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId,
            conversationId:binding.conversationId, userMessageId:`${role}-user`, fileName:attachment.instructions.fileName,
            utf8Bytes:attachment.instructions.utf8Bytes, sha256:attachment.instructions.sha256,
          } } : {}),
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
            persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:createHash("sha256").update(rawText).digest("hex") } } } }) };
    },
    async acknowledgeDelivery() { acknowledged.push(binding.sessionId.split("_").at(-1)); return { ...binding, currentDeliveryId:null }; },
    async closePreparationTab(target) {
      assert.equal(acknowledged.length, independentOnly ? 2 : 3);
      closed.push(target);
      return { status:"CLOSED", tabId:target.tabId };
    },
  };

  const runId = await runPlainRoleLoop(web, "read-only review", turn => {
    if (["ACK_CONFIRMED"].includes(turn.receipt)) timeline.push(`${turn.receipt}:${turn.role}`);
  }, async ({ initial }) => {
    workerTurns.push(initial);
    return { received:"Worker source packet", diff:diffBytes.toString("utf8"), diffBytes,
      diffSha256, changedFiles:["review-input/source.js"] };
  }, undefined, { reviewerOrder:"CRITIC_INDEPENDENT_FIRST", coverageContract, independentOnly,
    startTabs:{CRITIC:{tabId:71,documentId:"CRITIC-document",conversationUrl:"https://chatgpt.com/"}},
    verifyStartTab:async (target,bound) => {
      assert.equal(target.tabId,bound.tabId);
      assert.equal(target.documentId,bound.documentId);
      verified.push(bound.sessionId.split("_").at(-1));
    } });

  assert.match(runId, /^plain_[0-9a-f-]{36}$/u);
  const roles = independentOnly ? ["CRITIC", "JUDGE"] : ["CRITIC", "JUDGE", "CRITIC"];
  assert.deepEqual(submitted.map(item => item.role), roles);
  assert.deepEqual(closed.map(item => item.conversationId), ["CRITIC", "JUDGE"]);
  assert.ok(closed.every(item => item.runId === runId && item.deliveryId.startsWith("plain_turn_")));
  const instructions = submitted.map(item => Buffer.from(item.attachment.instructions.base64,"base64").toString("utf8"));
  assert.match(instructions[0], /read-only review/u);
  assert.doesNotMatch(instructions[0], /Worker source packet|Judge 판정/u);
  assert.match(instructions[1], /read-only review/u);
  assert.doesNotMatch(instructions[1], /Worker source packet|Critic 판정/u);
  assert.ok(instructions[0].includes(coverageContract));
  assert.ok(instructions[1].includes(coverageContract));
  assert.equal(instructions[0].slice(instructions[0].indexOf(coverageContract)),
    instructions[1].slice(instructions[1].indexOf(coverageContract)));
  assert.ok(submitted.every(item => item.text.includes("review-instructions.txt") && !item.text.includes("\n")));
  assert.notEqual(submitted[0].conversationId,submitted[1].conversationId);
  if (!independentOnly) {
    assert.match(instructions[2], /Critic 독립 판정/u);
    assert.match(instructions[2], /Judge 독립 판정/u);
  }
  assert.ok(submitted.every(item => item.attachment?.sha256 === diffSha256));
  assert.ok(submitted.every(item => Buffer.from(item.attachment.base64,"base64").equals(diffBytes)));
  assert.deepEqual(acknowledged, roles);
  assert.deepEqual(verified, roles);
  assert.deepEqual(workerTurns, [true]);
});

test("an independent reviewer binding that reuses the first conversation is rejected before dispatch", async () => {
  const runId = `plain_${randomUUID()}`, diffBytes = Buffer.from("diff --git a/source.js b/source.js\n+independent evidence\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const turns = [], submitted = [];
  let binding;
  const web = {
    async resume({binding:target}) {
      const role = target.sessionId.split("_").at(-1);
      binding = { ...target, tabId:role === "CRITIC" ? 71 : 72, documentId:`${role}-document`, frameId:0,
        conversationId:"shared-conversation", conversationUrl:"https://chatgpt.com/c/shared-conversation" };
      return binding;
    },
    async submitTurn({turnId}) {
      const role = binding.sessionId.split("_").at(-1); submitted.push(role);
      const rawText = "동의\nIndependent Critic";
      return {completion:Promise.resolve({turnId,binding,rawText,confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{responseAssociation:"DIRECT_DOM_ORDER",conversationId:binding.conversationId,userMessageId:"critic-user",
          assistantMessageId:"critic-assistant",receivedAttachment:{source:"CHATGPT_MESSAGE_DOWNLOAD",status:"BYTES_MATCHED",
            turnId,conversationId:binding.conversationId,userMessageId:"critic-user",fileName:"review.diff",
            utf8Bytes:diffBytes.length,sha256:diffSha256},decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",
            deliveryId:turnId,captureId:randomUUID(),persistedAt:Date.now(),manifestSha256:"d".repeat(64),
            response:{utf8Bytes:Buffer.byteLength(rawText),sha256:createHash("sha256").update(rawText).digest("hex")}}}})};
    },
    async acknowledgeDelivery() { return {...binding,currentDeliveryId:null}; },
  };
  await assert.rejects(runPlainRoleLoop(web,"independent review",turn=>turns.push(turn),async()=>({
    received:"Worker source",diff:diffBytes.toString("utf8"),diffBytes,diffSha256,
  }),runId,{reviewerOrder:"CRITIC_INDEPENDENT_FIRST"}),{code:"PLAIN_REVIEW_CONVERSATION_REUSED"});
  assert.deepEqual(submitted,["CRITIC"]);
  assert.deepEqual(turns.filter(turn=>turn.receipt==="DISPATCH_PENDING").map(turn=>turn.role),["CRITIC"]);
  assert.ok(turns.some(turn=>turn.role==="JUDGE" && turn.receipt==="TURN_FAILED"
    && turn.code==="PLAIN_REVIEW_CONVERSATION_REUSED"));
});

test("Judge continuation inspects the same dispatched turn after disconnect and never submits Judge twice", async () => {
  const runId = `plain_${randomUUID()}`, judgeTurnId = `plain_turn_${randomUUID()}`;
  const diffBytes = Buffer.from("diff --git a/source.js b/source.js\n+same bytes\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const objective = "Review this exact baseline";
  const binding = { runId, sessionId:`web_${runId}_JUDGE`, bindingStatus:"BOUND", tabId:72, windowId:5,
    conversationId:"judge-resume", conversationUrl:"https://chatgpt.com/c/judge-resume", title:"Review",
    documentId:"judge-document", frameId:0, lastObservedUserMessageId:null, lastObservedAssistantMessageId:null };
  const judgeOpening = `넌 이 작업의 의견 담당이야.\n${objective}\n\n첨부된 코드만 직접 읽고 독립적으로 검토해. Worker와 다른 검토자의 답변은 검토 근거로 사용하지 마.`;
  const judgeText = `${judgeOpening}\n\n첨부된 review.diff 파일만을 코드 변경 원본으로 검토하세요. 첨부를 읽을 수 없으면 그렇게 보고하고 추측하지 마세요.`;
  const attachment = { fileName:"review.diff", utf8Bytes:diffBytes.length, sha256:diffSha256 };
  const rawText = "동의\nIndependent Judge";
  const browserReceipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:judgeTurnId, captureId:randomUUID(),
    persistedAt:Date.now(), manifestSha256:"a".repeat(64), response:{ utf8Bytes:Buffer.byteLength(rawText),
      sha256:createHash("sha256").update(rawText).digest("hex") } };
  const completedDelivery = { turnId:judgeTurnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
    evidence:{ ...binding, userMessageId:"judge-user", assistantMessageId:"judge-assistant", responseAssociation:"DIRECT_DOM_ORDER",
      decisionEvidence:browserReceipt, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
        turnId:judgeTurnId, conversationId:binding.conversationId, userMessageId:"judge-user", ...attachment } } };
  const pending = { turnId:judgeTurnId, sessionId:binding.sessionId, tabId:binding.tabId, windowId:binding.windowId,
    conversationId:binding.conversationId, conversationUrl:binding.conversationUrl, title:binding.title,
    documentId:binding.documentId, frameId:0, sentBodySha256:createHash("sha256").update(judgeText).digest("hex"),
    diffSha256, attachment };
  const transcript = [{ runId, role:"JUDGE", turnId:judgeTurnId, sessionId:binding.sessionId, diffSha256,
    receipt:"DISPATCH_PENDING", ...pending }];
  const submitted = [], acked = [];
  let currentBinding = binding;
  const web = {
    async resume({ binding:target }) { currentBinding = target; return target; },
    async inspectDelivery() { return { currentDeliveryId:judgeTurnId, runId, sessionId:binding.sessionId,
      extensionBusy:false, conversationId:binding.conversationId, conversationUrl:binding.conversationUrl, completedDelivery }; },
    async submitTurn(input) {
      submitted.push(input);
      const role = input.runId === runId ? currentBinding.sessionId.split("_").at(-1) : "";
      const responseText = "동의\nCritic cross-review";
      const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:input.turnId, captureId:randomUUID(),
        persistedAt:Date.now(), manifestSha256:"b".repeat(64), response:{ utf8Bytes:Buffer.byteLength(responseText),
          sha256:createHash("sha256").update(responseText).digest("hex") } };
      return { completion:Promise.resolve({ turnId:input.turnId, binding:currentBinding, rawText:responseText,
        confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:currentBinding.conversationId,
          userMessageId:`${role}-user`, assistantMessageId:`${role}-assistant`, decisionEvidence:receipt,
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:input.turnId,
            conversationId:currentBinding.conversationId, userMessageId:`${role}-user`, fileName:"review.diff",
            utf8Bytes:diffBytes.length, sha256:diffSha256 } } }) };
    },
    async acknowledgeDelivery({ turnId }) { acked.push(turnId); return { ...currentBinding, currentDeliveryId:null }; },
    async confirmDeliveryAcknowledgement({ turnId }) { acked.push(`confirmed:${turnId}`); },
  };
  const checkpoint = { runId, objective, workerAnswer:"Worker baseline marker", criticAnswer:"Independent Critic",
    criticBinding:{ runId, sessionId:`web_${runId}_CRITIC`, bindingStatus:"BOUND", tabId:71, windowId:5,
      conversationId:"critic-original", conversationUrl:"https://chatgpt.com/c/critic-original", title:"Critic",
      documentId:"critic-document", frameId:0, lastObservedUserMessageId:"critic-user", lastObservedAssistantMessageId:"critic-assistant" },
    diffBytes, diffSha256, judgeMode:"UNCERTAIN", judgeAnswer:null, pendingJudge:pending,
    crossMode:"READY", crossReviewAnswer:null, pendingCrossReview:null };
  const result = await runPlainRoleLoop(web, objective, async turn => transcript.push(turn), null, runId, {
    resumeJudge:checkpoint, turnIds:{ JUDGE:judgeTurnId, CRITIC:`plain_turn_${randomUUID()}` }, resumePending:{ JUDGE:pending },
  });
  assert.equal(result.judge, rawText);
  assert.match(result.critic, /Critic cross-review/u);
  assert.equal(submitted.length, 1, "only the cross-review may submit after resuming the in-flight Judge");
  assert.match(submitted[0].text, /Independent Judge/u);
  assert.match(submitted[0].text, /Independent Critic/u);
  assert.equal(transcript.filter(turn => turn.role === "JUDGE" && turn.receipt === "DISPATCH_PENDING").length, 1);
  assert.equal(transcript.filter(turn => turn.role === "JUDGE" && turn.receipt === "RESPONSE_SAVED").length, 1);
  assert.ok(acked.some(id => id === judgeTurnId));
  assert.ok(acked.some(id => id === `confirmed:${judgeTurnId}`));
});

test("Judge ACK checkpoint skips Judge and resumes only the pending Critic cross-review turn", async () => {
  const runId = `plain_${randomUUID()}`, criticTurnId = `plain_turn_${randomUUID()}`;
  const diffBytes = Buffer.from("diff --git a/source.js b/source.js\n+verified\n");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const criticAnswer = "동의\nSaved independent Critic", judgeAnswer = "동의\nSaved independent Judge";
  const binding = { runId, sessionId:`web_${runId}_CRITIC`, bindingStatus:"BOUND", tabId:81, windowId:6,
    conversationId:"critic-cross", conversationUrl:"https://chatgpt.com/c/critic-cross", title:"Critic",
    documentId:"critic-cross-document", frameId:0, lastObservedUserMessageId:null, lastObservedAssistantMessageId:null };
  const opening = `두 검토자의 독립 판정이 각각 저장되고 확인됐어. 이제 아래 두 의견을 함께 검토해서 반례, 오탐, 누락, 영향 범위를 대조해. 두 독립 판정의 내용을 바꾸지 말고 교차 검토 결과를 별도로 밝혀.\n\nCritic 독립 판정:\n${criticAnswer}\n\nJudge 독립 판정:\n${judgeAnswer}`;
  const text = `${opening}\n\n첨부된 review.diff 파일만을 코드 변경 원본으로 검토하세요. 첨부를 읽을 수 없으면 그렇게 보고하고 추측하지 마세요.`;
  const attachment = { fileName:"review.diff", utf8Bytes:diffBytes.length, sha256:diffSha256 };
  const pendingTurnId = `plain_turn_${randomUUID()}`, rawText = "동의\nResumed cross-review";
  const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:pendingTurnId, captureId:randomUUID(),
    persistedAt:Date.now(), manifestSha256:"d".repeat(64), response:{ utf8Bytes:Buffer.byteLength(rawText),
      sha256:createHash("sha256").update(rawText).digest("hex") } };
  const stored = { turnId:pendingTurnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
    evidence:{ ...binding, userMessageId:"cross-user", assistantMessageId:"cross-assistant", responseAssociation:"DIRECT_DOM_ORDER",
      decisionEvidence:receipt, receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
        turnId:pendingTurnId, conversationId:binding.conversationId, userMessageId:"cross-user", ...attachment } } };
  const pending = { turnId:pendingTurnId, sessionId:binding.sessionId, tabId:binding.tabId, windowId:binding.windowId,
    conversationId:binding.conversationId, conversationUrl:binding.conversationUrl, title:binding.title,
    documentId:binding.documentId, frameId:0, sentBodySha256:createHash("sha256").update(text).digest("hex"),
    diffSha256, attachment };
  let resumedBinding = binding;
  const submitted = [], recorded = [];
  const web = {
    async resume({ binding:target }) { resumedBinding = target; return target; },
    async inspectDelivery() { return { currentDeliveryId:pendingTurnId, runId, sessionId:binding.sessionId,
      extensionBusy:false, conversationId:binding.conversationId, conversationUrl:binding.conversationUrl, completedDelivery:stored }; },
    async submitTurn(input) { submitted.push(input); throw new Error("Cross-review was already dispatched and must not be resent."); },
    async acknowledgeDelivery({ turnId }) { return { ...resumedBinding, currentDeliveryId:null, acked:turnId }; },
    async confirmDeliveryAcknowledgement() {},
  };
  const checkpoint = { runId, objective:"Review this exact baseline", workerAnswer:"Worker marker", criticAnswer,
    criticBinding:binding, diffBytes, diffSha256, judgeMode:"ACKNOWLEDGED", judgeAnswer,
    pendingJudge:null, crossMode:"UNCERTAIN", crossReviewAnswer:null, pendingCrossReview:pending };
  const result = await runPlainRoleLoop(web, checkpoint.objective, async turn => recorded.push(turn), null, runId, {
    resumeJudge:checkpoint, turnIds:{ JUDGE:`plain_turn_${randomUUID()}`, CRITIC:pendingTurnId }, resumePending:{ CRITIC:pending },
  });
  assert.equal(result.judge, judgeAnswer);
  assert.equal(result.critic, rawText);
  assert.equal(submitted.length, 0);
  assert.equal(recorded.some(turn => turn.role === "JUDGE" && turn.receipt === "DISPATCH_PENDING"), false);
  assert.deepEqual(recorded.filter(turn => turn.role === "CRITIC").map(turn => turn.receipt), ["RESPONSE_SAVED", "ACK_CONFIRMED"]);
});

test("plain role loop rejects a Worker Diff manifest mismatch before any reviewer submission", async () => {
  const diffBytes = Buffer.from("snapshot plus an unexpected index file");
  let reviewerSubmissions = 0;
  const web = { async submitTurn() { reviewerSubmissions++; throw new Error("must not submit"); } };
  await assert.rejects(runPlainRoleLoop(web, "review", () => {}, async () => ({
    received:"Worker snapshot", diff:diffBytes.toString("utf8"), diffBytes,
    diffSha256:createHash("sha256").update(diffBytes).digest("hex"),
  }), undefined, { reviewerOrder:"CRITIC_INDEPENDENT_FIRST",
    expectedDiff:{ utf8Bytes:210013, sha256:"e947538f14997710de2b5318a00199a52704ff37d02b5fe3210b4890086ad4c0" } }), error => {
    assert.equal(error.code, "PLAIN_DIFF_MANIFEST_MISMATCH");
    assert.equal(error.evidence.actualBytes, diffBytes.length);
    assert.equal(error.evidence.actualSha256, createHash("sha256").update(diffBytes).digest("hex"));
    return true;
  });
  assert.equal(reviewerSubmissions, 0);
});

test("large review Diff travels as an exact file and both role receipts bind the downloaded copy", async () => {
  const bytes = Buffer.from("diff --git a/a b/a\n" + "x".repeat(220_300));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  let binding;
  const submitted = [], transcript = [];
  const web = {
    async resume({ binding:target }) {
      const role = target.sessionId.split("_").at(-1);
      binding = { ...target, conversationId:`conversation-${role}`, conversationUrl:`https://chatgpt.com/c/${role}` };
      return binding;
    },
    async submitTurn({ turnId, text, attachment }) {
      assert.ok(attachment, "Diff must be an attachment");
      assert.equal(attachment.fileName, "review.diff");
      assert.equal(Buffer.from(attachment.base64, "base64").length, bytes.length);
      assert.deepEqual(Buffer.from(attachment.base64, "base64"), bytes);
      assert.equal(attachment.sha256, sha256);
      assert.ok(!text.includes(bytes.toString("utf8")), "large Diff must stay out of the prompt body");
      const role = binding.sessionId.split("_").at(-1);
      submitted.push({ role, turnId, conversationId:binding.conversationId });
      const rawText = role === "JUDGE" ? "동의\n검토 결과" : "일부 반박할게 있습니다.\n독립 비판";
      const userMessageId = `user-${role}`, assistantMessageId = `assistant-${role}`;
      const receivedAttachment = { source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId,
        conversationId:binding.conversationId, userMessageId, fileName:"review.diff", utf8Bytes:bytes.length, sha256 };
      const completed = { turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId, userMessageId,
          assistantMessageId, receivedAttachment, decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED",
            deliveryId:turnId, captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:createHash("sha256").update(rawText).digest("hex") } } } };
      return { completion:Promise.resolve(completed) };
    },
    async acknowledgeDelivery() { return { ...binding, currentDeliveryId:null }; },
  };
  let initialText, followUpText;
  const runId = await runPlainRoleLoop(web, "검토", turn => transcript.push(turn), async ({ initial, text }) => {
    if (initial) {
      initialText = text;
      return { received:"Worker 결과", diff:bytes.toString("utf8"), diffBytes:bytes, diffSha256:sha256 };
    }
    followUpText = text;
    return { received:"Critic 결과" };
  });
  assert.match(initialText, /사용자 요구사항 원문:\n검토/u);
  assert.match(initialText, /할당된 작업 공간에서 직접 수행/u);
  assert.doesNotMatch(initialText, /어떻게 해야할까/u);
  assert.match(followUpText, /작업 공간에서 직접 확인/u);
  assert.match(followUpText, /필요한 수정은 실제로 적용/u);
  assert.ok(followUpText.includes("--- Judge 의견 시작 ---\n동의\n검토 결과\n--- Judge 의견 끝 ---"));
  assert.ok(followUpText.includes("--- Critic 의견 시작 ---\n일부 반박할게 있습니다.\n독립 비판\n--- Critic 의견 끝 ---"));
  assert.deepEqual(submitted.map(item => item.role), ["JUDGE", "CRITIC"]);
  assert.notEqual(submitted[0].conversationId, submitted[1].conversationId);
  const saved = transcript.filter(item => item.receipt === "RESPONSE_SAVED");
  assert.deepEqual(saved.map(item => [item.runId, item.role, item.receivedAttachment.status, item.diffMatch]),
    [[runId, "JUDGE", "BYTES_MATCHED", true], [runId, "CRITIC", "BYTES_MATCHED", true]]);
  assert.deepEqual(transcript.filter(item => item.receipt === "ACK_CONFIRMED").map(item => item.role), ["JUDGE", "CRITIC"]);
});

test("same-size one-byte-changed downloaded attachment is retained as evidence and cannot complete the Run", async () => {
  const bytes = Buffer.from("diff --git a/a b/a\n+same-size\n");
  const changed = Buffer.from(bytes); changed[10] ^= 1;
  const expectedHash = createHash("sha256").update(bytes).digest("hex");
  const changedHash = createHash("sha256").update(changed).digest("hex");
  const turns = [];
  let binding, ackCount = 0;
  const web = {
    async resume({ binding:target }) {
      binding = { ...target, conversationId:"judge-conversation", conversationUrl:"https://chatgpt.com/c/judge" };
      return binding;
    },
    async submitTurn({ turnId }) {
      const rawText = "동의\n검토 결과";
      return { completion:Promise.resolve({ turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId,
          userMessageId:"judge-user", assistantMessageId:"judge-assistant",
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MISMATCHED", code:null,
            turnId, conversationId:binding.conversationId, userMessageId:"judge-user", fileName:"review.diff",
            utf8Bytes:changed.length, sha256:changedHash },
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
            persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:createHash("sha256").update(rawText).digest("hex") } } } }) };
    },
    async acknowledgeDelivery() { ackCount++; return { ...binding, currentDeliveryId:null }; },
  };
  await assert.rejects(runPlainRoleLoop(web, "review", turn => turns.push(turn), async () =>
    ({ received:"Worker result", diff:bytes.toString(), diffBytes:bytes, diffSha256:expectedHash })),
  { code:"PLAIN_ATTACHMENT_RECEIVED_MISMATCH" });
  assert.equal(changed.length, bytes.length);
  assert.notEqual(changedHash, expectedHash);
  assert.equal(ackCount, 0);
  const saved = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  assert.equal(saved.receivedAttachment.sha256, changedHash);
  assert.equal(saved.diffMatch, false);
  assert.equal(turns.some(turn => turn.role === "CRITIC"), false);
  assert.equal(turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === "JUDGE").length, 1);
  assert.equal(turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === "CRITIC").length, 0);
  assert.equal(turns.some(turn => turn.receipt === "ACK_CONFIRMED"), false);
  assert.equal(turns.find(turn => turn.receipt === "TURN_FAILED")?.stage, "RESPONSE_EVIDENCE");
});

test("a PERSISTED receipt for a different Run is rejected before ACK", async () => {
  const runId = `plain_${randomUUID()}`, turns = [];
  let binding, ackCalls = 0;
  const web = {
    async resume({ binding:target }) {
      binding = { ...target, bindingStatus:"BOUND", tabId:9, windowId:2, conversationId:"wrong-receipt-owner",
        conversationUrl:"https://chatgpt.com/c/wrong-receipt-owner", documentId:"receipt-document", frameId:0 };
      return binding;
    },
    async submitTurn({ turnId }) {
      const rawText = "동의\nWrong Run receipt";
      return { completion:Promise.resolve({ turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId,
          userMessageId:"receipt-user", assistantMessageId:"receipt-assistant", documentId:binding.documentId, frameId:0,
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
            persistedAt:Date.now(), manifestSha256:"a".repeat(64), runId:`plain_${randomUUID()}`,
            conversationId:binding.conversationId, userMessageId:"receipt-user", assistantMessageId:"receipt-assistant",
            documentId:binding.documentId, response:{ utf8Bytes:Buffer.byteLength(rawText),
              sha256:createHash("sha256").update(rawText).digest("hex") } } } }) };
    },
    async acknowledgeDelivery() { ackCalls++; return { ...binding, currentDeliveryId:null }; },
  };
  await assert.rejects(runPlainRoleLoop(web, "verify receipt owner", turn => turns.push(turn),
    async () => ({ received:"Worker answer" }), runId), error => error.code === "PLAIN_BROWSER_RECEIPT_INVALID");
  assert.equal(ackCalls, 0);
  assert.equal(turns.some(turn => turn.role === "JUDGE" && turn.receipt === "ACK_CONFIRMED"), false);
});

test("failed browser persistence receipt keeps its capture and storage stage without ACK or Critic", async () => {
  const turns = [];
  let binding, acknowledgements = 0, submissions = 0;
  const captureId = randomUUID();
  const web = {
    async resume({ binding:target }) {
      binding = { ...target, conversationId:"judge-conversation", conversationUrl:"https://chatgpt.com/c/judge" };
      return binding;
    },
    async submitTurn({ turnId }) {
      submissions++;
      const rawText = "동의\\n검토 결과";
      return { completion:Promise.resolve({ turnId, binding, rawText, confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId:binding.conversationId,
          userMessageId:"judge-user", assistantMessageId:"judge-assistant",
          decisionEvidence:{ status:"FAILED", code:"EVIDENCE_STORAGE_FAILED", storagePhase:"PREPARE_DIRECTORY",
            captureId, runId:"plain_fixture", turnId, conversationId:binding.conversationId,
            userMessageId:"judge-user", documentId:"browser-document", phase:"COMPLETED" } } }) };
    },
    async acknowledgeDelivery() { acknowledgements++; return { ...binding, currentDeliveryId:null }; },
  };
  await assert.rejects(runPlainRoleLoop(web, "review", turn => turns.push(turn), async () => ({ received:"Worker" })),
    { code:"PLAIN_BROWSER_RECEIPT_INVALID" });
  const saved = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  assert.deepEqual(saved.browserReceiptAttempt, { status:"FAILED", code:"EVIDENCE_STORAGE_FAILED", captureId,
    runId:"plain_fixture", turnId:saved.turnId, conversationId:"judge-conversation", userMessageId:"judge-user",
    documentId:"browser-document", phase:"COMPLETED", storagePhase:"PREPARE_DIRECTORY" });
  assert.equal(submissions, 1);
  assert.equal(acknowledgements, 0);
  assert.equal(turns.some(turn => turn.receipt === "ACK_CONFIRMED"), false);
  assert.equal(turns.some(turn => turn.role === "CRITIC"), false);
});

test("binding failure keeps safe root readiness diagnostics without page text", async () => {
  const turns = [];
  const error = Object.assign(new Error("composer contract changed"), { code:"UI_CONTRACT_CHANGED", details:{
    readiness:{ timeoutMs:50_000, requireComposer:true, responded:true, pingAttempts:87,
      tabUrl:"https://chatgpt.com/c/private-conversation", lastReadiness:{ pageStatus:"UI_CONTRACT_CHANGED",
        composerPresent:false, selectorVersion:"v-next", inspectionError:{ code:"SELECTOR_GROUP_MISSING" },
        rawText:"must never be persisted" } },
  } });
  const web = { async resume() { throw error; } };
  await assert.rejects(runPlainRoleLoop(web, "review", turn => turns.push(turn), async () => ({ received:"Worker" })),
    { code:"UI_CONTRACT_CHANGED" });
  assert.deepEqual(turns.find(turn => turn.receipt === "TURN_FAILED")?.diagnostics, {
    readiness:{ timeoutMs:50_000, requireComposer:true, responded:true, pingAttempts:87,
      pageStatus:"UI_CONTRACT_CHANGED", composerPresent:false, selectorVersion:"v-next",
      inspectionErrorCode:"SELECTOR_GROUP_MISSING" },
  });
  assert.equal(turns.some(turn => turn.receipt === "DISPATCH_PENDING"), false);
});

test("role-tab composer guard clears an automatic Critic draft before same-document preflight and dispatch", async () => {
  const runId = `plain_${randomUUID()}`;
  const objective = "change a test file";
  const turns = [], events = [], resumed = [], submissions = [], workerCalls = [];
  const rootUrl = "https://chatgpt.com/";
  const judgeTab = { tabId:901, documentId:randomUUID(), conversationUrl:rootUrl };
  const criticTab = { tabId:902, documentId:randomUUID(), conversationUrl:rootUrl };
  const drafts = new Map([[judgeTab.tabId, ""], [criticTab.tabId, "test-only draft"]]);
  const diffs = [Buffer.from("diff round 1"), Buffer.from("diff round 2")];
  const diffHashes = diffs.map(bytes => createHash("sha256").update(bytes).digest("hex"));
  let round = 1, activeBinding;
  const workerResults = [
    { received:"initial Worker result", diffBytes:diffs[0], diff:diffs[0].toString(), diffSha256:diffHashes[0], turnId:"worker-initial" },
    { received:"follow-up Worker result", diffBytes:diffs[1], diff:diffs[1].toString(), diffSha256:diffHashes[1], turnId:"worker-followup" },
  ];
  const todoExecution = {
    runId,
    objectiveSha256:`sha256:${createHash("sha256").update(objective).digest("hex")}`,
    decorate:(_phase, text) => text,
    before:async () => {},
    after:async () => {},
    async decideRound() {
      round++;
      return round === 2
        ? { round:1, maxRounds:2, terminal:null }
        : { round:2, maxRounds:2, terminal:{ status:"RESOLVED", reasonCode:"REQUIRED_TODOS_RESOLVED" } };
    },
    snapshot:() => ({ round, maxRounds:2, terminal:null }),
    terminate:async reasonCode => ({ round, maxRounds:2, terminal:{ status:"BLOCKED", reasonCode } }),
  };
  const responseFor = (request, role) => {
    const expectedDiff = diffs[round === 1 ? 0 : 1];
    const expectedHash = diffHashes[round === 1 ? 0 : 1];
    const conversationId = activeBinding.conversationId ?? `${role.toLowerCase()}-conversation`;
    const binding = { ...activeBinding, conversationId, conversationUrl:`https://chatgpt.com/c/${conversationId}` };
    activeBinding = binding;
    const rawText = `${role} review ${round}`;
    const responseHash = createHash("sha256").update(rawText).digest("hex");
    const userMessageId = `${role.toLowerCase()}-user-${round}`;
    return { completion:Promise.resolve({ turnId:request.turnId, binding, rawText,
      confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId,
        userMessageId, assistantMessageId:`${role.toLowerCase()}-assistant-${round}`, documentId:binding.documentId,
        decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:request.turnId, captureId:randomUUID(),
          persistedAt:Date.now(), manifestSha256:"a".repeat(64), response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:responseHash },
          receivedDiff:{ utf8Bytes:expectedDiff.length, sha256:expectedHash } },
        receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:request.turnId,
          conversationId, userMessageId, fileName:"review.diff", utf8Bytes:expectedDiff.length, sha256:expectedHash } } }) };
  };
  const web = {
    async rebind({ binding, tabId, ...options }) {
      assert.equal(Object.hasOwn(options, "clearFreshComposer"), false, "specified-tab rebind must not clear a composer");
      events.push("JUDGE_REBIND");
      activeBinding = { ...binding, bindingStatus:"BOUND", tabId, windowId:5, documentId:judgeTab.documentId,
        frameId:0, conversationUrl:rootUrl, conversationId:null };
      return activeBinding;
    },
    async resume(options) {
      const role = options.binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      resumed.push({ role, createNewConversation:options.createNewConversation === true,
        clearFreshComposer:options.clearFreshComposer === true, hasClearField:Object.hasOwn(options, "clearFreshComposer"),
        tabId:options.binding.tabId, documentId:options.binding.documentId });
      if (options.createNewConversation === true) {
        assert.equal(role, "CRITIC");
        assert.equal(drafts.get(criticTab.tabId), "test-only draft", "the fixture must begin with a nonempty composer");
        assert.equal(options.clearFreshComposer, true);
        events.push("CRITIC_DRAFT_PRESENT");
        drafts.set(criticTab.tabId, "");
        events.push("CRITIC_CLEAR_REQUEST_APPLIED");
        activeBinding = { ...options.binding, bindingStatus:"ROOT_READY", tabId:criticTab.tabId, windowId:5,
          documentId:criticTab.documentId, frameId:0, conversationUrl:rootUrl, conversationId:null };
        return activeBinding;
      }
      assert.equal(options.clearFreshComposer, undefined, "existing-role conversation reuse must not clear");
      activeBinding = { ...options.binding, bindingStatus:"BOUND" };
      return activeBinding;
    },
    async submitTurn(request) {
      const role = activeBinding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      const currentRound = round;
      if (role === "CRITIC" && currentRound === 1) {
        assert.equal(drafts.get(criticTab.tabId), "", "submit must wait for an empty-composer observation");
        assert.equal(activeBinding.tabId, criticTab.tabId);
        assert.equal(activeBinding.documentId, criticTab.documentId);
        events.push("CRITIC_SUBMIT_ROUND_1");
      } else events.push(`${role}_SUBMIT_ROUND_${currentRound}`);
      submissions.push({ role, round:currentRound, turnId:request.turnId, tabId:activeBinding.tabId,
        documentId:activeBinding.documentId });
      return responseFor(request, role);
    },
    async acknowledgeDelivery() {
      const role = activeBinding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      events.push(`${role}_ACK_ROUND_${round}`);
      return { ...activeBinding, currentDeliveryId:null };
    },
    async closePreparationTab() { return { status:"CLOSED" }; },
  };
  const result = await runPlainRoleLoop(web, objective, turn => turns.push(turn), async input => {
    workerCalls.push(input.initial ? "initial" : "followup");
    return workerResults.shift();
  }, runId, { startTabs:{ JUDGE:judgeTab }, todoExecution,
    async verifyStartTab(target, binding) {
      const role = binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      assert.equal(target.tabId, binding.tabId);
      assert.equal(target.documentId, binding.documentId);
      if (role === "CRITIC" && round === 1) {
        assert.equal(drafts.get(criticTab.tabId), "");
        assert.equal(binding.tabId, criticTab.tabId);
        assert.equal(binding.documentId, criticTab.documentId);
        events.push("CRITIC_PREFLIGHT_SAME_DOCUMENT");
      }
    },
  });
  assert.equal(result.todoStatus, "RESOLVED");
  assert.deepEqual(workerCalls, ["initial", "followup"]);
  assert.ok(events.indexOf("CRITIC_DRAFT_PRESENT") < events.indexOf("CRITIC_CLEAR_REQUEST_APPLIED"));
  assert.ok(events.indexOf("JUDGE_ACK_ROUND_1") < events.indexOf("CRITIC_CLEAR_REQUEST_APPLIED"));
  assert.ok(events.indexOf("CRITIC_CLEAR_REQUEST_APPLIED") < events.indexOf("CRITIC_PREFLIGHT_SAME_DOCUMENT"));
  assert.ok(events.indexOf("CRITIC_PREFLIGHT_SAME_DOCUMENT") < events.indexOf("CRITIC_SUBMIT_ROUND_1"));
  assert.equal(resumed.filter(item => item.role === "CRITIC" && item.clearFreshComposer).length, 1);
  assert.equal(resumed.filter(item => item.role === "JUDGE" && item.clearFreshComposer).length, 0);
  assert.equal(resumed.filter(item => item.hasClearField && !item.clearFreshComposer).length, 0);
  assert.equal(submissions.filter(item => item.role === "CRITIC" && item.round === 1).length, 1);
  assert.equal(submissions.filter(item => item.role === "CRITIC" && item.round === 2).length, 1);
  assert.equal(resumed.filter(item => item.createNewConversation).length, 1);
  assert.equal(turns.filter(turn => turn.receipt === "ACK_CONFIRMED" && turn.role === "JUDGE").length, 2);
  assert.equal(turns.filter(turn => turn.receipt === "ACK_CONFIRMED" && turn.role === "CRITIC").length, 2);
});

async function runExistingRoleFocusScenario(failure = null) {
  const runId = `plain_${randomUUID()}`;
  const objective = "complete the staged status change";
  const turns = [], events = [], submissions = [], workerCalls = [], resumeCalls = [];
  const rootUrl = "https://chatgpt.com/";
  const judgeTab = { tabId:921, documentId:randomUUID(), conversationUrl:rootUrl };
  const criticTab = { tabId:922, documentId:randomUUID(), conversationUrl:rootUrl };
  const diffs = [Buffer.from("first review diff"), Buffer.from("second review diff")];
  const hashes = diffs.map(bytes => createHash("sha256").update(bytes).digest("hex"));
  const roleBindings = new Map();
  let round = 1, activeBinding;
  const todoExecution = {
    runId, objectiveSha256:`sha256:${createHash("sha256").update(objective).digest("hex")}`,
    decorate:(_phase, text) => text, before:async () => {}, after:async () => {},
    async decideRound() {
      const prior = round++;
      return prior === 1
        ? { round:1, maxRounds:2, terminal:null }
        : { round:2, maxRounds:2, terminal:{ status:"RESOLVED", reasonCode:"REQUIRED_TODOS_RESOLVED" } };
    },
    snapshot:() => ({ round, maxRounds:2, terminal:null }),
    terminate:async reasonCode => ({ round, maxRounds:2, terminal:{ status:"BLOCKED", reasonCode } }),
  };
  const web = {
    async rebind({ binding, tabId, focus }) {
      assert.equal(focus, true);
      events.push("JUDGE_INITIAL_REBIND");
      activeBinding = { ...binding, bindingStatus:"BOUND", tabId, windowId:7, documentId:judgeTab.documentId,
        frameId:0, conversationUrl:rootUrl, conversationId:null,
        pageState:{ visibilityState:"visible", hasFocus:true } };
      return activeBinding;
    },
    async resume(options) {
      const role = options.binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      const reReview = round === 2 && role === "JUDGE";
      resumeCalls.push({ role, round, focus:options.focus, tabId:options.binding.tabId,
        documentId:options.binding.documentId, createNewConversation:options.createNewConversation === true });
      if (options.createNewConversation) {
        assert.equal(role, "CRITIC");
        assert.equal(options.focus, true);
        activeBinding = { ...options.binding, bindingStatus:"ROOT_READY", tabId:criticTab.tabId, windowId:7,
          documentId:criticTab.documentId, frameId:0, conversationUrl:rootUrl, conversationId:null,
          pageState:{ visibilityState:"visible", hasFocus:true } };
        return activeBinding;
      }
      assert.equal(options.focus, true, "every saved Judge/Critic conversation must request focus before preflight");
      const saved = roleBindings.get(role);
      assert.ok(saved, `${role} must reuse its saved conversation`);
      assert.equal(options.binding.tabId, saved.tabId);
      assert.equal(options.binding.documentId, saved.documentId);
      assert.equal(options.binding.conversationId, saved.conversationId);
      if (reReview) events.push("JUDGE_REREVIEW_FOCUS_REQUEST");
      activeBinding = { ...options.binding, bindingStatus:"BOUND", pageState:{ visibilityState:"visible", hasFocus:true } };
      if (reReview && failure === "document") activeBinding.documentId = randomUUID();
      if (reReview && failure === "focus") activeBinding.pageState.hasFocus = false;
      return activeBinding;
    },
    async submitTurn(request) {
      const role = activeBinding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      submissions.push({ role, round, turnId:request.turnId, tabId:activeBinding.tabId,
        documentId:activeBinding.documentId });
      events.push(`${role}_SUBMIT_${round}`);
      const diff = diffs[round - 1];
      const conversationId = activeBinding.conversationId ?? `${role.toLowerCase()}-saved-conversation`;
      activeBinding = { ...activeBinding, conversationId,
        conversationUrl:`https://chatgpt.com/c/${conversationId}` };
      const rawText = `${role} round ${round} review`;
      const userMessageId = `${role.toLowerCase()}-user-${round}`;
      const responseHash = createHash("sha256").update(rawText).digest("hex");
      roleBindings.set(role, activeBinding);
      return { completion:Promise.resolve({ turnId:request.turnId, binding:activeBinding, rawText,
        confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId,
          userMessageId, assistantMessageId:`${role.toLowerCase()}-assistant-${round}`, documentId:activeBinding.documentId,
          decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:request.turnId,
            captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64),
            response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:responseHash },
            receivedDiff:{ utf8Bytes:diff.length, sha256:hashes[round - 1] } },
          receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", turnId:request.turnId,
            conversationId, userMessageId, fileName:"review.diff", utf8Bytes:diff.length, sha256:hashes[round - 1] } } }) };
    },
    async acknowledgeDelivery() { return { ...activeBinding, currentDeliveryId:null }; },
    async closePreparationTab() { return { status:"CLOSED" }; },
  };
  let workerIndex = 0;
  const workerResults = diffs.map((bytes, index) => ({ received:`Worker ${index + 1}`,
    diffBytes:bytes, diff:bytes.toString(), diffSha256:hashes[index], turnId:`worker-${index + 1}` }));
  let failureSeen = null;
  let result = null;
  try { result = await runPlainRoleLoop(web, objective, turn => turns.push(turn), async input => {
    workerCalls.push(input.initial ? "initial" : "followup");
    return workerResults[workerIndex++];
  }, runId, { startTabs:{ JUDGE:judgeTab }, todoExecution,
    async verifyStartTab(target, binding) {
      const role = binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      assert.equal(target.tabId, binding.tabId);
      assert.equal(target.documentId, binding.documentId);
      if (round === 2 && role === "JUDGE") {
        events.push("JUDGE_REREVIEW_PREFLIGHT");
        if (failure === "focus") {
          failureSeen = Object.assign(new Error("focused preflight failed"), { code:"PLAIN_START_TAB_NOT_FOCUSED",
            failedChecks:["hasFocus"] });
          throw failureSeen;
        }
        if (binding.pageState.visibilityState !== "visible" || binding.pageState.hasFocus !== true) {
          failureSeen = Object.assign(new Error("focused preflight failed"), { code:"PLAIN_START_TAB_NOT_FOCUSED",
            failedChecks:[binding.pageState.visibilityState !== "visible" ? "visibilityState" : "hasFocus"] });
          throw failureSeen;
        }
        assert.equal(binding.tabId, judgeTab.tabId);
        assert.equal(binding.documentId, judgeTab.documentId);
      }
      events.push(`${role}_PREFLIGHT_${round}`);
    },
  }); } catch (error) { failureSeen ??= error; }
  return { result, runId, turns, events, submissions, workerCalls, resumeCalls, failureSeen, hashes };
}

test("LIVE_V1 existing role focus requests focus then verifies same binding before re-review dispatch", async () => {
  const outcome = await runExistingRoleFocusScenario();
  assert.equal(outcome.result.todoStatus, "RESOLVED");
  const judgeResume = outcome.resumeCalls.find(item => item.role === "JUDGE" && item.round === 2);
  assert.equal(judgeResume.focus, true);
  const focusRequest = outcome.events.indexOf("JUDGE_REREVIEW_FOCUS_REQUEST");
  const preflight = outcome.events.indexOf("JUDGE_REREVIEW_PREFLIGHT");
  const judgeSubmit = outcome.events.indexOf("JUDGE_SUBMIT_2");
  assert.ok(focusRequest >= 0 && focusRequest < preflight && preflight < judgeSubmit,
    "same-binding focus request and visible/focused preflight must precede dispatch");
  assert.equal(outcome.submissions.filter(item => item.role === "JUDGE" && item.round === 2).length, 1);
  assert.equal(outcome.submissions.filter(item => item.role === "CRITIC" && item.round === 2).length, 1);
  assert.equal(outcome.turns.filter(item => item.receipt === "ACK_CONFIRMED" && item.role === "JUDGE").length, 2);
  assert.equal(outcome.turns.filter(item => item.receipt === "ACK_CONFIRMED" && item.role === "CRITIC").length, 2);
  assert.notEqual(outcome.hashes[0], outcome.hashes[1]);
});

test("LIVE_V1 existing role focus failure or changed document blocks re-review dispatch", async t => {
  for (const failure of ["focus", "document"]) await t.test(failure, async () => {
    const outcome = await runExistingRoleFocusScenario(failure);
    assert.ok(outcome.failureSeen);
    assert.ok(["PLAIN_START_TAB_NOT_FOCUSED", "PLAIN_START_TAB_NOT_VERIFIED"].includes(outcome.failureSeen.code));
    assert.equal(outcome.submissions.filter(item => item.role === "JUDGE" && item.round === 2).length, 0);
    assert.equal(outcome.submissions.filter(item => item.role === "JUDGE" && item.round === 1).length, 1);
    const failedTurn = outcome.turns.find(item => item.role === "JUDGE" && item.receipt === "TURN_FAILED");
    assert.ok(failedTurn);
    assert.equal(outcome.turns.some(item => item.role === "JUDGE" && item.receipt === "DISPATCH_PENDING"
      && item.turnId === failedTurn.turnId), false);
    if (failure === "focus") assert.deepEqual(failedTurn.diagnostics.preflight.failedChecks, ["hasFocus"]);
    if (failure === "document") assert.deepEqual(failedTurn.diagnostics.preflight.failedChecks, ["documentId"]);
  });
});

test("role-tab composer guard blocks dispatch when clearing is rejected or identity preflight changes", async () => {
  const diffBytes = Buffer.from("fixture review diff");
  const diffSha256 = createHash("sha256").update(diffBytes).digest("hex");
  const checkpointBase = { judgeAnswer:"saved Judge", workerAnswer:"saved Worker",
    diffBytes, diffSha256, judgeConversationId:"saved-judge-conversation" };
  const cases = [
    { name:"clear rejected", failAt:"clear", code:"COMPOSER_FRESH_CLEAR_UNCONFIRMED", failedChecks:[] },
    { name:"document changed", failAt:"preflight", code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:["documentId"] },
    { name:"tab owner changed", failAt:"preflight", code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:["tabId"] },
    { name:"composer not empty", failAt:"preflight", code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:["composerEmpty"] },
  ];
  for (const item of cases) {
    const turns = [];
    let submitted = 0;
    const runId = `plain_${randomUUID()}`;
    const checkpoint = { ...checkpointBase, runId };
    const requestedDocumentId = randomUUID();
    const responseDocumentId = item.name === "document changed" ? randomUUID() : requestedDocumentId;
    const web = {
      async resume(options) {
        assert.equal(options.createNewConversation, true);
        assert.equal(options.clearFreshComposer, true);
        if (item.failAt === "clear") throw Object.assign(new Error("safe clear rejected"), { code:item.code });
        return { ...options.binding, bindingStatus:"ROOT_READY", tabId:908, windowId:5,
          documentId:responseDocumentId, frameId:0, conversationUrl:"https://chatgpt.com/", conversationId:null };
      },
      async submitTurn() { submitted++; throw new Error("must remain undispatched"); },
    };
    await assert.rejects(runPlainRoleLoop(web, "fixture", turn => turns.push(turn), null, runId, {
      resumeCritic:checkpoint, independentCritic:true,
      verifyStartTab:async () => {
        const observation={ requestId:randomUUID(), requestedTabId:908, requestedDocumentId,
          requestedUrlType:"START", responseTabId:item.name === "tab owner changed" ? 909 : 908,
          responseDocumentId, responseUrlType:"START", navigationInProgress:false,
          transportStatus:"RESPONDED", failedChecks:item.failedChecks, firstFailureStage:"PREFLIGHT" };
        throw Object.assign(new Error("fresh document did not pass preflight"), {
          code:item.code, diagnostics:observation,
        });
      },
    }), { code:item.code });
    assert.equal(submitted, 0, item.name);
    assert.equal(turns.some(turn => turn.receipt === "DISPATCH_PENDING"), false, item.name);
    const failed=turns.find(turn => turn.role === "CRITIC" && turn.receipt === "TURN_FAILED");
    assert.ok(failed, item.name);
    if(item.failAt === "preflight") assert.deepEqual(failed.diagnostics.preflight.failedChecks,item.failedChecks);
  }
});

test("role-tab composer guard omits clear on pending resume and LOAD timeout retry", async () => {
  const diffBytes=Buffer.from("fixture pending Diff");
  const diffSha256=createHash("sha256").update(diffBytes).digest("hex");
  const runId=`plain_${randomUUID()}`;
  const checkpoint={runId,judgeAnswer:"saved Judge",workerAnswer:"saved Worker",diffBytes,diffSha256,
    judgeConversationId:"saved-judge-conversation"};
  const pending={runId,sessionId:`web_${runId}_CRITIC`,turnId:`plain_turn_${randomUUID()}`,
    tabId:910,windowId:5,conversationId:"pending-critic-conversation",
    conversationUrl:"https://chatgpt.com/c/pending-critic-conversation",documentId:randomUUID(),frameId:0,
    sentBodySha256:"a".repeat(64),diffSha256,attachment:null};
  let pendingResumeInput, pendingSubmissions=0;
  const pendingWeb={
    async resume(options) {
      pendingResumeInput=options;
      throw Object.assign(new Error("stop after inspecting pending binding"),{code:"TEST_PENDING_RESUME_STOP"});
    },
    async submitTurn(){pendingSubmissions++;throw new Error("pending resume must not submit");},
  };
  await assert.rejects(runPlainRoleLoop(pendingWeb,"fixture",()=>{},null,runId,{resumeCritic:checkpoint,
    independentCritic:true,resumePending:{CRITIC:pending}}),{code:"TEST_PENDING_RESUME_STOP"});
  assert.equal(pendingResumeInput.clearFreshComposer,undefined);
  assert.equal(pendingResumeInput.createNewConversation,false);
  assert.equal(pendingSubmissions,0);

  const timeoutTurns=[];
  const startEvents=[];
  const tabId=911, documentId=randomUUID();
  let resumeCalls=0, composer="existing test draft", submitted=0;
  const timeoutWeb={
    async resume(options){
      resumeCalls++;
      if(resumeCalls===1){
        assert.equal(options.createNewConversation,true);
        assert.equal(options.clearFreshComposer,true);
        composer="";
        startEvents.push("new-tab-clear-request");
        throw Object.assign(new Error("load not ready"),{code:"CONTENT_SCRIPT_MESSAGE_TIMEOUT",details:{stage:"LOAD"}});
      }
      assert.equal(options.createNewConversation,false);
      assert.equal(Object.hasOwn(options,"clearFreshComposer"),false);
      startEvents.push("existing-tab-requery");
      return {...options.binding,bindingStatus:"ROOT_READY",tabId,windowId:5,documentId,frameId:0,
        conversationUrl:"https://chatgpt.com/",conversationId:null};
    },
    async submitTurn(){submitted++;throw new Error("preflight sentinel should block dispatch");},
  };
  await assert.rejects(runPlainRoleLoop(timeoutWeb,"fixture",turn=>timeoutTurns.push(turn),
    async()=>({received:"Worker result"}),`plain_${randomUUID()}`,{
      verifyStartTab:async(target,binding)=>{
        assert.equal(target.tabId,tabId);assert.equal(target.documentId,documentId);assert.equal(composer,"");
        startEvents.push("same-document-preflight");
        throw Object.assign(new Error("stop after preflight"),{code:"TEST_PREFLIGHT_STOP"});
      },
    }),{code:"TEST_PREFLIGHT_STOP"});
  assert.deepEqual(startEvents,["new-tab-clear-request","existing-tab-requery","same-document-preflight"]);
  assert.equal(resumeCalls,2);
  assert.equal(submitted,0);
  assert.equal(timeoutTurns.some(turn=>turn.receipt==="DISPATCH_PENDING"),false);
});

test("role-tab composer guard records safe Critic preflight diagnostics without composer text or secrets", async () => {
  const runId=`plain_${randomUUID()}`;
  const baseline={runId:"plain_9fdb5a29-d5ee-449c-b221-0e58237c7008",
    turnId:"plain_turn_ada73e84-9882-4fa9-8a56-2f3918e48163",requestId:"8e74ad48-7a1d-40e7-bbe4-fd0be0dd9433"};
  assert.notEqual(runId,baseline.runId,"the regression is a mock fixture, not a replay of the live Run");
  const diffBytes=Buffer.from("fixture diff");
  const diffSha256=createHash("sha256").update(diffBytes).digest("hex");
  const checkpoint={runId,judgeAnswer:"saved Judge",workerAnswer:"saved Worker",diffBytes,diffSha256,
    judgeConversationId:"saved-judge-conversation"};
  const turns=[];
  let submissions=0;
  const requestedDocumentId=randomUUID();
  const binding={runId,sessionId:`web_${runId}_CRITIC`,bindingStatus:"ROOT_READY",tabId:912,windowId:5,
    documentId:requestedDocumentId,frameId:0,conversationUrl:"https://chatgpt.com/",conversationId:null};
  const web={
    async resume(options){assert.equal(options.clearFreshComposer,true);return binding;},
    async submitTurn(){submissions++;throw new Error("preflight must block dispatch");},
  };
  await assert.rejects(runPlainRoleLoop(web,"fixture",turn=>turns.push(turn),null,runId,{
    resumeCritic:checkpoint,independentCritic:true,turnIds:{CRITIC:baseline.turnId},
    verifyStartTab:async()=>{throw Object.assign(new Error("composer was not empty"),{
      code:"PLAIN_START_TAB_NOT_VERIFIED",
      diagnostics:{requestId:baseline.requestId,requestedTabId:912,requestedDocumentId,
        requestedUrlType:"START",responseTabId:912,responseDocumentId:requestedDocumentId,
        responseUrlType:"START",navigationInProgress:false,transportStatus:"RESPONDED",
        failedChecks:["composerEmpty"],firstFailureStage:"COMPOSER_READY",
        composerText:"must not be persisted",secret:"must not be persisted"},
    });},
  }),{code:"PLAIN_START_TAB_NOT_VERIFIED"});
  const failed=turns.find(turn=>turn.runId===runId&&turn.role==="CRITIC"&&turn.turnId===baseline.turnId
    &&turn.receipt==="TURN_FAILED");
  assert.ok(failed);
  assert.deepEqual(failed.diagnostics.preflight,{requestId:baseline.requestId,requestedTabId:912,
    requestedDocumentId,responseTabId:912,responseDocumentId:requestedDocumentId,
    requestedUrlType:"START",responseUrlType:"START",navigationInProgress:false,transportStatus:"RESPONDED",
    failedChecks:["composerEmpty"],firstFailureStage:"COMPOSER_READY"});
  assert.doesNotMatch(JSON.stringify(failed.diagnostics),/must not be persisted|secret|composerText/u);
  assert.equal(submissions,0);
  assert.equal(turns.some(turn=>turn.receipt==="DISPATCH_PENDING"),false);
});
