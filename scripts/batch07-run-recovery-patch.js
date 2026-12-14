import { createHash } from "node:crypto";

const targetRunId = "plain_7a78e5ed-c83c-49a7-ba98-8fdf33f94f84";
const expectedDiff = { utf8Bytes:142635, sha256:"0e50b1130fb3e55f87dc48ffdd8993a7f3b1b3f2100fe01ae12462404f6492ce" };
const sourceRunId = "plain_058ef453-9949-4900-8e20-537ec764e251";
const hasAdvisoryHeading = text => ["동의", "일부 반박할게 있습니다.", "질문이 있습니다.", "합의합니다.", "자료를 요청합니다."]
  .includes(text.split(/\r?\n/u, 1)[0]);
const hasIndependentReviewVerdict = text => /^(?:종합|전체|최종) 판정:[ \t]*(?:COMPLETE|PARTIAL|INCOMPLETE)(?=[ \t]*(?:$|[—–-]))/mu.test(text);

const matchesAttachment = (expected, actual, received, response) => expected && actual
  && actual.fileName === expected.fileName && actual.utf8Bytes === expected.utf8Bytes && actual.sha256 === expected.sha256
  && received?.source === "CHATGPT_MESSAGE_DOWNLOAD" && received.status === "BYTES_MATCHED"
  && received.turnId === response.turnId && received.conversationId === response.conversationId
  && received.userMessageId === response.userMessageId && received.fileName === expected.fileName
  && received.utf8Bytes === expected.utf8Bytes && received.sha256 === expected.sha256;

function validPersistedResponse(response, dispatch) {
  const receipt = response.browserReceipt;
  if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED" || receipt.deliveryId !== response.turnId
    || receipt.captureId?.length < 30 || !Number.isSafeInteger(receipt.persistedAt)
    || receipt.persistedAt <= 0 || !/^[a-f0-9]{64}$/u.test(receipt.manifestSha256 ?? "")
    || receipt.response?.utf8Bytes !== Buffer.byteLength(response.received ?? "")
    || receipt.response?.sha256 !== createHash("sha256").update(response.received ?? "").digest("hex")
    || response.workerDiffSha256?.replace(/^sha256:/u, "") !== expectedDiff.sha256
    || response.diffMatch !== true || !matchesAttachment(dispatch.attachment, response.attachment, response.receivedAttachment, response)
    || !matchesAttachment(dispatch.attachment.instructions, response.attachment?.instructions, response.receivedInstructions, response)) return false;
  return true;
}

export function recoverBatch07RunFromSavedEvidence(run, turns) {
  if (run?.runId !== targetRunId || run.status !== "FAILED" || run.error !== "PLAIN_WORKER_FAILED"
    || run.independentOnly !== true || run.taggedReview || run.reviewerOrder !== "CRITIC_INDEPENDENT_FIRST"
    || run.sourceRunId !== sourceRunId || run.expectedDiff?.utf8Bytes !== expectedDiff.utf8Bytes
    || run.expectedDiff?.sha256 !== expectedDiff.sha256 || !/^[a-f0-9]{64}$/u.test(run.coverageContractSha256 ?? "")) return null;

  const worker = turns[0];
  if (worker?.role !== "WORKER" || worker.receipt !== "DIFF_REUSED" || worker.sourceRunId !== sourceRunId
    || worker.diffSha256?.replace(/^sha256:/u, "") !== expectedDiff.sha256) return null;

  const records = turns.filter(turn => ["CRITIC", "JUDGE"].includes(turn.role));
  const verified = [];
  for (const role of ["CRITIC", "JUDGE"]) {
    const roleRecords = records.filter(turn => turn.role === role);
    const dispatches = roleRecords.filter(turn => turn.receipt === "DISPATCH_PENDING");
    const responses = roleRecords.filter(turn => turn.receipt === "RESPONSE_SAVED");
    const acks = roleRecords.filter(turn => turn.receipt === "ACK_CONFIRMED");
    const [dispatch] = dispatches, [response] = responses, [ack] = acks;
    if (dispatches.length !== 1 || responses.length !== 1 || acks.length !== 1 || !dispatch || !response || !ack
      || dispatch.turnId !== response.turnId || response.turnId !== ack.turnId
      || dispatch.sessionId !== response.sessionId || response.sessionId !== ack.sessionId
      || !response.conversationId || response.conversationId !== ack.conversationId
      || dispatch.sessionId !== `web_${targetRunId}_${role}`
      || dispatch.attachment?.utf8Bytes !== expectedDiff.utf8Bytes || dispatch.attachment?.sha256 !== expectedDiff.sha256
      || !response.received?.trim() || !validPersistedResponse(response, dispatch)
      || turns.indexOf(dispatch) >= turns.indexOf(response) || turns.indexOf(response) >= turns.indexOf(ack)
      || roleRecords.some(turn => turn.receipt === "RECOVERY_DISCARDED")) return null;
    verified.push({ dispatch, response, ack });
  }
  const [critic, judge] = verified;
  if (critic.response.conversationId === judge.response.conversationId
    || turns.indexOf(critic.ack) >= turns.indexOf(judge.dispatch)
    || !hasAdvisoryHeading(critic.response.received)
    || hasAdvisoryHeading(judge.response.received)
    || !hasIndependentReviewVerdict(judge.response.received)) return null;

  const { error, ...saved } = run;
  return { ...saved, status:"COMPLETED", evidenceStatus:"VERIFIED", reconciledFromJournal:true,
    recoveredFromError:error };
}
