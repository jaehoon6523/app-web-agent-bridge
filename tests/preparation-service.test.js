import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { isValidRequirementsProposal } from "../src/orchestration/invalid-preparation-abandonment.js";
import os from "node:os";
import path from "node:path";
import { workflowForRun } from "../src/orchestration/preparation-service.js";
import { normalizeDashboardState } from "../public/dashboard-model.js";
import { fixture, settled } from "./helpers/preparation-service-fixture.js";

function createDirectoryAlias(target, alias) {
  try { fs.symlinkSync(target, alias, process.platform === "win32" ? "junction" : "dir"); }
  catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    execFileSync(process.env.ComSpec || process.env.COMSPEC || "cmd.exe",
      ["/d", "/v:off", "/s", "/c", "mklink /J %BRIDGE_JUNCTION_LINK% %BRIDGE_JUNCTION_TARGET%"],
      { windowsHide:true, stdio:"pipe", env:{ ...process.env,
        BRIDGE_JUNCTION_LINK:`"${alias}"`, BRIDGE_JUNCTION_TARGET:`"${target}"` } });
  }
  const canonicalPath = value => {
    const resolved = path.normalize(fs.realpathSync.native(value));
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  assert.equal(canonicalPath(alias), canonicalPath(target));
}
test("Windows EPERM junction fallback resolves an alias in a spaced path", { skip:process.platform !== "win32" }, t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "junction fallback with spaces-"));
  t.after(() => fs.rmSync(directory, { recursive:true, force:true }));
  const target = path.join(directory, "target directory");
  const alias = path.join(directory, "project alias");
  fs.mkdirSync(target);
  const symlink = t.mock.method(fs, "symlinkSync", () => { throw Object.assign(new Error("forced EPERM"), { code:"EPERM" }); });

  createDirectoryAlias(target, alias);

  assert.equal(symlink.mock.callCount(), 1);
  assert.equal(fs.statSync(alias).isDirectory(), true);
});
test("follow-up accepts the raw APPLIED stage from production findRun and keeps a new approval boundary", async (t) => {
  const f = fixture(t);
  f.runs.set("applied-1", { runId:"applied-1", stage:"APPLIED", projectRef:{ targetRoot:f.root },
    objective:"첫 인사", candidate:{ candidateId:"candidate-1" },
    requirements:{ items:[{ statement:"인사 표시", acceptanceCriteria:"화면에 표시" }] } });
  await f.service.execute("preparation.start", { requestId:"follow-up", objective:"인사를 바꿔줘",
    targetRoot:f.root, conversationUrl:"https://chatgpt.com/c/test", followUpRunId:"applied-1" });
  await settled(f.service);
  assert.equal(f.service.current.followUp.runId, "applied-1");
  assert.equal(f.service.current.agreement.status, "DISCUSSING");
  assert.match(f.prompts[0], /이전 적용 작업/u);
  assert.match(f.prompts[0], /인사 표시/u);
  assert.match(f.prompts[0], /이전 요구사항·승인·감사 PASS는 새 작업에 적용되지 않는다/u);
  f.restart();
  assert.equal(f.service.current.followUp.candidateId, "candidate-1");
});
test("follow-up accepts a saved project alias without inheriting prior approval", async (t) => {
  const f = fixture(t);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "follow-up-alias-"));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const alias = path.join(directory, "project");
  createDirectoryAlias(f.root, alias);
  f.runs.set("applied-alias", {runId:"applied-alias", stage:"APPLIED", projectRef:{targetRoot:alias},
    objective:"previous task", requirements:{items:[]}});
  await f.service.execute("preparation.start", {requestId:"follow-up-alias", objective:"next task",
    targetRoot:f.root, conversationUrl:"https://chatgpt.com/c/test", followUpRunId:"applied-alias"});
  await settled(f.service);
  assert.equal(f.service.current.followUp.runId, "applied-alias");
  assert.equal(f.service.current.agreement.status, "DISCUSSING");
  assert.equal(f.service.current.resultingRunId, null);
  f.restart();
  assert.equal(f.service.current.followUp.runId, "applied-alias");
});

test("follow-up rejects unavailable, unfinished, and different-folder tasks before web dispatch", async (t) => {
  const f = fixture(t);
  const attempt = (id, requestId) => f.service.execute("preparation.start", { requestId,
    objective:"다음 작업", targetRoot:f.root, conversationUrl:"https://chatgpt.com/c/test", followUpRunId:id });
  await assert.rejects(attempt("deleted", "deleted"), { code:"FOLLOW_UP_UNAVAILABLE" });
  f.runs.set("pending", { runId:"pending", phase:"AWAITING_APPLY", projectRef:{ targetRoot:f.root } });
  await assert.rejects(attempt("pending", "pending"), { code:"FOLLOW_UP_UNAVAILABLE" });
  f.runs.set("other", { runId:"other", phase:"APPLIED", projectRef:{ targetRoot:"/another-project" } });
  await assert.rejects(attempt("other", "other"), { code:"FOLLOW_UP_PROJECT_MISMATCH" });
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "follow-up-other-"));
  t.after(() => fs.rmSync(other, {recursive:true, force:true}));
  f.runs.set("existing-other", {runId:"existing-other", stage:"APPLIED", projectRef:{targetRoot:other}});
  await assert.rejects(attempt("existing-other", "existing-other"), {code:"FOLLOW_UP_PROJECT_MISMATCH"});
  assert.equal(f.service.current, null);
  assert.equal(f.prompts.length, 0);
});

test("reviewer provider choices are validated and persist with the preparation", async (t) => {
  const f = fixture(t);
  const reviewers = {
    JUDGE:{ provider:"CLAUDE_WEB" },
    CRITIC:{ provider:"CHATGPT_WEB" },
  };
  await f.service.execute("preparation.start", {
    requestId:"reviewer-providers",
    objective:"provider 선택 보존",
    targetRoot:f.root,
    conversationUrl:"https://chatgpt.com/c/test",
    reviewers,
  });
  assert.deepEqual(f.service.current.reviewers, reviewers);
  await settled(f.service);
  f.restart();
  assert.deepEqual(f.service.current.reviewers, reviewers);

  const invalid = fixture(t);
  await assert.rejects(invalid.service.execute("preparation.start", {
    requestId:"reviewer-provider-invalid",
    objective:"잘못된 provider 거부",
    targetRoot:invalid.root,
    conversationUrl:"https://chatgpt.com/c/test",
    reviewers:{ JUDGE:{ provider:"CHATGPT_WEB" }, CRITIC:{ provider:"UNKNOWN_WEB" } },
  }), (error) => error.code === "INVALID_REVIEWER_CONFIGURATION");
});

