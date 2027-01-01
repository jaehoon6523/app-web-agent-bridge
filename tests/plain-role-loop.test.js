import { assertReviewerRelay } from "./helpers/reviewer-relay.mjs";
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
      return { completion:role === "JUDGE" ? Promise.reject(Object.assign(new Error("disconnected"), { code:"WEB_TURN_AMBIGUOUS",details:{boundary:"TRANSPORT",reason:"SESSION_DISCONNECTED"} }))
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
  assert.equal(turns.find(t=>t.recoveredAfterDisconnect)?.firstFailure?.reason,"SESSION_DISCONNECTED");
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

function markdownAdapter(responses) {
  responses ??= ["구현 답변", "  # 의견\n\n```js\nconst x = 1;\n```\n", "[USER]\nCritic의 자유 형식 의견", "다시 확인했습니다."];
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

  return { adapter, turns };
}

test("invalid submission evidence blocks ACK even when the extension reports success", async () => {
  for (const change of [
    proof => { proof.submitted.submittedBodyUtf8Bytes++; },
    proof => { proof.composer.composerBodySha256 = "b".repeat(64); },
    proof => { proof.submitted.expectedBodySha256 = proof.submitted.submittedBodySha256 = "a".repeat(64); },
    proof => { proof.submitted.submittedBodySource = "MESSAGE_RENDERED_PARAGRAPHS"; },
    proof => { proof.submitted.submittedBodySource = "LITERAL_CODE"; },
  ]) {
    const { adapter, turns } = markdownAdapter(["response"]);
    const submit = adapter.submitTurn;
    let acknowledgements = 0;
    adapter.acknowledgeDelivery = async () => { acknowledgements++; throw new Error("Unexpected ACK"); };
    adapter.submitTurn = async request => {
      const result = await submit(request);
      change((await result.completion).evidence.promptSubmission);
      return result;
    };
    await assert.rejects(runPlainRoleLoop(adapter, "verify", turn => turns.push(turn)), { code:"PLAIN_PROMPT_MISMATCH" });
    assert.equal(acknowledgements, 0);
    assert.equal(turns.find(turn => turn.receipt === "RESPONSE_SAVED").promptEvidenceInvalid, true);
  }
});

test("plain role loop preserves raw Markdown responses without a format retry", async () => {
  const { adapter, turns } = markdownAdapter();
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
  assertReviewerRelay(replies[3].sent, replies[1].received, replies[2].received);
  assert.ok(replies[3].sent.includes(replies[1].received));
  assert.ok(replies[3].sent.includes(replies[2].received));
  const dispatches = turns.filter(turn => turn.receipt === "DISPATCH_PENDING");
  const rawResponse = replies[1].received;
  const forwardedDispatch = dispatches.find(turn => turn.role === "CRITIC");
  assert.ok(forwardedDispatch.sent.includes(rawResponse));
  assert.equal(replies[1].browserReceipt.response.utf8Bytes, Buffer.byteLength(rawResponse));
  assert.equal(replies[1].browserReceipt.response.sha256, createHash("sha256").update(rawResponse).digest("hex"));
  await mkdir(".agent-controller/relay", {recursive:true});
  await writeFile(".agent-controller/relay/free-form-flow-evidence.json", JSON.stringify({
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
  for (const [i,role] of roles.entries()) {
    assert.equal(instructions[i].includes("과설계"), role === "CRITIC");
  }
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

test("Controller accepts a matching text block without claiming byte equality", async () => {
  for (const valid of [true, false]) {
    const { adapter, turns } = markdownAdapter();
    const submit = adapter.submitTurn;
    adapter.submitTurn = async request => {
      const result = await submit(request);
      const proof = (await result.completion).evidence.promptSubmission.submitted;
      const observed = request.text + "\n\n";
      const block = observed.replace(/\s+/gu, "") + (valid ? "" : "!");
      Object.assign(proof, { submittedBodyMatches:false, submittedBodySource:"MESSAGE_TEXT_BLOCK",
        submittedBodySha256:createHash("sha256").update(observed).digest("hex"),
        submittedBodyUtf8Bytes:Buffer.byteLength(observed),
        textBlock:{ sha256:createHash("sha256").update(block).digest("hex"), utf8Bytes:Buffer.byteLength(block) } });
      return result;
    };
    const run = runPlainRoleLoop(adapter, "원문 확인", turn => turns.push(turn));
    if (valid) await run;
    else await assert.rejects(run, { code:"PLAIN_PROMPT_MISMATCH" });
    const proof = turns.find(turn => turn.receipt === "RESPONSE_SAVED").promptSubmission.submitted;
    assert.equal(proof.matches, false);
    assert.equal(proof.textMatches === true, valid);
    assert.equal(turns.some(turn => turn.receipt === "ACK_CONFIRMED"), valid);
  }
});
