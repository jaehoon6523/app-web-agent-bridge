import { createHash, randomUUID } from "node:crypto";
import { createWebSessionBinding } from "../runtime/web/binding.js";
import { ADVISORY_FORMAT_INSTRUCTIONS, hasAdvisoryHeading } from "./preparation-plain-text.js";

function browserPersistenceReceipt(response, sync) {
  const receipt = response.evidence?.decisionEvidence;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== response.turnId
    || response.evidence.conversationId !== response.binding.conversationId
    || !/^[a-f0-9-]{36}$/u.test(receipt.captureId ?? "")
    || !Number.isSafeInteger(receipt.persistedAt) || receipt.persistedAt <= 0
    || !/^[a-f0-9]{64}$/u.test(receipt.manifestSha256 ?? "")
    || receipt.response?.utf8Bytes !== Buffer.byteLength(response.rawText)
    || receipt.response.sha256 !== sync("지문생성", () => createHash("sha256").update(response.rawText).digest("hex"))) return null;
  const { status, phase, deliveryId, captureId, persistedAt, manifestSha256 } = receipt;
  return { status, phase, deliveryId, captureId, persistedAt, manifestSha256,
    response: { utf8Bytes: receipt.response.utf8Bytes, sha256: receipt.response.sha256 } };
}