test("unresolved delivery can be explicitly discarded with confirmations and remains auditable", async (t) => {
  const f = fixture(t);
  f.ackFailure(true); await f.start(); await settled(f.service);
  const before = f.service.current;
  const deliveryId = before.webSession.activeDeliveryId;
  f.web.inspectDelivery = async () => ({ currentDeliveryId: deliveryId, sessionId: before.webSession.sessionId,
    runId: before.preparationId, conversationUrl: before.webSession.conversationUrl, conversationId: before.webSession.conversationId });
  const confirmation = { unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true, reason: "Original conversation is unavailable." };
  await assert.rejects(f.command("preparation.discard", { ...confirmation, deliveryId:"previous-delivery" }),
    {code:"DELIVERY_RECOVERY_MISMATCH"});
  assert.equal(f.discarded, null);
  assert.equal(f.service.current.webSession.activeDeliveryId, deliveryId);
  await f.command("preparation.discard", { ...confirmation, deliveryId });
  const after = f.service.current;
  const delivery = after.deliveries.find((item) => item.deliveryId === deliveryId);
  assert.equal(delivery.state, "RECOVERY_DISCARDED");
  assert.equal(after.webSession.activeDeliveryId, null);
  assert.equal(after.lifecycle, "ABANDONED");
  assert.equal(after.recovery.kind, "RECOVERY_DISCARDED");
  assert.equal(after.recovery.evidence.conversationUrl, before.webSession.conversationUrl);
  assert.equal(f.discarded.runId, before.preparationId);
  assert.equal(f.discarded.conversationUrl, before.webSession.conversationUrl);
  assert.ok(after.recovery.at);
});

test("discard refuses a delivery owned by a different extension preparation", async (t) => {
  const f = fixture(t);
  f.ackFailure(true); await f.start(); await settled(f.service);
  const before = f.service.current;
  f.web.inspectDelivery = async () => ({ currentDeliveryId: "delivery-other", sessionId: "session-other", runId: "run-other" });
  await assert.rejects(
    f.command("preparation.discard", { deliveryId:before.webSession.activeDeliveryId, unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true, reason: "Check ownership." }),
    (error) => error.code === "DELIVERY_RECOVERY_MISMATCH",
  );
  assert.equal(f.discarded, null);
  assert.equal(f.service.current.webSession.activeDeliveryId, before.webSession.activeDeliveryId);
});

test("discard rechecks the preparation version after observing the extension", async (t) => {
  const f = fixture(t);
  f.ackFailure(true); await f.start(); await settled(f.service);
  const context = f.service.current, session = context.webSession;
  f.web.inspectDelivery = async () => {
    await f.service.touch(context);
    return {currentDeliveryId:session.activeDeliveryId,sessionId:session.sessionId,
      runId:context.preparationId,conversationUrl:session.conversationUrl};
  };
  await assert.rejects(f.command("preparation.discard", {deliveryId:session.activeDeliveryId,
    unresolvedResultConfirmed:true,noAutomaticResendConfirmed:true,reason:"Checked the original conversation"}),
  {code:"PREPARATION_VERSION_CONFLICT"});
  assert.equal(f.discarded,null);
  assert.equal(context.lifecycle,"ACTIVE");
});

test("a missing extension record cannot be treated as an already confirmed preparation discard", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const context = f.service.current, deliveryId = context.webSession.activeDeliveryId;
  f.web.inspectDelivery = async () => ({ currentDeliveryId: null, sessionId: context.webSession.sessionId,
    runId: context.preparationId, conversationUrl: context.webSession.conversationUrl });
  await assert.rejects(f.command("preparation.discard", { deliveryId, unresolvedResultConfirmed: true,
    noAutomaticResendConfirmed: true, reason: "Checked the original conversation" }), { code: "DELIVERY_RECOVERY_MISMATCH" });
  assert.equal(context.webSession.activeDeliveryId, deliveryId); assert.equal(f.discarded, null);
});

test("a missing extension pointer cannot finish a durable preparation without a confirmed ACK", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const context = f.service.current, session = context.webSession, deliveryId = session.activeDeliveryId;
  f.observe({ currentDeliveryId: null });
  let acks = 0;
  f.web.acknowledgeDelivery = async () => { acks++; throw Object.assign(new Error("No exact ACK receipt"), { code:"DELIVERY_ACK_MISMATCH" }); };
  await assert.rejects(f.command("web.reconcile", { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId }), { code: "DELIVERY_ACK_MISMATCH" });
  assert.equal(acks, 1); assert.equal(context.webSession.activeDeliveryId, deliveryId);
  assert.ok(context.deliveries.find(item => item.deliveryId === deliveryId).response);
});

test("a stalled exact content job can be explicitly stopped without a generating indicator or an ACK", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const context = f.service.current, session = context.webSession, deliveryId = session.activeDeliveryId;
  const delivery = context.deliveries.find(item => item.deliveryId === deliveryId);
  delivery.response = null; delivery.validation = {}; delivery.processingState = "RECOVERY_REQUIRED";
  const input = { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId };
  f.observe({ pageBusy: true, generating: false, activeRequestId: "another-job" });
  await f.command("web.inspect", input); assert.equal(context.diagnostics.canStop, false);
  f.observe({ pageBusy: true, generating: false, activeRequestId: deliveryId });
  await f.command("web.inspect", input); assert.equal(context.diagnostics.canStop, true);
  f.web.stopDelivery = async expected => {
    assert.equal(expected.currentDeliveryId, deliveryId);
    f.observe({ pageBusy: false, generating: false, activeRequestId: null });
    return f.web.inspectDelivery();
  };
  await f.command("web.stop", input);
  assert.equal(session.activeDeliveryId, deliveryId); assert.equal(context.diagnostics.canRecover, true);
  assert.equal(delivery.stopped, true); assert.ok(!f.service.capabilities().includes("preparation.cancel"));
  assert.equal(f.discarded, null);
});

test("stopping an unvalidated preparation delivery does not authorize a cancellation ACK", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const context = f.service.current, delivery = context.deliveries.find(item => item.deliveryId === context.webSession.activeDeliveryId);
  delete delivery.response; delivery.validation = {}; delivery.stopped = true;
  context.diagnostics = { canRecover: true };
  let acks = 0; f.web.acknowledgeDelivery = async () => { acks++; };
  assert.ok(!f.service.capabilities().includes("preparation.cancel"));
  await assert.rejects(f.command("preparation.cancel"));
  assert.equal(acks, 0); assert.equal(context.webSession.activeDeliveryId, delivery.deliveryId);
});

