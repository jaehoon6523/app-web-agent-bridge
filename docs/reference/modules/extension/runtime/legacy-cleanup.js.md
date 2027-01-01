---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/legacy-cleanup.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/legacy-cleanup.js)


[구현](../../../../../extension/runtime/legacy-cleanup.js) · <code>SHA-256 9a0361d021ff72bd03653bf39ff16d99d58b68be4b1f5100b384f66bc013e79a</code>

**외부 공개 이름** <code>clearLegacyTestDelivery</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/controller-connection.js](../controller-connection.js.md) | 8 | <code>import { clearLegacyTestDelivery }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [legacy-cleanup.js:1](../../../../../extension/runtime/legacy-cleanup.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [legacy-cleanup.js:1](../../../../../extension/runtime/legacy-cleanup.js#L1) · 열 8 <code>async clearLegacyTestDelivery({ store, turnGate, broadcastPopupState })</code> | <code>2 turnGate.assertIdle("Legacy delivery cleanup")</code><br><code>3 state ← await store.clearLegacyTestDelivery()</code><br><code>4 broadcastPopupState()</code> | <code>5 state</code> | — | — |
