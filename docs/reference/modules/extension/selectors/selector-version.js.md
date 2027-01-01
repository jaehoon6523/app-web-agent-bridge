---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/selectors/selector-version.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/selectors/selector-version.js)


[구현](../../../../../extension/selectors/selector-version.js) · <code>SHA-256 390dfe48a12a8161292638bafd557b595e86cda52d92fe7f84ffa2bcbe905f1a</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [selector-version.js:1](../../../../../extension/selectors/selector-version.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2()</code> | — | — | — |
| [selector-version.js:1](../../../../../extension/selectors/selector-version.js#L1) · 열 2 <code>&#91;-1&#93;()</code> | <code>5 Object.create(null)</code> | <code>2 undefined</code> | <code>3 globalThis.ChatGptBridgeSelectors = {version: "2026-10-10.4", groups: Object.create(null), resolveFirst: L6 · 열 17}</code> | <code>2 if globalThis.ChatGptBridgeSelectors → Return</code> |
| [selector-version.js:6](../../../../../extension/selectors/selector-version.js#L6) · 열 17 <code>resolveFirst(group, queryAll, isEligible = () =&gt; true)</code><br>↳ <code>&#91;-1&#93;@1.2</code> | <code>8 Array.isArray(selectors)</code><br><code>10 match ← &#91;...queryAll(selector)&#93;.find(isEligible)</code><br><code>10 queryAll(selector)</code> | <code>8 null</code><br><code>11 {element: match, selector}</code><br><code>13 null</code> | <code>7 selectors = this.groups&#91;group&#93;</code> | <code>8 if !Array.isArray(selectors) → Return</code><br><code>9 ForOf const selector of selectors</code><br><code>11 if match → Return</code> |
| [selector-version.js:6](../../../../../extension/selectors/selector-version.js#L6) · 열 48 <code>λ()</code><br>↳ <code>resolveFirst L6 · 열 17</code> | — | <code>true</code> | — | — |
