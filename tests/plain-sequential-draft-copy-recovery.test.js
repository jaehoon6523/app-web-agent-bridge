import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clearVerifiedPlainDraftCopy } from "../src/server.js";
import { createQueryPromptClearer } from "../src/plain-review-preflight.js";
import { registerPlainRoutes } from "../src/plain-routes.js";
import { pendingQueryDraftTurn, createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "../src/orchestration/plain-sequential-query.js";

const rootUrl = "https://chatgpt.com/";
const hash = value => createHash("sha256").update(value).digest("hex");
const ownerFingerprint = "a".repeat(64);

test("accepted query delegates fresh window selection without requiring a matching old document", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"query-window-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const queries = createPlainSequentialQuery({root,web:{}});
  const {run} = await queries.create({requestId:randomUUID(),question:"Review",evidence:"Isolated fixture"});
  const routes = new Map(), starts = [];
  const done = Promise.withResolvers();
  let current, inspections = 0;
  const runtime = {
    get plainSequentialRun() { return current; },
    set plainSequentialRun(value) {
      current = value;
      if (value.status !== "RUNNING") done.resolve(value);
    },
  };
  registerPlainRoutes({app:{get(){},post(route,...handlers){ routes.set(route,handlers.at(-1)); }},
    plainRunRoot:root,runtime,
    collectPlainTabDiagnostics:async () => {
      inspections++;
      return {tabs:[{tabId:7,url:rootUrl,pageStatus:"READY",ready:true,frameId:0,busy:false,
        generating:false,documentId:randomUUID(),composerEmpty:false}],
        preparationTabs:[{tabId:7,windowId:4,documentId:randomUUID()}]};
    },
    webSession:{
      inspect:async () => ({binding:null}),
      inspectDelivery:async () => ({extensionBusy:false,currentDeliveryId:null,scopedDeliveries:[],scopedDeliveriesTruncated:false}),
      resume:async request => {
        starts.push(request);
        throw Object.assign(new Error("No unique window"),{code:"ROOT_WINDOW_SELECTION_REQUIRED"});
      },
    }});
  await routes.get("/api/plain-sequential-query/:runId/resume")({params:{runId:run.runId},body:{}},
    {status(code){assert.equal(code,202);return this;},json(){}});
  await done.promise;
  const saved = await queries.get(run.runId);
  assert.equal(saved.error,"ROOT_WINDOW_SELECTION_REQUIRED");
  assert.equal(inspections,0);
  assert.equal(starts.length,1);
  assert.equal(starts[0].createNewConversation,true);
  assert.equal(starts[0].binding.tabId,null);
  assert.equal(starts[0].binding.windowId,null);
  assert.equal(saved.roles.CRITIC.state,"PREPARING");
  assert.equal(saved.roles.JUDGE.state,"NOT_STARTED");
  assert.ok(!saved.turns.some(event => event.event === "TURN_CALL_STARTED"));
});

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