export async function runPlainRoleLoop(web, objective, record, workerTurn, runId = `plain_${randomUUID()}`, outcome = undefined) {
  const sync = outcome?.sync ?? ((_name, work) => work());
  const step = outcome?.step ?? ((_name, work) => work());
  const conversations = new Map();
  const usedConversations = new Set();

  async function send(role, text, diffSha256 = null) {
    const previous = conversations.get(role);
    const sessionId = previous?.sessionId ?? `web_${runId}_${role}`;
    const turnId = `plain_turn_${randomUUID()}`;
    const target = {
      binding: previous ?? createWebSessionBinding({
        sessionId, runId, bindingStatus: "NEEDS_REBIND", tabId: null, windowId: null,
        conversationId: null, conversationUrl: null, title: null,
        lastObservedUserMessageId: null, lastObservedAssistantMessageId: null,
      }),
      focus: !previous,
      createNewConversation: !previous,
    };
    let binding;
    try {
      binding = await web.resume(target);
    } catch (error) {
      if (previous || error.code !== "CONTENT_SCRIPT_MESSAGE_TIMEOUT" || error.details?.stage !== "LOAD") throw error;
      outcome?.event("LOAD_TIMEOUT", {role}, "WARN");
      // The new tab exists, but no prompt has been submitted.
      binding = await web.resume({ ...target, createNewConversation: false });
    }
    outcome?.event("RESUME", {role,sessionId});
    if (binding.sessionId !== sessionId || binding.runId !== runId
      || (previous && binding.conversationId !== previous.conversationId)) {
      throw new Error(`${role} conversation changed before sending.`);
    }
    const owner = {runId, role, turnId, sessionId, deliveryId:turnId};
    const handle = await step("요청전송", async () => {
      try {
        return await web.submitTurn({
          runId, turnId, controllerMessageId: turnId, text, plainText: true,
          parseResponse: raw => ({ body: raw, packetText: raw, packet: {} }),
        });
      } catch (error) {
        outcome?.event("REMOTE_UNKNOWN", owner, "PENDING");
        throw error;
      }
    });
    const response = await step("응답수집", async () => {
      try { return await handle.completion; }
      catch (error) {
        outcome?.event("REMOTE_UNKNOWN", owner, "PENDING");
        throw error;
      }
    });
    const returned = sync("응답계약검증", () => {
      const returned = response.binding;
      if (response.turnId !== turnId || returned?.runId !== runId || returned.sessionId !== sessionId
        || !returned.conversationId || (previous && returned.conversationId !== previous.conversationId)
        || (!previous && usedConversations.has(returned.conversationId))
        || response.confidence !== "CONFIRMED_BY_UI_STATE"
        || response.evidence?.responseAssociation !== "DIRECT_DOM_ORDER") {
        outcome?.event("OWNER_REJECTED", owner, "PENDING");
        throw new Error(`${role} response could not be attributed to its conversation.`);
      }
      // A completed, attributed web turn has already passed the adapter's string check.
      const actual = typeof response.rawText;
      if (actual !== "string" || !response.rawText.trim()) {
        if (actual !== "string") outcome?.defect(actual);
        else outcome?.event("EMPTY_RESPONSE", owner, "PENDING");
        throw new Error(`${role} response could not be attributed to its conversation.`);
      }
      outcome?.event("COLLECTED", owner);
      return returned;
    });
    const browserReceipt = sync("브라우저영수증검증", () => {
      const receipt = browserPersistenceReceipt(response, sync);
      if (!receipt) outcome?.event("BROWSER_RECEIPT_MISSING", owner, "WARN");
      return receipt;
    });
    await step("응답저장", async () => {
      try {
        await record({ runId, role, turnId, conversationId: returned.conversationId,
          sessionId, sent: text, received: response.rawText, diffSha256,
          receipt: "RESPONSE_SAVED", browserReceipt });
      } catch (error) {
        outcome?.event("SAVE_FAILED", owner, "FAIL");
        throw error;
      }
      outcome?.event(role+"_SAVED", {...owner, conversationId:returned.conversationId});
    });
    await step("ACK확인", async () => {
      let ack;
      try { ack = await web.acknowledgeDelivery({ turnId }); }
      catch (error) {
        outcome?.event("ACK_UNCONFIRMED", owner, "PENDING");
        throw error;
      }
      if (ack?.currentDeliveryId !== null || ack.runId !== runId || ack.sessionId !== sessionId
        || ack.conversationUrl !== returned.conversationUrl) {
        outcome?.event("ACK_UNCONFIRMED", owner, "PENDING");
        throw new Error(`${role} delivery acknowledgement was not confirmed.`);
      }
      if (workerTurn) await record({ runId, role, turnId, sessionId, conversationId: returned.conversationId,
        receipt: "ACK_CONFIRMED" });
      outcome?.event(role+"_ACK", owner);
    });
    conversations.set(role, returned);
    usedConversations.add(returned.conversationId);
    return response.rawText;
  }

  function review(role, opening) {
    return step(role === "JUDGE" ? "Judge검토" : "Critic검토", () => reviewTurn(role, opening), role.toLowerCase());
  }
  async function reviewTurn(role, opening) {
    const answer = await send(role, `${opening}\n\n${ADVISORY_FORMAT_INSTRUCTIONS}`, worker.diffSha256 ?? null);
    if (hasAdvisoryHeading(answer)) return answer;
    outcome?.event("FORMAT_RETRY", {role}, "WARN");
    const corrected = await send(role, ADVISORY_FORMAT_INSTRUCTIONS);
    if (!hasAdvisoryHeading(corrected)) throw new Error(`${role} response format was not corrected.`);
    return corrected;
  }

  const opening = `넌 이 작업의 구현 담당이야.\n${objective} 라는 명령을 받았는데 어떻게 해야할까.`;
  const worker = await step("Worker구현", async () => {
    const result = workerTurn ? await workerTurn({ runId, text: opening, initial: true })
      : { received: await send("WORKER", opening) };
    return result;
  }, "worker");
  const implementation = sync("Diff수집", () => {
    if (outcome && typeof worker.diff === "string") outcome.event("DIFF", {bytes:Buffer.byteLength(worker.diff),diffSha256:worker.diffSha256});
    return worker.diff === undefined ? worker.received
    : `${worker.received}\n\n실제 Git Diff야.\n--- Git Diff 시작 ---\n${worker.diff}--- Git Diff 끝 ---`;
  }, "worker");
  const judge = await review("JUDGE", `넌 이 작업의 의견 담당이야.\n${objective} 라는 명령을 받았고, 구현부는 이렇게 답했어.\n\n${implementation}\n\n구현부가 말한 방식으로 해도 괜찮을까? 네 의견이랑 그 이유를 말해줘.`);
  const critic = await review("CRITIC", `넌 이 작업의 비판 담당이야.\n${objective} 라는 명령을 받았고, 구현부는 이렇게 답했어.\n\n${implementation}\n\n그걸 보고 의견부는 이렇게 답했어.\n\n${judge}\n\n둘 다 보고 놓친 점이나 근거가 부족한 부분이 있는지 봐줘. 구현부가 다시 확인하거나 바꿔야 할 게 있으면 이유랑 같이 말해줘.`);
  const followUp = `비판부가 이렇게 답했어.\n\n${critic}\n\n이거 보고 다시 확인하거나 바꿀 게 있으면 해줘. 그대로 가도 된다고 보면 왜 그런지도 말해줘.`;
  await step("후속Worker작업", async () => {
    if (workerTurn) await workerTurn({ runId, text: followUp, initial: false });
    else await send("WORKER", followUp);
    outcome?.event("FOLLOW_UP");
  }, "worker");
  return runId;
}
