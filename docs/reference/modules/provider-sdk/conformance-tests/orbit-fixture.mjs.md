---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/orbit-fixture.mjs

[모듈 색인](../../README.md) · [소스](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs)


[구현](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs) · <code>SHA-256 577f84a0161b2be3689ee2e8f91a9902454af3a37670a0a3b862eaa561c8fa70</code>

**외부 공개 이름** <code>fixture</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [provider-sdk/conformance-tests/orbit-dom.mjs](orbit-dom.mjs.md) | <code>import {fixture as base}</code> | <code>base → fixture L2 · 열 8</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [orbit-fixture.mjs:1](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [orbit-fixture.mjs:2](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L2) · 열 8 <code>fixture(spec, options={})</code><br><code>env.expected</code><br><code>env.documentKey</code><br><code>env.seedHistory</code><br><code>env.duplicateComposer</code><br><code>env.doc.querySelectorAll.bind</code><br><code>env.doc</code><br><code>env.doc.querySelectorAll</code><br><code>env.input</code><br><code>env.composer</code><br><code>env.requireFreshLocalIds</code> | <code>3 env ← base(spec, options)</code><br><code>8 originalQuery ← env.doc.querySelectorAll.bind(env.doc)</code> | <code>12 env</code> | <code>4 env.expected = {conversationId: 'or9', prompt: 'independent orbit prompt', answer: 'Orbital reply: independent orbit prompt'}</code><br><code>5 env.documentKey = L5 · 열 19</code><br><code>6 env.seedHistory = L6 · 열 19</code><br><code>7 env.duplicateComposer = L7 · 열 25</code><br><code>9 env.doc.querySelectorAll = L9 · 열 28</code><br><code>10 env.input = env.composer</code><br><code>11 env.requireFreshLocalIds = true</code> | — |
| [orbit-fixture.mjs:5](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L5) · 열 19 <code>env.documentKey()</code><br>↳ <code>fixture L2 · 열 8</code><br><code>env.doc.location.href</code><br><code>env.doc.orbitEpoch</code> | — | <code>&#96;${env.doc.location.href}&#124;${env.doc.orbitEpoch}&#96;</code> | — | — |
| [orbit-fixture.mjs:6](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L6) · 열 19 <code>env.seedHistory()</code><br>↳ <code>fixture L2 · 열 8</code><br><code>env.shell.append</code><br><code>env.node</code> | <code>6 a ← env.shell.append(env.node({tag: 'li', attrs: {'data-orbit-entry': '', 'data-kind': 'question'}}))</code><br><code>6 env.node({tag: 'li', attrs: {'data-orbit-entry': '', 'data-kind': 'question'}})</code><br><code>6 a.append(env.node({tag: 'p', attrs: {'data-orbit-text': ''}, text: 'older'}))</code><br><code>6 env.node({tag: 'p', attrs: {'data-orbit-text': ''}, text: 'older'})</code><br><code>6 b ← env.shell.append(env.node({tag: 'li', attrs: {'data-orbit-entry': '', 'data-kind': 'answer'}}))</code><br><code>6 env.node({tag: 'li', attrs: {'data-orbit-entry': '', 'data-kind': 'answer'}})</code><br><code>6 b.append(env.node({tag: 'p', attrs: {'data-orbit-text': ''}, text: 'older answer'}))</code><br><code>6 env.node({tag: 'p', attrs: {'data-orbit-text': ''}, text: 'older answer'})</code> | — | — | — |
| [orbit-fixture.mjs:7](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L7) · 열 25 <code>env.duplicateComposer()</code><br>↳ <code>fixture L2 · 열 8</code><br><code>env.shell.append</code><br><code>env.node</code> | <code>7 env.shell.append(env.node({tag: 'input', attrs: {role: 'combobox', 'data-orbit-compose': ''}, value: ''}))</code><br><code>7 env.node({tag: 'input', attrs: {role: 'combobox', 'data-orbit-compose': ''}, value: ''})</code> | <code>env.shell.append(env.node({tag: 'input', attrs: {role: 'combobox', 'data-orbit-compose': ''}, value: ''}))</code> | — | — |
| [orbit-fixture.mjs:9](../../../../../provider-sdk/conformance-tests/orbit-fixture.mjs#L9) · 열 28 <code>env.doc.querySelectorAll(selector)</code><br>↳ <code>fixture L2 · 열 8</code><br><code>env.shell.querySelectorAll</code> | <code>9 env.shell.querySelectorAll(selector)</code><br><code>9 originalQuery(selector)</code> | <code>((selector === 'input&#91;role="combobox"&#93;&#91;data-orbit-compose&#93;') ? env.shell.querySelectorAll(selector) : originalQuery(selector))</code> | — | — |