async function scenario({ provider = "CHATGPT_WEB", unsafe = null, gateClear = false, automatic = null, prior = null, sourceRole = "JUDGE" } = {}) {
  const directory = prior?.directory ?? await fs.mkdtemp(path.join(os.tmpdir(), "plain-draft-copy-"));
  const requestId = randomUUID();
  const oldCriticDocument = randomUUID();
  const oldJudgeDocument = randomUUID();
  const targetDocument = randomUUID();
  const targetTabId = prior ? (await prior.getTarget()).tabId + 10 : Math.floor(Math.random() * 100_000) + 1;
  const followup = automatic === "followup";
  const previousText = prior?.first.roles[sourceRole].text ?? "Previous Judge request\n추가 검토";
  const previous = prior?.first ?? (followup ? await saveAcknowledgedJudgePromptCopy(directory, previousText, targetTabId + 3) : null);
  const promptState = { text:"", cleared:false, clears:0, rebinds:0, submissions:{ CRITIC:0, JUDGE:0 },
    active:null, lastAck:null, ownershipConflict:false };
  const rootUrl = provider === "CLAUDE_WEB" ? "https://claude.ai/new" : "https://chatgpt.com/";
  const web = {runtimeIdentity:{provider}};
  let markClearEntered;
  const clearEntered = new Promise(resolve => { markClearEntered = resolve; });
  const clearPromptCopy = automatic && createQueryPromptClearer({
    web, collect:() => collect(), fingerprint:() => fingerprint(), isBusy:() => false,
    clear:async ({tabId, documentId, verified, expectedDraft, reviewOwner}) => {
      assert.equal(promptState.rebinds,0);
      assert.deepEqual(reviewOwner,{sessionId:promptState.ownerSession,windowId:1});
      assert.equal(verified, true);
      assert.equal(tabId, targetTabId);
      assert.equal(documentId, targetDocument);
      const expected = followup ? previousText : promptState.savedCriticPrompt;
      assert.equal(expectedDraft.sourceRole, followup ? sourceRole : "CRITIC");
      assert.equal(expectedDraft.sha256, hash(expected));
      assert.equal(expectedDraft.utf8Bytes, Buffer.byteLength(expected));
      if (unsafe === "busy" && !promptState.interrupted) {
        const saved = JSON.parse(await fs.readFile(path.join(directory,"plain-query-" + promptState.ownerSession.slice(4,promptState.ownerSession.lastIndexOf("_")),"run.json"),"utf8"));
        promptState.savedTarget = saved.roles.JUDGE.pendingDraft;
        promptState.interrupted = true;
        return {code:"TAB_INSPECTION_BUSY"};
      }
      if (unsafe === "retry" && !promptState.interrupted) {
        promptState.interrupted = true;
        return {code:"WEB_DOCUMENT_CHANGED"};
      }
      promptState.clears++;
      promptState.text = "";
      promptState.cleared = true;
      return {tabId, documentId, empty:true};
    },
  });
  const queries = createPlainSequentialQuery({ root:directory, web, clearPromptCopy,
    verifyEmptyDraft:async target => {
      assert.equal(target.tabId,targetTabId);
      assert.equal(target.documentId,targetDocument);
      promptState.emptyChecks = (promptState.emptyChecks ?? 0) + 1;
      return promptState.emptyProof === true;
    },
    inspectDraftTabs:async () => ({
      delivery:{tabId:targetTabId,currentDeliveryId:null,scopedDeliveriesTruncated:false,scopedDeliveries:[]},
      tabs:[{tabId:targetTabId,documentId:promptState.reload ? null : targetDocument,url:rootUrl,frameId:0,
        composerEmpty:promptState.cleared,attachmentsPresent:false,generating:false,busy:false}],
      preparationTabs:[{tabId:targetTabId,windowId:1,documentId:targetDocument,acknowledged:false,
        reason:promptState.reload ? "DOCUMENT_CHANGED_OR_UNREADABLE" : "DRAFT_OR_COMPOSER_UNCONFIRMED",
        sessionId:promptState.foreign ? "foreign" : promptState.ownerSession}],
    }),
    preflight:async ({ role, binding }) => {
    if (role === "JUDGE" && promptState.submissions.CRITIC === 1 && !promptState.cleared && !promptState.replacement) {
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
      expectedDraft = await findAcknowledgedPromptDraftCopy(directory, candidate, currentFingerprint, runId);
    } else expectedDraft = { ...expectedDraft, sourceRunId:runId, sourceRole:"CRITIC", sourceTurnId };
    if (!expectedDraft) throw Object.assign(new Error("No acknowledged prompt copy proof."), { code:"COMPOSER_DRAFT_UNVERIFIED" });
    const before = (await promptState.active) ?? null;
    if (!before || before.runId !== runId || before.sessionId !== sessionId
      || before.tabId !== priorBinding.tabId || before.documentId !== priorBinding.documentId) {
      throw Object.assign(new Error("Saved query binding changed."), { code:"QUERY_BINDING_CHANGED" });
    }
    const cleared = await clearVerifiedPlainDraftCopy({ web, target:candidate, expectedDraft,
      collect, fingerprint, sessionId, isBusy:() => false,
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
      promptState.starts = (promptState.starts ?? 0) + 1;
      if (promptState.reload) {
        if (promptState.block) throw Object.assign(new Error("Window closed"),{code:"ROOT_WINDOW_SELECTION_REQUIRED"});
        promptState.replacement = true;
        return promptState.active = {...binding,tabId:targetTabId+5,documentId:randomUUID(),frameId:0,
          conversationUrl:rootUrl,bindingStatus:"ROOT_READY"};
      }
      const role = binding.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      assert.match(binding.runId,/^query_[a-f0-9-]{36}$/u);
      assert.equal(binding.sessionId,`web_${binding.runId}_${role}`);
      assert.equal(binding.windowId,role === "CRITIC" ? null : 1);
      if (automatic && role === (followup ? "CRITIC" : "JUDGE")) {
        promptState.ownerSession = binding.sessionId;
        promptState.text = unsafe === "mismatch" ? "user's unrelated draft" : followup ? previousText : promptState.savedCriticPrompt;
        if (unsafe === "no-ack") {
          const file = path.join(directory, "plain-query-" + (previous?.runId ?? binding.runId), "transcript.jsonl");
          const log = await fs.readFile(file, "utf8");
          await fs.writeFile(file, log.replace('"ACK_CONFIRMED"', '"ACK_MISSING"'));
        }
        if (automatic === "bootstrap" || followup) {
          throw Object.assign(new Error("Nonempty root"), {code:"ROOT_INPUT_NOT_EMPTY",
            details:{tabId:targetTabId, windowId:1, documentId:targetDocument, composerEmpty:false}});
        }
        return promptState.active = { ...binding, tabId:targetTabId, documentId:targetDocument,
          windowId:1, frameId:0, conversationUrl:rootUrl, bindingStatus:"ROOT_READY" };
      }
      const documentId = role === "CRITIC" ? oldCriticDocument : oldJudgeDocument;
      promptState.active = { ...binding, tabId:role === "CRITIC" ? targetTabId + 1 : targetTabId + 2,
        windowId:1, documentId, frameId:0, conversationUrl:rootUrl, conversationId:null, bindingStatus:"ROOT_READY" };
      if (role === "JUDGE") { promptState.text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.savedCriticPrompt; }
      return promptState.active;
    },
    async inspect() { return { binding:promptState.active, sessionReady:true }; },
    async inspectDelivery() {
      if (unsafe === "before-create" && !promptState.interrupted) {
        promptState.interrupted = true;
        throw Object.assign(new Error("Unrelated document changed before tab creation"),{code:"WEB_DOCUMENT_CHANGED"});
      }
      const active = promptState.active ?? {};
      return { extensionBusy:false, currentDeliveryId:null, completedDelivery:null,
        scopedDeliveries:promptState.ownershipConflict ? [{ deliveryId:`delivery-${randomUUID()}`, tabId:targetTabId }] : [],
        scopedDeliveriesTruncated:false, tabId:active.tabId, documentId:active.documentId,
        runId:active.runId, sessionId:active.sessionId, conversationUrl:active.conversationUrl,
        lastAcknowledgedDelivery:promptState.lastAck, lastDeliveryDiscard:null };
    },
    async rebind({binding, tabId}) {
      if (!automatic) assert.fail("The tested rebind callback must retain the original query role identity.");
      assert.equal(tabId,targetTabId);
      promptState.rebinds++;
      return promptState.active = { ...binding, tabId, windowId:1, documentId:targetDocument, frameId:0,
        conversationUrl:rootUrl, bindingStatus:"ROOT_READY" };
    },
    async submitTurn(input) {
      const role = promptState.active.sessionId.endsWith("_CRITIC") ? "CRITIC" : "JUDGE";
      promptState.submissions[role]++;
      if (role === "CRITIC") promptState.savedCriticPrompt = input.text;
      const response = makeResponse(input, promptState.active);
      if (provider === "CLAUDE_WEB") response.binding.conversationUrl = "https://claude.ai/chat/" + response.binding.conversationId;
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
    const owner = {tabId:targetTabId,windowId:1,documentId:targetDocument,sessionId:promptState.ownerSession,
      acknowledged:false,reason:promptState.cleared ? "ACK_UNVERIFIED" : "DRAFT_OR_COMPOSER_UNCONFIRMED"};
    if (unsafe === "foreign-owner" || unsafe === "unowned" || (unsafe === "owner-race" && promptState.inspected)) owner.sessionId = "foreign";
    if (unsafe === "stale-owner") owner.documentId = oldJudgeDocument;
    if (unsafe === "pinned") owner.reason = "PINNED_TAB";
    if (unsafe === "consumed") owner.acknowledged = true;
    return { delivery:await web.inspectDelivery(), preparationTabs:unsafe === "no-owner" ? [] : [owner],
      tabs:[{ tabId:targetTabId, documentId:doc, url:rootUrl, pageStatus:"READY", composerPresent:true,
      composerEmpty:promptState.cleared, attachmentsPresent:unsafe === "attachment", busy:false,
      generating:unsafe === "generating", frameId:0, transport:{ status:"RESPONDED" },
      pageState:{ visibilityState:"visible", hasFocus:true } }] };
  };
  const fingerprint = async () => {
    if (unsafe === "edited" && promptState.inspected) promptState.text += " edited";
    promptState.inspected = true;
    const text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.text;
    const bytes = Buffer.byteLength(text);
    return { composerFingerprint:{ tabId:targetTabId,documentId:targetDocument,editGuard:unsafe === "reentered" ? "COMPOSER_USER_EDITED" : null,metrics:{ hidden:{utf8Bytes:0}, nonEditable:{utf8Bytes:0}, editable:{ utf8Bytes:bytes, sha256:hash(text), hasNonWhitespace:Boolean(text.trim()) } } } };
  };
  if (unsafe === "conflict") promptState.ownershipConflict = true;
  const input = { requestId, question:prior ? "Review the new measurement." : "Check the pending reviewer continuation.", evidence:"Synthetic isolated evidence." };
  const created = await queries.create(input);
  const first = await queries.resume(created.run.runId);
  if (!automatic && first.status === "RECOVERY_REQUIRED" && first.roles?.CRITIC?.state === "ACK_CONFIRMED") {
    promptState.active = { ...first.roles.JUDGE.binding };
    promptState.ownerSession = promptState.active.sessionId;
    promptState.text = unsafe === "mismatch" ? "user's unrelated draft" : promptState.savedCriticPrompt;
  }
  const getTarget = async () => ({ tabId:targetTabId, documentId:targetDocument });
  return { directory, requestId, queries, web, state:promptState, previous, first, getTarget, collect, fingerprint,
    clearEntered, dispose:() => fs.rm(directory,{ recursive:true, force:true }) };
}

test("an error before creation cannot turn a fresh query into old document recovery", async t => {
  const f = await scenario({automatic:"bootstrap",unsafe:"before-create"});
  t.after(f.dispose);
  assert.equal(f.first.error,"WEB_DOCUMENT_CHANGED");
  assert.equal(f.first.roles.CRITIC.state,"PREPARING");
  assert.equal(f.state.starts,undefined);
  const result = await f.queries.resume(f.first.runId);
  assert.equal(result.status,"COMPLETED",result.error);
  assert.equal(result.roles.CRITIC.turnId,f.first.roles.CRITIC.turnId);
  assert.equal(f.state.starts,2);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
});

test("first Critic keeps the new draft window across retries without adopting an unrelated draft", async t => {
  const f = await scenario({automatic:"followup",unsafe:"mismatch"});
  t.after(f.dispose);
  const {runId,roles} = f.first;
  assert.equal(f.first.status,"RECOVERY_REQUIRED");
  assert.equal(roles.CRITIC.pendingDraft.windowId,1);
  assert.equal(f.first.preferredWindowId,undefined);
  const draft = f.state.text;
  const retried = await f.queries.resume(runId);
  assert.equal(retried.status,"RECOVERY_REQUIRED");
  assert.equal(f.state.starts,1);
  assert.equal(f.state.text,draft);
  assert.equal(f.state.clears,0);
  assert.deepEqual(f.state.submissions,{CRITIC:0,JUDGE:0});
});

test("busy inspection resumes the persisted document and retires the error only after completion", async t => {
  const f = await scenario({automatic:"bootstrap",unsafe:"busy"});
  t.after(f.dispose);
  const {runId,roles} = f.first;
  assert.equal(f.first.error,"TAB_INSPECTION_BUSY");
  assert.equal(f.state.rebinds,0);
  const identity = {...f.state.savedTarget,sessionId:roles.JUDGE.sessionId};
  assert.equal(await pendingQueryDraftTurn(f.directory,runId,"JUDGE",identity),roles.JUDGE.turnId);
  assert.equal(await pendingQueryDraftTurn(f.directory,runId,"JUDGE",{...identity,documentId:randomUUID()}),null);
  assert.deepEqual(f.state.savedTarget,{turnId:roles.JUDGE.turnId,windowId:1,...await f.getTarget()});
  const result = await f.queries.resume(runId);
  assert.equal(result.status,"COMPLETED",result.error);
  const saved = await f.queries.get(runId);
  assert.equal(saved.error,null);
  assert.equal(saved.priorRecoveryError,"TAB_INSPECTION_BUSY");
  assert.ok(saved.turns.some(e => e.event === "RUN_RECOVERY_REQUIRED" && e.code === "TAB_INSPECTION_BUSY"));
  assert.equal(saved.roles.JUDGE.pendingDraft,undefined);
  assert.equal(f.state.starts,2);
  assert.equal(f.state.clears,1);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
});

test("a verified cleanup retry preserves the Judge document and never restarts Critic or opens more tabs", async t => {
  const f = await scenario({automatic:"bootstrap",unsafe:"retry"});
  t.after(f.dispose);
  assert.equal(f.first.error,"WEB_DOCUMENT_CHANGED");
  assert.equal(f.state.starts,2);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:0});
  f.state.foreign = true;
  assert.equal((await f.queries.resume(f.first.runId)).status,"RECOVERY_REQUIRED");
  assert.equal(f.state.clears,0);
  f.state.foreign = false;
  const resumed = await f.queries.resume(f.first.runId);
  assert.equal(resumed.status,"COMPLETED",resumed.error);
  assert.equal(f.state.starts,2);
  assert.equal(f.state.clears,1);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
});

test("recovery rejects a foreign document owner before requesting an empty fingerprint", async t => {
  const f = await scenario({automatic:"bootstrap",unsafe:"retry"});
  t.after(f.dispose);
  f.state.foreign = true;
  f.state.cleared = true;
  f.state.text = "";
  f.state.emptyProof = true;
  const result = await f.queries.resume(f.first.runId);
  assert.equal(result.status,"RECOVERY_REQUIRED");
  assert.equal(f.state.emptyChecks ?? 0,0);
  assert.equal(f.state.starts,2);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:0});
});

