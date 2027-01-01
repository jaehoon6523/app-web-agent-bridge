---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/selectors/message-selectors.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/selectors/message-selectors.js)


[구현](../../../../../extension/selectors/message-selectors.js) · <code>SHA-256 67f6f0c20f9f026a1704c50d038577dbc6692f44527dff5f600838ab606c54ec</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [message-selectors.js:1](../../../../../extension/selectors/message-selectors.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2()</code> | — | — | — |
| [message-selectors.js:1](../../../../../extension/selectors/message-selectors.js#L1) · 열 2 <code>&#91;-1&#93;()</code> | <code>3 new Error("Selector registry was not initialized")</code><br><code>4 Object.freeze(&#91;"&#91;data-testid^='conversation-turn-'&#93;", ".user-turn, .agent-turn, .assistant-turn", "&#91;data-message-author-role&#93;", "article &#91;data-message-author-role&#93;"&#93;)</code><br><code>10 Object.freeze(&#91;"&#91;data-message-id&#93;", "&#91;data-turn-id&#93;&#91;data-testid^='conversation-turn-'&#93;", "article&#91;data-testid^='conversation-turn-'&#93;", "article"&#93;)</code><br><code>16 Object.freeze(&#91;"&#91;data-testid='collapsible-user-message-content'&#93;", "&#91;data-message-content&#93;", ".markdown", "&#91;class*='markdown'&#93;"&#93;)</code> | <code>throw 3 new Error("Selector registry was not initialized")</code> | <code>2 registry = globalThis.ChatGptBridgeSelectors</code><br><code>4 registry.groups.message = Object.freeze(&#91;"&#91;data-testid^='conversation-turn-'&#93;", ".user-turn, .agent-turn, .assistant-turn", "&#91;data-message-author-role&#93;", "article &#91;data-message-author-role&#93;"&#93;)</code><br><code>10 registry.groups.messageContainer = Object.freeze(&#91;"&#91;data-message-id&#93;", "&#91;data-turn-id&#93;&#91;data-testid^='conversation-turn-'&#93;", "article&#91;data-testid^='conversation-turn-'&#93;", "article"&#93;)</code><br><code>16 registry.groups.messageContent = Object.freeze(&#91;"&#91;data-testid='collapsible-user-message-content'&#93;", "&#91;data-message-content&#93;", ".markdown", "&#91;class*='markdown'&#93;"&#93;)</code> | <code>3 if !registry?.groups → Throw</code> |
