import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clearVerifiedPlainDraftCopy } from "../src/server.js";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "../src/orchestration/plain-sequential-query.js";

const rootUrl = "https://chatgpt.com/";
const hash = value => createHash("sha256").update(value).digest("hex");
const ownerFingerprint = "a".repeat(64);

function makeResponse(input, binding) {
  const rawText = `response-${binding.sessionId}`;
  return { turnId:input.turnId, rawText, binding:{ ...binding, conversationId:`conversation-${binding.sessionId}`,
    conversationUrl:`https://chatgpt.com/c/${randomUUID()}`, bindingStatus:"BOUND",
    lastObservedUserMessageId:`user-${input.turnId}`, lastObservedAssistantMessageId:`assistant-${input.turnId}` },
  confidence:"CONFIRMED_BY_UI_STATE", evidence:{ responseAssociation:"DIRECT_DOM_ORDER",
    conversationId:`conversation-${binding.sessionId}`, decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED",
      deliveryId:input.turnId, captureId:randomUUID(), persistedAt:Date.now(),
      response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:hash(rawText) } } } };
}

async function scenario({ unsafe = null, gateClear = false } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "plain-draft-copy-"));
  const requestId = randomUUID();
  const oldCriticDocument = randomUUID();
  const oldJudgeDocument = randomUUID();
  const targetDocument = randomUUID();
  const targetTabId = Math.floor(Math.random() * 100_000) + 1;
  const promptState = { text:"", cleared:false, clears:0, rebinds:0, submissions:{ CRITIC:0, JUDGE:0 },
    active:null, lastAck:null, ownershipConflict:false };
  const web = {};
  let markClearEntered;
  const clearEntered = new Promise(resolve => { markClearEntered = resolve; });
  const queries = createPlainSequentialQuery({ root:directory, web, preflight:async ({ role, binding }) => {
    if (role === "JUDGE" && promptState.submissions.CRITIC === 1 && !promptState.cleared) {
      throw Object.assign(new Error("Composer is not empty."), { code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:["composerEmpty"] });
    }
    return { verified:true, tabId:binding.tabId, documentId:binding.documentId, composerEmpty:true,
      attachmentsPresent:false, busy:false, generating:false, conflictOwnership:false,
      visible:true, hasFocus:true, ownershipFingerprint:ownerFingerprint };
  }, finalPreflight:async ({ binding }) => ({ verified:true, tabId:binding.tabId, documentId:binding.documentId,
    composerEmpty:true, attachmentsPresent:false, busy:false, generating:false, conflictOwnership:false,
    visible:true, hasFocus:true, ownershipFingerprint:ownerFingerprint }),
  preflightReadOnly:async ({ runId, role, turnId, sessionId, binding }) => ({ runId, role, turnId, sessionId,
    tabId:binding.tabId, documentId:binding.documentId, verified:false, code:"PLAIN_START_TAB_NOT_VERIFIED",
    failedChecks:["composerEmpty"] }),
  preflightTarget:async ({ runId, role, sessionId, priorBinding, target }) => {
    const candidate = { ...target, conversationUrl:rootUrl };
    const firstSnapshot = await collect();
    const tab = firstSnapshot.tabs.find(item => item.tabId === candidate.tabId);
    const failed = [
      ["documentId", tab?.documentId === candidate.documentId], ["pageStatus", tab?.pageStatus === "READY"],
      ["composerPresent", tab?.composerPresent === true], ["composerEmpty", tab?.composerEmpty === true],
      ["attachmentsPresent", tab?.attachmentsPresent === false], ["busy", tab?.busy === false],
      ["generating", tab?.generating === false], ["frameId", tab?.frameId === 0],
      ["transport.status", tab?.transport?.status === "RESPONDED"], ["conversationUrl", tab?.url === rootUrl],
    ].filter(([, ok]) => !ok).map(([field]) => field);
    if (failed.length === 0) return { verified:true, tabId:candidate.tabId, documentId:candidate.documentId,
      composerEmpty:true, attachmentsPresent:false, busy:false, generating:false, conflictOwnership:false,
      visible:true, hasFocus:true };
    if (role !== "JUDGE" || tab?.composerEmpty !== false || failed.length !== 1 || failed[0] !== "composerEmpty") {
      throw Object.assign(new Error("Unsafe replacement document."), { code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:failed });
    }
    const saved = await queries.get(runId);
    const sourceTurnId = saved.roles.CRITIC.turnId;
    const currentFingerprint = await fingerprint();
    let expectedDraft = await readAcknowledgedCriticDraftCopy(directory, runId, sourceTurnId, candidate);
    const editable = currentFingerprint.composerFingerprint.metrics.editable;
    if (!expectedDraft || expectedDraft.sha256 !== editable.sha256 || expectedDraft.utf8Bytes !== editable.utf8Bytes) {
      expectedDraft = await findAcknowledgedPromptDraftCopy(directory, candidate, currentFingerprint);
    } else expectedDraft = { ...expectedDraft, sourceRunId:runId, sourceRole:"CRITIC", sourceTurnId };
    if (!expectedDraft) throw Object.assign(new Error("No acknowledged prompt copy proof."), { code:"COMPOSER_DRAFT_UNVERIFIED" });
    const before = (await promptState.active) ?? null;
    if (!before || before.runId !== runId || before.sessionId !== sessionId
      || before.tabId !== priorBinding.tabId || before.documentId !== priorBinding.documentId) {
      throw Object.assign(new Error("Saved query binding changed."), { code:"QUERY_BINDING_CHANGED" });
    }
    const cleared = await clearVerifiedPlainDraftCopy({ web, target:candidate, expectedDraft,
      collect, fingerprint, isBusy:() => false,
      rebind:async () => {
        promptState.rebinds++;
        promptState.active = { runId, sessionId, tabId:candidate.tabId, documentId:candidate.documentId,
          frameId:0, conversationUrl:rootUrl, conversationId:null, bindingStatus:"ROOT_READY" };
        return promptState.active;
      },
      clear:async input => {
        assert.deepEqual([input.tabId,input.documentId,input.expectedDraft],
          [candidate.tabId,candidate.documentId,expectedDraft]);
        promptState.clears++;
        markClearEntered();
        if (gateClear) await new Promise(resolve => { promptState.releaseClear = resolve; });
        if (unsafe === "race-document") promptState.documentReplaced = randomUUID();
        if (promptState.documentReplaced) return { code:"WEB_DOCUMENT_CHANGED" };
        promptState.text = ""; promptState.cleared = true;
        return { empty:true, tabId:candidate.tabId, documentId:candidate.documentId };
      } });
    return cleared;
  } });

  Object.assign(web, {
    async resume({ binding }) {
      const role = binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      const documentId = role === "CRITIC" ? oldCriticDocument : oldJudgeDocument;
      promptState.active = { ...binding, tabId:role === "CRITIC" ? targetTabId + 1 : targetTabId + 2,
        windowId:1, documentId, frameId:0, conversationUrl:rootUrl, conversationId:null, bindingStatus:"ROOT_READY" };
      if (role === "JUDGE") { promptState.text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.savedCriticPrompt; }
      return promptState.active;
    },
    async inspect() { return { binding:promptState.active, sessionReady:true }; },
    async inspectDelivery() {
      const active = promptState.active ?? {};
      return { extensionBusy:false, currentDeliveryId:null, completedDelivery:null,
        scopedDeliveries:promptState.ownershipConflict ? [{ deliveryId:`delivery-${randomUUID()}`, tabId:targetTabId }] : [],
        scopedDeliveriesTruncated:false, tabId:active.tabId, documentId:active.documentId,
        runId:active.runId, sessionId:active.sessionId, conversationUrl:active.conversationUrl,
        lastAcknowledgedDelivery:promptState.lastAck, lastDeliveryDiscard:null };
    },
    async rebind() { assert.fail("The tested rebind callback must retain the original query role identity."); },
    async submitTurn(input) {
      const role = promptState.active.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      promptState.submissions[role]++;
      if (role === "CRITIC") promptState.savedCriticPrompt = input.text;
      const response = makeResponse(input, promptState.active);
      promptState.active = response.binding;
      return { turnId:input.turnId, completion:Promise.resolve(response) };
    },
    async acknowledgeDelivery({ turnId }) {
      promptState.lastAck = { deliveryId:turnId, sessionId:promptState.active.sessionId,
        runId:promptState.active.runId, conversationUrl:promptState.active.conversationUrl };
      return { currentDeliveryId:null, ...promptState.lastAck };
    },
  });
  const collect = async () => {
    const doc = promptState.documentReplaced ?? (unsafe === "document" ? randomUUID() : targetDocument);
    return { delivery:await web.inspectDelivery(), tabs:[{ tabId:targetTabId, documentId:doc, url:rootUrl, pageStatus:"READY", composerPresent:true,
      composerEmpty:promptState.cleared, attachmentsPresent:unsafe === "attachment", busy:false,
      generating:unsafe === "generating", frameId:0, transport:{ status:"RESPONDED" },
      pageState:{ visibilityState:"visible", hasFocus:true } }] };
  };
  const fingerprint = async () => {
    const text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.text;
    const bytes = Buffer.byteLength(text);
    return { composerFingerprint:{ metrics:{ editable:{ utf8Bytes:bytes, sha256:hash(text), hasNonWhitespace:Boolean(text.trim()) } } } };
  };
  if (unsafe === "conflict") promptState.ownershipConflict = true;
  const input = { requestId, question:"Check the pending reviewer continuation.", evidence:"Synthetic isolated evidence." };
  const created = await queries.create(input);
  const first = await queries.resume(created.run.runId);
  if (first.status === "RECOVERY_REQUIRED" && first.roles?.CRITIC?.state === "ACK_CONFIRMED") {
    promptState.active = { ...first.roles.JUDGE.binding };
    promptState.text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.savedCriticPrompt;
  }
  const getTarget = async () => ({ tabId:targetTabId, documentId:targetDocument });
  return { directory, requestId, queries, web, state:promptState, first, getTarget, collect, fingerprint,
    clearEntered, dispose:() => fs.rm(directory,{ recursive:true, force:true }) };
}