test("recovery after navigation requires an empty fingerprint and rebinds without another clear", async t => {
  const f = await scenario({automatic:"bootstrap",unsafe:"retry"});
  t.after(f.dispose);
  f.state.cleared = true;
  f.state.text = "";
  assert.equal((await f.queries.resume(f.first.runId)).status,"RECOVERY_REQUIRED");
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:0});
  f.state.emptyProof = true;
  const result = await f.queries.resume(f.first.runId);
  assert.equal(result.status,"COMPLETED",result.error);
  assert.equal(result.error,null);
  assert.equal(result.priorRecoveryError,"WEB_DOCUMENT_CHANGED");
  assert.equal(f.state.starts,2);
  assert.equal(f.state.clears,0);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
});

for (const block of [true,false]) {
  test(`receiver reload preserves the stale draft and attempts one replacement (blocked=${block})`, async t => {
    const f = await scenario({automatic:"bootstrap",unsafe:"retry"});
    t.after(f.dispose);
    const oldText = f.state.text;
    f.state.reload = true;
    f.state.block = block;
    const result = await f.queries.resume(f.first.runId);
    assert.equal(result.status,block ? "RECOVERY_REQUIRED" : "COMPLETED",result.error);
    if (block) assert.equal((await f.queries.resume(f.first.runId)).status,"RECOVERY_REQUIRED");
    assert.equal(f.state.starts,3);
    assert.equal(f.state.clears,0);
    assert.equal(f.state.text,oldText);
    assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:block ? 0 : 1});
  });
}

