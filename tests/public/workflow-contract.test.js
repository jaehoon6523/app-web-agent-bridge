import { deliveryState, normalizeDashboardState } from "../../public/dashboard-model.js";
import { fixture } from "../helpers/preparation-service-fixture.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(dirname, "../../public");
const source = async (name) => readFile(path.join(publicDir, name), "utf8");

// Contract proof suite for Start → Prepare → Work → Result.
// These tests are architectural gates. They should be RED on the legacy
// implementation and GREEN only after the canonical workflow contract exists.

const allowed = new Map([
  ["START", new Set(["START_IDLE", "VALIDATING", "CONNECTING_WEB", "WAITING_WEB_RESPONSE", "RECOVERY_REQUIRED", "WEB_BLOCKED", "FAILED"])],
  ["PREPARE", new Set(["INITIALIZING", "WAITING_WEB_RESPONSE", "DISCUSSING", "AGREEMENT_READY", "APPROVING", "WEB_BLOCKED", "RECOVERY_REQUIRED", "FAILED"])],
  ["WORK", new Set(["RUN_CREATED", "PROVISIONING", "WORKER_RUNNING", "VERIFYING", "REVIEW_RUNNING", "REWORK", "APPLYING", "STOPPING", "HOLD", "RECOVERY_REQUIRED"])],
  ["RESULT", new Set(["AWAITING_APPLY", "APPLIED", "COMPLETE", "CANCELLED", "INCONCLUSIVE", "FAILED"])],
]);

function project(workflow) {
  const preparation = workflow.preparationId ? { preparationId:workflow.preparationId, version:workflow.preparationVersion } : null;
  const run = workflow.runId ? { runId:workflow.runId, version:workflow.runVersion, phase:workflow.state, objective:"Review" } : null;
  return normalizeDashboardState({workflow, preparation, run}).workflow;
}

test("CONTRACT-01: stage/state is a discriminated union", () => {
  for (const [stage, states] of allowed) {
    for (const state of states) {
      const workflow = {
        stage,
        state,
        preparationId: stage === "PREPARE" ? "prep_1" : null,
        preparationVersion: stage === "PREPARE" ? 1 : null,
        runId: ["WORK", "RESULT"].includes(stage) ? "run_1" : null,
        runVersion: ["WORK", "RESULT"].includes(stage) ? 1 : null,
      };
      assert.deepEqual(project(workflow), workflow);
    }
  }
  assert.throws(() => project({ stage: "START", state: "AGREEMENT_READY" }));
  assert.throws(() => project({ stage: "RESULT", state: "HOLD", runId: "run_1", runVersion: 1 }));
  assert.throws(() => project({ stage: "WORK", state: "AGREEMENT_READY", runId: "run_1", runVersion: 1 }));
});

