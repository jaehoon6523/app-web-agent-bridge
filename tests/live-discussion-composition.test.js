import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ArtifactStore } from "../src/evidence/artifact-store.js";
import { AgentActor, AgentPacketType, AgentSessionStatus, RunOutcomeType, RunPhase } from "../src/domain/vocabulary.js";
import { createDiscussionRunPolicy } from "../src/domain/run-policy.js";
import {
  createInitialWebSessionBinding,
  LiveDiscussionComposition,
} from "../src/orchestration/live-discussion-composition.js";
import { SqliteStore } from "../src/persistence/sqlite-store.js";
import {
  createFakeDiscussionSessions,
  ScriptedDiscussionRuntime,
} from "./support/fake-discussion-sessions.js";

function proposal(body) {
  return {
    type: AgentPacketType.PROPOSAL,
    summary: "Durable live composition fixture",
    body,
    assumptions: [],
    open_decisions: [],
  };
}

test("composition awaits the Codex factory when provisioning and restoring pending work", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "live-discussion-composition-"));
  const store = new SqliteStore(join(directory, "controller.sqlite"));
  const artifacts = new ArtifactStore(join(directory, "artifacts"));
  const runtime = new ScriptedDiscussionRuntime([
    { actor: AgentActor.CODEX_AGENT, packet: proposal("Proposal X") },
  ]);
  const sessions = createFakeDiscussionSessions(runtime);
  sessions.CHATGPT_WEB_AGENT.resume = async ({ binding }) => binding;
  let nextId = 0;
  const composition = new LiveDiscussionComposition({
    store,
    artifactStore: artifacts,
    idFactory: () => String(++nextId).padStart(4, "0"),
    createCodexSession: async ({ persistThreadBinding }) => {
      persistThreadBinding({ actor: AgentActor.CODEX_AGENT, threadId: sessions.CODEX_AGENT.externalSessionId });
      return sessions.CODEX_AGENT;
    },
    createWebSession: () => sessions.CHATGPT_WEB_AGENT,
  });
  t.after(() => {
    composition.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const firstBinding = createInitialWebSessionBinding({
    runId: "run-live-composition",
    sessionId: "planned-web-session",
    conversationUrl: "https://chatgpt.com/c/conversation-web?ignored=value",
  });
  assert.equal(firstBinding.bindingStatus, "NEEDS_REBIND");
  assert.equal(firstBinding.conversationUrl, "https://chatgpt.com/c/conversation-web");
  const provisioned = await composition.provisionRun({
    runId: "run-live-composition",
    objective: "Reach one identical accepted proposal.",
    policy: createDiscussionRunPolicy({ maxTurns: 8 }),
    webConversationUrl: firstBinding.conversationUrl,
  });
  assert.equal(provisioned.run.phase, RunPhase.CODEX_TURN_PENDING);
  assert.equal(store.getAgentSession(provisioned.codexSessionId).externalSessionId, "thread-codex");
  assert.equal(store.getAgentSession(provisioned.webSessionId).externalSessionId, "conversation-web");

  assert.equal(composition.getDispatcher("run-live-composition"), provisioned.dispatcher);
  assert.equal(store.listDispatchableDeliveries({ runId: "run-live-composition" }).length, 1);

  composition.close();
  assert.equal(composition.getDispatcher("run-live-composition"), null);
  await composition.restorePendingRun("run-live-composition");
  assert.ok(composition.getDispatcher("run-live-composition"));
  assert.equal(store.listDispatchableDeliveries({ runId: "run-live-composition" }).length, 1);
});

test("concurrent recovery resumes once and close prevents a late dispatcher", async () => {
  const store = new SqliteStore(":memory:");
  const artifactStore = { put() {}, read() {}, verify() {} };
  const binding = { submitTurn() {}, onEvent: () => () => {} };
  let resumeCalls = 0;
  let closeCalls = 0;
  let entered = () => {};
  let release;
  let gate = new Promise(resolve => { release = resolve; });
  const options = {
    store, artifactStore,
    createWebSession: () => ({
      ...binding, actor: AgentActor.CHATGPT_WEB_AGENT, externalSessionId: "fixture",
      async resume({ binding }) { return binding; },
    }),
    createCodexSession: () => ({
      ...binding, actor: AgentActor.CODEX_AGENT, externalSessionId: "fixture-thread",
      async start() {},
      async resume() { resumeCalls++; entered(); await gate; },
      async close() { closeCalls++; },
    }),
  };
  const original = new LiveDiscussionComposition(options);
  const recovered = new LiveDiscussionComposition(options);
  try {
    const runId = "run-concurrent-restore";
    await original.provisionRun({ runId, objective:"Recover pending work.", policy:createDiscussionRunPolicy(),
      webConversationUrl:"https://chatgpt.com/c/fixture" });
    original.close();
    const restores = [recovered.restorePendingRun(runId), recovered.restorePendingRun(runId)];
    release();
    await Promise.all(restores);
    assert.equal(resumeCalls, 1);
    assert.ok(recovered.getDispatcher(runId));
    assert.equal(store.listDeliveries(runId).length, 1);

    recovered.close();
    const resumed = new Promise(resolve => { entered = resolve; });
    gate = new Promise(resolve => { release = resolve; });
    const late = recovered.restorePendingRun(runId);
    await Promise.race([resumed, late]);
    recovered.close();
    release();
    await assert.rejects(late, { code:"RECOVERY_REQUIRED" });
    assert.equal(closeCalls, 1);
    assert.equal(recovered.getDispatcher(runId), null);
  } finally {
    release();
    recovered.close();
    original.close();
    store.close();
  }
});

