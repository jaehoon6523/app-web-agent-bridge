import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readQueryPromptInspectionTarget, createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";

const digest = value => createHash("sha256").update(value).digest("hex");

for (const [provider,cache] of [["CHATGPT_WEB"],["CLAUDE_WEB"],["CHATGPT_WEB","valid"],
  ["CHATGPT_WEB","wrong-user"],["CHATGPT_WEB","wrong-provider"],["CHATGPT_WEB","missing-event"],["CHATGPT_WEB","missing-proof"]])
test(provider+" post-dispatch recovery "+(cache ?? "fresh"), async t => {
  const chat = provider === "CHATGPT_WEB";
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "query-response-recovery-"));
  t.after(() => fs.rm(root, { recursive:true, force:true }));
  const web = { runtimeIdentity:{provider} };
  let recoveryTabs;
  const queries = createPlainSequentialQuery({ root, web, inspectQueryRecoveryTabs:async () => recoveryTabs });
  const { run } = await queries.create({ requestId:randomUUID(), question:"Review", evidence:"Measured evidence" });
  const runDir = path.join(root, `plain-query-${run.runId}`);
  const stored = JSON.parse(await fs.readFile(path.join(runDir, "run.json"), "utf8"));
  const turnId = `plain_turn_${randomUUID()}`;
  const userMessageId = chat ? randomUUID() : "claude-dom:1";
  const sessionId = `web_${run.runId}_CRITIC`;
  const conversationId = randomUUID();
  const conversationUrl = chat ? `https://chatgpt.com/c/${conversationId}` : `https://claude.ai/chat/${conversationId}`;
  const priorBinding = { runId:run.runId, sessionId, turnId, tabId:17, windowId:3, documentId:randomUUID(),
    frameId:0, conversationId:null, conversationUrl:chat ? "https://chatgpt.com/" : "https://claude.ai/new", bindingStatus:"ROOT_READY" };
  const recoveredBinding = { ...priorBinding, tabId:27, windowId:8, documentId:randomUUID(),
    conversationId, conversationUrl, bindingStatus:"BOUND" };
  recoveryTabs = { tabs:[{ tabId:recoveredBinding.tabId, url:conversationUrl, pageUrl:conversationUrl,
    documentId:recoveredBinding.documentId, frameId:0, pageStatus:"READY", ready:true, busy:false,
    generating:false, composerEmpty:true, attachmentsPresent:false }] };
  stored.status = "RECOVERY_REQUIRED";
  stored.state = "RECOVERY_REQUIRED";
  stored.roles.CRITIC = { runId:run.runId, sessionId, turnId, state:"SUBMITTING", text:"sent question",
    binding:priorBinding, response:"", browserReceipt:null };
  if (cache) stored.roles.CRITIC.recoveryAttempt = {diagnosticRequestId:randomUUID(),startedAt:Date.now()};
  stored.roles.JUDGE = { runId:run.runId, sessionId:`web_${run.runId}_JUDGE`, turnId:`plain_turn_${randomUUID()}`,
    state:"ACK_CONFIRMED", text:"", response:"" };
  await fs.writeFile(path.join(runDir, "run.json"), JSON.stringify(stored, null, 2) + "\n");
  await fs.appendFile(path.join(runDir, "transcript.jsonl"), JSON.stringify({ event:"UI_SEND_ATTEMPT_CONFIRMED",
    runId:run.runId, role:"CRITIC", turnId, documentId:priorBinding.documentId, sendAttempted:true,
    observedUserMessageId:userMessageId, at:new Date().toISOString() }) + "\n");

  if (chat) {
    const target = await readQueryPromptInspectionTarget(root,run.runId,turnId,conversationUrl);
    assert.deepEqual(target.expectedBodySha256,[digest("sent question")]);
    assert.equal(target.userMessageIdentity.kind,"PROVIDER_STABLE");
    const proof={...priorBinding,userId:userMessageId};
    const confirm=patch=>readQueryPromptInspectionTarget(root,run.runId,turnId,conversationUrl,{...proof,...patch});
    assert.ok(await confirm({}));
    for(const patch of [{documentId:"wrong"},{sessionId:"wrong"},{tabId:88},{windowId:9},{userId:"other"}]){
      assert.equal(await confirm(patch),null);
    }
  }
  const rawText = "Recovered Critic response from the exact adjacent assistant message.";
  const response = { turnId, rawText, binding:{ ...recoveredBinding, lastObservedUserMessageId:userMessageId,
    lastObservedAssistantMessageId:randomUUID() }, confidence:"CONFIRMED_BY_UI_STATE",
    evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId,
      userMessageId, decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId,
        captureId:randomUUID(), persistedAt:Date.now(), response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:digest(rawText) } } } };
  if (cache !== "missing-proof") {
    const id = cache === "wrong-user" ? randomUUID() : userMessageId;
    Object.assign(response.evidence, {savedResponseRecovery:true, userMessageId:id,
      userMessageIdentity:{id,kind:chat ? "PROVIDER_STABLE" : "DOCUMENT_LOCAL",provider:cache === "wrong-provider" ? "OTHER" : provider,
        contentScriptInstanceId:recoveredBinding.documentId},
      assistantMessageId:response.binding.lastObservedAssistantMessageId, identityVerifiedBy:chat
        ? "PROVIDER_STABLE_ID_AND_PROMPT" : "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT",
      promptFingerprint:{sha256:digest("sent question"),utf8Bytes:Buffer.byteLength("sent question")}});
    if (cache === "missing-event") await fs.writeFile(path.join(runDir,"transcript.jsonl"),"");
  }
  let recoverRequest;
  let sends = 0;
  let acknowledgements = 0;
  let inspections = 0;
  let activeBinding = cache ? response.binding : priorBinding;
  Object.assign(web, {
    async inspect() { return { binding:activeBinding }; },
    async inspectDelivery(options = {}, diagnosticRequestId) {
      inspections++;
      if (options.recoverQuery) {
        recoverRequest = options.recoverQuery;
        assert.match(diagnosticRequestId, /^[a-f0-9-]{36}$/u);
        const inFlight = JSON.parse(await fs.readFile(path.join(runDir, "run.json"), "utf8"));
        assert.equal(inFlight.roles.CRITIC.recoveryAttempt.diagnosticRequestId, diagnosticRequestId);
        assert.ok(Number.isSafeInteger(inFlight.roles.CRITIC.recoveryAttempt.startedAt));
        assert.ok(inFlight.roles.CRITIC.recoveryAttempt.startedAt <= Date.now());
        const inFlightEvents = (await fs.readFile(path.join(runDir, "transcript.jsonl"), "utf8"))
          .trim().split(/\r?\n/u).map(line => JSON.parse(line));
        assert.ok(inFlightEvents.some(event => event.event === "QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED"
          && event.diagnosticRequestId === diagnosticRequestId));
        activeBinding = response.binding;
        return { currentDeliveryId:turnId, sessionId, runId:run.runId,
          completedDelivery:response, lastAcknowledgedDelivery:null };
      }
      if (inspections === 1 && !cache) return { currentDeliveryId:turnId, sessionId, runId:run.runId,
        completedDelivery:null, lastAcknowledgedDelivery:null };
      return { currentDeliveryId:turnId, sessionId, runId:run.runId,
        completedDelivery:response, lastAcknowledgedDelivery:null };
    },
    async submitTurn() { sends++; throw new Error("Recovery must never resend."); },
    async acknowledgeDelivery() {
      acknowledgements++;
      return { currentDeliveryId:null, runId:run.runId, sessionId, conversationUrl };
    },
    async confirmDeliveryAcknowledgement() {},
  });

  const result = await queries.resume(run.runId);
  if (cache) {
    const saved = await queries.get(run.runId);
    assert.equal(sends,0);
    assert.equal(recoverRequest,undefined);
    assert.equal(acknowledgements,cache === "valid" ? 1 : 0);
    assert.equal(saved.turns.some(e=>e.event==="PERSISTED"),cache === "valid");
    if (cache !== "valid") {
      assert.equal(result.roles.CRITIC.recovery,"SAME_TURN_RESPONSE_INVALID");
      assert.equal(saved.roles.CRITIC.response,"");
    } else assert.equal(result.roles.CRITIC.state,"ACK_CONFIRMED");
    return;
  }
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.roles.CRITIC.state, "ACK_CONFIRMED");
  assert.equal(result.roles.CRITIC.response, rawText);
  assert.equal(recoverRequest.runId, run.runId);
  assert.equal(recoverRequest.sessionId, sessionId);
  assert.equal(recoverRequest.turnId, turnId);
  assert.equal(recoverRequest.userMessageId, userMessageId);
  if (chat) assert.deepEqual(recoverRequest.userMessageIdentity,{id:userMessageId,kind:"PROVIDER_STABLE",
    source:"LEGACY_CHATGPT_MESSAGE_ID",provider,contentScriptInstanceId:priorBinding.documentId});
  else assert.deepEqual(recoverRequest.userMessageIdentity,{id:userMessageId,kind:"DOCUMENT_LOCAL",
    source:"LEGACY_ATTEMPT_ID_HINT",provider:"CLAUDE_WEB",contentScriptInstanceId:priorBinding.documentId,
    matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"});
  assert.equal(recoverRequest.expectedUserBodySha256,digest("sent question"));
  assert.equal(recoverRequest.expectedUserBodyUtf8Bytes,Buffer.byteLength("sent question"));
  assert.equal(recoverRequest.conversationUrl, conversationUrl);
  assert.equal(recoverRequest.conversationId, conversationId);
  assert.equal(recoverRequest.priorTabId, priorBinding.tabId);
  assert.equal(recoverRequest.priorDocumentId, priorBinding.documentId);
  assert.equal(sends, 0);
  assert.equal(acknowledgements, 1);

  const saved = await queries.get(run.runId);
  const events = saved.turns.filter(event => event.turnId === turnId).map(event => event.event);
  assert.ok(events.includes("QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED"));
  assert.ok(events.includes("RESPONSE_RECOVERED"));
  assert.ok(events.indexOf("QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED") < events.indexOf("RESPONSE_RECOVERED"));
  assert.ok(events.indexOf("RESPONSE_RECOVERED") < events.indexOf("ACK_CONFIRMED"));
  assert.equal(events.includes("QUERY_RESPONSE_RECOVERY_DIAGNOSTICS"), false);
  assert.equal(saved.roles.CRITIC.browserReceipt.status, "PERSISTED");
  assert.equal(saved.roles.CRITIC.browserReceipt.response.utf8Bytes, Buffer.byteLength(rawText));
  assert.equal(saved.roles.CRITIC.browserReceipt.response.sha256, digest(rawText));
});
