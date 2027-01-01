---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/selectors/stop-button-selectors.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/selectors/stop-button-selectors.js)


[구현](../../../../../extension/selectors/stop-button-selectors.js) · <code>SHA-256 2eac5ad605d6ca46c6f4c0d13670da3460289d5dbf6b4fff7290d0b40b1e1524</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [stop-button-selectors.js:1](../../../../../extension/selectors/stop-button-selectors.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2()</code> | — | — | — |
| [stop-button-selectors.js:1](../../../../../extension/selectors/stop-button-selectors.js#L1) · 열 2 <code>&#91;-1&#93;()</code> | <code>3 new Error("Selector registry was not initialized")</code><br><code>4 Object.freeze(&#91;"button&#91;data-testid='stop-button'&#93;", "button&#91;aria-label='Stop generating'&#93;", "button&#91;aria-label*='Stop'&#93;", "button&#91;aria-label*='중지'&#93;"&#93;)</code> | <code>throw 3 new Error("Selector registry was not initialized")</code> | <code>2 registry = globalThis.ChatGptBridgeSelectors</code><br><code>4 registry.groups.stopButton = Object.freeze(&#91;"button&#91;data-testid='stop-button'&#93;", "button&#91;aria-label='Stop generating'&#93;", "button&#91;aria-label*='Stop'&#93;", "button&#91;aria-label*='중지'&#93;"&#93;)</code> | <code>3 if !registry?.groups → Throw</code> |