test("root bootstrap timeout discard uses the canonical preparation and session identity", async (t) => {
  const f = fixture(t);
  f.ackFailure(true);
  await f.service.execute("preparation.start", { requestId: "start-root-discard",
    objective: "안녕", targetRoot: f.root, conversationUrl: "https://chatgpt.com/" });
  await settled(f.service);
  const context = f.service.current;
  const delivery = context.deliveries.find((item) => item.deliveryId === context.webSession.activeDeliveryId);
  f.web.inspectDelivery = async () => ({ currentDeliveryId: delivery.deliveryId, sessionId: context.webSession.sessionId,
    runId: context.preparationId, conversationUrl: "https://chatgpt.com/", conversationId: null });
  context.state = "RECOVERY_REQUIRED";
  context.error = { code: "NEW_CONVERSATION_TIMEOUT", message: "Conversation URL was not created.", details: null };
  context.webSession.bindingState = "RECOVERY_REQUIRED";
  context.webSession.conversationUrl = "https://chatgpt.com/";
  context.webSession.conversationId = null;
  delivery.state = "RECOVERY_REQUIRED";
  delete delivery.runId;
  delete delivery.conversationUrl;
  await f.command("preparation.discard", { deliveryId:delivery.deliveryId, unresolvedResultConfirmed: true,
    noAutomaticResendConfirmed: true, reason: "No ChatGPT response was observed." });
  assert.equal(f.discarded.currentDeliveryId, delivery.deliveryId);
  assert.equal(f.discarded.sessionId, context.webSession.sessionId);
  assert.equal(f.discarded.runId, context.preparationId);
  assert.equal(f.discarded.conversationUrl, "https://chatgpt.com/");
  assert.equal(f.discarded.conversationId, null);
  assert.equal(context.lifecycle, "ABANDONED");
});
test("start returns server identity before dispatch; question-only reply retains session and discussion", async (t) => {
  const f = fixture(t), first = await f.start();
  assert.equal(f.calls.length, 0);
  assert.equal(first.state, "INITIALIZING");
  assert.equal(first.objective, "  아무거나\n");
  assert.equal(first.deliveries[0].state, "RESERVED");
  await settled(f.service);
  assert.ok(f.prompts[0].includes(first.objective));
  assert.ok(!f.prompts[0].includes(first.preparationId));
  assert.doesNotMatch(f.prompts[0], /JSON packet 문자열|이스케이프|기존 준비 문맥/u);
  assert.doesNotMatch(f.prompts[0], /(?:^|\n)(?:답변시작|답변끝|CONTROLLER_PACKET_BEGIN|CONTROLLER_PACKET_END)(?:\n|$)/u);
  const example = f.prompts[0].split("\n").at(-1);
  const proposal = JSON.parse(example);
  assert.equal(isValidRequirementsProposal(proposal), true);
  assert.match(proposal.items[0].acceptanceCriteria, /^입력: .+ → 기대 출력: .+/u);
  assert.equal(f.service.current.state, "DISCUSSING");
  assert.equal(f.service.current.agreement.requirements.length, 0);
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
  const currentVersion = f.service.current.version;
  await assert.rejects(f.service.execute("preparation.reply", {
    requestId:"stale-reply", preparationId:first.preparationId, expectedVersion:currentVersion - 1, content:"old question",
  }), {code:"PREPARATION_VERSION_CONFLICT"});
  assert.equal(f.service.current.version, currentVersion);
  await f.command("preparation.reply", { content: "채팅" }); await settled(f.service);
  assert.equal(new Set(f.calls).size, 1);
  assert.equal(f.service.current.state, "AGREEMENT_READY");
  assert.deepEqual(f.service.current.discussion.map((turn) => turn.sequence), [1, 2, 3, 4]);
  assert.equal(fs.existsSync(path.join(f.root, ".git")), false);
});

test("ChatGPT start page bootstraps a newly created exact conversation", async (t) => {
  const f = fixture(t);
  const resume = f.web.resume;
  let rootFocus = null;
  f.web.resume = async (input) => {
    rootFocus = input.focus;
    return resume(input);
  };
  const first = await f.service.execute("preparation.start", {
    requestId: "start-root", objective: "아무거나", targetRoot: f.root,
    conversationUrl: "https://chatgpt.com/", autoApproveOnReady: true,
  });
  assert.equal(first.conversationUrl, "https://chatgpt.com/");
  assert.equal(first.autoApproveOnReady, true);
  assert.equal(first.webSession.conversationUrl, null);
  await settled(f.service);
  assert.equal(rootFocus, true);
  assert.equal(f.service.current.state, "DISCUSSING");
  assert.equal(f.service.current.conversationUrl, "https://chatgpt.com/c/new-conversation");
  assert.equal(f.service.current.webSession.conversationId, "new-conversation");
  assert.equal(f.service.current.autoApproveOnReady, true);
});

test("confirmed project conversation persists and is reused only for its exact folder and URL", async (t) => {
  const f = fixture(t);
  const first = await f.service.execute("preparation.start", {
    requestId:"project-first", objective:"첫 작업", targetRoot:f.root, conversationUrl:"https://chatgpt.com/",
  });
  await settled(f.service);
  const savedUrl = f.service.current.conversationUrl;
  assert.equal(savedUrl, "https://chatgpt.com/c/new-conversation");
  assert.equal(f.service.data.projectConversations[f.root].conversationUrl, savedUrl);
  await f.command("preparation.cancel");
  f.restart();
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "project-chat-other-"));
  t.after(() => fs.rmSync(other, { recursive:true, force:true }));
  const reuse = (requestId, targetRoot, conversationUrl) => f.service.execute("preparation.start", {
    requestId, objective:"다음 작업", targetRoot, conversationUrl, reuseProjectConversation:true,
  });
  await assert.rejects(reuse("wrong-folder", other, savedUrl), { code:"PROJECT_CONVERSATION_UNAVAILABLE" });
  await assert.rejects(reuse("wrong-url", f.root, "https://chatgpt.com/"), { code:"PROJECT_CONVERSATION_CHANGED" });
  const next = await reuse("project-next", f.root, savedUrl);
  assert.equal(next.projectConversationSource, first.preparationId);
  assert.equal(next.conversationUrl, savedUrl);
  assert.equal(next.webSession.conversationId, "new-conversation");
  assert.equal(f.calls.length, 1, "No second Web turn is sent before exact binding succeeds");
  await settled(f.service);
  assert.match(f.prompts.at(-1), /이전 승인·완료 기준·후보·적용 권한은 새 작업으로 승계되지 않는다/);
});

