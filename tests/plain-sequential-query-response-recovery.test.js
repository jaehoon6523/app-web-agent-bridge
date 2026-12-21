import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";

const digest = value => createHash("sha256").update(value).digest("hex");

test("post-dispatch query recovery persists the observed response and ACKs without resending", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "query-response-recovery-"));
  t.after(() => fs.rm(root, { recursive:true, force:true }));
  const web = { runtimeIdentity:{provider:"CLAUDE_WEB"} };
  let recoveryTabs;
  const queries = createPlainSequentialQuery({ root, web, inspectQueryRecoveryTabs:async () => recoveryTabs });
  const { run } = await queries.create({ requestId:randomUUID(), question:"Review", evidence:"Measured evidence" });
  const runDir = path.join(root, `plain-query-${run.runId}`);
  const stored = JSON.parse(await fs.readFile(path.join(runDir, "run.json"), "utf8"));
  const turnId = `plain_turn_${randomUUID()}`;
  const userMessageId = "claude-dom:1";
  const sessionId = `web_${run.runId}_CRITIC`;
  const conversationId = randomUUID();
  const conversationUrl = `https://claude.ai/chat/${conversationId}`;
  const priorBinding = { runId:run.runId, sessionId, turnId, tabId:17, windowId:3, documentId:randomUUID(),
    frameId:0, conversationId:null, conversationUrl:"https://claude.ai/new", bindingStatus:"ROOT_READY" };
  const recoveredBinding = { ...priorBinding, tabId:27, windowId:8, documentId:randomUUID(),
    conversationId, conversationUrl, bindingStatus:"BOUND" };
  recoveryTabs = { tabs:[{ tabId:recoveredBinding.tabId, url:conversationUrl, pageUrl:conversationUrl,
    documentId:recoveredBinding.documentId, frameId:0, pageStatus:"READY", ready:true, busy:false,
    generating:false, composerEmpty:true, attachmentsPresent:false }] };
  stored.status = "RECOVERY_REQUIRED";
  stored.state = "RECOVERY_REQUIRED";
  stored.roles.CRITIC = { runId:run.runId, sessionId, turnId, state:"SUBMITTING", text:"sent question",
    binding:priorBinding, response:"", browserReceipt:null };
  stored.roles.JUDGE = { runId:run.runId, sessionId:`web_${run.runId}_JUDGE`, turnId:`plain_turn_${randomUUID()}`,
    state:"ACK_CONFIRMED", text:"", response:"" };
  await fs.writeFile(path.join(runDir, "run.json"), JSON.stringify(stored, null, 2) + "\n");
  await fs.appendFile(path.join(runDir, "transcript.jsonl"), JSON.stringify({ event:"UI_SEND_ATTEMPT_CONFIRMED",
    runId:run.runId, role:"CRITIC", turnId, documentId:priorBinding.documentId, sendAttempted:true,
    observedUserMessageId:userMessageId, at:new Date().toISOString() }) + "\n");

  const rawText = "Recovered Critic response from the exact adjacent assistant message.";
  const response = { turnId, rawText, binding:{ ...recoveredBinding, lastObservedUserMessageId:userMessageId,
    lastObservedAssistantMessageId:randomUUID() }, confidence:"CONFIRMED_BY_UI_STATE",
    evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId,
      userMessageId, decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId,
        captureId:randomUUID(), persistedAt:Date.now(), response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:digest(rawText) } } } };
  let recoverRequest;
  let sends = 0;
  let acknowledgements = 0;
  let inspections = 0;
  let activeBinding = priorBinding;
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
      if (inspections === 1) return { currentDeliveryId:turnId, sessionId, runId:run.runId,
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
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.roles.CRITIC.state, "ACK_CONFIRMED");
  assert.equal(result.roles.CRITIC.response, rawText);
  assert.equal(recoverRequest.runId, run.runId);
  assert.equal(recoverRequest.sessionId, sessionId);
  assert.equal(recoverRequest.turnId, turnId);
  assert.equal(recoverRequest.userMessageId, userMessageId);
  assert.deepEqual(recoverRequest.userMessageIdentity,{id:userMessageId,kind:"DOCUMENT_LOCAL",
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