async function saveAcknowledgedJudgePromptCopy(directory, prompt) {
  const runId = `query_${randomUUID()}`;
  const turnId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_JUDGE`;
  const conversationId = `conversation-${runId}`;
  const response = `saved-${turnId}`;
  const binding = { runId, sessionId, bindingStatus:"BOUND", tabId:Math.floor(Math.random() * 100_000) + 1,
    documentId:randomUUID(), conversationId, conversationUrl:`https://chatgpt.com/c/${randomUUID()}` };
  const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(), persistedAt:Date.now(),
    response:{ utf8Bytes:Buffer.byteLength(response), sha256:hash(response) } };
  const run = { runId, status:"COMPLETED", roles:{ JUDGE:{ runId, sessionId, turnId, state:"ACK_CONFIRMED",
    text:prompt, response, binding, browserReceipt:receipt } } };
  const dir = path.join(directory, `plain-query-${runId}`);
  await fs.mkdir(dir, { recursive:true });
  await fs.writeFile(path.join(dir,"run.json"), JSON.stringify(run));
  await fs.writeFile(path.join(dir,"transcript.jsonl"), [
    { event:"TURN_CALL_STARTED", runId, role:"JUDGE", turnId, sessionId, documentId:binding.documentId, sent:prompt },
    { event:"PERSISTED", runId, role:"JUDGE", turnId, conversationId, received:response, browserReceipt:receipt },
    { event:"ACK_CONFIRMED", runId, role:"JUDGE", turnId },
  ].map(item => JSON.stringify(item)).join("\n") + "\n");
  return { runId, turnId, tabId:binding.tabId, documentId:binding.documentId };
}