test("a recovery-required preparation blocks a new root and remains visible after restart", async (t) => {
  const f = fixture(t);
  const submitTurn = f.web.submitTurn;
  f.web.submitTurn = async (input) => {
    await submitTurn(input);
    throw Object.assign(new Error("lost response"), { code: "MANUAL_INTERVENTION_DETECTED" });
  };
  await f.service.execute("preparation.start", {
    requestId: "start-old", objective: "old", targetRoot: f.root, conversationUrl: "https://chatgpt.com/",
  });
  await settled(f.service);
  const old = f.service.current;
  assert.equal(old.state, "RECOVERY_REQUIRED");
  const oldDeliveryId = old.webSession.activeDeliveryId;
  const input = {
    requestId: "start-new", objective: "new", targetRoot: f.root, conversationUrl: "https://chatgpt.com/",
  };
  await assert.rejects(f.service.execute("preparation.start", input), {code:"PREPARATION_CONFLICT"});
  f.restart();
  const restoredVersion = f.service.current.version;
  assert.ok(restoredVersion >= old.version);
  await assert.rejects(f.service.execute("preparation.start", {...input,requestId:"after-restart"}), {code:"PREPARATION_CONFLICT"});
  const snapshot = await f.service.project({runs:[],run:null,commandCapabilities:[]});
  assert.deepEqual(snapshot.activePreparation,{preparationId:old.preparationId,version:restoredVersion});
  assert.equal(snapshot.preparation.webSession.activeDeliveryId, oldDeliveryId);
  assert.ok(!snapshot.commandCapabilities.includes("preparation.start"));
  assert.equal(Object.keys(f.service.data.contexts).length, 1);
  assert.equal(f.discarded, null);
});

test("legacy active owners remain visible when currentId points to settled history", async (t) => {
  const f = fixture(t);
  await f.start(); await settled(f.service);
  const owner = f.service.current;
  f.service.data.contexts.history = {...owner, preparationId:"history", lifecycle:"COMPLETED"};
  f.service.data.currentId = "history";
  await f.service.save();
  f.restart();
  assert.equal(f.service.busy, true);
  assert.equal(f.service.current.preparationId, owner.preparationId);
  await f.command("preparation.cancel", {expectedVersion:owner.version});
  const next = await f.start({requestId:"next-after-cancel"});
  assert.notEqual(next.preparationId, owner.preparationId);
});

test("cross-session active-delivery block is classified as stale extension runtime", async (t) => {
  const f = fixture(t);
  let sent = 0;
  f.web.resume = async ({ binding }) => {
    assert.ok(binding.sessionId.startsWith("web_prep_"));
    assert.ok(binding.runId.startsWith("prep_"));
    throw Object.assign(
      new Error("A different Web session cannot replace a persisted binding during an active delivery."),
      {
        code: "REBIND_DURING_ACTIVE_DELIVERY",
        details: {
          currentDeliveryId: "delivery-old",
          sessionId: "web_prep_old",
          runId: "prep_old",
          conversationUrl: "https://chatgpt.com/",
          bindingStatus: "AMBIGUOUS",
          extensionBusy: false,
          pageReachable: false,
        },
      },
    );
  };
  f.web.submitTurn = async () => {
    sent += 1;
    throw new Error("unexpected send");
  };
  await f.service.execute("preparation.start", {
    requestId: "stale-extension-runtime",
    objective: "new",
    targetRoot: f.root,
    conversationUrl: "https://chatgpt.com/",
  });
  await settled(f.service);
  const context = f.service.current;
  assert.equal(context.state, "WEB_BLOCKED");
  assert.equal(context.lifecycle, "ACTIVE");
  assert.equal(context.webSession.activeDeliveryId, context.deliveries.at(-1).deliveryId);
  assert.equal(context.error.code, "EXTENSION_RUNTIME_STALE");
  assert.equal(context.error.details.originalCode, "REBIND_DURING_ACTIVE_DELIVERY");
  assert.equal(context.error.details.expectedSessionId, context.webSession.sessionId);
  assert.equal(context.error.details.expectedRunId, context.preparationId);
  assert.equal(context.error.details.blockingSessionId, "web_prep_old");
  assert.equal(context.error.details.blockingRunId, "prep_old");
  assert.equal(context.error.details.currentDeliveryId, "delivery-old");
  assert.equal(context.error.details.reloadRequired, true);
  assert.equal(sent, 0);
});

test("connection must succeed before entering preparation; absent tab never sends or enables approval", async (t) => {
  const f = fixture(t);
  const connecting = Promise.withResolvers();
  let rejectConnection, sent = 0;
  f.web.resume = ({ focus }) => {
    assert.equal(focus, false);
    return new Promise((resolve, reject) => { rejectConnection = reject; connecting.resolve(); });
  };
  f.web.submitTurn = async () => { sent++; throw new Error("unexpected send"); };
  await f.start(); await connecting.promise;
  const snapshot = { runs: [], run: null, commandCapabilities: [] };
  const pending = await f.service.project(snapshot);
  assert.equal(pending.workflow.stage, "START");
  assert.equal(pending.workflow.state, "CONNECTING_WEB");
  rejectConnection(Object.assign(new Error("Conversation tab missing"), { code: "NEEDS_REBIND" }));
  await settled(f.service);
  const failed = await f.service.project(snapshot);
  assert.equal(failed.workflow.stage, "START");
  assert.equal(failed.workflow.state, "WEB_BLOCKED");
  assert.equal(failed.preparation.state, "WEB_BLOCKED");
  assert.equal(sent, 0);
  assert.ok(!failed.commandCapabilities.includes("preparation.start"));
  assert.ok(failed.commandCapabilities.includes("preparation.cancel"));
  assert.ok(!failed.commandCapabilities.includes("preparation.approve"));
});

test("preparation closes an owned tab only after durable ACK and closure, then can reopen the saved conversation", async (t) => {
  const f = fixture(t), ack = f.web.acknowledgeDelivery, resume = f.web.resume;
  const closes = [], resumes = [];
  f.web.acknowledgeDelivery = async input => ({...await ack(input), bridgeOwnedPreparationTab:true});
  f.web.closePreparationTab = async (target) => {
    const persisted = JSON.parse(f.service.db.prepare("SELECT json FROM preparation_state WHERE id=1").get().json);
    assert.equal(persisted.contexts[target.runId].lifecycle, "ABANDONED");
    assert.equal(persisted.contexts[target.runId].deliveries[0].state, "ACKNOWLEDGED");
    closes.push(target);
    return { status:"CLOSED", tabId:target.tabId };
  };
  await f.start();
  await settled(f.service);
  const first = f.service.snapshot();
  assert.deepEqual(closes, []);
  await f.command("preparation.cancel");
  assert.equal(closes[0].deliveryId, first.deliveries[0].deliveryId);
  assert.equal(f.service.current.tabCleanup.status, "CLOSED");
  f.web.resume = async (request) => { resumes.push(request); return resume(request); };
  await f.start({ requestId:"reopen", conversationUrl:first.conversationUrl, reuseProjectConversation:true });
  await settled(f.service);
  assert.equal(resumes[0].openSavedConversation, true);
  assert.equal(resumes[0].binding.conversationUrl, first.conversationUrl);
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
});

