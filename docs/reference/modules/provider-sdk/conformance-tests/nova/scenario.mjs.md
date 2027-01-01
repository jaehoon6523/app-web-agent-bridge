---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/nova/scenario.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs)


[구현](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs) · <code>SHA-256 2e7fd5616e883ecb48b9967908f98d387a6f0f7de62c062e435537fbae6fd2e5</code>

**외부 공개 이름** <code>fixture</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [provider-sdk/conformance-tests/nova/fixture.mjs](fixture.mjs.md) | <code>import {fixture as original}</code> | <code>original → fixture L2 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/nova/mutations.mjs](mutations.mjs.md) | 2 | <code>import {fixture}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [scenario.mjs:1](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [scenario.mjs:2](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L2) · 열 8 <code>fixture(spec)</code> | <code>3 env ← original(spec)</code> | <code>5 {...env, expected: {conversationId: "nv7", prompt: "hello", answer: "NOVA answer: hello"}, documentKey: L7 · 열 17, duplicateComposer: L8 · 열 22, setGenerating: L9 · 열 18, seedHistory: L10 · 열 16}</code> | <code>4 {main,node,state,doc,nodes} = env</code> | — |
| [scenario.mjs:7](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L7) · 열 17 <code>documentKey()</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>doc.documentToken</code> | — | — |
| [scenario.mjs:8](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L8) · 열 22 <code>duplicateComposer()</code><br>↳ <code>fixture L2 · 열 8</code><br><code>env.input.attrs</code> | <code>8 nodes.textarea.push(node({tag: "div", attrs: {...env.input.attrs}}))</code><br><code>8 node({tag: "div", attrs: {...env.input.attrs}})</code> | — | — | — |
| [scenario.mjs:9](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L9) · 열 18 <code>setGenerating(on)</code><br>↳ <code>fixture L2 · 열 8</code> | — | — | <code>9 state.generating = on</code> | — |
| [scenario.mjs:10](../../../../../../provider-sdk/conformance-tests/nova/scenario.mjs#L10) · 열 16 <code>seedHistory()</code><br>↳ <code>fixture L2 · 열 8</code> | <code>11 old ← main.append(node({tag: "article", attrs: {"data-nova-message": "", "data-speaker": "bot"}}))</code><br><code>11 node({tag: "article", attrs: {"data-nova-message": "", "data-speaker": "bot"}})</code><br><code>12 old.append(node({tag: "div", attrs: {"data-nova-body": ""}, text: "NOVA answer: hello"}))</code><br><code>12 node({tag: "div", attrs: {"data-nova-body": ""}, text: "NOVA answer: hello"})</code> | — | — | — |
