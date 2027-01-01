---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/selectors/composer-selectors.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/selectors/composer-selectors.js)


[구현](../../../../../extension/selectors/composer-selectors.js) · <code>SHA-256 096350360f0fca708b76a1fc16462593f27501c19d06f95276bd282b4ed26c60</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [composer-selectors.js:1](../../../../../extension/selectors/composer-selectors.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2()</code> | — | — | — |
| [composer-selectors.js:1](../../../../../extension/selectors/composer-selectors.js#L1) · 열 2 <code>&#91;-1&#93;()</code> | <code>3 new Error("Selector registry was not initialized")</code><br><code>4 Object.freeze(&#91;"#prompt-textarea", "#prompt-textarea&#91;contenteditable='true'&#93;&#91;role='textbox'&#93;", "&#91;data-testid='composer'&#93; &#91;contenteditable='true'&#93;", "&#91;contenteditable='true'&#93;&#91;data-lexical-editor='true'&#93;", "form textarea"&#93;)</code> | <code>throw 3 new Error("Selector registry was not initialized")</code> | <code>2 registry = globalThis.ChatGptBridgeSelectors</code><br><code>4 registry.groups.composer = Object.freeze(&#91;"#prompt-textarea", "#prompt-textarea&#91;contenteditable='true'&#93;&#91;role='textbox'&#93;", "&#91;data-testid='composer'&#93; &#91;contenteditable='true'&#93;", "&#91;contenteditable='true'&#93;&#91;data-lexical-editor='true'&#93;", "form textarea"&#93;)</code> | <code>3 if !registry?.groups → Throw</code> |