for (const owned of [true, false]) {
  test(`queued preparation cancellation follows only the saved ACK (owned tab: ${owned})`, async (t) => {
    const f = fixture(t), acknowledge = f.web.acknowledgeDelivery, closes = [];
    f.web.acknowledgeDelivery = async input => ({...await acknowledge(input), bridgeOwnedPreparationTab:owned});
    f.web.closePreparationTab = async (target) => {
      const persisted = JSON.parse(f.service.db.prepare("SELECT json FROM preparation_state WHERE id=1").get().json);
      const saved = persisted.contexts[target.runId];
      assert.equal(saved.lifecycle, "ABANDONED");
      assert.equal(saved.deliveries[0].processingState, "COMPLETE");
      closes.push(target.deliveryId);
      return {status:"CLOSED"};
    };
    f.ackFailure(true);
    await f.start();
    await settled(f.service);
    const {sessionId, conversationId, conversationUrl, activeDeliveryId:deliveryId} = f.service.current.webSession;
    const original = f.service.current.deliveries[0].response.rawText;
    await f.command("preparation.cancel");
    assert.equal(f.service.current.lifecycle, "ACTIVE");
    assert.ok(f.service.current.deliveries[0].cancelRequestedAt);
    assert.equal(f.service.current.webSession.activeDeliveryId, deliveryId);
    assert.equal(closes.length, 0);
    f.restart();
    const input = {sessionId, conversationId, conversationUrl, deliveryId};
    await assert.rejects(f.command("web.reconcile", {...input, deliveryId:"another-delivery"}), {code:"DELIVERY_RECOVERY_MISMATCH"});
    f.observe({currentDeliveryId:"another-delivery"});
    await assert.rejects(f.command("web.reconcile", input), {code:"COMPLETION_EVIDENCE_MISMATCH"});
    assert.equal(f.service.current.lifecycle, "ACTIVE");
    assert.equal(closes.length, 0);
    f.observe({});
    f.ackFailure(false);
    await f.command("web.reconcile", input);
    assert.equal(f.service.current.lifecycle, "ABANDONED");
    assert.equal(f.service.current.deliveries[0].response.rawText, original);
    assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
    assert.equal(f.prompts.length, 1);
    assert.equal(f.runs.size, 0);
    assert.deepEqual(closes, owned ? [deliveryId] : []);
  });
}

test("a root document change during creation and load rechecks the tab and acknowledges the same delivery", async (t) => {
  const f = fixture(t), resume = f.web.resume;
  const bindings = [];
  f.web.resume = async (input) => {
    bindings.push(input);
    if (bindings.length <= 2) throw Object.assign(new Error("initial document changed"), {
      code:"WEB_DOCUMENT_CHANGED", details:{ flow:"ROOT_BOOTSTRAP_V2", stage:bindings.length === 1 ? "CREATE" : "LOAD" },
    });
    return resume(input);
  };
  const started = await f.start({ conversationUrl:"https://chatgpt.com/" });
  await settled(f.service);
  const prepared = f.service.snapshot();
  assert.deepEqual(bindings.map(item => item.createNewConversation), [true, false, false]);
  assert.deepEqual(bindings[1].binding, bindings[0].binding);
  assert.equal(f.prompts.length, 1);
  assert.equal(prepared.deliveries.length, 1);
  assert.equal(prepared.deliveries[0].deliveryId, started.deliveries[0].deliveryId);
  assert.equal(prepared.deliveries[0].tabRecheck.stage, "CREATE");
  assert.equal(prepared.deliveries[0].tabRecheck.attempts, 2);
  assert.equal(prepared.deliveries[0].state, "ACKNOWLEDGED");
  assert.equal(prepared.lifecycle, "ACTIVE");
  f.restart();
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
});

for (const browserDispatchStarted of [false, true, undefined]) {
  test(`document changes reported by the prompt retry only with explicit no-dispatch evidence (${browserDispatchStarted})`, async (t) => {
    const f = fixture(t), resume = f.web.resume, submitTurn = f.web.submitTurn;
    const bindings = [], deliveries = [];
    f.web.resume = async (input) => { bindings.push(input); return resume(input); };
    f.web.submitTurn = async (input) => {
      deliveries.push(input.turnId);
      if (deliveries.length === 1) return { completion:Promise.reject(Object.assign(new Error("document changed"), {
        code:"WEB_DOCUMENT_CHANGED", details:{ browserDispatchStarted },
      })) };
      return submitTurn(input);
    };
    await f.start({ conversationUrl:"https://chatgpt.com/" });
    await settled(f.service);
    const [delivery] = f.service.current.deliveries;
    if (browserDispatchStarted === false) {
      assert.deepEqual(deliveries, [delivery.deliveryId, delivery.deliveryId]);
      assert.equal(bindings[1].binding.conversationUrl, null);
      assert.equal(bindings[1].binding.documentId, null);
      assert.equal(bindings[1].createNewConversation, false);
      assert.equal(delivery.state, "ACKNOWLEDGED");
      assert.equal(f.prompts.length, 1);
    } else {
      assert.equal(bindings.length, 1);
      assert.equal(deliveries.length, 1);
      assert.equal(delivery.state, "RECOVERY_REQUIRED");
      assert.equal(delivery.tabRecheck, undefined);
    }
  });
}

test("exhausted tab rechecks preserve the unsent delivery for an explicit continuation", async (t) => {
  const f = fixture(t), creation = [], resume = f.web.resume;
  f.web.resume = async ({ createNewConversation }) => {
    creation.push(createNewConversation);
    throw Object.assign(new Error("document changed"), { code:"WEB_DOCUMENT_CHANGED" });
  };
  await f.start({ conversationUrl:"https://chatgpt.com/" });
  await settled(f.service);
  assert.deepEqual(creation, [true, false, false, false]);
  assert.equal(f.prompts.length, 0);
  assert.equal(f.service.current.state, "WEB_BLOCKED");
  assert.equal(f.service.current.deliveries[0].unsent, true);
  const { sessionId, conversationId, conversationUrl, activeDeliveryId } = f.service.current.webSession;
  f.web.resume = async (input) => { creation.push(input.createNewConversation); return resume(input); };
  await f.command("web.reconcile", { sessionId, conversationId, conversationUrl, deliveryId:activeDeliveryId });
  await settled(f.service);
  assert.deepEqual(creation, [true, false, false, false, false]);
  assert.equal(f.service.current.deliveries[0].deliveryId, activeDeliveryId);
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
  assert.equal(f.prompts.length, 1);
});

