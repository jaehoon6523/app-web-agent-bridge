---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/discussion-turn-evidence.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/discussion-turn-evidence.js)


[구현](../../../../../src/orchestration/discussion-turn-evidence.js) · <code>SHA-256 6c685f261ac98c724aa265f89db4676d657366b6083dfa5c0cc87ae14a88b6bd</code>

**외부 공개 이름** <code>discussionTurnEvidence</code><br><code>discussionSubmissionEvidence</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256CanonicalJson, sha256Text }</code> | <code>sha256CanonicalJson → discussionTurnEvidence L4 · 열 8, discussionSubmissionEvidence L22 · 열 8</code><br><code>sha256Text → discussionTurnEvidence L4 · 열 8</code> |
| 2 | [src/domain/agent-messages.js](../domain/agent-messages.js.md) | <code>import { validateAgentTurnInput }</code> | <code>validateAgentTurnInput → discussionTurnEvidence L4 · 열 8, discussionSubmissionEvidence L22 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](discussion-controller.js.md) | 38 | <code>import { discussionSubmissionEvidence, discussionTurnEvidence, }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [discussion-turn-evidence.js:1](../../../../../src/orchestration/discussion-turn-evidence.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [discussion-turn-evidence.js:4](../../../../../src/orchestration/discussion-turn-evidence.js#L4) · 열 8 <code>discussionTurnEvidence({ turnInput, deliveryId, idempotencyKey })</code> | <code>5 validateAgentTurnInput(turnInput)</code><br><code>7 new TypeError("deliveryId must be a non-empty string.")</code><br><code>10 new TypeError("idempotencyKey must be a non-empty string.")</code><br><code>12 Object.freeze({inputId: turnInput.inputId, inputHash: sha256CanonicalJson(turnInput), deliveryId, idempotencyKeyHash: sha256Text(idempotencyKey), targetActor: turnInput.targetActor, sourceMessageId: turnInput.sourceMessageId})</code><br><code>14 sha256CanonicalJson(turnInput)</code><br><code>16 sha256Text(idempotencyKey)</code> | <code>12 Object.freeze({inputId: turnInput.inputId, inputHash: sha256CanonicalJson(turnInput), deliveryId, idempotencyKeyHash: sha256Text(idempotencyKey), targetActor: turnInput.targetActor, sourceMessageId: turnInput.sourceMessageId})</code><br><code>throw 7 new TypeError("deliveryId must be a non-empty string.")</code><br><code>throw 10 new TypeError("idempotencyKey must be a non-empty string.")</code> | — | <code>6 if ((typeof deliveryId !== "string") &#124;&#124; (deliveryId.length === 0)) → Throw</code><br><code>9 if ((typeof idempotencyKey !== "string") &#124;&#124; (idempotencyKey.length === 0)) → Throw</code> |
| [discussion-turn-evidence.js:22](../../../../../src/orchestration/discussion-turn-evidence.js#L22) · 열 8 <code>discussionSubmissionEvidence({ turnInput, deliveryId, sessionId, turnId, providerReceipt, attemptCount, })</code> | <code>30 validateAgentTurnInput(turnInput)</code><br><code>31 Object.entries({deliveryId, sessionId, turnId})</code><br><code>33 new TypeError(&#96;${name} must be a non-empty string.&#96;)</code><br><code>39 Array.isArray(providerReceipt)</code><br><code>41 new TypeError("providerReceipt must be a plain object.")</code><br><code>43 Number.isSafeInteger(attemptCount)</code><br><code>44 new TypeError("attemptCount must be a positive safe integer.")</code><br><code>46 Object.freeze({deliveryId, inputId: turnInput.inputId, targetActor: turnInput.targetActor, sessionId, turnId, providerReceiptHash: sha256CanonicalJson(providerReceipt), attemptCount})</code><br><code>52 sha256CanonicalJson(providerReceipt)</code> | <code>46 Object.freeze({deliveryId, inputId: turnInput.inputId, targetActor: turnInput.targetActor, sessionId, turnId, providerReceiptHash: sha256CanonicalJson(providerReceipt), attemptCount})</code><br><code>throw 33 new TypeError(&#96;${name} must be a non-empty string.&#96;)</code><br><code>throw 41 new TypeError("providerReceipt must be a plain object.")</code><br><code>throw 44 new TypeError("attemptCount must be a positive safe integer.")</code> | — | <code>31 ForOf const &#91;name, value&#93; of Object.entries({deliveryId, sessionId, turnId})</code><br><code>32 if ((typeof value !== "string") &#124;&#124; (value.length === 0)) → Throw</code><br><code>36 if (((providerReceipt === null) &#124;&#124; (typeof providerReceipt !== "object")) &#124;&#124; Array.isArray(providerReceipt)) → Throw</code><br><code>43 if (!Number.isSafeInteger(attemptCount) &#124;&#124; (attemptCount &lt; 1)) → Throw</code> |
