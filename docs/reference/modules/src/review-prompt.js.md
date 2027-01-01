---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/review-prompt.js

[모듈 색인](../README.md) · [소스](../../../../src/review-prompt.js)


[구현](../../../../src/review-prompt.js) · <code>SHA-256 f00cbd89b05a55209c872e442634f14eb91e8a085cb3a5d250c4f95e179db48f</code>

**외부 공개 이름** <code>criticScopeCheck</code><br><code>literalReviewPrompt</code><br><code>persistedReviewBody</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/h03-evidence.mjs](../scripts/h03-evidence.mjs.md) | 1 | <code>import {criticScopeCheck}</code> |
| [src/orchestration/plain-role-loop.js](orchestration/plain-role-loop.js.md) | 12 | <code>import { criticScopeCheck, literalReviewPrompt }</code> |
| [src/orchestration/plain-sequential-query.js](orchestration/plain-sequential-query.js.md) | 1 | <code>import { criticScopeCheck }</code> |
| [src/plain-run-history.js](plain-run-history.js.md) | 1 | <code>import { persistedReviewBody }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [review-prompt.js:1](../../../../src/review-prompt.js#L1) · 열 1 <code>module</code> | — | — | <code>criticScopeCheck = "설계나 수정안을 검토할 때는 네 제안도 과설계인지 점검하라. 실제 피해와 남은 작업량, 반복 빈도를 근거로 현행 절차 유지·수동 처리·최소 수정과 자동화의 구현·운영 비용을 비교하라. 안전장치를 지키면서 가장 단순한 방법을 제시하라. 새 상태·복구 경로·자동화는 기존 방법이 부족한 구체적 이유가 있을 때만 권하라. 지금 필요한 조치와 보류할 일, 다시 검토할 조건을 짧게 구분하라. 가정만으로 검토 범위를 늘리지 마라."</code> | — |
| [review-prompt.js:3](../../../../src/review-prompt.js#L3) · 열 8 <code>literalReviewPrompt(text)</code> | <code>4 fenceLength ← Array.from(text.matchAll(/&#96;+/gu)).reduce(L5 · 열 13, 3)</code><br><code>4 text.matchAll(/&#96;+/gu)</code><br><code>6 fence ← "&#96;".repeat(fenceLength)</code> | <code>8 {text: (((prefix + text) + "\n") + fence), reviewRange: {start: prefix.length, end: (prefix.length + text.length)}}</code> | <code>7 prefix = &#96;다음 코드 블록의 검토 요청에 답하세요.\n\n${fence}text\n&#96;</code> | — |
| [review-prompt.js:5](../../../../src/review-prompt.js#L5) · 열 13 <code>Array.from&#91;0&#93;(length, match)</code><br>↳ <code>literalReviewPrompt L3 · 열 8</code> | <code>5 Math.max(length, (match&#91;0&#93;.length + 1))</code> | <code>Math.max(length, (match&#91;0&#93;.length + 1))</code> | — | — |
| [review-prompt.js:12](../../../../src/review-prompt.js#L12) · 열 8 <code>persistedReviewBody(text)</code> | <code>14 start ← text.indexOf(marker)</code><br><code>15 end ← text.lastIndexOf("\n")</code><br><code>17 body ← text.slice((start + marker.length), end)</code> | <code>16 undefined</code><br><code>18 ((literalReviewPrompt(body).text === text) ? body : undefined)</code> | <code>13 marker = "text\n"</code> | <code>16 if ((start &lt; 0) &#124;&#124; (end &lt;= (start + marker.length))) → Return</code> |