test("composer failure stays visible across restart and requires local cancellation before a new start", async (t) => {
  const f = fixture(t), errors = [];
  t.mock.method(console, "error", (...args) => errors.push(args));
  let resumes = 0, inspections = 0, acks = 0, discards = 0;
  const details = { flow: "ROOT_BOOTSTRAP_V2", stage: "LOAD", extensionVersion: "0.2.2", tabId: 19 };
  f.web.resume = async () => {
    resumes++;
    throw Object.assign(new Error("ChatGPT composer is unavailable in the bound conversation."), {
      code: "UI_CONTRACT_CHANGED", details,
    });
  };
  f.web.inspectDelivery = async () => { inspections++; throw new Error("Unexpected inspection"); };
  f.web.acknowledgeDelivery = async () => { acks++; throw new Error("Unexpected ACK"); };
  f.web.discardDelivery = async () => { discards++; throw new Error("Unexpected discard"); };
  await f.start(); await settled(f.service);
  const before = f.service.snapshot(), deliveryId = before.deliveries[0].deliveryId;
  assert.equal(before.lifecycle, "ACTIVE");
  assert.equal(before.state, "WEB_BLOCKED");
  assert.equal(before.webSession.activeDeliveryId, deliveryId);
  assert.equal(before.deliveries[0].state, "FAILED");
  assert.equal(before.deliveries[0].unsent, true);
  assert.deepEqual(before.error.details, details);
  const [event, output] = errors.find(([name]) => name === "[bridge:preparation:failed]");
  const logged = JSON.parse(output);
  assert.equal(event, "[bridge:preparation:failed]");
  assert.equal(logged.code, "UI_CONTRACT_CHANGED");
  assert.equal(logged.stage, "LOAD");
  assert.equal(logged.deliveryId, deliveryId);
  assert.equal(logged.lifecycle, "ACTIVE");
  assert.equal(logged.browserDispatchStarted, false);
  assert.equal(logged.stack, undefined);
  assert.equal(logged.message, "Web page controls are unavailable or changed. Inspect structured page diagnostics.");
  assert.doesNotMatch(output, /composer is unavailable/u);
  f.restart();
  assert.equal(f.service.current.state, "WEB_BLOCKED");
  assert.deepEqual(f.service.current.error, before.error);
  assert.equal(f.service.current.webSession.activeDeliveryId, deliveryId);
  const projected = await f.service.project({ runs: [], run: null, commandCapabilities: [] });
  assert.deepEqual([projected.workflow.stage, projected.workflow.state], ["START", "WEB_BLOCKED"]);
  for (const command of ["preparation.start", "preparation.reply", "preparation.approve", "preparation.discard"]) {
    assert.ok(!projected.commandCapabilities.includes(command), command);
  }
  await assert.rejects(f.service.execute("preparation.start", {
    requestId: "another-start", objective: "again", targetRoot: f.root, conversationUrl: "https://chatgpt.com/",
  }), { code: "PREPARATION_CONFLICT" });
  assert.equal(f.service.current.preparationId, before.preparationId);
  f.service.available = () => false;
  assert.ok(f.service.capabilities().includes("preparation.cancel"));
  await assert.rejects(f.service.execute("preparation.cancel", {
    requestId:"stale-cancel", preparationId:before.preparationId, expectedVersion:f.service.current.version - 1,
  }), {code:"PREPARATION_VERSION_CONFLICT"});
  assert.equal(f.service.current.webSession.activeDeliveryId, deliveryId);
  await f.command("preparation.cancel");
  assert.equal(f.service.current.lifecycle, "ABANDONED");
  assert.equal(f.service.current.webSession.activeDeliveryId, null);
  assert.deepEqual(f.service.current.error.details.originalError, before.error);
  assert.equal(f.service.current.deliveries[0].cancelled, true);
  assert.deepEqual({ resumes, inspections, acks, discards, prompts: f.prompts.length }, {
    resumes: 1, inspections: 0, acks: 0, discards: 0, prompts: 0,
  });
  f.service.available = () => true;
  assert.ok(f.service.capabilities().includes("preparation.start"));
});

test("ambiguous unsent binding waits for an explicit eligible tab and then sends exactly once", async (t) => {
  const f = fixture(t);
  let resumeCalls = 0, sent = 0;
  const submitTurn = f.web.submitTurn;
  f.web.resume = async () => {
    resumeCalls++;
    throw Object.assign(new Error("Several matching tabs are open."), {
      code:"AMBIGUOUS",
      details:{ candidates:[
        { tabId:11, windowId:1, url:"https://chatgpt.com/c/test", canonicalUrl:"https://chatgpt.com/c/test", conversationId:"test" },
        { tabId:12, windowId:2, url:"https://chatgpt.com/c/test", canonicalUrl:"https://chatgpt.com/c/test", conversationId:"test" },
        { tabId:99, windowId:3, url:"https://chatgpt.com/c/other", canonicalUrl:"https://chatgpt.com/c/other", conversationId:"other" },
      ] },
    });
  };
  f.web.submitTurn = async (input) => { sent++; return submitTurn(input); };
  await f.start(); await settled(f.service);
  const blocked = f.service.current;
  assert.equal(blocked.lifecycle, "ACTIVE");
  assert.equal(blocked.state, "WEB_BLOCKED");
  assert.equal(blocked.error.code, "WEB_TAB_SELECTION_REQUIRED");
  assert.deepEqual(blocked.error.details.candidates.map((item) => item.tabId), [11, 12]);
  assert.equal(blocked.error.details.browserDispatchStarted, false);
  assert.equal(blocked.deliveries[0].state, "FAILED");
  assert.equal(blocked.webSession.activeDeliveryId, blocked.deliveries[0].deliveryId);
  assert.equal(sent, 0);
  assert.ok(f.service.capabilities().includes("web.rebind"));
  assert.ok(f.service.capabilities().includes("preparation.cancel"));
  assert.ok(!f.service.capabilities().includes("preparation.discard"));
  const session = blocked.webSession;
  await f.command("web.rebind", { sessionId:session.sessionId, conversationId:session.conversationId,
    conversationUrl:session.conversationUrl, deliveryId:session.activeDeliveryId, selectedTabId:12 });
  await settled(f.service);
  assert.equal(resumeCalls, 1, "explicit selection must not repeat ambiguous automatic discovery");
  assert.equal(sent, 1);
  assert.equal(f.service.current.state, "DISCUSSING");
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
  assert.ok(f.calls.includes("rebind:12"));
});