test("normal same-turn resume clears only the exact ACKed Critic prompt copy, then submits Judge once", async t => {
  const f = await scenario({ gateClear:true });
  t.after(f.dispose);
  assert.equal(f.first.status, "RECOVERY_REQUIRED");
  assert.deepEqual(f.state.submissions, { CRITIC:1, JUDGE:0 }, JSON.stringify(f.first));
  const turnId = f.first.roles.JUDGE.turnId;
  const request = { requestId:f.requestId, role:"JUDGE", turnId, target:await f.getTarget() };
  const firstResume = f.queries.resume(f.first.runId, request);
  const clearStarted = await Promise.race([f.clearEntered.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 500))]);
  if (!clearStarted) {
    const failed = await firstResume;
    assert.equal(clearStarted, true, `Draft copy clearing did not start: ${failed.error}`);
  }
  const duplicateResume = await f.queries.resume(f.first.runId, request);
  assert.equal(duplicateResume.state, "RUNNING");
  f.state.releaseClear();
  const completed = await firstResume;
  assert.equal(completed.status, "COMPLETED");
  assert.equal(completed.roles.JUDGE.turnId, turnId);
  assert.deepEqual(f.state.submissions, { CRITIC:1, JUDGE:1 });
  assert.equal(f.state.clears, 1);
  assert.equal(f.state.rebinds, 1);
  const turns = (await f.queries.get(f.first.runId)).turns;
  assert.equal(turns.filter(event => event.event === "VERIFIED_PROMPT_COPY_CLEARED").length, 1);
  const clear = turns.find(event => event.event === "VERIFIED_PROMPT_COPY_CLEARED");
  assert.deepEqual([clear.turnId,clear.sourceTurnId,clear.documentId,clear.utf8Bytes,clear.sha256],
    [turnId,completed.roles.CRITIC.turnId,await f.getTarget().then(x=>x.documentId),
      Buffer.byteLength(completed.roles.CRITIC.text),hash(completed.roles.CRITIC.text)]);
});