for (const automatic of ["bootstrap", "preflight"]) {
  test(`Judge automatically replaces a verified Critic prompt at ${automatic} without resending Critic`, async t => {
    const result = await scenario({automatic});
    t.after(() => fs.rm(result.directory, {recursive:true, force:true}));
    const run = await result.queries.get(result.first.runId);
    assert.equal(run.status, "COMPLETED", run.error);
    assert.equal(result.state.clears, 1);
    assert.equal(result.state.rebinds, automatic === "bootstrap" ? 1 : 0);
    assert.deepEqual(result.state.submissions, {CRITIC:1, JUDGE:1});
    assert.equal(run.roles.JUDGE.state, "ACK_CONFIRMED");
    const events = run.turns.map(item => item.event);
    const cleared = events.indexOf("ACKNOWLEDGED_PROMPT_COPY_CLEARED");
    assert.ok(cleared > events.indexOf("ACK_CONFIRMED") && cleared < events.lastIndexOf("TURN_CALL_STARTED"));
    assert.equal(run.turns[cleared].sourceTurnId, run.roles.CRITIC.turnId);
  });
}

for (const unsafe of ["mismatch", "no-ack", "attachment", "generating", "conflict", "document", "edited"]) {
  test(`automatic Judge bootstrap preserves draft on ${unsafe}`, async t => {
    const result = await scenario({automatic:"bootstrap", unsafe});
    t.after(() => fs.rm(result.directory, {recursive:true, force:true}));
    assert.equal(result.first.status, "RECOVERY_REQUIRED");
    assert.equal(result.state.clears, 0);
    assert.ok(result.state.text);
    assert.deepEqual(result.state.submissions, {CRITIC:1, JUDGE:0});
    if (unsafe === "edited") assert.ok(result.state.text.endsWith(" edited"));
  });
}