test("closed selected tab refreshes the unsent candidate list without automatic resend", async (t) => {
  const f = fixture(t);
  f.web.resume = async () => { throw Object.assign(new Error("Select a tab."), {
    code:"AMBIGUOUS", details:{rootTabs:[{tabId:11,windowId:2,url:"https://chatgpt.com/"}]},
  }); };
  await f.service.execute("preparation.start", {requestId:"start",objective:"test",targetRoot:f.root,conversationUrl:"https://chatgpt.com/"});
  await settled(f.service);
  const session=f.service.current.webSession, deliveryId=session.activeDeliveryId;
  const rebind=f.web.rebind;
  f.web.rebind=async()=>{throw Object.assign(new Error("Selected tab closed."),{
    code:"AMBIGUOUS",details:{browserDispatchStarted:false,originalCode:"TAB_CHANGED",
      rootTabs:[{tabId:12,windowId:2,url:"https://chatgpt.com/"},{tabId:13,url:"https://chatgpt.com/c/unrelated"}]},
  });};
  const input={sessionId:session.sessionId,conversationId:session.conversationId,
    conversationUrl:session.conversationUrl,deliveryId};
  await assert.rejects(f.command("web.rebind",{...input,selectedTabId:11}),{code:"AMBIGUOUS"});
  assert.deepEqual(f.service.current.error.details.candidates.map(tab=>tab.tabId),[12]);
  assert.equal(f.service.current.webSession.activeDeliveryId,deliveryId);
  assert.equal(f.service.current.deliveries[0].state,"FAILED");
  assert.equal(f.prompts.length,0);
  f.restart();
  assert.deepEqual(f.service.current.error.details.candidates.map(tab=>tab.tabId),[12]);
  f.web.rebind=rebind;
  await f.command("web.rebind",{...input,selectedTabId:12});
  await settled(f.service);
  assert.equal(f.prompts.length,1);
  assert.equal(f.service.current.state,"DISCUSSING");
});

test("result projection never attaches an unrelated preparation or its commands", async (t) => {
  const f = fixture(t); await f.start(); await settled(f.service);
  const run = { runId: "old-run", phase: "CANCELLED", version: 2 };
  const snapshot = { run, runs: [run], commandCapabilities: ["state.get"] };
  const selected = await f.service.project(snapshot, { runId: run.runId });
  assert.equal(selected.workflow.stage, "RESULT");
  assert.equal(selected.workflow.preparationId, null);
  assert.equal(selected.preparation, null);
  assert.deepEqual(selected.activePreparation, {
    preparationId: f.service.current.preparationId, version: f.service.current.version,
  });
  assert.deepEqual(selected.commandCapabilities, ["state.get"]);
  await f.command("preparation.cancel");
  assert.equal((await f.service.project(snapshot, { runId: run.runId })).activePreparation, null);
  const automatic = await f.service.project(snapshot);
  assert.equal(automatic.workflow.preparationId, null);
  assert.equal(automatic.preparation, null);
  assert.equal(automatic.workflow.stage, "RESULT");
  assert.deepEqual(automatic.commandCapabilities, ["state.get"]);
});

test("first response must be stored and acknowledged before preparation is shown", async (t) => {
  const f = fixture(t), submit = f.web.submitTurn;
  const waiting = Promise.withResolvers();
  let release;
  f.web.submitTurn = async (input) => {
    const handle = await submit(input);
    return { get completion() { waiting.resolve(); return new Promise(resolve => { release = async () => resolve(await handle.completion); }); } };
  };
  await f.start(); await waiting.promise;
  const snapshot = { runs: [], run: null, commandCapabilities: [] };
  const pending = await f.service.project(snapshot);
  assert.equal(pending.workflow.stage, "START");
  assert.equal(pending.workflow.state, "WAITING_WEB_RESPONSE");
  assert.equal(normalizeDashboardState(pending).workflow.state, "WAITING_WEB_RESPONSE");
  assert.equal(pending.run, null);
  assert.ok(!pending.commandCapabilities.includes("preparation.approve"));
  await release(); await settled(f.service);
  assert.equal((await f.service.project(snapshot)).workflow.stage, "PREPARE");
});

test("run transitions preserve in-progress and terminal meaning across frontend validation", () => {
  for (const [phase, stage] of [["STOPPING", "WORK"], ["HOLD", "WORK"], ["RECOVERY_REQUIRED", "WORK"],
    ["COMPLETE", "RESULT"], ["CANCELLED", "RESULT"], ["APPLIED", "RESULT"], ["APPLYING", "WORK"]]) {
    const run = { runId: "run-test", version: 1, phase, objective:"Workflow transition contract" };
    const workflow = workflowForRun(run);
    assert.equal(workflow.stage, stage);
    assert.equal(workflow.state, phase);
    assert.equal(normalizeDashboardState({ run, workflow }).workflow.stage, stage);
  }
});

test("heuristic response with a valid final controller packet is accepted", async (t) => {
  const f = fixture(t), submit = f.web.submitTurn;
  f.web.submitTurn = async (input) => {
    const handle = await submit(input);
    return { completion: handle.completion.then(response => ({ ...response, confidence: "HEURISTIC" })) };
  };
  await f.start(); await settled(f.service);
  const context = f.service.current;
  assert.equal(context.error, null);
  assert.ok(context.deliveries[0].response);
  assert.equal(context.webSession.activeDeliveryId, null);
  assert.equal(context.discussion.length, 2);
  assert.equal((await f.service.project({ runs: [], run: null, commandCapabilities: [] })).workflow.stage, "PREPARE");
  assert.ok(!f.service.capabilities().includes("preparation.approve"));
});

test("a new preparation never inspects or recovers another Web session's delivery", async (t) => {
  const f = fixture(t);
  const inspections = [];
  let recovered = 0;
  const inspect = f.web.inspectDelivery;
  f.web.inspectDelivery = async (...args) => {
    const result = await inspect(...args);
    inspections.push(result);
    return result;
  };
  f.web.recoverDelivery = async () => { recovered++; throw new Error("must not recover another session"); };
  await f.start(); await settled(f.service);
  assert.equal(recovered, 0);
  assert.ok(inspections.length > 0);
  assert.ok(inspections.every((item) => item.sessionId === f.service.current.webSession.sessionId),
    "every inspection must belong to the new preparation session");
  assert.equal(f.service.current.state, "DISCUSSING");
});
test("target is checked before approval and failed starts can close with the agreement intact", async (t) => {
  const f = fixture(t); await f.start(); await settled(f.service);
  await f.command("preparation.reply", { content:"채팅" }); await settled(f.service);
  const before = f.service.snapshot();
  f.service.checkTarget = () => { throw Object.assign(new Error("dirty"), { code:"TARGET_REPOSITORY_DIRTY" }); };
  await assert.rejects(f.command("preparation.approve"), { code:"TARGET_REPOSITORY_DIRTY" });
  assert.deepEqual(f.service.snapshot(), before);
  assert.equal(f.runs.size, 0);
  f.service.checkTarget = () => {};
  f.service.approveRun = async () => { throw new Error("start failed"); };
  await assert.rejects(f.command("preparation.approve"), /start failed/u);
  f.restart();
  const failed = f.service.snapshot();
  assert.equal(failed.state, "FAILED");
  assert.equal(failed.agreement.status, "APPROVED");
  f.runs.set(failed.reservedRunId, { runId:failed.reservedRunId });
  await assert.rejects(f.command("preparation.cancel"), { code:"PREPARATION_RUN_EXISTS" });
  f.runs.delete(failed.reservedRunId);
  const closed = await f.command("preparation.cancel");
  assert.equal(closed.lifecycle, "ABANDONED");
  assert.deepEqual(closed.agreement, failed.agreement);
  assert.deepEqual(closed.deliveries, failed.deliveries);
  assert.ok(f.service.capabilities().includes("preparation.start"));
});

