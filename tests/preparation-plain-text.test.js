import test from "node:test";
import assert from "node:assert/strict";
import { fixture, settled } from "./helpers/preparation-service-fixture.js";
import {
  preservesPlainTextDiscussion, plainTextDiscussionAgreement,
} from "../src/orchestration/preparation-plain-text.js";

const context = { acceptPlainTextDiscussion: true, lifecycle: "ACTIVE", agreement: { status: "DISCUSSING" } };
test("snapshots preserve confirmed raw responses pending or past ACK", () => {
  const pending = { state: "RESPONSE_COMPLETED", processingState: "ACK_PENDING",
    validation: { status: "CONFIRMED", format: "PLAIN_TEXT_DISCUSSION" } };
  const complete = { ...pending, state: "ACKNOWLEDGED", processingState: "COMPLETE" };
  assert.equal(preservesPlainTextDiscussion(context, pending), true);
  assert.equal(preservesPlainTextDiscussion(context, complete), true);
  assert.equal(preservesPlainTextDiscussion(context, { ...complete, processingState: undefined }), false);
  assert.equal(preservesPlainTextDiscussion(context, { ...pending, state: "ACKNOWLEDGED" }), false);
  assert.equal(preservesPlainTextDiscussion(context, { ...pending, validation: { ...pending.validation, status: "FAILED" } }), false);
  assert.equal(preservesPlainTextDiscussion({ ...context, acceptPlainTextDiscussion: undefined }, pending), false);
});

test("plain text moves an existing agreement to discussion without mutating it", () => {
  const agreement = Object.freeze({ status: "READY", summary: "이전 제안", unresolvedQuestions: [],
    requirements: [{ statement: "이전 제안", acceptanceCriteria: "이전 기준" }] });
  const updated = plainTextDiscussionAgreement(agreement);
  assert.equal(updated.status, "DISCUSSING");
  assert.match(updated.summary, /평문 응답/);
  assert.deepEqual(updated.requirements, agreement.requirements);
  assert.equal(agreement.status, "READY");
  assert.equal(agreement.summary, "이전 제안");
});

const plainReply = "  방법 안내인가요, 기능 구현인가요?\n";
test("new advisory accepts and stores free-form Markdown without a format correction retry", async t => {
  const f = fixture(t);
  const submit = f.web.submitTurn.bind(f.web);
  const inputs = [];
  t.mock.method(f.web, "submitTurn", async input => {
    inputs.push(input);
    const { completion } = await submit(input);
    const response = await completion;
    return { completion:Promise.resolve({ ...response,
      rawText:inputs.length === 1 ? "# 먼저 볼 점\n\n- 본문을 그대로 둡니다.\n\n```js\nconst x = 1;\n```\n" : response.rawText,
      evidence:{ responseAssociation:"DIRECT_DOM_ORDER" },
    }) };
  });
  await f.start({ objective:"Studio를 더 개선할지 판단해 주세요.", conversationUrl:"https://chatgpt.com/",
    plainTextAdvisory:true, autoApproveOnReady:true });
  await settled(f.service);
  const first = f.service.snapshot();
  assert.equal(first.webSession.conversationId, "new-conversation");
  assert.equal(first.discussion.at(-1).content, first.deliveries[0].response.rawText);
  assert.equal(first.deliveries[0].response.packet, null);
  assert.equal(first.agreement.status, "DISCUSSING");
  assert.equal(first.autoApproveOnReady, false);
  assert.match(inputs[0].text, /응답 형식은 자유롭게 선택/u);
  assert.doesNotMatch(inputs[0].text, /\[2\] 응답 형식|답변시작|답변끝|JSON 한 줄/u);
  assert.equal(inputs.length, 1);
  assert.equal(f.service.snapshot().discussion.at(-1).content,
    "# 먼저 볼 점\n\n- 본문을 그대로 둡니다.\n\n```js\nconst x = 1;\n```\n");
  assert.ok(inputs.every(({plainText}) => plainText));
  assert.equal(f.service.snapshot().webSession.conversationId, first.webSession.conversationId);
  assert.ok(!f.service.capabilities().includes("preparation.approve"));
  assert.equal(f.runs.size, 0);
});
function returnPlainReply(t, f, evidence = {}) {
  const submit = f.web.submitTurn.bind(f.web);
  t.mock.method(f.web, "submitTurn", async (input) => {
    const { completion } = await submit(input);
    const response = await completion;
    return { completion: Promise.resolve({ ...response, rawText: plainReply,
      packet: { type: "PLANNING_RESPONSE" },
      evidence: { responseAssociation: "DIRECT_DOM_ORDER", ...evidence },
    }) };
  });
}

