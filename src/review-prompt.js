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
