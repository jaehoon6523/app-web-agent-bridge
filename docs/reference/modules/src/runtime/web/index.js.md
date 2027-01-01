---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/index.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/index.js)


[구현](../../../../../../src/runtime/web/index.js) · <code>SHA-256 e5a99149cc0d1a1e450c2078fc1129d2431d88f6588e23169af47c065f2d9612</code>

**외부 공개 이름** <code>export * from "./auth.js";</code><br><code>export * from "./binding.js";</code><br><code>export * from "./controller-packet.js";</code><br><code>export * from "./markers.js";</code><br><code>export * from "./observation.js";</code><br><code>export * from "./protocol.js";</code><br><code>export * from "./provider-registry.js";</code><br><code>export * from "./provider-sessions.js";</code><br><code>export * from "./session-adapter.js";</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/auth.js](auth.js.md) | <code>export *</code> | — |
| 2 | [src/runtime/web/binding.js](binding.js.md) | <code>export *</code> | — |
| 3 | [src/runtime/web/controller-packet.js](controller-packet.js.md) | <code>export *</code> | — |
| 4 | [src/runtime/web/markers.js](markers.js.md) | <code>export *</code> | — |
| 5 | [src/runtime/web/observation.js](observation.js.md) | <code>export *</code> | — |
| 6 | [src/runtime/web/protocol.js](protocol.js.md) | <code>export *</code> | — |
| 7 | [src/runtime/web/provider-registry.js](provider-registry.js.md) | <code>export *</code> | — |
| 8 | [src/runtime/web/provider-sessions.js](provider-sessions.js.md) | <code>export *</code> | — |
| 9 | [src/runtime/web/session-adapter.js](session-adapter.js.md) | <code>export *</code> | — |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/handoff-live-query.mjs](../../../scripts/handoff-live-query.mjs.md) | 10 | <code>import {WebSessionAdapter, createWebSessionBinding}</code> |
| [src/plain-review-preflight.js](../../plain-review-preflight.js.md) | 8 | <code>import { ChatGptWebSessionAdapter, createWebSessionBinding, createReviewerWebProviderSessions, WebExtensionTransport, }</code> |
| [src/plain-routes.js](../../plain-routes.js.md) | 9 | <code>import { ChatGptWebSessionAdapter, createWebSessionBinding, createReviewerWebProviderSessions, WebExtensionTransport, }</code> |
| [src/server.js](../../server.js.md) | 33 | <code>import { CHATGPT_WEB_PROVIDER, createWebSessionBinding, createReviewerWebProviderSessions, WebExtensionTransport, }</code> |
| [tests/helpers/extension-browser.mjs](../../../tests/helpers/extension-browser.mjs.md) | 8 | <code>import { ChatGptWebSessionAdapter, WebExtensionTransport, WebSessionAdapter }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [index.js:1](../../../../../../src/runtime/web/index.js#L1) · 열 1 <code>module</code> | — | — | — | — |
