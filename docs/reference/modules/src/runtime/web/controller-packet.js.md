---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/controller-packet.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/controller-packet.js)


[구현](../../../../../../src/runtime/web/controller-packet.js) · <code>SHA-256 0332401a73793588599d4312f4a3d6006134bce5c81730e93c5bd76c900d9cf4</code>

**외부 공개 이름** <code>WebPacketError</code><br><code>parseFinalControllerPacket</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 6 | <code>WebPacketError</code> | <code>Error</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/controller-packet-envelope.js](../../domain/controller-packet-envelope.js.md) | <code>import { ControllerPacketEnvelopeError, parseFinalControllerPacketEnvelope, }</code> | <code>ControllerPacketEnvelopeError → parseFinalControllerPacket L14 · 열 8</code><br><code>parseFinalControllerPacketEnvelope → parseFinalControllerPacket L14 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/web/index.js](index.js.md) | 3 | <code>export *</code> |
| [src/runtime/web/session-adapter.js](session-adapter.js.md) | 9 | <code>import { parseFinalControllerPacket }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [controller-packet.js:1](../../../../../../src/runtime/web/controller-packet.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [controller-packet.js:7](../../../../../../src/runtime/web/controller-packet.js#L7) · 열 14 <code>WebPacketError.constructor(message, code)</code> | <code>8 super(message)</code> | — | <code>9 this.name = "WebPacketError"</code><br><code>10 this.code = code</code> | — |
| [controller-packet.js:14](../../../../../../src/runtime/web/controller-packet.js#L14) · 열 8 <code>parseFinalControllerPacket(rawText, options = undefined)</code> | <code>16 parseFinalControllerPacketEnvelope(rawText, options)</code><br><code>20 error ← new WebPacketError(cause.message, code)</code> | <code>16 parseFinalControllerPacketEnvelope(rawText, options)</code><br><code>throw 18 cause</code><br><code>throw 22 error</code> | <code>19 code = ((cause.code === "EMPTY_AGENT_RESPONSE") ? "EMPTY_WEB_RESPONSE" : cause.code)</code><br><code>21 error.cause = cause</code> | <code>17 Catch cause</code><br><code>18 if !(cause instanceof ControllerPacketEnvelopeError) → Throw</code> |
