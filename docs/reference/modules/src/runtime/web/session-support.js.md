---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/session-support.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/session-support.js)


[구현](../../../../../../src/runtime/web/session-support.js) · <code>SHA-256 9f1abb77e4f37ae829a2219aac9fa72cab07364eb8a39258a7489824abf2518f</code>

**외부 공개 이름** <code>assertDeliveryDiscardResponse</code><br><code>socketIsOpen</code><br><code>safeParseExtensionJson</code><br><code>resolveWebSessionProvider</code><br><code>assertWebSessionProviderBinding</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/provider-registry.js](provider-registry.js.md) | <code>import { webConversationProvider, webConversationProviderForUrl }</code> | <code>webConversationProvider → resolveWebSessionProvider L25 · 열 8</code><br><code>webConversationProviderForUrl → assertWebSessionProviderBinding L36 · 열 8</code> |
| 2 | [src/runtime/web/protocol.js](protocol.js.md) | <code>import { WebProtocolError }</code> | <code>WebProtocolError → assertDeliveryDiscardResponse L4 · 열 8, safeParseExtensionJson L17 · 열 8, resolveWebSessionProvider L25 · 열 8, assertWebSessionProviderBinding L36 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/web/extension-transport.js](extension-transport.js.md) | 4 | <code>import { safeParseExtensionJson, socketIsOpen }</code> |
| [src/runtime/web/session-adapter.js](session-adapter.js.md) | 10 | <code>import { assertDeliveryDiscardResponse, assertWebSessionProviderBinding, resolveWebSessionProvider }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [session-support.js:1](../../../../../../src/runtime/web/session-support.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [session-support.js:4](../../../../../../src/runtime/web/session-support.js#L4) · 열 8 <code>assertDeliveryDiscardResponse(payload, expected, invalid = false)</code><br><code>payload?.result</code> | <code>6 identity.push("intentHash", "requestId", "conversationId", "responseSha256", "responseBytes")</code><br><code>7 identity.some(L8 · 열 11)</code><br><code>9 new WebProtocolError("Discard confirmation identifies a different delivery", "DELIVERY_RECOVERY_MISMATCH")</code> | <code>throw 9 new WebProtocolError("Discard confirmation identifies a different delivery", "DELIVERY_RECOVERY_MISMATCH")</code> | <code>5 identity = &#91;"currentDeliveryId", "sessionId", "runId", "conversationUrl"&#93;</code> | <code>6 if invalid</code><br><code>7 if (((!invalid &amp;&amp; (payload?.result !== "discarded")) &#124;&#124; !payload) &#124;&#124; identity.some(L8 · 열 11)) → Throw</code> |
| [session-support.js:8](../../../../../../src/runtime/web/session-support.js#L8) · 열 11 <code>identity .some&#91;0&#93;(key)</code><br>↳ <code>assertDeliveryDiscardResponse L4 · 열 8</code> | — | <code>(payload&#91;key&#93; !== expected?.&#91;key&#93;)</code> | — | — |
| [session-support.js:13](../../../../../../src/runtime/web/session-support.js#L13) · 열 8 <code>socketIsOpen(socket)</code> | — | <code>14 (socket?.readyState === 1)</code> | — | — |
| [session-support.js:17](../../../../../../src/runtime/web/session-support.js#L17) · 열 8 <code>safeParseExtensionJson(raw)</code> | <code>19 JSON.parse(String(raw))</code><br><code>19 String(raw)</code><br><code>21 new WebProtocolError("Extension sent invalid JSON", "INVALID_JSON")</code> | <code>19 JSON.parse(String(raw))</code><br><code>throw 21 new WebProtocolError("Extension sent invalid JSON", "INVALID_JSON")</code> | — | <code>20 Catch </code> |
| [session-support.js:25](../../../../../../src/runtime/web/session-support.js#L25) · 열 8 <code>resolveWebSessionProvider(provider)</code> | <code>26 providerSpec ← webConversationProvider(provider)</code><br><code>28 new WebProtocolError(&#96;WebSessionAdapter provider ${String(provider)} is not registered&#96;, "WEB_PROVIDER_UNAVAILABLE")</code><br><code>29 String(provider)</code> | <code>33 providerSpec.provider</code><br><code>throw 28 new WebProtocolError(&#96;WebSessionAdapter provider ${String(provider)} is not registered&#96;, "WEB_PROVIDER_UNAVAILABLE")</code> | — | <code>27 if !providerSpec → Throw</code> |
| [session-support.js:36](../../../../../../src/runtime/web/session-support.js#L36) · 열 8 <code>assertWebSessionProviderBinding(binding, provider)</code> | <code>40 new WebProtocolError(&#96;Web session binding belongs to ${owner ?? "an unknown provider"}, not ${provider}&#96;, "WEB_SESSION_PROVIDER_MISMATCH")</code> | <code>37 binding</code><br><code>45 binding</code><br><code>throw 40 new WebProtocolError(&#96;Web session binding belongs to ${owner ?? "an unknown provider"}, not ${provider}&#96;, "WEB_SESSION_PROVIDER_MISMATCH")</code> | <code>38 owner = (webConversationProviderForUrl(binding?.conversationUrl)?.provider ?? null)</code> | <code>37 if (binding?.conversationUrl === null) → Return</code><br><code>39 if (owner !== provider) → Throw</code> |