test("normal same-turn resume clears an exact ACKed Judge prompt copy before submitting the planned Judge turn once", async t => {
  const f = await scenario();
  t.after(f.dispose);
  const priorJudgePrompt = "Previously acknowledged Judge prompt restored into the new start tab.";
  const source = await saveAcknowledgedJudgePromptCopy(f.directory, priorJudgePrompt);
  f.state.text = priorJudgePrompt;
  const run = f.first;
  const turnId = run.roles.JUDGE.turnId;
  const result = await f.queries.resume(run.runId, {
    requestId:f.requestId, role:"JUDGE", turnId, target:await f.getTarget(),
  });
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.roles.JUDGE.turnId, turnId);
  assert.deepEqual(f.state.submissions, { CRITIC:1, JUDGE:1 });
  assert.equal(f.state.clears, 1);
  assert.equal(f.state.text, "");
  const cleared = (await f.queries.get(run.runId)).turns.find(event => event.event === "VERIFIED_PROMPT_COPY_CLEARED");
  assert.deepEqual([cleared.sourceRunId,cleared.sourceRole,cleared.sourceTurnId,cleared.utf8Bytes,cleared.sha256],
    [source.runId,"JUDGE",source.turnId,Buffer.byteLength(priorJudgePrompt),hash(priorJudgePrompt)]);
});

