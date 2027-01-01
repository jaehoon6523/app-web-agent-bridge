---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/approved-web-providers.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/approved-web-providers.js)


[구현](../../../../../src/domain/approved-web-providers.js) · <code>SHA-256 8062550aee3dd6ee350746e18d15a3e3b620f6f56c5c99d296e7c65aac8cb2a7</code>

**외부 공개 이름** <code>approved</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/builtins.mjs](../../provider-sdk/conformance-tests/builtins.mjs.md) | 1 | <code>import {approved}</code> |
| [scripts/sync-provider-catalog.mjs](../../scripts/sync-provider-catalog.mjs.md) | 4 | <code>import { approved }</code> |
| [src/domain/web-provider-catalog.js](web-provider-catalog.js.md) | 3 | <code>import { approved }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [approved-web-providers.js:1](../../../../../src/domain/approved-web-providers.js#L1) · 열 1 <code>module</code> | — | — | <code>approved = &#91;{provider: "CHATGPT_WEB", rootUrl: "https://chatgpt.com/", route: "legacy-thread", sharedContentGroup: true, enabledWorkflows: &#91;"plain", "review"&#93;, recovery: "chatgpt-stable-pair", capabilities: {reviewAttachments: true, assistantCompletion: "optional", messageIdentity: "fallback-allowed", responseAccess: "dom-only"}, scripts: &#91;"runtime/providers/chatgpt-page.js"&#93;}, {provider: "CLAUDE_WEB", rootUrl: "https://claude.ai/new", route: "/chat/", idGrammar: "raw-segment", sharedContentGroup: true, enabledWorkflows: &#91;"plain", "review"&#93;, recovery: "claude-pair", capabilities: {reviewAttachments: false, assistantCompletion: "optional", messageIdentity: "fallback-allowed", responseAccess: "dom-only"}, scripts: &#91;"runtime/learned-composer.js", "runtime/providers/claude-page.js"&#93;}&#93;</code> | — |
