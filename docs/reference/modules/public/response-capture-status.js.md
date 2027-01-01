---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# public/response-capture-status.js

[모듈 색인](../README.md) · [소스](../../../../public/response-capture-status.js)


[구현](../../../../public/response-capture-status.js) · <code>SHA-256 8115a3c2fb9b9aed344a7835478229ba952b0339f4c1b95e11883cac7d7ed8c2</code>

**외부 공개 이름** <code>responseCaptureStatus</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [public/app.js](app.js.md) | 21 | <code>import { responseCaptureStatus }</code> |
| [public/plain-workspace.js](plain-workspace.js.md) | 3 | <code>import { responseCaptureStatus }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [response-capture-status.js:1](../../../../public/response-capture-status.js#L1) · 열 1 <code>module</code> | <code>1 sources ← new Set(&#91;"PROVIDER_COPY_BUTTON", "DOM_TEXT_ONLY", "UNKNOWN"&#93;)</code><br><code>2 fingerprints ← new Set(&#91;"MATCHED", "MISMATCHED", "UNAVAILABLE"&#93;)</code> | — | <code>sources = new Set(&#91;"PROVIDER_COPY_BUTTON", "DOM_TEXT_ONLY", "UNKNOWN"&#93;)</code><br><code>fingerprints = new Set(&#91;"MATCHED", "MISMATCHED", "UNAVAILABLE"&#93;)</code> | — |
| [response-capture-status.js:4](../../../../public/response-capture-status.js#L4) · 열 8 <code>responseCaptureStatus(capture)</code> | <code>5 sources.has(capture?.source)</code><br><code>6 fingerprints.has(capture?.fingerprintStatus)</code> | <code>9 {source, fingerprintStatus}</code> | <code>5 source = (sources.has(capture?.source) ? capture.source : "UNKNOWN")</code><br><code>6 fingerprintStatus = (fingerprints.has(capture?.fingerprintStatus) ? capture.fingerprintStatus : ((!capture?.observed &#124;&#124; (source !== "PROVIDER_COPY_BUTTON")) ? "UNAVAILABLE" : ((capture.fingerprintMatched === true) ? "MATCHED" : "MISMATCHED")))</code> | — |