test("an unbound Web conversation prevents Codex thread creation", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "live-discussion-web-first-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = new SqliteStore(join(directory, "controller.sqlite"));
  const artifacts = new ArtifactStore(join(directory, "artifacts"));
  let codexFactoryCalls = 0;
  const composition = new LiveDiscussionComposition({
    store,
    artifactStore: artifacts,
    createCodexSession: () => {
      codexFactoryCalls += 1;
      throw new Error("Codex must not be constructed before Web binding.");
    },
    createWebSession: () => ({
      actor: AgentActor.CHATGPT_WEB_AGENT,
      externalSessionId: null,
      async resume() {
        throw new Error("Exact ChatGPT conversation is not bound.");
      },
    }),
  });

  await assert.rejects(
    composition.provisionRun({
      runId: "run-web-first",
      objective: "Bind Web before Codex.",
      policy: createDiscussionRunPolicy(),
      webConversationUrl: "https://chatgpt.com/c/conversation-web",
    }),
    { code: "WEB_SESSION_PROVISIONING_FAILED" },
  );
  assert.equal(codexFactoryCalls, 0);
  composition.close();
  store.close();
});

test("Codex startup failure closes only Run-owned resources and finalizes its records", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "live-discussion-codex-start-failure-"));
  t.after(() => rmSync(directory, { recursive:true, force:true }));
  const store = new SqliteStore(join(directory, "controller.sqlite"));
  const artifacts = new ArtifactStore(join(directory, "artifacts"));
  let codexCloseCalls = 0, webCloseCalls = 0;
  const web = {
    actor:AgentActor.CHATGPT_WEB_AGENT,
    externalSessionId:"conversation-web",
    async resume({ binding }) {
      return { ...binding, tabId:17, conversationUrl:"https://chatgpt.com/c/conversation-web",
        conversationId:"conversation-web", bindingStatus:"BOUND" };
    },
    close() { webCloseCalls += 1; },
  };
  const composition = new LiveDiscussionComposition({
    store,
    artifactStore:artifacts,
    createCodexSession:async ({ persistThreadBinding }) => {
      persistThreadBinding({ actor:AgentActor.CODEX_AGENT, threadId:"thread-partial" });
      return {
        actor:AgentActor.CODEX_AGENT,
        externalSessionId:"thread-partial",
        async start() { throw Object.assign(new Error("Codex startup rejected."), { code:"CODEX_START_REJECTED" }); },
        async close() { codexCloseCalls += 1; },
      };
    },
    createWebSession:() => web,
  });

  await assert.rejects(composition.provisionRun({
    runId:"run-codex-start-failure",
    objective:"Finalize only the failed Run after Codex startup fails.",
    policy:createDiscussionRunPolicy({ maxTurns:4 }),
    webConversationUrl:"https://chatgpt.com/c/conversation-web",
  }), error => error.code === "CODEX_SESSION_PROVISIONING_FAILED"
    && error.details.runId === "run-codex-start-failure" && error.details.cleanupFailures.length === 0);

  assert.equal(store.getRun("run-codex-start-failure").phase, RunPhase.FAILED);
  assert.equal(store.getRunOutcome("run-codex-start-failure").outcome.type, RunOutcomeType.FAILED);
  const sessions = store.listAgentSessions("run-codex-start-failure");
  assert.deepEqual(sessions.map(session => session.status).sort(), [AgentSessionStatus.CLOSED, AgentSessionStatus.FAILED].sort());
  assert.equal(sessions.find(session => session.actor === AgentActor.CODEX_AGENT).externalSessionId, "thread-partial");
  assert.equal(codexCloseCalls, 1);
  assert.equal(webCloseCalls, 0, "closing a per-Run binding must not close the shared Web transport");
  assert.equal(composition.getDispatcher("run-codex-start-failure"), null);
  assert.equal(store.listDispatchableDeliveries({ runId:"run-codex-start-failure" }).length, 0);
  composition.close();
  store.close();
});