test("default free-form completion stays visible across snapshots and ACK retries without resubmission", async t => {
  const f = fixture(t);
  returnPlainReply(t, f);
  const acknowledge = f.web.acknowledgeDelivery.bind(f.web);
  let attempts = 0;
  t.mock.method(f.web, "acknowledgeDelivery", async args => {
    const pending = f.service.snapshot().deliveries[0];
    assert.equal(pending.validation.format, "PLAIN_TEXT_DISCUSSION");
    assert.equal(pending.processingState, "ACK_PENDING");
    await acknowledge(args);
    if (++attempts < 3) throw Object.assign(new Error("ACK reply lost"), {
      code: "WEB_RESPONSE_TIMEOUT", receiptDiagnostics: { extensionRequestId: "ack-request" },
    });
  });
  await f.start({ structuredCodeChange:false, autoApproveOnReady:true });
  await settled(f.service);
  assert.match(f.prompts[0], /응답 형식은 자유롭게 선택/u);
  const before = f.service.snapshot();
  const { sessionId, conversationId, conversationUrl, activeDeliveryId: deliveryId } = before.webSession;
  const identity = { sessionId, conversationId, conversationUrl, deliveryId };
  assert.equal(before.discussion.length, 1);
  assert.equal(before.error.details.completion.stage, "ACK");
  assert.equal(before.error.details.completion.rawTextLength, plainReply.length);
  assert.equal(JSON.stringify(before.error.details.completion).includes(plainReply.trim()), false);
  await assert.rejects(f.command("web.reconcile", { ...identity, requestId: "ack-retry" }), { code: "WEB_RESPONSE_TIMEOUT" });
  f.restart();
  assert.equal(f.service.snapshot().deliveries[0].validation.format, "PLAIN_TEXT_DISCUSSION");
  const diagnostics = f.service.data.receipts["ack-retry"].error.diagnostics;
  assert.equal(diagnostics.extensionRequestId, "ack-request");
  assert.equal(diagnostics.completion.stage, "ACK");
  assert.equal(diagnostics.completion.originalCode, "WEB_RESPONSE_TIMEOUT");
  await f.command("web.reconcile", identity);
  f.restart();
  const completed = f.service.snapshot();
  assert.equal(completed.webSession.activeDeliveryId, null);
  assert.equal(completed.deliveries[0].state, "ACKNOWLEDGED");
  assert.equal(completed.deliveries[0].processingState, "COMPLETE");
  assert.equal(completed.deliveries[0].validation.format, "PLAIN_TEXT_DISCUSSION");
  assert.equal(completed.deliveries[0].validation.formatError, undefined);
  assert.equal(completed.deliveries[0].response.packet, null);
  assert.deepEqual(completed.discussion.filter(turn => turn.deliveryId === deliveryId).map(turn => turn.content), [plainReply]);
  assert.equal(completed.state, "DISCUSSING");
  assert.equal(completed.agreement.status, "DISCUSSING");
  assert.deepEqual(completed.agreement.requirements, []);
  assert.equal(completed.error, null);
  assert.equal(completed.autoApproveOnReady, false);
  assert.ok(!f.service.capabilities().includes("preparation.approve"));
  assert.equal(f.runs.size, 0);
  assert.equal(f.prompts.length, 1);
});

test("free-form JSON examples and explicit non-direct responses are not format-retried", async t => {
  for (const [rawText, evidence] of [["{\"example\":true}\n", {}], [plainReply, { responseAssociation: "EXPLICIT_MANUAL_FOLLOWUP" }]]) {
    const f = fixture(t);
    const submit = f.web.submitTurn.bind(f.web);
    const calls = [];
    t.mock.method(f.web, "submitTurn", async input => { calls.push(input); const result = await submit(input);
      const response = await result.completion; return { completion:Promise.resolve({ ...response, rawText,
        evidence:{...response.evidence, responseAssociation:"DIRECT_DOM_ORDER", ...evidence} }) }; });
    const ack = t.mock.method(f.web, "acknowledgeDelivery");
    await f.start({structuredCodeChange:false});
    await settled(f.service);
    const current = f.service.snapshot();
    assert.equal(current.acceptPlainTextDiscussion, true);
    assert.equal(calls.length, 1);
    assert.equal(current.deliveries[0].response.rawText, rawText);
    if (evidence.responseAssociation === "EXPLICIT_MANUAL_FOLLOWUP") assert.equal(ack.mock.callCount(), 0);
    else assert.equal(current.discussion.at(-1).content, rawText);
  }
});

test("start rejects a non-boolean plain-text option before dispatch", async t => {
  const f = fixture(t);
  await assert.rejects(f.start({ acceptPlainTextDiscussion: "true" }), { code: "INVALID_INPUT" });
  assert.deepEqual(f.prompts, []);
});
