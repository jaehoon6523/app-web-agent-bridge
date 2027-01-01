---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/batch07-cross-review-policy.js

[모듈 색인](../README.md) · [소스](../../../../scripts/batch07-cross-review-policy.js)


[구현](../../../../scripts/batch07-cross-review-policy.js) · <code>SHA-256 064024a39c205c50700550798969e62f957cbd8de82ff94ac47fda029057b3a4</code>

**외부 공개 이름** <code>crossReviewAction</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/batch07-cross-review-policy.test.mjs](batch07-cross-review-policy.test.mjs.md) | 4 | <code>import { crossReviewAction }</code> |
| [scripts/batch07-cross-review-readiness.mjs](batch07-cross-review-readiness.mjs.md) | 9 | <code>import { crossReviewAction }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [batch07-cross-review-policy.js:1](../../../../scripts/batch07-cross-review-policy.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [batch07-cross-review-policy.js:1](../../../../scripts/batch07-cross-review-policy.js#L1) · 열 8 <code>crossReviewAction({ existingRun = null, requestState = "NOT_SENT", preflightPassed = false, apiReady = false })</code> | — | <code>2 "READ_EXISTING"</code><br><code>3 "LOOKUP_ONLY"</code><br><code>4 "BLOCK_API_NOT_READY"</code><br><code>5 (preflightPassed ? "SUBMIT_ONCE" : "BLOCK_PREFLIGHT")</code> | — | <code>2 if existingRun → Return</code><br><code>3 if (requestState !== "NOT_SENT") → Return</code><br><code>4 if !apiReady → Return</code> |
