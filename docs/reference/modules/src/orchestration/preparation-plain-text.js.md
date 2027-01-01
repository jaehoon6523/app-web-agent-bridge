---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/preparation-plain-text.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/preparation-plain-text.js)


[구현](../../../../../src/orchestration/preparation-plain-text.js) · <code>SHA-256 fff5e0fa86c36b03a9a6ac1b1ac1165a732a621b9088b78f1d7604211abee501</code>

**외부 공개 이름** <code>PLAIN_TEXT_DISCUSSION</code><br><code>ADVISORY_FORMAT_INSTRUCTIONS</code><br><code>advisoryOpening</code><br><code>hasControllerPacketMarker</code><br><code>preservesPlainTextDiscussion</code><br><code>plainTextDiscussionAgreement</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/plain-role-loop.js](plain-role-loop.js.md) | 3 | <code>import { ADVISORY_FORMAT_INSTRUCTIONS }</code> |
| [src/orchestration/preparation-diagnostics.js](preparation-diagnostics.js.md) | 2 | <code>import { hasControllerPacketMarker }</code> |
| [src/orchestration/preparation-response-format.js](preparation-response-format.js.md) | 3 | <code>import { hasControllerPacketMarker }</code> |
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 17 | <code>import { PLAIN_TEXT_DISCUSSION, preservesPlainTextDiscussion, plainTextDiscussionAgreement, advisoryOpening }</code> |
| [src/orchestration/preparation-web-command.js](preparation-web-command.js.md) | 8 | <code>import { PLAIN_TEXT_DISCUSSION }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preparation-plain-text.js:1](../../../../../src/orchestration/preparation-plain-text.js#L1) · 열 1 <code>module</code> | — | — | <code>PLAIN_TEXT_DISCUSSION = "PLAIN_TEXT_DISCUSSION"</code><br><code>ADVISORY_FORMAT_INSTRUCTIONS = "응답 형식은 자유롭게 선택하세요. 답변을 다시 쓰거나 특정 머리말·태그·마크업을 붙일 필요는 없습니다."</code><br><code>packetMarker = /&lt;\/?controller_packet\b&#124;CONTROLLER_PACKET_BEGIN&#124;CONTROLLER_PACKET_END/i</code> | — |
| [preparation-plain-text.js:4](../../../../../src/orchestration/preparation-plain-text.js#L4) · 열 8 <code>advisoryOpening(objective)</code> | <code>5 &#91;"역할과 첫 목표", "당신은 이 프로젝트의 독립 기술 자문입니다. 사용자와 다른 에이전트의 주장도 근거에 따라 검토하세요. 확인된 사실, 추론, 미확인을 구분하고, 접근 자체가 비효율적이면 이유와 대안을 제시하세요. 비판적 검토를 해주세요.", ("첫 목표: " + objective), ADVISORY_FORMAT_INSTRUCTIONS&#93;.join("\n\n")</code> | <code>5 &#91;"역할과 첫 목표", "당신은 이 프로젝트의 독립 기술 자문입니다. 사용자와 다른 에이전트의 주장도 근거에 따라 검토하세요. 확인된 사실, 추론, 미확인을 구분하고, 접근 자체가 비효율적이면 이유와 대안을 제시하세요. 비판적 검토를 해주세요.", ("첫 목표: " + objective), ADVISORY_FORMAT_INSTRUCTIONS&#93;.join("\n\n")</code> | — | — |
| [preparation-plain-text.js:14](../../../../../src/orchestration/preparation-plain-text.js#L14) · 열 8 <code>hasControllerPacketMarker(rawText)</code> | <code>15 packetMarker.test(rawText)</code><br><code>15 /^&#91;\t &gt;&#93;*(?:답변시작&#124;답변끝)&#91;\t \\&#93;*\r?$/mu.test(rawText)</code> | <code>15 ((typeof rawText === "string") &amp;&amp; (packetMarker.test(rawText) &#124;&#124; /^&#91;\t &gt;&#93;*(?:답변시작&#124;답변끝)&#91;\t \\&#93;*\r?$/mu.test(rawText)))</code> | — | — |
| [preparation-plain-text.js:18](../../../../../src/orchestration/preparation-plain-text.js#L18) · 열 8 <code>preservesPlainTextDiscussion(context, delivery)</code> | — | <code>19 ((((context.acceptPlainTextDiscussion === true) &amp;&amp; (delivery.validation?.status === "CONFIRMED")) &amp;&amp; (delivery.validation.format === PLAIN_TEXT_DISCUSSION)) &amp;&amp; ((delivery.state === "ACKNOWLEDGED") ? (delivery.processingState === "COMPLETE") : (delivery.processingState === "ACK_PENDING")))</code> | — | — |
| [preparation-plain-text.js:26](../../../../../src/orchestration/preparation-plain-text.js#L26) · 열 8 <code>plainTextDiscussionAgreement(agreement)</code> | — | <code>27 {...agreement, status: "DISCUSSING", summary: "웹 설계자의 평문 응답을 확인하고 대화를 이어가세요."}</code> | — | — |
