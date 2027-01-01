import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { WebSocket } from "ws";
import { computeWebChallengeHmac } from "../src/runtime/web/auth.js";
import { WEB_BRIDGE_PROTOCOL_VERSION } from "../src/runtime/web/protocol.js";
import { plainRunDirectory } from "../src/plain-run-history.js";

const SHARED_SECRET = "plain-worker-forwarding-test-secret-0123456789abcdef";
const EXTENSION_IDENTITY = "plain-worker-forwarding-test-extension";
const DASHBOARD_TOKEN = "plain-worker-forwarding-dashboard-token-0123456789abcdef";
const JUDGE_ANSWER = "Judge 확인\r\n\r\n```js\r\nconst judge = 1;\r\n```\r\n";
const CRITIC_ANSWER = "Critic 반례\r\n\r\n```diff\r\n- before\r\n+ after\r\n```\r\n";
const REBOUND_TAB = {tabId:900, windowId:1, documentId:randomUUID(), frameId:0};

function digest(value) { return createHash("sha256").update(value).digest("hex"); }

function send(socket, type, requestId, payload) {
  socket.send(JSON.stringify({ protocolVersion:WEB_BRIDGE_PROTOCOL_VERSION, type, requestId, payload }));
}

function extensionPeer(socket, seen = []) {
  const bindings = new Map();
  const blocked = new Set();
  let nextTabId = 200;
  socket.on("message", raw => {
    const message = JSON.parse(String(raw));
    seen.push(message.type);
    const payload = message.payload ?? {};
    if (message.type === "controller.auth.challenge") {
      socket.send(JSON.stringify({ type:"extension.auth.response", protocolVersion:message.protocolVersion,
        challengeId:message.challengeId, extensionIdentity:EXTENSION_IDENTITY,
        hmacSha256:computeWebChallengeHmac(message.nonce, SHARED_SECRET) }));
      return;
    }
    if (message.type === "web.session.prepare" || message.type === "web.session.rebind") {
      const binding = { sessionId:payload.sessionId, runId:payload.runId, tabId:nextTabId++, windowId:1,
        documentId:randomUUID(), frameId:0, conversationUrl:"https://chatgpt.com/", conversationId:null,
        title:"ChatGPT", lastObservedUserMessageId:null, lastObservedAssistantMessageId:null, bindingStatus:"ROOT_READY" };
      if (message.type === "web.session.rebind") Object.assign(binding, REBOUND_TAB);
      bindings.set(binding.sessionId, binding);
      send(socket, "web.session.ready", message.requestId, { session:binding });
      return;
    }
    if (message.type === "web.prompt.plain" || message.type === "web.prompt") {
      const root = bindings.get(payload.sessionId);
      if (payload.sessionId.endsWith("_JUDGE") && payload.text.includes("rebind-unsent-judge")
        && !blocked.has(message.requestId)) {
        blocked.add(message.requestId);
        send(socket, "web.prompt.error", message.requestId, { code:"MESSAGE_SEND_FAILED",
          details:{stage:"SEND_CONTROL", dispatchStatus:"NOT_DISPATCHED", sendAttempted:false,
            browserDispatchStarted:false, documentId:root.documentId, frameId:0} });
        return;
      }
      const conversationId = randomUUID();
      const binding = { ...root, conversationUrl:`https://chatgpt.com/c/${conversationId}`, conversationId,
        bindingStatus:"BOUND", lastObservedUserMessageId:randomUUID(), lastObservedAssistantMessageId:randomUUID() };
      bindings.set(payload.sessionId, binding);
      const userMessageId = binding.lastObservedUserMessageId;
      const assistantMessageId = binding.lastObservedAssistantMessageId;
      const instructionText = payload.attachment?.instructions?.base64
        ? Buffer.from(payload.attachment.instructions.base64, "base64").toString("utf8") : "";
      const missingReviewer = `${payload.text}\n${instructionText}`.includes("missing-review-response-test");
      const text = payload.sessionId.endsWith("_JUDGE") ? JUDGE_ANSWER
        : missingReviewer && payload.sessionId.endsWith("_CRITIC") ? "  \r\n"
          : payload.sessionId.endsWith("_CRITIC") ? CRITIC_ANSWER : "Fixture response";
      const responseHash = digest(text);
      const decisionEvidence = { status:"PERSISTED", phase:"COMPLETED", deliveryId:message.requestId,
        captureId:randomUUID(), persistedAt:Date.now(), manifestSha256:"a".repeat(64), runId:payload.runId,
        turnId:message.requestId, conversationId, userMessageId, assistantMessageId, documentId:binding.documentId,
        response:{ utf8Bytes:Buffer.byteLength(text), sha256:responseHash } };
      const attachment = payload.attachment;
      const evidence = { responseAssociation:"DIRECT_DOM_ORDER", conversationId, conversationUrl:binding.conversationUrl,
        documentId:binding.documentId, frameId:0, userMessageId, assistantMessageId, decisionEvidence,
        ...(attachment ? { receivedAttachment:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
          turnId:message.requestId, conversationId, userMessageId, fileName:attachment.fileName,
          utf8Bytes:attachment.utf8Bytes, sha256:attachment.sha256 } } : {}),
        ...(attachment?.instructions ? { receivedInstructions:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED",
          turnId:message.requestId, conversationId, userMessageId, fileName:attachment.instructions.fileName,
          utf8Bytes:attachment.instructions.utf8Bytes, sha256:attachment.instructions.sha256 } } : {}) };
      send(socket, "web.prompt.result", message.requestId, { text, confidence:"CONFIRMED_BY_UI_STATE", session:binding,
        trace:{ requestId:message.requestId, actionId:message.requestId, result:"success", tabId:binding.tabId,
          bindingId:`${binding.sessionId}:${binding.runId}`, documentId:binding.documentId, frameId:0 }, evidence });
      return;
    }
    if (message.type === "web.delivery.ack") {
      const binding = bindings.get(payload.sessionId);
      send(socket, "web.delivery.acknowledged", message.requestId, { currentDeliveryId:null, sessionId:payload.sessionId,
        runId:binding.runId, conversationUrl:binding.conversationUrl, conversationId:binding.conversationId });
      return;
    }
    if (message.type === "web.delivery.inspect") {
      send(socket, "web.delivery.inspected", message.requestId, { currentDeliveryId:null, extensionBusy:false,
        scopedDeliveries:[], scopedDeliveriesTruncated:false });
      return;
    }
    if (message.type === "web.session.close-preparation") {
      send(socket, "web.session.preparation-closed", message.requestId, { status:payload.unsent ? "SKIPPED" : "CLOSED",
        tabId:payload.tabId, ...(payload.unsent ? {reason:"COMPOSER_NOT_EMPTY_OR_UNCONFIRMED"} : {}) });
      return;
    }
    if (message.type === "controller.diagnostics.inspect") {
      const binding = payload.inspectTabId === REBOUND_TAB.tabId ? REBOUND_TAB
        : [...bindings.values()].find(item => item.tabId === payload.inspectTabId);
      const tab = binding && { tabId:binding.tabId, windowId:binding.windowId, documentId:binding.documentId, frameId:0,
        url:"https://chatgpt.com/", pageUrl:"https://chatgpt.com/", pageStatus:"READY", composerPresent:true,
        composerEmpty:true, attachmentsPresent:false, busy:false, generating:false,
        transport:{ status:"RESPONDED" }, pageState:{ visibilityState:"visible", hasFocus:true } };
      send(socket, "extension.diagnostics.inspected", message.requestId, { tabs:tab ? [tab] : [],
        delivery:{ currentDeliveryId:null, extensionBusy:false, scopedDeliveries:[], scopedDeliveriesTruncated:false } });
    }
  });
}