test("CONTRACT-02: UI source must not derive workflow stage from DOM/local legacy flags", async () => {
  const app = await source("app.js");
  assert.doesNotMatch(app, /editingProject\s*\?\s*["']stepPrepare["']/s);
  assert.doesNotMatch(app, /showStart\s*\?\s*["']stepStart["']/s);
  assert.doesNotMatch(app, /projectPanel[^\n]*hidden[^\n]*(?:stepPrepare|PREPARE)/s);
  assert.match(app, /workflow\.(?:stage|state)/);
});

test("CONTRACT-03: preparation approval is one external mutation, not prepare + project PUT + run.start", async () => {
  const app = await source("app.js");
  assert.match(app, /\/api\/preparations\/[^\n]*\/approve|preparation\.approve/);
  assert.doesNotMatch(app, /\/api\/project\/prepare[\s\S]{0,2500}\/api\/project[\s\S]{0,2500}run\.start/);
});

test("CONTRACT-04: entering PREPARE uses preparation.start and does not synchronously await a proposal response", async () => {
  const app = await source("app.js");
  assert.match(app, /preparation\.start|\/api\/preparations/);
  assert.doesNotMatch(app, /beginPreparation[\s\S]{0,1800}await\s+proposeRequirements\s*\(/);
});

test("CONTRACT-05: inspect, stop, and reconcile are distinct web commands", async () => {
  const app = await source("app.js");
  for (const command of ["web.inspect", "web.stop", "web.reconcile"]) assert.match(app, new RegExp(command.replace(".", "\\.")));
  assert.doesNotMatch(app, /proposalSessionAction\s*\(\s*["']recover["']|\/api\/project\/proposal\/session/);
});

test("CONTRACT-06: legacy proposalDraft cannot be the canonical workflow store", async () => {
  const app = await source("app.js");
  assert.doesNotMatch(app, /\blet\s+proposalDraft\b/);
  assert.doesNotMatch(app, /\blet\s+proposalPending\b/);
});

test("CONTRACT-07: dashboard rejects stale identity and version pairs", () => {
  for (const kind of ["preparation", "run"]) {
    const id = kind + "Id", version = kind + "Version";
    const workflow = kind === "run" ? {stage:"WORK", state:"VERIFYING"} : {stage:"PREPARE", state:"DISCUSSING"};
    const record = {[id]:"current", version:2, ...(kind === "run" ? {objective:"Review", phase:workflow.state} : {})};
    const input = {[kind]:record, workflow:{...workflow, [id]:"current", [version]:2}};
    assert.equal(normalizeDashboardState(input).workflow[version], 2);
    for (const mismatch of [{[id]:"other"}, {[version]:1}]) {
      assert.throws(() => normalizeDashboardState({...input, workflow:{...input.workflow, ...mismatch}}), /does not match/);
    }
  }
});

test("CONTRACT-08: acknowledged deliveries stay visible and IDLE is unknown", () => {
  assert.equal(deliveryState({state:"ACKNOWLEDGED"}), "ACKNOWLEDGED");
  assert.equal(deliveryState({state:"IDLE"}), "UNKNOWN");
});

test("CONTRACT-09: discussion identity and sequence survive projection", () => {
  const preparationId = "prep_1";
  const projectTurns = discussion => normalizeDashboardState({
    workflow:{stage:"PREPARE", state:"DISCUSSING", preparationId, preparationVersion:1},
    preparation:{preparationId, version:1, discussion},
  }).preparation.discussion;
  const turns = ["USER","WEB_DESIGNER","USER","WEB_DESIGNER"].map((actor, i) => ({
    actor, turnId:"t"+i, preparationId, sequence:i+1, content:"turn "+i,
    deliveryId:actor === "USER" ? null : "d"+i,
  }));
  assert.deepEqual(projectTurns(turns), turns);
  for (const invalid of [{sequence:1}, {turnId:"t0"}, {preparationId:"other"}, {deliveryId:null}]) {
    assert.throws(() => projectTurns([turns[0], {...turns[1], ...invalid}]), /DiscussionTurn/);
  }
});

test("CONTRACT-10: only the active delivery is reserved and concurrent replies cannot replace it", async t => {
  const f = fixture(t);
  const submit = f.web.submitTurn;
  const gate = Promise.withResolvers(), entered = Promise.withResolvers();
  f.web.submitTurn = async input => { entered.resolve(input.turnId); await gate.promise; return submit(input); };
  const start = await f.start();
  try {
    const id = start.webSession.activeDeliveryId;
    assert.ok(id);
    assert.equal(await entered.promise, id);
    assert.equal(start.deliveries.filter(d => d.deliveryId === id).length, 1);
    assert.equal(f.service.capabilities().includes("preparation.reply"), false);
    await assert.rejects(f.service.execute("preparation.reply", {requestId:"concurrent", content:"other",
      preparationId:start.preparationId, expectedVersion:f.service.snapshot().version}), {code:"PREPARATION_CONFLICT"});
    const active = f.service.snapshot();
    assert.equal(active.webSession.activeDeliveryId, id);
    assert.deepEqual(active.deliveries.map(d => d.deliveryId), [id]);
  } finally {
    gate.resolve();
    await f.service.waitForLocalDeliveryIdle(start.preparationId);
  }
  assert.ok(f.service.capabilities().includes("preparation.reply"));
  assert.equal(f.prompts.length, 1);
});

test("CONTRACT-11: acknowledged delivery records remain after active pointer is cleared", async t => {
  const f = fixture(t);
  const ack = f.web.acknowledgeDelivery;
  const calls = [];
  f.web.acknowledgeDelivery = async input => {
    const current = f.service.snapshot();
    calls.push(input.turnId);
    assert.equal(input.turnId, current.webSession.activeDeliveryId);
    assert.equal(current.deliveries.find(d => d.deliveryId === input.turnId).processingState, "ACK_PENDING");
    return ack(input);
  };
  const start = await f.start();
  const id = start.webSession.activeDeliveryId;
  assert.ok(id);
  await f.service.waitForLocalDeliveryIdle(start.preparationId);
  const saved = f.service.snapshot();
  assert.deepEqual(calls, [id], "ACK must target the original delivery exactly once");
  assert.equal(saved.preparationId, start.preparationId);
  assert.equal(saved.deliveries[0].state, "ACKNOWLEDGED", saved.error?.code);
  assert.ok(f.service.capabilities().includes("preparation.reply"));
  assert.equal(saved.webSession.activeDeliveryId, null);
  f.restart();
  const restored = f.service.snapshot();
  assert.equal(restored.preparationId, start.preparationId);
  assert.equal(restored.webSession.activeDeliveryId, null);
  assert.deepEqual(restored.deliveries.map(d => d.deliveryId), [id]);
  const [delivery] = restored.deliveries;
  assert.equal(delivery.state, "ACKNOWLEDGED");
  assert.equal(delivery.processingState, "COMPLETE");
  assert.ok(delivery.response.rawText.length > 0);
  assert.equal(delivery.response.rawText, saved.deliveries[0].response.rawText);
  assert.deepEqual(restored.discussion.filter(t => t.actor === "WEB_DESIGNER").map(t => t.deliveryId), [id]);
  assert.deepEqual(calls, [id]);
  assert.equal(f.prompts.length, 1);
});

test("CONTRACT-12: source forbids silent automatic resend after timeout or ambiguous delivery", async () => {
  const app = await source("app.js");
  assert.match(app, /자동 재전송하지 않습니다|UNKNOWN_RESULT|requestId/);
  assert.doesNotMatch(app, /(?:AMBIGUOUS|TimeoutError)[\s\S]{0,500}(?:delivery\.retry|run\.retry|proposeRequirements\s*\()/);
});

test("CONTRACT-13: preparation mutations use preparationVersion instead of run.version", async () => {
  const app = await source("app.js");
  assert.match(app, /preparationVersion/);
  assert.match(app, /expectedVersion/);
});

test("CONTRACT-14: repository preparation is reachable only from approval path", async () => {
  const app = await source("app.js");
  const legacyPrepareCalls = [...app.matchAll(/\/api\/project\/prepare/g)];
  assert.equal(legacyPrepareCalls.length, 0, "legacy client-side repository prepare endpoint must be removed");
});

test("CONTRACT-15: workflow can be rendered from canonical server state without showStart", async () => {
  const app = await source("app.js");
  assert.doesNotMatch(app, /\blet[^\n]*\bshowStart\b/);
  assert.match(app, /workflow\.stage/);
});
