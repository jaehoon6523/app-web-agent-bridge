---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/manual-followup.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/manual-followup.js)


[구현](../../../../../extension/runtime/manual-followup.js) · <code>SHA-256 3a4aabc5bf813192be5ec982e0c8d977bf292ad58e5e38eab3fc021eb82336b4</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [manual-followup.js:1](../../../../../extension/runtime/manual-followup.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2(globalThis)</code> | — | — | — |
| [manual-followup.js:1](../../../../../extension/runtime/manual-followup.js#L1) · 열 2 <code>exposeManualFollowupSelector(root)</code> | <code>30 Object.freeze({selectExplicitManualFollowup})</code> | — | <code>30 root.ChatGptBridgeManualFollowup = Object.freeze({selectExplicitManualFollowup})</code> | — |
| [manual-followup.js:2](../../../../../extension/runtime/manual-followup.js#L2) · 열 3 <code>selectExplicitManualFollowup(messages, originalAssistantMessageId)</code><br>↳ <code>exposeManualFollowupSelector L1 · 열 2</code> | <code>3 Array.isArray(messages)</code><br><code>4 Object.freeze({status: "UNAVAILABLE"})</code><br><code>6 originals ← messages.filter(L6 · 열 39)</code><br><code>8 Object.freeze({status: "UNAVAILABLE"})</code><br><code>11 trailing ← messages.filter(L12 · 열 15).sort(L14 · 열 13)</code><br><code>15 Object.freeze({status: "NONE"})</code><br><code>17 Object.freeze({status: "WAITING", userMessageId: trailing&#91;0&#93;.id})</code><br><code>21 Object.freeze({status: "AMBIGUOUS"})</code><br><code>23 Object.freeze({status: "MATCHED", userMessageId: trailing&#91;0&#93;.id, assistantMessageId: trailing&#91;1&#93;.id})</code> | <code>4 Object.freeze({status: "UNAVAILABLE"})</code><br><code>8 Object.freeze({status: "UNAVAILABLE"})</code><br><code>15 Object.freeze({status: "NONE"})</code><br><code>17 Object.freeze({status: "WAITING", userMessageId: trailing&#91;0&#93;.id})</code><br><code>21 Object.freeze({status: "AMBIGUOUS"})</code><br><code>23 Object.freeze({status: "MATCHED", userMessageId: trailing&#91;0&#93;.id, assistantMessageId: trailing&#91;1&#93;.id})</code> | <code>10 original = originals&#91;0&#93;</code> | <code>3 if ((!Array.isArray(messages) &#124;&#124; (typeof originalAssistantMessageId !== "string")) &#124;&#124; !originalAssistantMessageId) → Return</code><br><code>8 if (originals.length !== 1) → Return</code><br><code>15 if (trailing.length === 0) → Return</code><br><code>16 if (((trailing.length === 1) &amp;&amp; (trailing&#91;0&#93;.role === "user")) &amp;&amp; trailing&#91;0&#93;.id) → Return</code><br><code>19 if (((((trailing.length !== 2) &#124;&#124; (trailing&#91;0&#93;.role !== "user")) &#124;&#124; (trailing&#91;1&#93;.role !== "assistant")) &#124;&#124; !trailing&#91;0&#93;.id) &#124;&#124; !trailing&#91;1&#93;.id) → Return</code> |
| [manual-followup.js:6](../../../../../extension/runtime/manual-followup.js#L6) · 열 39 <code>messages.filter&#91;0&#93;(message)</code><br>↳ <code>selectExplicitManualFollowup L2 · 열 3</code><br><code>message?.role</code><br><code>message.id</code> | — | <code>((message?.role === "assistant") &amp;&amp; (message.id === originalAssistantMessageId))</code> | — | — |
| [manual-followup.js:12](../../../../../extension/runtime/manual-followup.js#L12) · 열 15 <code>messages .filter&#91;0&#93;(message)</code><br>↳ <code>selectExplicitManualFollowup L2 · 열 3</code><br><code>message?.role</code><br><code>message?.index</code><br><code>message.index</code> | <code>12 &#91;"user", "assistant"&#93;.includes(message?.role)</code><br><code>13 Number.isFinite(message?.index)</code> | <code>((&#91;"user", "assistant"&#93;.includes(message?.role) &amp;&amp; Number.isFinite(message?.index)) &amp;&amp; (message.index &gt; original.index))</code> | — | — |
| [manual-followup.js:14](../../../../../extension/runtime/manual-followup.js#L14) · 열 13 <code>messages .filter&#91;0&#93;(a, b)</code><br>↳ <code>selectExplicitManualFollowup L2 · 열 3</code> | — | <code>(a.index - b.index)</code> | — | — |
