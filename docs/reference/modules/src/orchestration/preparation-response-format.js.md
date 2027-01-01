---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/preparation-response-format.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/preparation-response-format.js)


[구현](../../../../../src/orchestration/preparation-response-format.js) · <code>SHA-256 ba86d1b6ce1d392bf585489cc088e41c4ef683040212ae84c7df6c7e9b15d055</code>

**외부 공개 이름** <code>PREPARATION_JSON_OBJECT</code><br><code>parsePreparationResponse</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/controller-packet-envelope.js](../domain/controller-packet-envelope.js.md) | <code>import { assertPacketJsonDepth, ControllerPacketEnvelopeError, parseFinalControllerPacketJsonEnvelope }</code> | <code>assertPacketJsonDepth → parsePreparationResponse L7 · 열 8</code><br><code>ControllerPacketEnvelopeError → parsePreparationResponse L7 · 열 8</code><br><code>parseFinalControllerPacketJsonEnvelope → parsePreparationResponse L7 · 열 8</code> |
| 3 | [src/orchestration/preparation-plain-text.js](preparation-plain-text.js.md) | <code>import { hasControllerPacketMarker }</code> | <code>hasControllerPacketMarker → parsePreparationResponse L7 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/unattended-preparation-browser-suite.mjs](../../scripts/unattended-preparation-browser-suite.mjs.md) | 12 | <code>import { parsePreparationResponse }</code> |
| [src/orchestration/invalid-preparation-abandonment.js](invalid-preparation-abandonment.js.md) | 4 | <code>import { parsePreparationResponse }</code> |
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 12 | <code>import { parsePreparationResponse, PREPARATION_JSON_OBJECT }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preparation-response-format.js:1](../../../../../src/orchestration/preparation-response-format.js#L1) · 열 1 <code>module</code> | — | — | <code>PREPARATION_JSON_OBJECT = "JSON_OBJECT_V1"</code> | — |
| [preparation-response-format.js:7](../../../../../src/orchestration/preparation-response-format.js#L7) · 열 8 <code>parsePreparationResponse(rawText, responseFormat)</code> | <code>8 parseFinalControllerPacketJsonEnvelope(rawText)</code><br><code>10 new ControllerPacketEnvelopeError("Unsupported preparation response format.", "INVALID_PACKET_JSON")</code><br><code>12 rawText.trim()</code><br><code>13 new ControllerPacketEnvelopeError("Agent response must be a non-empty string.", "EMPTY_AGENT_RESPONSE")</code><br><code>17 JSON.parse(rawText)</code><br><code>20 /^\p{L}.*(?:\s&#124;&#91;.!?。&#93;)&#91;\s\S&#93;*$/u.test(rawText.trim())</code><br><code>20 rawText.trim()</code><br><code>21 /&#91;\&#91;\&#93;{}:"\x60&#93;&#124;~{3}/u.test(rawText)</code><br><code>22 hasControllerPacketMarker(rawText)</code><br><code>23 /^\s*(?:true&#124;false&#124;null)\b/u.test(rawText)</code><br><code>24 new ControllerPacketEnvelopeError("Preparation response must contain exactly one JSON object.", (prose ? "CONTROLLER_PACKET_MISSING" : "INVALID_PACKET_JSON"))</code><br><code>27 assertPacketJsonDepth(parsed, 20)</code><br><code>28 rawText.trim()</code> | <code>8 parseFinalControllerPacketJsonEnvelope(rawText)</code><br><code>28 {parsed, packetText: rawText.trim()}</code><br><code>throw 10 new ControllerPacketEnvelopeError("Unsupported preparation response format.", "INVALID_PACKET_JSON")</code><br><code>throw 13 new ControllerPacketEnvelopeError("Agent response must be a non-empty string.", "EMPTY_AGENT_RESPONSE")</code><br><code>throw 24 new ControllerPacketEnvelopeError("Preparation response must contain exactly one JSON object.", (prose ? "CONTROLLER_PACKET_MISSING" : "INVALID_PACKET_JSON"))</code> | <code>17 parsed = JSON.parse(rawText)</code><br><code>20 prose = (((/^\p{L}.*(?:\s&#124;&#91;.!?。&#93;)&#91;\s\S&#93;*$/u.test(rawText.trim()) &amp;&amp; !/&#91;\&#91;\&#93;{}:"\x60&#93;&#124;~{3}/u.test(rawText)) &amp;&amp; !hasControllerPacketMarker(rawText)) &amp;&amp; !/^\s*(?:true&#124;false&#124;null)\b/u.test(rawText))</code> | <code>8 if (responseFormat === undefined) → Return</code><br><code>9 if (responseFormat !== PREPARATION_JSON_OBJECT) → Throw</code><br><code>12 if ((typeof rawText !== "string") &#124;&#124; (rawText.trim() === "")) → Throw</code><br><code>18 Catch </code> |
