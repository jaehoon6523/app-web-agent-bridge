---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/agent-attribution.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/agent-attribution.js)


[구현](../../../../../src/domain/agent-attribution.js) · <code>SHA-256 a076fdbb5cec137c5c7265bce320bff0fbd949f1dd10db6c0c29aeac9fd81ba5</code>

**외부 공개 이름** <code>matchesSessionBinding</code><br><code>matchesSessionTurnIdentity</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-response-context.js](../orchestration/discussion-response-context.js.md) | 2 | <code>import { matchesSessionTurnIdentity }</code> |
| [src/orchestration/discussion-session-binding.js](../orchestration/discussion-session-binding.js.md) | 2 | <code>import { matchesSessionBinding, matchesSessionTurnIdentity }</code> |
| [src/persistence/turn-submission-links.js](../persistence/turn-submission-links.js.md) | 2 | <code>import { matchesSessionBinding }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [agent-attribution.js:1](../../../../../src/domain/agent-attribution.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [agent-attribution.js:1](../../../../../src/domain/agent-attribution.js#L1) · 열 8 <code>matchesSessionBinding(session, binding, { versionOffset = 0 } = {})</code> | — | <code>2 ((((session?.sessionId === binding?.sessionId) &amp;&amp; (session?.version === (binding?.version + versionOffset))) &amp;&amp; (session?.externalSessionId === binding?.externalSessionId)) &amp;&amp; (session?.externalLocator === binding?.externalLocator))</code> | — | — |
| [agent-attribution.js:8](../../../../../src/domain/agent-attribution.js#L8) · 열 8 <code>matchesSessionTurnIdentity(actual, expected)</code> | — | <code>9 ((actual?.sessionId === expected?.sessionId) &amp;&amp; (actual?.turnId === expected?.turnId))</code> | — | — |
