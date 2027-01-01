---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/agent-blocked.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/agent-blocked.js)


[구현](../../../../../src/domain/agent-blocked.js) · <code>SHA-256 1aab0ae12fc381f4a1c421874ebceb682f4ffc0254f8a0f0e6a026100223e8d7</code>

**외부 공개 이름** <code>deriveAgentBlockedDecisionIds</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/agent-packets.js](agent-packets.js.md) | <code>import { validateBlockedPacket }</code> | <code>validateBlockedPacket → deriveAgentBlockedDecisionIds L4 · 열 8</code> |
| 2 | [src/domain/canonical-json.js](canonical-json.js.md) | <code>import { sha256CanonicalJson }</code> | <code>sha256CanonicalJson → texts.map&#91;0&#93;@12.34</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-blocked.js](../orchestration/discussion-blocked.js.md) | 1 | <code>import { deriveAgentBlockedDecisionIds }</code> |
| [src/persistence/control-side-record-links.js](../persistence/control-side-record-links.js.md) | 2 | <code>import { deriveAgentBlockedDecisionIds }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [agent-blocked.js:1](../../../../../src/domain/agent-blocked.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [agent-blocked.js:4](../../../../../src/domain/agent-blocked.js#L4) · 열 8 <code>deriveAgentBlockedDecisionIds(message)</code><br><code>message?.messageId</code><br><code>message.messageId.length</code><br><code>message.normalizedPacket</code> | <code>6 new TypeError("Agent BLOCKED decision identity requires messageId.")</code><br><code>8 packet ← validateBlockedPacket(message.normalizedPacket)</code><br><code>12 Object.freeze(texts.map(L12 · 열 34))</code><br><code>12 texts.map(L12 · 열 34)</code> | <code>12 Object.freeze(texts.map(L12 · 열 34))</code><br><code>throw 6 new TypeError("Agent BLOCKED decision identity requires messageId.")</code> | <code>9 texts = ((packet.required_decisions.length &gt; 0) ? packet.required_decisions : &#91;packet.description&#93;)</code> | <code>5 if ((typeof message?.messageId !== "string") &#124;&#124; (message.messageId.length === 0)) → Throw</code> |
| [agent-blocked.js:12](../../../../../src/domain/agent-blocked.js#L12) · 열 34 <code>texts.map&#91;0&#93;(text, index)</code><br>↳ <code>deriveAgentBlockedDecisionIds L4 · 열 8</code><br><code>message.messageId</code> | <code>13 sha256CanonicalJson({messageId: message.messageId, index, text}).slice(7)</code> | <code>&#96;decision_${sha256CanonicalJson({ messageId: message.messageId, index, text }).slice(7)}&#96;</code> | — | — |