for (const sourceRole of ["CRITIC","JUDGE"]) {
  test(`automatic provenance uses the exact acknowledged ${sourceRole} turn of a completed query`, async t => {
    const prior = await scenario({automatic:"bootstrap"});
    t.after(prior.dispose);
    assert.equal(prior.first.status,"COMPLETED");
    const f = await scenario({prior,automatic:"followup",sourceRole});
    const run = await f.queries.get(f.first.runId);
    assert.equal(run.status,"COMPLETED",run.error);
    const events = run.turns.filter(e => e.event === "ACKNOWLEDGED_PROMPT_COPY_CLEARED");
    assert.equal(events.length,1);
    const [event] = events;
    assert.equal(event.sourceRunId,prior.first.runId);
    assert.equal(event.sourceRole,sourceRole);
    assert.equal(event.sourceTurnId,prior.first.roles[sourceRole].turnId);
    assert.equal(event.turnId,run.roles.CRITIC.turnId);
    assert.equal(f.state.clears,1);
    assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
  });
}

for (const unsafe of ["no-owner","foreign-owner","owner-race","stale-owner","pinned","consumed","reentered"]) {
  test(`an exact saved prompt does not authorize clearing on ${unsafe}`, async t => {
    const f = await scenario({automatic:"followup",unsafe});
    t.after(f.dispose);
    assert.equal(f.first.status,"RECOVERY_REQUIRED");
    assert.equal(f.state.clears,0);
    assert.deepEqual(f.state.submissions,{CRITIC:0,JUDGE:0});
    assert.equal(f.state.rebinds,0);
  });
}

