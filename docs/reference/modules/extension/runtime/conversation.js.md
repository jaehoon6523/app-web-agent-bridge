---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/conversation.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/conversation.js)


[구현](../../../../../extension/runtime/conversation.js) · <code>SHA-256 959f6650707b57e52e2554a991c9e9b788ce15bbe630eb52f882413fe246b5d1</code>

**외부 공개 이름** <code>export { CHATGPT_WEB_TARGET_PROVIDER, createWebTargetProviderRegistry, resolveWebTargetProvider } from "./provider-target.js";</code><br><code>canonicalChatGptUrl</code><br><code>conversationIdFromUrl</code><br><code>matchExactConversationTabs</code><br><code>validateLocalControllerUrl</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/provider-target.js](provider-target.js.md) | <code>import { CHATGPT_WEB_TARGET_PROVIDER, defaultWebTargetProviderRegistry, }</code> | <code>CHATGPT_WEB_TARGET_PROVIDER → module L1 · 열 1, canonicalChatGptUrl L8 · 열 8, conversationIdFromUrl L12 · 열 8</code><br><code>defaultWebTargetProviderRegistry → canonicalChatGptUrl L8 · 열 8, conversationIdFromUrl L12 · 열 8</code> |
| 6 | [extension/runtime/provider-target.js](provider-target.js.md) | <code>export { CHATGPT_WEB_TARGET_PROVIDER, createWebTargetProviderRegistry, resolveWebTargetProvider }</code> | <code>CHATGPT_WEB_TARGET_PROVIDER → module L1 · 열 1, canonicalChatGptUrl L8 · 열 8, conversationIdFromUrl L12 · 열 8</code><br><code>defaultWebTargetProviderRegistry → canonicalChatGptUrl L8 · 열 8, conversationIdFromUrl L12 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 6 | <code>import { canonicalChatGptUrl, conversationIdFromUrl }</code> |
| [extension/controller-connection.js](../controller-connection.js.md) | 6 | <code>import { validateLocalControllerUrl }</code> |
| [extension/runtime/delivery-review.js](delivery-review.js.md) | 5 | <code>import { validateLocalControllerUrl }</code> |
| [extension/runtime/preparation-tab-ownership.js](preparation-tab-ownership.js.md) | 2 | <code>import { canonicalChatGptUrl }</code> |
| [extension/runtime/storage.js](storage.js.md) | 3 | <code>import { validateLocalControllerUrl }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [conversation.js:1](../../../../../extension/runtime/conversation.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [conversation.js:8](../../../../../extension/runtime/conversation.js#L8) · 열 8 <code>canonicalChatGptUrl(value)</code> | <code>9 defaultWebTargetProviderRegistry.canonicalize(value, CHATGPT_WEB_TARGET_PROVIDER.provider)</code> | <code>9 defaultWebTargetProviderRegistry.canonicalize(value, CHATGPT_WEB_TARGET_PROVIDER.provider)</code> | — | — |
| [conversation.js:12](../../../../../extension/runtime/conversation.js#L12) · 열 8 <code>conversationIdFromUrl(value)</code> | <code>13 defaultWebTargetProviderRegistry.conversationIdFromUrl(value, CHATGPT_WEB_TARGET_PROVIDER.provider)</code> | <code>13 defaultWebTargetProviderRegistry.conversationIdFromUrl(value, CHATGPT_WEB_TARGET_PROVIDER.provider)</code> | — | — |
| [conversation.js:16](../../../../../extension/runtime/conversation.js#L16) · 열 8 <code>matchExactConversationTabs(tabs, { conversationUrl, conversationId })</code> | <code>17 expectedUrl ← canonicalChatGptUrl(conversationUrl)</code><br><code>18 Array.isArray(tabs)</code><br><code>19 Object.freeze({status: "NEEDS_REBIND", tab: null})</code><br><code>21 matches ← tabs.filter(L21 · 열 31)</code><br><code>25 Object.freeze({status: "NEEDS_REBIND", tab: null})</code><br><code>26 Object.freeze({status: "AMBIGUOUS", tab: null})</code><br><code>27 Object.freeze({status: "BOUND", tab: matches&#91;0&#93;})</code> | <code>19 Object.freeze({status: "NEEDS_REBIND", tab: null})</code><br><code>25 Object.freeze({status: "NEEDS_REBIND", tab: null})</code><br><code>26 Object.freeze({status: "AMBIGUOUS", tab: null})</code><br><code>27 Object.freeze({status: "BOUND", tab: matches&#91;0&#93;})</code> | — | <code>18 if ((!expectedUrl &#124;&#124; !conversationId) &#124;&#124; !Array.isArray(tabs)) → Return</code><br><code>25 if (matches.length === 0) → Return</code><br><code>26 if (matches.length &gt; 1) → Return</code> |
| [conversation.js:21](../../../../../extension/runtime/conversation.js#L21) · 열 31 <code>tabs.filter&#91;0&#93;(tab)</code><br>↳ <code>matchExactConversationTabs L16 · 열 8</code> | <code>22 canonicalChatGptUrl(tab?.url)</code><br><code>23 conversationIdFromUrl(tab?.url)</code> | <code>((canonicalChatGptUrl(tab?.url) === expectedUrl) &amp;&amp; (conversationIdFromUrl(tab?.url) === conversationId))</code> | — | — |
| [conversation.js:30](../../../../../extension/runtime/conversation.js#L30) · 열 8 <code>validateLocalControllerUrl(value)</code> | <code>33 new URL(value)</code><br><code>35 new TypeError("Controller URL is invalid")</code><br><code>37 &#91;"ws:", "wss:"&#93;.includes(url.protocol)</code><br><code>38 new TypeError("Controller URL must use ws:// or wss://")</code><br><code>40 &#91;"127.0.0.1", "localhost"&#93;.includes(url.hostname)</code><br><code>41 new TypeError("Controller URL must target the local machine")</code><br><code>44 new TypeError("Controller URL must not contain credentials, query parameters, or fragments")</code> | <code>46 url.href</code><br><code>throw 35 new TypeError("Controller URL is invalid")</code><br><code>throw 38 new TypeError("Controller URL must use ws:// or wss://")</code><br><code>throw 41 new TypeError("Controller URL must target the local machine")</code><br><code>throw 44 new TypeError("Controller URL must not contain credentials, query parameters, or fragments")</code> | <code>33 url = new URL(value)</code> | <code>34 Catch </code><br><code>37 if !&#91;"ws:", "wss:"&#93;.includes(url.protocol) → Throw</code><br><code>40 if !&#91;"127.0.0.1", "localhost"&#93;.includes(url.hostname) → Throw</code><br><code>43 if (((url.username &#124;&#124; url.password) &#124;&#124; url.search) &#124;&#124; url.hash) → Throw</code> |
