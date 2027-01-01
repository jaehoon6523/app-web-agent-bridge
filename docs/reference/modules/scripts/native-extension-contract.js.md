---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/native-extension-contract.js

[모듈 색인](../README.md) · [소스](../../../../scripts/native-extension-contract.js)


[구현](../../../../scripts/native-extension-contract.js) · <code>SHA-256 7feb8156705d057548783aebe78820a2fb0c89e6ffafceedd6909df025a92541</code>

**외부 공개 이름** <code>nativeExtensionSteps</code><br><code>nativeExtensionComplete</code><br><code>sendNativePrompt</code><br><code>nativeFixtureHtml</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/content-lifecycle-browser-suite.mjs](content-lifecycle-browser-suite.mjs.md) | 6 | <code>import { nativeFixtureHtml }</code> |
| [scripts/native-extension-suite.mjs](native-extension-suite.mjs.md) | 10 | <code>import { nativeExtensionComplete, sendNativePrompt, nativeFixtureHtml }</code> |
| [scripts/verification-engine.mjs](verification-engine.mjs.md) | 5 | <code>import {nativeExtensionComplete}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [native-extension-contract.js:1](../../../../scripts/native-extension-contract.js#L1) · 열 1 <code>module</code> | <code>2 nativeExtensionSteps ← Object.freeze(&#91;'injection', 'diagnostic-export', 'window-resize', 'pending-reinjection', 'worker-restart', 'navigation', 'extension-reload'&#93;)</code> | — | <code>nativeExtensionSteps = Object.freeze(&#91;'injection', 'diagnostic-export', 'window-resize', 'pending-reinjection', 'worker-restart', 'navigation', 'extension-reload'&#93;)</code><br><code>nativeFixtureHtml = TemplateLiteral@28()</code> | — |
| [native-extension-contract.js:7](../../../../scripts/native-extension-contract.js#L7) · 열 8 <code>nativeExtensionComplete(receipt)</code> | <code>9 Array.isArray(receipt.steps)</code><br><code>10 receipt.steps.map(L10 · 열 34)</code><br><code>11 nativeExtensionSteps.every(L11 · 열 35)</code> | <code>8 (((((((receipt?.nativeExtension === true) &amp;&amp; (receipt.status === 'PASS')) &amp;&amp; (receipt.completed === true)) &amp;&amp; Array.isArray(receipt.steps)) &amp;&amp; (receipt.steps.length === nativeExtensionSteps.length)) &amp;&amp; (new Set(receipt.steps.map(L10 · 열 34)).size === nativeExtensionSteps.length)) &amp;&amp; nativeExtensionSteps.every(L11 · 열 35))</code> | — | — |
| [native-extension-contract.js:10](../../../../scripts/native-extension-contract.js#L10) · 열 34 <code>receipt.steps.map&#91;0&#93;(step)</code><br>↳ <code>nativeExtensionComplete L7 · 열 8</code> | — | <code>step.id</code> | — | — |
| [native-extension-contract.js:11](../../../../scripts/native-extension-contract.js#L11) · 열 35 <code>nativeExtensionSteps.every&#91;0&#93;(id)</code><br>↳ <code>nativeExtensionComplete L7 · 열 8</code> | <code>11 receipt.steps.some(L11 · 열 60)</code> | <code>receipt.steps.some(L11 · 열 60)</code> | — | — |
| [native-extension-contract.js:11](../../../../scripts/native-extension-contract.js#L11) · 열 60 <code>receipt.steps.some&#91;0&#93;(step)</code><br>↳ <code>nativeExtensionSteps.every&#91;0&#93;@11.35</code> | — | <code>((step.id === id) &amp;&amp; (step.pass === true))</code> | — | — |
| [native-extension-contract.js:15](../../../../scripts/native-extension-contract.js#L15) · 열 8 <code>async sendNativePrompt({tabId,binding,text})</code> | <code>16 reply ← await globalThis.chrome.tabs.sendMessage(tabId, {type: 'agent.prompt', requestId: binding.currentDeliveryId, payload: {text, controllerMessageId: binding.currentDeliveryId, runId: binding.lastBoundRunId, expectedDocumentId: binding.documentId, expectedFrameId: binding.frameId, expectedConversationUrl: binding.conversationUrl, expectedConversationId: binding.conversationId, timeoutMs: 60_000, stableMs: 1000}})</code><br><code>24 new Error(&#96;${reply?.code ?? 'NATIVE_PROMPT_REJECTED'}${reply?.evidence?.stage ? &#96; &#91;${reply.evidence.stage}&#93;&#96; : ''}: ${reply?.error ?? reply?.message ?? 'Content script rejected the native prompt.'}&#96;)</code> | <code>25 reply</code><br><code>throw 24 new Error(&#96;${reply?.code ?? 'NATIVE_PROMPT_REJECTED'}${reply?.evidence?.stage ? &#96; &#91;${reply.evidence.stage}&#93;&#96; : ''}: ${reply?.error ?? reply?.message ?? 'Content script rejected the native prompt.'}&#96;)</code> | — | <code>24 if !reply?.ok → Throw</code> |
