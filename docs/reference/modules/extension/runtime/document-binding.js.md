---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/document-binding.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/document-binding.js)


[구현](../../../../../extension/runtime/document-binding.js) · <code>SHA-256 cbc6569122a70a8195c7a6c375168fe7ac05a10ca14768aaf47ece882bd1434c</code>

**외부 공개 이름** <code>inspectBoundDocument</code><br><code>createSuccessTrace</code><br><code>diagnosticMetadata</code><br><code>diagnosticError</code><br><code>errorPayload</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/diagnostic-projection.js](diagnostic-projection.js.md) | <code>import "./diagnostic-projection.js";</code> | — |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 19 | <code>import { inspectBoundDocument, createSuccessTrace, diagnosticError, diagnosticMetadata, errorPayload }</code> |
| [extension/runtime/bootstrap-recovery.js](bootstrap-recovery.js.md) | 4 | <code>import { createSuccessTrace }</code> |
| [extension/runtime/browser-runtime.js](browser-runtime.js.md) | 2 | <code>import { diagnosticMetadata }</code> |
| [extension/runtime/delivery-ack.js](delivery-ack.js.md) | 1 | <code>import { errorPayload }</code> |
| [extension/runtime/delivery-page.js](delivery-page.js.md) | 1 | <code>import { diagnosticMetadata }</code> |
| [extension/runtime/tab-diagnostics.js](tab-diagnostics.js.md) | 1 | <code>import { diagnosticMetadata }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [document-binding.js:1](../../../../../extension/runtime/document-binding.js#L1) · 열 1 <code>module</code> | — | — | <code>{ projectDiagnostics, projectedError } = globalThis.WebBridgeDiagnosticProjection</code> | — |
| [document-binding.js:4](../../../../../extension/runtime/document-binding.js#L4) · 열 8 <code>async inspectBoundDocument(tabs, tabId, expected)</code> | <code>5 page ← await tabs.sendMessage(tabId, {type: "agent.ping"}).catch(L5 · 열 76)</code><br><code>6 page.documentId.trim()</code><br><code>9 Object.assign(new Error("The bound ChatGPT document changed; prepare the session again."), {code: "WEB_DOCUMENT_CHANGED"})</code><br><code>9 new Error("The bound ChatGPT document changed; prepare the session again.")</code> | <code>13 {documentId: page.documentId, frameId: page.frameId}</code><br><code>throw 9 Object.assign(new Error("The bound ChatGPT document changed; prepare the session again."), {code: "WEB_DOCUMENT_CHANGED"})</code> | — | <code>6 if ((((((!page?.ok &#124;&#124; (typeof page.documentId !== "string")) &#124;&#124; !page.documentId.trim()) &#124;&#124; (page.frameId !== 0)) &#124;&#124; (page.url !== expected.conversationUrl)) &#124;&#124; (page.conversationId !== expected.conversationId)) &#124;&#124; (expected.documentId &amp;&amp; (page.documentId !== expected.documentId))) → Throw</code> |
| [document-binding.js:5](../../../../../extension/runtime/document-binding.js#L5) · 열 76 <code>tabs.sendMessage&#91;0&#93;()</code><br>↳ <code>inspectBoundDocument L4 · 열 8</code> | — | <code>null</code> | — | — |
| [document-binding.js:16](../../../../../extension/runtime/document-binding.js#L16) · 열 8 <code>createSuccessTrace(requestId, session)</code> | — | <code>17 {requestId, actionId: requestId, result: "success", tabId: session.tabId, bindingId: &#96;${session.sessionId}:${session.runId}&#96;, documentId: session.documentId, frameId: session.frameId}</code> | — | — |
| [document-binding.js:24](../../../../../extension/runtime/document-binding.js#L24) · 열 8 <code>diagnosticMetadata(value)</code> | <code>25 projectDiagnostics(value)</code> | <code>25 projectDiagnostics(value)</code> | — | — |
| [document-binding.js:28](../../../../../extension/runtime/document-binding.js#L28) · 열 8 <code>diagnosticError(error)</code> | <code>29 safe ← projectedError(error, "WEB_EXTENSION_ERROR")</code><br><code>31 JSON.stringify(details)</code> | <code>32 &#96;${safe.code}: ${safe.message}${suffix}&#96;</code> | <code>30 details = safe.details</code><br><code>31 suffix = ((details &amp;&amp; (typeof details === "object")) ? &#96; · 진단: ${JSON.stringify(details)}&#96; : "")</code> | — |
| [document-binding.js:35](../../../../../extension/runtime/document-binding.js#L35) · 열 8 <code>errorPayload(error)</code> | <code>36 { code, message, details } ← projectedError(error, "WEB_EXTENSION_ERROR")</code> | <code>37 {code, message, details}</code> | — | — |
