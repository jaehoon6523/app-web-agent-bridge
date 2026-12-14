import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";
import { runPlainCrossReview } from "../src/orchestration/plain-worker-loop.js";
import { verifiedSavedAttachment } from "../src/plain-run-history.js";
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