test("an interrupted prior-Critic cleanup resumes the pinned Critic turn without creating another tab", async t => {
  const prior = await scenario({automatic:"bootstrap"});
  t.after(prior.dispose);
  const f = await scenario({prior,automatic:"followup",sourceRole:"CRITIC",unsafe:"busy"});
  assert.equal(f.first.status,"RECOVERY_REQUIRED");
  assert.equal(f.first.error,"TAB_INSPECTION_BUSY");
  assert.deepEqual(f.state.submissions,{CRITIC:0,JUDGE:0});
  const {turnId,pendingDraft} = f.first.roles.CRITIC;
  const result = await f.queries.resume(f.first.runId);
  assert.equal(result.status,"COMPLETED",result.error);
  assert.equal(result.roles.CRITIC.turnId,turnId);
  assert.equal(f.state.starts,2);
  assert.equal(f.state.clears,1);
  assert.deepEqual(f.state.submissions,{CRITIC:1,JUDGE:1});
  const saved = await f.queries.get(f.first.runId);
  const clears = saved.turns.filter(item => item.event === "ACKNOWLEDGED_PROMPT_COPY_CLEARED");
  assert.equal(clears.length,1);
  assert.equal(clears[0].sourceTurnId,prior.first.roles.CRITIC.turnId);
  assert.equal(clears[0].tabId,pendingDraft.tabId);
  assert.equal(clears[0].documentId,pendingDraft.documentId);
  assert.equal(clears[0].sha256,hash(prior.first.roles.CRITIC.text));
});

