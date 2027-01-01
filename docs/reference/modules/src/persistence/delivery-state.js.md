---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/delivery-state.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/delivery-state.js)


[구현](../../../../../src/persistence/delivery-state.js) · <code>SHA-256 fbd54bd6abed1a6b2b9686b51c1cb2fb5623869be88e8e9c54789b4b6be3f0f7</code>

**외부 공개 이름** <code>canTransitionDelivery</code><br><code>isSettledDeliveryState</code><br><code>requiresDeliveryReceipt</code><br><code>forbidsDeliveryReceipt</code><br><code>isUncertainDeliveryState</code><br><code>isResponsePendingDeliveryState</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/persistence/schema.js](schema.js.md) | <code>import { DeliveryState }</code> | <code>DeliveryState → module L1 · 열 1, forbidsDeliveryReceipt L56 · 열 8, isResponsePendingDeliveryState L64 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](../orchestration/discussion-controller.js.md) | 28 | <code>import { isResponsePendingDeliveryState }</code> |
| [src/orchestration/recovery-scan.js](../orchestration/recovery-scan.js.md) | 7 | <code>import { isUncertainDeliveryState }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 15 | <code>import { canTransitionDelivery }</code> |
| [src/persistence/turn-queue-links.js](turn-queue-links.js.md) | 22 | <code>import { isSettledDeliveryState }</code> |
| [src/persistence/turn-submission-links.js](turn-submission-links.js.md) | 13 | <code>import { forbidsDeliveryReceipt, isResponsePendingDeliveryState, requiresDeliveryReceipt, }</code> |
| [src/runtime/web/live-update.js](../runtime/web/live-update.js.md) | 3 | <code>import { isUncertainDeliveryState }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [delivery-state.js:1](../../../../../src/persistence/delivery-state.js#L1) · 열 1 <code>module</code> | <code>3 ALLOWED_DELIVERY_TRANSITIONS ← Object.freeze({&#91;DeliveryState.PENDING&#93;: new Set(&#91;DeliveryState.DISPATCHING, DeliveryState.FAILED&#93;), &#91;DeliveryState.DISPATCHING&#93;: new Set(&#91;DeliveryState.SUBMITTED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.SUBMITTED&#93;: new Set(&#91;DeliveryState.RESPONSE_STARTED, DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.RESPONSE_STARTED&#93;: new Set(&#91;DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.RESPONSE_COMPLETED&#93;: new Set(&#91;DeliveryState.RELAYED, DeliveryState.FAILED&#93;), &#91;DeliveryState.FAILED&#93;: new Set(&#91;DeliveryState.PENDING&#93;), &#91;DeliveryState.AMBIGUOUS&#93;: new Set(), &#91;DeliveryState.RELAYED&#93;: new Set()})</code><br><code>4 new Set(&#91;DeliveryState.DISPATCHING, DeliveryState.FAILED&#93;)</code><br><code>5 new Set(&#91;DeliveryState.SUBMITTED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;)</code><br><code>10 new Set(&#91;DeliveryState.RESPONSE_STARTED, DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;)</code><br><code>16 new Set(&#91;DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;)</code><br><code>21 new Set(&#91;DeliveryState.RELAYED, DeliveryState.FAILED&#93;)</code><br><code>25 new Set(&#91;DeliveryState.PENDING&#93;)</code><br><code>26 new Set()</code><br><code>27 new Set()</code><br><code>30 SETTLED_STATES ← new Set(&#91;DeliveryState.RESPONSE_COMPLETED, DeliveryState.RELAYED&#93;)</code><br><code>31 RECEIPT_REQUIRED_STATES ← new Set(&#91;DeliveryState.SUBMITTED, DeliveryState.RESPONSE_STARTED, DeliveryState.RESPONSE_COMPLETED, DeliveryState.RELAYED&#93;)</code><br><code>37 UNCERTAIN_STATES ← new Set(&#91;DeliveryState.DISPATCHING, DeliveryState.SUBMITTED, DeliveryState.RESPONSE_STARTED, DeliveryState.AMBIGUOUS&#93;)</code> | — | <code>ALLOWED_DELIVERY_TRANSITIONS = Object.freeze({&#91;DeliveryState.PENDING&#93;: new Set(&#91;DeliveryState.DISPATCHING, DeliveryState.FAILED&#93;), &#91;DeliveryState.DISPATCHING&#93;: new Set(&#91;DeliveryState.SUBMITTED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.SUBMITTED&#93;: new Set(&#91;DeliveryState.RESPONSE_STARTED, DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.RESPONSE_STARTED&#93;: new Set(&#91;DeliveryState.RESPONSE_COMPLETED, DeliveryState.FAILED, DeliveryState.AMBIGUOUS&#93;), &#91;DeliveryState.RESPONSE_COMPLETED&#93;: new Set(&#91;DeliveryState.RELAYED, DeliveryState.FAILED&#93;), &#91;DeliveryState.FAILED&#93;: new Set(&#91;DeliveryState.PENDING&#93;), &#91;DeliveryState.AMBIGUOUS&#93;: new Set(), &#91;DeliveryState.RELAYED&#93;: new Set()})</code><br><code>SETTLED_STATES = new Set(&#91;DeliveryState.RESPONSE_COMPLETED, DeliveryState.RELAYED&#93;)</code><br><code>RECEIPT_REQUIRED_STATES = new Set(&#91;DeliveryState.SUBMITTED, DeliveryState.RESPONSE_STARTED, DeliveryState.RESPONSE_COMPLETED, DeliveryState.RELAYED&#93;)</code><br><code>UNCERTAIN_STATES = new Set(&#91;DeliveryState.DISPATCHING, DeliveryState.SUBMITTED, DeliveryState.RESPONSE_STARTED, DeliveryState.AMBIGUOUS&#93;)</code> | — |
| [delivery-state.js:44](../../../../../src/persistence/delivery-state.js#L44) · 열 8 <code>canTransitionDelivery(from, to)</code> | <code>45 ALLOWED_DELIVERY_TRANSITIONS&#91;from&#93;?.has(to)</code> | <code>45 (ALLOWED_DELIVERY_TRANSITIONS&#91;from&#93;?.has(to) === true)</code> | — | — |
| [delivery-state.js:48](../../../../../src/persistence/delivery-state.js#L48) · 열 8 <code>isSettledDeliveryState(state)</code> | <code>49 SETTLED_STATES.has(state)</code> | <code>49 SETTLED_STATES.has(state)</code> | — | — |
| [delivery-state.js:52](../../../../../src/persistence/delivery-state.js#L52) · 열 8 <code>requiresDeliveryReceipt(state)</code> | <code>53 RECEIPT_REQUIRED_STATES.has(state)</code> | <code>53 RECEIPT_REQUIRED_STATES.has(state)</code> | — | — |
| [delivery-state.js:56](../../../../../src/persistence/delivery-state.js#L56) · 열 8 <code>forbidsDeliveryReceipt(state)</code> | — | <code>57 ((state === DeliveryState.PENDING) &#124;&#124; (state === DeliveryState.DISPATCHING))</code> | — | — |
| [delivery-state.js:60](../../../../../src/persistence/delivery-state.js#L60) · 열 8 <code>isUncertainDeliveryState(state)</code> | <code>61 UNCERTAIN_STATES.has(state)</code> | <code>61 UNCERTAIN_STATES.has(state)</code> | — | — |
| [delivery-state.js:64](../../../../../src/persistence/delivery-state.js#L64) · 열 8 <code>isResponsePendingDeliveryState(state)</code> | — | <code>65 ((state === DeliveryState.SUBMITTED) &#124;&#124; (state === DeliveryState.RESPONSE_STARTED))</code> | — | — |
