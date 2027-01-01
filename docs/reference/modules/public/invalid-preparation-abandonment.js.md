---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# public/invalid-preparation-abandonment.js

[모듈 색인](../README.md) · [소스](../../../../public/invalid-preparation-abandonment.js)


[구현](../../../../public/invalid-preparation-abandonment.js) · <code>SHA-256 5f04ea0a416d5f2c02fdffbca8e0e497dbf1f27a0cb432b8c95d8965a6fde3f6</code>

**외부 공개 이름** <code>renderInvalidAbandonment</code><br><code>invalidAbandonmentInput</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [public/app.js](app.js.md) | 6 | <code>import { renderInvalidAbandonment, invalidAbandonmentInput }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [invalid-preparation-abandonment.js:1](../../../../public/invalid-preparation-abandonment.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [invalid-preparation-abandonment.js:1](../../../../public/invalid-preparation-abandonment.js#L1) · 열 8 <code>renderInvalidAbandonment($, active, pending)</code> | <code>8 Boolean(pending)</code> | — | <code>2 $("discardHeading").textContent = (active ? "무효 응답을 보존하고 준비 포기" : "확인되지 않은 요청 정리")</code><br><code>3 $("discardExplanation").textContent = (pending ? "저장된 종결 요청을 같은 ID로 계속합니다." : (active ? "응답 원문과 검증 실패를 보존합니다. 이 준비는 포기되며 정상 수신 확인이나 재전송은 하지 않습니다." : "응답 결과를 확인할 수 없을 때만 사용합니다. 같은 요청은 자동 재전송하지 않습니다."))</code><br><code>6 $("discardConsent").textContent = (active ? "이 무효 응답을 채택하지 않고 해당 준비를 포기합니다." : "원래 ChatGPT 응답 결과를 확인하지 못했습니다.")</code><br><code>8 $("discardPageRisk").hidden = (!active &#124;&#124; Boolean(pending))</code><br><code>9 $("discardDeliveryButton").textContent = (pending ? "같은 종결 요청 계속" : $("discardHeading").textContent)</code> | — |
| [invalid-preparation-abandonment.js:12](../../../../public/invalid-preparation-abandonment.js#L12) · 열 8 <code>invalidAbandonmentInput($, preparation)</code> | <code>21 $("discardReason").value.trim()</code> | <code>15 {deliveryId: session.activeDeliveryId, sessionId: session.sessionId, runId: preparation.preparationId, conversationId: session.conversationId, conversationUrl: session.conversationUrl, abandonInvalidResponseConfirmed: (pending?.abandonInvalidResponseConfirmed ?? $("discardUnresolved").checked), noAutomaticResendConfirmed: (pending?.noAutomaticResendConfirmed ?? $("discardNoResend").checked), pageStateUnconfirmedConfirmed: (pending?.pageStateUnconfirmedConfirmed ?? $("discardPageUnconfirmed").checked), reason: (pending?.reason ?? $("discardReason").value.trim()), ...(pending ? {requestId: pending.requestId, expectedVersion: pending.expectedVersion} : {})}</code> | <code>13 session = preparation.webSession</code><br><code>14 pending = preparation.deliveries.find(d =&gt; d.deliveryId === session.activeDeliveryId)?.invalidAbandonmentIntent</code> | — |
| [invalid-preparation-abandonment.js:14](../../../../public/invalid-preparation-abandonment.js#L14) · 열 47 <code>preparation.deliveries.find&#91;0&#93;(d)</code><br>↳ <code>invalidAbandonmentInput L12 · 열 8</code> | — | <code>(d.deliveryId === session.activeDeliveryId)</code> | — | — |