for (const fault of ["ambiguous","older","no-ack","receipt","session","incomplete","edited","owner-race"]) {
  test(`restored prior Critic request stays intact on ${fault}`, async t => {
    const prior = await scenario({automatic:"bootstrap"});
    t.after(prior.dispose);
    const dir = path.join(prior.directory,"plain-query-" + prior.first.runId);
    const saved = JSON.parse(await fs.readFile(path.join(dir,"run.json"),"utf8"));
    const transcript = path.join(dir,"transcript.jsonl");
    const events = (await fs.readFile(transcript,"utf8")).trim().split("\n").map(line => JSON.parse(line));
    if (fault === "ambiguous") {
      saved.roles.JUDGE.text = saved.roles.CRITIC.text;
      events.find(e => e.role === "JUDGE" && e.event === "TURN_CALL_STARTED").sent = saved.roles.CRITIC.text;
    }
    if (fault === "older") {
      saved.startedAt = "2025-01-01T00:00:00Z";
      saved.completedAt = "2025-01-01T00:01:00Z";
      await saveAcknowledgedJudgePromptCopy(prior.directory,"Intervening query");
    }
    if (fault === "receipt") {
      events.find(e => e.role === "CRITIC" && e.event === "PERSISTED").browserReceipt.response.sha256 = "0".repeat(64);
    }
    if (fault === "session") saved.roles.CRITIC.binding.sessionId = saved.roles.JUDGE.sessionId;
    if (fault === "incomplete") saved.status = "RECOVERY_REQUIRED";
    await fs.writeFile(path.join(dir,"run.json"),JSON.stringify(saved));
    await fs.writeFile(transcript,events.map(e => JSON.stringify(e)).join("\n")+"\n");
    const f = await scenario({prior,automatic:"followup",sourceRole:"CRITIC",unsafe:fault});
    assert.equal(f.first.status,"RECOVERY_REQUIRED");
    assert.equal(f.state.clears,0);
    assert.ok(f.state.text.startsWith(saved.roles.CRITIC.text));
    assert.deepEqual(f.state.submissions,{CRITIC:0,JUDGE:0});
    assert.equal(f.state.rebinds,0);
  });
}