test("/api/plain-worker-loop forwards exact reviews and resumes an unsent initial Judge without a second implementation", async t => {
  const priorMode = process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = "1";
  t.after(() => {
    if (priorMode === undefined) delete process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
    else process.env.BRIDGE_ISOLATED_PLAIN_WORKER = priorMode;
  });
  const root = await mkdtemp(path.join(os.tmpdir(), "plain-worker-forward-http-"));
  const projectRoot = path.join(root, "project");
  const dataRoot = path.join(root, "data");
  await mkdir(projectRoot, { recursive:true });
  await mkdir(dataRoot, { recursive:true });
  await writeFile(path.join(projectRoot, "status.txt"), "PENDING\n");
  execFileSync("git", ["init", "--quiet", projectRoot]);
  execFileSync("git", ["-C", projectRoot, "config", "user.name", "Bridge isolated test"]);
  execFileSync("git", ["-C", projectRoot, "config", "user.email", "bridge-test@example.invalid"]);
  execFileSync("git", ["-C", projectRoot, "add", "status.txt"]);
  execFileSync("git", ["-C", projectRoot, "commit", "--quiet", "-m", "test baseline"]);

  const workerInputs = [];
  mock.module(new URL("../src/runtime/code-change-worker.js", import.meta.url), { namedExports:{
    async createCodeChangeWorker({ workspace, persistThreadId, persistCapture }) {
      let threadId = randomUUID();
      let calls = 0;
      return {
        async start() { await persistThreadId({ threadId }); },
        async resume(input) {
          threadId = input.threadId;
          calls = 1;
          await persistThreadId({ threadId });
        },
        async close() {},
        async submitTurn(input) {
          assert.deepEqual(Object.keys(input), ["text"]);
          workerInputs.push({ threadId, text:input.text });
          calls++;
          if (calls === 1) await writeFile(path.join(workspace.root, "status.txt"), "READY\n");
          const turnId = randomUUID();
          const capture = workspace.capture({ allowUnchanged:true });
          await persistCapture({ threadId, turnId, capture });
          return { completion:Promise.resolve({ threadId, turnId, status:"completed",
            text:calls === 1 ? "Status updated in natural language." : "Both review notes received.", capture }) };
        },
      };
    },
  } });
  const { createBridgeServer } = await import("../src/server.js");

  const runtimeConfig = { host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:projectRoot,
    logDir:dataRoot, demoMode:false, dashboard:{ token:DASHBOARD_TOKEN }, codex:{ executablePath:process.execPath, authPathKeys:[] },
    codeWorker:{ model:null }, webExtension:{ enabled:true, sharedSecret:SHARED_SECRET,
      expectedExtensionIdentity:EXTENSION_IDENTITY }, relay:{ webResponseTimeoutMs:5000 },
    persistence:{ databasePath:path.join(dataRoot, "controller.sqlite"), artifactDirectory:path.join(dataRoot, "artifacts") } };
  const live = { codeChanges:{ list:()=>[], jobs:new Map(), workers:new Map(), reviewerWebBusy:()=>false,
      store:{ prepareForRead:async()=>{} } },
    store:{ listRuns:()=>[], listAgentSessions:()=>[], listDeliveries:()=>[] }, close:async()=>{} };
  const bridge = createBridgeServer({ runtimeConfig, createLiveRuntime:async()=>live, preservePendingDeliveries:true });
  await bridge.listen();
  const { port } = bridge.server.address();
  const base = `http://127.0.0.1:${port}`;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/extension`);
  const extensionMessages = [];
  extensionPeer(socket, extensionMessages);
  t.after(async () => {
    if (socket.readyState === WebSocket.OPEN) socket.close();
    for (const client of bridge.extensionWss.clients) client.terminate();
    await bridge.close();
    await rm(root, { recursive:true, force:true });
  });
  await once(socket, "open");
  for (let attempt=0; attempt<100 && !bridge.extensionTransport.authenticated; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(bridge.extensionTransport.authenticated, true);

  // Synchronous Git work can stall the loopback server past its idle timeout.
  // Use a fresh connection for each request, including the first poll after POST.
  const headers = { Authorization:`Bearer ${DASHBOARD_TOKEN}`, Connection:"close" };
  const mutationHeaders = { ...headers, "Content-Type":"application/json", Origin:"http://127.0.0.1:0" };
  async function start(objective) {
    const response = await fetch(`${base}/api/plain-worker-loop`, { method:"POST",
      headers:mutationHeaders,
      body:JSON.stringify({ objective, targetRoot:projectRoot }) });
    assert.equal(response.status, 202);
    return (await response.json()).run.runId;
  }
  async function waitForRun(runId) {
    const signal = AbortSignal.timeout(40_000);
    const url = `${base}/api/plain-worker-loop?runId=${encodeURIComponent(runId)}`;
    try {
      for (;;) {
        signal.throwIfAborted();
        const response = await fetch(url, { headers, signal });
        assert.equal(response.status, 200);
        const { run } = await response.json();
        if (run.status !== "RUNNING" && run.firstJudgeRecovery?.status !== "RUNNING") return run;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } catch (error) {
      t.diagnostic(JSON.stringify({runId, code:error.cause?.code ?? error.name, extensionMessages}));
      throw error;
    }
  }

  const successRunId = await start("forward-exact-review-responses-test");
  const success = await waitForRun(successRunId);
  assert.equal(success.status, "COMPLETED");
  const runDir = plainRunDirectory(path.dirname(runtimeConfig.persistence.databasePath), successRunId);
  const rows = (await readFile(path.join(runDir, "transcript.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
  const savedJudge = rows.find(row => row.role === "JUDGE" && row.receipt === "RESPONSE_SAVED");
  const savedCritic = rows.find(row => row.role === "CRITIC" && row.receipt === "RESPONSE_SAVED");
  const forwardedWorker = workerInputs.find(row => row.text.includes("Judge 의견 시작"));
  assert.equal(savedJudge.received, JUDGE_ANSWER);
  assert.equal(savedCritic.received, CRITIC_ANSWER);
  assert.ok(forwardedWorker, "the final Worker call must occur after both reviews");
  assert.ok(forwardedWorker.text.includes(`--- Judge 의견 시작 ---\n${savedJudge.received}\n--- Judge 의견 끝 ---`));
  assert.ok(forwardedWorker.text.includes(`--- Critic 의견 시작 ---\n${savedCritic.received}\n--- Critic 의견 끝 ---`));
  assert.equal(Buffer.from(savedJudge.received).toString("utf8"), JUDGE_ANSWER);
  assert.equal(Buffer.from(savedCritic.received).toString("utf8"), CRITIC_ANSWER);
  assert.equal(digest(savedJudge.received), digest(JUDGE_ANSWER));
  assert.equal(digest(savedCritic.received), digest(CRITIC_ANSWER));
  assert.equal(workerInputs.filter(row => row.threadId === forwardedWorker.threadId).length, 2);
  assert.equal(rows.find(row => row.role === "WORKER" && row.sent === forwardedWorker.text)?.sent, forwardedWorker.text);

  const beforeMissingRun = workerInputs.length;
  const missingRunId = await start("missing-review-response-test");
  const missing = await waitForRun(missingRunId);
  assert.equal(missing.status, "FAILED", JSON.stringify(missing));
  assert.equal(workerInputs.length - beforeMissingRun, 1, "no follow-up Worker call after a missing review response");
  const missingDir = plainRunDirectory(path.dirname(runtimeConfig.persistence.databasePath), missingRunId);
  const missingRows = (await readFile(path.join(missingDir, "transcript.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
  assert.equal(missingRows.some(row => row.role === "WORKER" && row.sent.includes("Judge 의견 시작")), false);

  const recoveryId = await start("rebind-unsent-judge");
  const failed = await waitForRun(recoveryId);
  assert.equal(failed.error, "MESSAGE_SEND_FAILED", JSON.stringify(failed));
  const original = failed.turns.find(row => row.receipt === "DISPATCH_PENDING");
  const implementations = workerInputs.length;
  const recover = (startTab, turnId = original.turnId) => fetch(`${base}/api/plain-worker-loop/${recoveryId}/initial-judge-recovery`, {
    method:"POST", headers:mutationHeaders,
    body:JSON.stringify({turnId, startTab}),
  });
  const unsafe = await recover({tabId:original.tabId, documentId:original.documentId});
  assert.equal((await unsafe.json()).code, "INITIAL_JUDGE_FRESH_DOCUMENT_REQUIRED", JSON.stringify(failed.turns.map(row => ({
    role:row.role,receipt:row.receipt,status:row.status,code:row.code,attachment:row.attachment,diagnostics:row.diagnostics,
    threadId:row.threadId,turnId:row.turnId,sessionId:row.sessionId,tabId:row.tabId,documentId:row.documentId,
    frameId:row.frameId,conversationId:row.conversationId,conversationUrl:row.conversationUrl,diffSha256:row.diffSha256,
  }))));
  const accepted = await recover(REBOUND_TAB);
  assert.equal(accepted.status, 202, JSON.stringify(await accepted.json()));
  const recovered = await waitForRun(recoveryId);
  assert.equal(recovered.status, "COMPLETED", JSON.stringify(recovered));
  const duplicate = await recover(REBOUND_TAB);
  assert.equal(duplicate.status, 200);
  assert.equal(workerInputs.length, implementations + 1);
  assert.equal(workerInputs.at(-1).threadId, recovered.turns[0].threadId);
  assert.ok(workerInputs.at(-1).text.includes(JUDGE_ANSWER) && workerInputs.at(-1).text.includes(CRITIC_ANSWER));
  assert.ok(recovered.turns.some(row => row.receipt === "ACK_CONFIRMED" && row.turnId === original.turnId));
});