test("refresh/restart restores same preparation and receipt; approval retry yields one run", async (t) => {
  const f = fixture(t); await f.start(); await settled(f.service);
  await f.command("preparation.reply", { content: "채팅" }); await settled(f.service);
  const before = f.service.snapshot(); f.restart();
  assert.deepEqual(f.service.snapshot(), before);
  const input = { requestId: "approve", preparationId: before.preparationId, expectedVersion:before.version };
  await assert.rejects(f.service.execute("preparation.approve", {
    ...input, requestId:"stale-approve", expectedVersion:before.version - 1,
  }), {code:"PREPARATION_VERSION_CONFLICT"});
  assert.deepEqual(f.service.snapshot(), before);
  assert.equal(f.runs.size, 0);
  const first = await f.service.execute("preparation.approve", input);
  const second = await f.service.execute("preparation.approve", input);
  assert.deepEqual(first, second); assert.equal(f.runs.size, 1);
  f.restart();
  assert.deepEqual(await f.service.execute("preparation.approve", input), first);
  await assert.rejects(f.command("preparation.reply", { content: "changed" }), /immutable/);
});
test("delivery idle is local, not ACK success or permission to reply", async t => {
  const f = fixture(t);
  await assert.rejects(f.service.waitForLocalDeliveryIdle("unknown"), {code:"PREPARATION_NOT_FOUND"});
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const original = f.web.submitTurn;
  f.web.submitTurn = async input => {
    entered.resolve();
    await release.promise;
    return original(input);
  };
  f.ackFailure(true);
  const start = await f.start();
  const id = start.preparationId;
  let finished = false;
  const idle = f.service.waitForLocalDeliveryIdle(id).then(() => { finished = true; });
  try {
    await entered.promise;
    assert.equal(finished, false);
  } finally { release.resolve(); }
  await idle;
  const failed = f.service.snapshot();
  assert.equal(failed.state, "RECOVERY_REQUIRED");
  assert.equal(failed.webSession.activeDeliveryId, start.webSession.activeDeliveryId);
  assert.equal(failed.deliveries[0].processingState, "ACK_PENDING");
  assert.equal(f.service.capabilities().includes("preparation.reply"), false);
  await f.service.waitForLocalDeliveryIdle(id);
  assert.equal(f.prompts.length, 1);
  const old = f.service;
  f.restart();
  await assert.rejects(old.waitForLocalDeliveryIdle(id), {code:"PREPARATION_CLOSED"});
});

test("unacknowledged completed response reconciles without another Web turn", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  assert.equal(f.service.current.state, "RECOVERY_REQUIRED");
  assert.equal(f.service.current.deliveries[0].state, "RESPONSE_COMPLETED");
  const session = f.service.current.webSession;
  const identity = { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId: session.activeDeliveryId };
  await assert.rejects(f.command("web.reconcile", { ...identity, deliveryId: "wrong" }), /mismatch/);
  f.restart(); f.ackFailure(false);
  await f.command("web.reconcile", identity);
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
  assert.equal(f.service.current.webSession.activeDeliveryId, null);
  assert.equal(f.calls.length, 1);
});

test("reconcile restores a missing local adapter binding before acknowledgement", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const session = f.service.current.webSession;
  const identity = { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId: session.activeDeliveryId };
  f.web.inspect = async () => ({ binding:null });
  f.ackFailure(false);
  await f.command("web.reconcile", identity);
  assert.equal(f.calls.length, 2, "missing local binding must resume exactly once");
  assert.equal(f.service.current.deliveries[0].state, "ACKNOWLEDGED");
});

test("reconcile rejects a rebound adapter with different durable identity", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const session = f.service.current.webSession;
  const identity = { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId: session.activeDeliveryId };
  f.web.inspect = async () => ({ binding:null });
  f.web.resume = async ({ binding }) => ({ ...binding, runId:"different-run", bindingStatus:"BOUND" });
  f.ackFailure(false);
  await assert.rejects(f.command("web.reconcile", identity), { code:"DELIVERY_RECOVERY_MISMATCH" });
  assert.equal(f.service.current.deliveries[0].state, "RESPONSE_COMPLETED");
  assert.equal(f.service.current.webSession.activeDeliveryId, identity.deliveryId);
});

test("explicit preparation reconcile allows one manual follow-up adoption", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const session = f.service.current.webSession;
  const identity = { sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId: session.activeDeliveryId };
  const originalInspect = f.web.inspectDelivery.bind(f.web);
  let options = null;
  f.web.inspectDelivery = async (value = {}) => {
    if (value.refreshCompleted) options = structuredClone(value);
    return originalInspect(value);
  };
  f.ackFailure(false);
  await f.command("web.reconcile", identity);
  assert.deepEqual(options, { refreshCompleted:true, adoptManualFollowup:true });
});

test("failed reconcile diagnostics survive receipt persistence and restart", async (t) => {
  const f = fixture(t); f.ackFailure(true); await f.start(); await settled(f.service);
  const session = f.service.current.webSession;
  const identity = { sessionId:session.sessionId, conversationId:session.conversationId,
    conversationUrl:session.conversationUrl, deliveryId:session.activeDeliveryId };
  const requestId = "reconcile-diagnostic-receipt";
  const diagnostics = { httpRequestId:requestId, extensionRequestId:"web_test-id", extensionRequestType:"web.delivery.inspect",
    sendOutcome:"CALL_RETURNED", failureBoundary:"EXTENSION_ERROR_RESPONSE", responseType:"web.session.error",
    extensionErrorCode:"WEB_EXTENSION_ERROR" };
  f.web.inspectDelivery = async () => { throw Object.assign(new Error("Web operation failed."), {
    code:"WEB_EXTENSION_ERROR", receiptDiagnostics:diagnostics }); };

  await assert.rejects(f.command("web.reconcile", { ...identity, requestId }), { code:"WEB_EXTENSION_ERROR" });
  assert.equal(f.service.data.receipts[requestId].status, "FAILED");
  f.restart();
  const receipt = f.service.data.receipts[requestId];
  assert.equal(receipt.status, "FAILED");
  assert.deepEqual(receipt.error.diagnostics, diagnostics);
  assert.deepEqual({ code:receipt.error.code, message:receipt.error.message },
    { code:"WEB_EXTENSION_ERROR", message:"Web operation failed." });
});