test("follow-up Critic replaces the preceding acknowledged Judge copy once", async t => {
  const f = await scenario({automatic:"followup"});
  t.after(f.dispose);
  const run = await f.queries.get(f.first.runId);
  assert.equal(run.status, "COMPLETED", run.error);
  assert.equal(f.state.clears, 1);
  assert.deepEqual(f.state.submissions, {CRITIC:1, JUDGE:1});
  const event = run.turns.find(item => item.event === "ACKNOWLEDGED_PROMPT_COPY_CLEARED");
  assert.equal(event.role, "CRITIC");
  assert.equal(event.sourceRunId, f.previous.runId);
  assert.equal(event.sourceRole, "JUDGE");
  assert.equal(event.sourceTurnId, f.previous.turnId);
});

for (const unsafe of ["mismatch", "no-ack", "attachment", "generating", "conflict", "document", "edited", "unowned"]) {
  test(`follow-up preserves the draft and sends neither role on ${unsafe}`, async t => {
    const f = await scenario({automatic:"followup", unsafe});
    t.after(f.dispose);
    assert.equal(f.first.status, "RECOVERY_REQUIRED");
    assert.equal(f.state.clears, 0);
    assert.ok(f.state.text);
    assert.deepEqual(f.state.submissions, {CRITIC:0, JUDGE:0});
  });
}

async function saveAcknowledgedJudgePromptCopy(directory, prompt, tabId = Math.floor(Math.random() * 100_000) + 1) {
  const runId = `query_${randomUUID()}`;
  const turnId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_JUDGE`;
  const conversationId = `conversation-${runId}`;
  const response = `saved-${turnId}`;
  const binding = { runId, sessionId, bindingStatus:"BOUND", tabId,
    documentId:randomUUID(), conversationId, conversationUrl:`https://chatgpt.com/c/${randomUUID()}` };
  const receipt = { status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(), persistedAt:Date.now(),
    response:{ utf8Bytes:Buffer.byteLength(response), sha256:hash(response) } };
  const run = { runId, status:"COMPLETED", startedAt:"2026-01-01T00:00:00Z", completedAt:"2026-01-01T00:01:00Z",
    roles:{ CRITIC:{state:"ACK_CONFIRMED"}, JUDGE:{ runId, sessionId, turnId, state:"ACK_CONFIRMED",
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

test("Claude sequential fixture saves both responses and confirms both ACKs before completion", async t => {
  const f = await scenario({provider:"CLAUDE_WEB", automatic:"preflight"});
  t.after(() => fs.rm(f.directory, {recursive:true, force:true}));
  const run = await f.queries.get(f.first.runId);
  assert.equal(run.provider, "CLAUDE_WEB");
  assert.equal(run.status, "COMPLETED", run.error);
  assert.deepEqual(f.state.submissions, {CRITIC:1, JUDGE:1});
  for (const role of Object.values(run.roles)) {
    assert.equal(role.state, "ACK_CONFIRMED");
    assert.equal(role.browserReceipt.response.sha256, hash(role.response));
    assert.equal(role.binding.conversationUrl, "https://claude.ai/chat/" + role.binding.conversationId);
  }
  assert.equal(run.turns.at(-1).event, "RUN_COMPLETED");
});
