export const PLAIN_TEXT_DISCUSSION = "PLAIN_TEXT_DISCUSSION";
export const ADVISORY_FORMAT_INSTRUCTIONS = "응답 형식은 자유롭게 선택하세요. 답변을 다시 쓰거나 특정 머리말·태그·마크업을 붙일 필요는 없습니다.";

export function advisoryOpening(objective) {
  return [
    "역할과 첫 목표",
    "당신은 이 프로젝트의 독립 기술 자문입니다. 사용자와 다른 에이전트의 주장도 근거에 따라 검토하세요. 확인된 사실, 추론, 미확인을 구분하고, 접근 자체가 비효율적이면 이유와 대안을 제시하세요. 비판적 검토를 해주세요.",
    "첫 목표: " + objective,
    ADVISORY_FORMAT_INSTRUCTIONS,
  ].join("\n\n");
}
const packetMarker = /<\/?controller_packet\b|CONTROLLER_PACKET_BEGIN|CONTROLLER_PACKET_END/i;

export function hasControllerPacketMarker(rawText) {
  return typeof rawText === "string" && (packetMarker.test(rawText) || /^[\t >]*(?:답변시작|답변끝)[\t \\]*\r?$/mu.test(rawText));
}

export function preservesPlainTextDiscussion(context, delivery) {
  return context.acceptPlainTextDiscussion === true
    && delivery.validation?.status === "CONFIRMED"
    && delivery.validation.format === PLAIN_TEXT_DISCUSSION
    && (delivery.state === "ACKNOWLEDGED"
      ? delivery.processingState === "COMPLETE" : delivery.processingState === "ACK_PENDING");
}

export function plainTextDiscussionAgreement(agreement) {
  return { ...agreement, status: "DISCUSSING", summary: "웹 설계자의 평문 응답을 확인하고 대화를 이어가세요." };
}
