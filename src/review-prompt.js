export const criticScopeCheck = "설계나 수정안을 검토할 때는 네 제안도 과설계인지 점검하라. 실제 피해와 남은 작업량, 반복 빈도를 근거로 현행 절차 유지·수동 처리·최소 수정과 자동화의 구현·운영 비용을 비교하라. 안전장치를 지키면서 가장 단순한 방법을 제시하라. 새 상태·복구 경로·자동화는 기존 방법이 부족한 구체적 이유가 있을 때만 권하라. 지금 필요한 조치와 보류할 일, 다시 검토할 조건을 짧게 구분하라. 가정만으로 검토 범위를 늘리지 마라.";

export function literalReviewPrompt(text) {
  const fenceLength = Array.from(text.matchAll(/`+/gu))
    .reduce((length, match) => Math.max(length, match[0].length + 1), 3);
  const fence = "`".repeat(fenceLength);
  const prefix = `다음 코드 블록의 검토 요청에 답하세요.\n\n${fence}text\n`;
  return { text:prefix + text + "\n" + fence, reviewRange:{ start:prefix.length, end:prefix.length + text.length } };
}

// Recover old dispatches only when the entire envelope round-trips.
export function persistedReviewBody(text) {
  const marker = "text\n";
  const start = text.indexOf(marker);
  const end = text.lastIndexOf("\n");
  if (start < 0 || end <= start + marker.length) return undefined;
  const body = text.slice(start + marker.length, end);
  return literalReviewPrompt(body).text === text ? body : undefined;
}
