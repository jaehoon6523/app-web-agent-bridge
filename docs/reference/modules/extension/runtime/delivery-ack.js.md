---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/delivery-ack.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/delivery-ack.js)


[구현](../../../../../extension/runtime/delivery-ack.js) · <code>SHA-256 fcd8994e47f624123b115558cb2ed6f7da465a23ff5d97871fd03068270bf79c</code>

**외부 공개 이름** <code>handleDeliveryAcknowledgement</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/document-binding.js](document-binding.js.md) | <code>import { errorPayload }</code> | <code>errorPayload → handleDeliveryAcknowledgement L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 32 | <code>import { handleDeliveryAcknowledgement as acknowledgeDeliveryMessage }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [delivery-ack.js:1](../../../../../extension/runtime/delivery-ack.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [delivery-ack.js:3](../../../../../extension/runtime/delivery-ack.js#L3) · 열 8 <code>async handleDeliveryAcknowledgement({ store, turnGate, message, send, broadcastPopupState, ownsPreparationTab = null })</code><br><code>message.requestId</code><br><code>message.payload?.sessionId</code><br><code>message.payload?.expected</code> | <code>6 turnGate?.reserve(message.requestId)</code><br><code>7 console.info("&#91;bridge:delivery:ack-received&#93;", {deliveryId: message.requestId})</code><br><code>8 before ← await store.read()</code><br><code>9 await store.clearDelivery(message.requestId, (message.payload?.sessionId ?? null), message.payload?.expected)</code><br><code>10 after ← await store.read()</code><br><code>11 console.info("&#91;bridge:delivery:ack-cleared&#93;", {deliveryId: message.requestId})</code><br><code>12 broadcastPopupState()</code><br><code>13 send({type: "web.delivery.acknowledged", requestId: message.requestId, payload: {currentDeliveryId: after.currentDeliveryId, sessionId: before.lastBoundSessionId, runId: before.lastBoundRunId, conversationUrl: before.conversationUrl, conversationId: before.conversationId, ...(await ownsPreparationTab?.(after) ? {bridgeOwnedTab: true} : {})}})</code><br><code>22 ownsPreparationTab?.(after)</code><br><code>26 send({type: "web.prompt.error", requestId: message.requestId, payload: errorPayload(error)})</code><br><code>26 errorPayload(error)</code><br><code>28 turnGate.release(held)</code> | — | <code>6 held = turnGate?.reserve(message.requestId)</code> | <code>25 Catch error</code><br><code>28 if held</code> |
