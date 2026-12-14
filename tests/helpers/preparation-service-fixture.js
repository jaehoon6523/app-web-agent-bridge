import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PreparationService } from "../../src/orchestration/preparation-service.js";
import { validateWebSessionBinding } from "../../src/runtime/web/binding.js";

export const tick = () => new Promise(setImmediate);
export async function settled(service) {
  await service.waitForLocalDeliveryIdle(service.snapshot().preparationId);
}
export function fixture(t, {onFailure} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canonical-preparation-"));
  const runs = new Map(), calls = [], prompts = [];
  let binding, lastAck = null, active = null, count = 0, failAck = false, inspection = {}, afterAck = {}, discarded = null;
  const web = {
    async inspect() {
      return { binding: binding ?? null };
    },
    async resume(input) {
      validateWebSessionBinding(input.binding);
      binding = input.binding.conversationUrl === null
        ? { ...input.binding, conversationUrl: "https://chatgpt.com/", conversationId: null, bindingStatus: "ROOT_READY", tabId: 1, windowId: 2, documentId: "document-1", frameId: 0 }
        : { ...input.binding, bindingStatus: "BOUND", tabId: 1, windowId: 2, documentId: "document-1", frameId: 0 };
      calls.push(binding.sessionId); return binding;
    },
    async rebind(input) {
      validateWebSessionBinding(input.binding);
      binding = input.binding.conversationUrl === null
        ? { ...input.binding, conversationUrl:"https://chatgpt.com/", conversationId:null,
          bindingStatus:"ROOT_READY", tabId:input.tabId, windowId:2, documentId:`document-${input.tabId}`, frameId:0 }
        : { ...input.binding, bindingStatus:"BOUND", tabId:input.tabId, windowId:2,
          documentId:`document-${input.tabId}`, frameId:0 };
      calls.push(`rebind:${input.tabId}`); return binding;
    },
    async submitTurn(input) {
      prompts.push(input.text);
      if (binding.bindingStatus === "ROOT_READY") binding = { ...binding, conversationUrl: "https://chatgpt.com/c/new-conversation", conversationId: "new-conversation", bindingStatus: "BOUND" };
      active = input.turnId; count++;
      const parsed = count === 1 ? { type: "REQUIREMENTS_PROPOSAL", summary: "무엇을 만들까요?", questions: ["원하는 기능?"], items: [] }
        : { type: "REQUIREMENTS_PROPOSAL", summary: "채팅", questions: [], items: [{ statement: "메시지 전송", acceptanceCriteria: "목록에 한 번 표시" }] };
      binding = { ...binding, lastObservedUserMessageId: "u" + count, lastObservedAssistantMessageId: "a" + count };
      return { completion: Promise.resolve({ turnId: active, binding, confidence: "CONFIRMED_BY_UI_STATE",
        trace: { requestId: active, actionId: active, bindingId: `${binding.sessionId}:${binding.runId}`,
          tabId: binding.tabId, documentId: binding.documentId, frameId: binding.frameId, result: "success" },
        evidence: { responseAssociation:"DIRECT_DOM_ORDER", userMessageId:"u" + count, assistantMessageId:"a" + count },
        rawText: JSON.stringify(parsed) }) };
    },
    async inspectDelivery() { if (!binding) return { currentDeliveryId: null }; return { currentDeliveryId: active, sessionId: binding.sessionId, runId: binding.runId,
      conversationId: binding.conversationId, conversationUrl: binding.conversationUrl, observedConversationUrl: binding.conversationUrl,
      pageReachable: true, generating: false, pageBusy: false, extensionBusy: false,
      lastObservedUserMessageId: "u" + count, lastObservedAssistantMessageId: "a" + count, ...inspection }; },
    async acknowledgeDelivery({turnId}) {
      const repeat = active === null && lastAck?.turnId === turnId
        && lastAck.sessionId === binding.sessionId && lastAck.runId === binding.runId
        && lastAck.conversationUrl === binding.conversationUrl;
      if (!turnId || !binding || (active !== turnId && !repeat)) {
        throw Object.assign(new Error("Unexpected ACK target"), {code:"DELIVERY_ACK_MISMATCH"});
      }
      if (failAck) throw new Error("lost ACK");
      lastAck = {turnId, sessionId:binding.sessionId, runId:binding.runId, conversationUrl:binding.conversationUrl};
      active = null;
      Object.assign(inspection, afterAck);
      return {currentDeliveryId:null, sessionId:binding.sessionId, runId:binding.runId, conversationUrl:binding.conversationUrl};
    },
    async discardDelivery(expected) {
      discarded = structuredClone(expected);
      active = null;
      Object.assign(inspection, { currentDeliveryId: null });
      return { ...expected, result: "discarded" };
    },
  };
  const options = { onFailure, filename: path.join(root, "state.sqlite"), web, available: () => true, assertStart: async () => {},
    assertInvalidAbandonment() {},
    findRun: async (id) => runs.get(id),
    approve: async (context) => {
      assert.equal(context.agreement.status, "APPROVED");
      assert.equal(context.webSession.activeDeliveryId, null);
      const run = { runId: context.reservedRunId, preparationId: context.preparationId, baseCommit: "base", version: 1, phase: "WORKER_RUNNING" };
      runs.set(run.runId, run); return { ...run, repository: { baseCommit: "base" } };
    } };
  let service = new PreparationService(options);
  t.after(() => { service.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, runs, calls, prompts, web, get service() { return service; }, ackFailure(value) { failAck = value; },
    get discarded() { return discarded; },
    observe(value) { inspection = value; }, afterAck(value) { afterAck = value; },
    restart() { service.close(); service = new PreparationService(options); },
    start(extras = {}) { return service.execute("preparation.start", { requestId: "start", structuredCodeChange:true,
      objective: "  아무거나\n", targetRoot: root, conversationUrl: "https://chatgpt.com/c/test", ...extras }); },
    command(type, extras = {}) { return service.execute(type, { requestId: type + Math.random(),
      preparationId: service.current.preparationId, expectedVersion:service.current.version, ...extras }); },
  };
}