test("same-turn resume clears Run A's ACKed Judge prompt copy and submits only Run B's existing Judge turn", async t => {
  const f = await scenario();
  t.after(f.dispose);
  const copiedPrompt = "Run A Judge prompt with durable send, persistence, and ACK evidence.";
  const sourceA = await saveAcknowledgedJudgePromptCopy(f.directory, copiedPrompt);
  const targetRunB = f.first;
  const targetBJudgeTurn = targetRunB.roles.JUDGE.turnId;
  const targetBCriticTurn = targetRunB.roles.CRITIC.turnId;
  const targetDocument = await f.getTarget();
  const sourceTranscriptPath = path.join(f.directory, `plain-query-${sourceA.runId}`, "transcript.jsonl");
  const sourceTranscriptBefore = await fs.readFile(sourceTranscriptPath, "utf8");
  const runDirectoriesBefore = (await fs.readdir(f.directory)).sort();

  assert.notEqual(sourceA.runId, targetRunB.runId);
  assert.notEqual(sourceA.documentId, targetDocument.documentId);
  assert.equal(targetRunB.roles.JUDGE.state, "READY_TO_SUBMIT");
  assert.equal(targetRunB.roles.JUDGE.lastPreflightFailure.sendAttempted, false);
  f.state.text = copiedPrompt;
  const composer = (await f.fingerprint()).composerFingerprint.metrics.editable;
  assert.deepEqual([composer.utf8Bytes,composer.sha256], [Buffer.byteLength(copiedPrompt),hash(copiedPrompt)]);
  const submissionsBefore = { ...f.state.submissions };

  const result = await f.queries.resume(targetRunB.runId, { requestId:f.requestId,
    role:"JUDGE", turnId:targetBJudgeTurn, target:targetDocument });

  assert.equal(result.runId, targetRunB.runId);
  assert.equal(result.roles.JUDGE.turnId, targetBJudgeTurn);
  assert.equal(result.roles.CRITIC.turnId, targetBCriticTurn);
  assert.deepEqual(submissionsBefore, { CRITIC:1, JUDGE:0 });
  assert.deepEqual(f.state.submissions, { CRITIC:1, JUDGE:1 });
  assert.equal(f.state.clears, 1);
  assert.equal(f.state.text, "");
  assert.deepEqual((await fs.readdir(f.directory)).sort(), runDirectoriesBefore);
  assert.equal(await fs.readFile(sourceTranscriptPath, "utf8"), sourceTranscriptBefore);
  const sourceEvents = sourceTranscriptBefore.trimEnd().split("\n").map(line => JSON.parse(line));
  assert.equal(sourceEvents.filter(event => event.event === "TURN_CALL_STARTED" && event.role === "JUDGE"
    && event.turnId === sourceA.turnId).length, 1);
  assert.equal(sourceEvents.filter(event => event.event === "ACK_CONFIRMED" && event.role === "JUDGE"
    && event.turnId === sourceA.turnId).length, 1);
  const targetEvents = (await f.queries.get(targetRunB.runId)).turns;
  const cleared = targetEvents.find(event => event.event === "VERIFIED_PROMPT_COPY_CLEARED");
  assert.deepEqual([cleared.sourceRunId,cleared.sourceRole,cleared.sourceTurnId,cleared.documentId,
    cleared.utf8Bytes,cleared.sha256], [sourceA.runId,"JUDGE",sourceA.turnId,targetDocument.documentId,
    Buffer.byteLength(copiedPrompt),hash(copiedPrompt)]);
  assert.equal(targetEvents.filter(event => event.event === "TURN_CALL_STARTED" && event.role === "JUDGE"
    && event.turnId === targetBJudgeTurn).length, 1);
  assert.equal(targetEvents.filter(event => event.event === "TURN_CALL_STARTED" && event.role === "CRITIC"
    && event.turnId === targetBCriticTurn).length, 1);
});

for (const unsafe of ["mismatch", "attachment", "generating", "document", "conflict", "race-document"]) {
  test(`same-turn resume preserves ${unsafe} drafts and does not submit`, async t => {
    const f = await scenario({ unsafe });
    t.after(f.dispose);
    assert.equal(f.first.status, "RECOVERY_REQUIRED");
    const originalText = f.state.text;
    const originalBinding = structuredClone(f.state.active);
    const result = await f.queries.resume(f.first.runId, {
      requestId:f.requestId, role:"JUDGE", turnId:f.first.roles.JUDGE.turnId, target:await f.getTarget(),
    });
    assert.equal(result.status, "RECOVERY_REQUIRED");
    assert.equal(f.state.clears, unsafe === "race-document" ? 1 : 0);
    assert.deepEqual(f.state.submissions, { CRITIC:1, JUDGE:0 }, JSON.stringify(f.first));
    if (unsafe !== "race-document") assert.equal(f.state.text, originalText);
    else assert.equal(f.state.text, originalText);
    if (f.state.rebinds === 0) assert.deepEqual(f.state.active, originalBinding);
  });
}
