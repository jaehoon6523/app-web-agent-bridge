---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/fixture.mjs

[모듈 색인](../../README.md) · [소스](../../../../../provider-sdk/conformance-tests/fixture.mjs)


[구현](../../../../../provider-sdk/conformance-tests/fixture.mjs) · <code>SHA-256 da213d64a10050b72256a68669b1b6623e9fdeea6afd2c76f61fa3434ce7c52d</code>

**외부 공개 이름** <code>fixture</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 15 | <code>Event</code> | <code>—</code> | — |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/run.mjs](run.mjs.md) | 7 | <code>import {fixture}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [fixture.mjs:1](../../../../../provider-sdk/conformance-tests/fixture.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [fixture.mjs:2](../../../../../provider-sdk/conformance-tests/fixture.mjs#L2) · 열 8 <code>fixture(spec)</code> | <code>5 input ← node({value: "", dispatchEvent: L5 · 열 45})</code><br><code>6 send ← node({click: L6 · 열 27})</code><br><code>14 node()</code> | <code>19 {doc, state, nodes, context, input, send, node, expected: {conversationId: "conv_1", prompt: "test prompt", answer: "fixture answer"}, duplicateComposer: L21 · 열 22, setGenerating: L22 · 열 18, seedHistory: L23 · 열 16, documentKey: L24 · 열 17}</code> | <code>3 state = {clicks: 0, messages: &#91;&#93;, attempts: 0, guards: 0}</code><br><code>13 nodes = {textarea: &#91;input&#93;, "button.send": &#91;send&#93;, "button.stop": &#91;&#93;, ".login": &#91;&#93;, "&#91;data-role&#93;": state.messages}</code><br><code>14 doc = {location: {href: spec.rootUrl}, title: "Demo", body: node(), defaultView: {getComputedStyle: L15 · 열 35, Event: class {}}, querySelector: L16 · 열 19, querySelectorAll: L16 · 열 45}</code><br><code>17 context = {attemptId: "fixture-attempt", assertCanMutate: L17 · 열 63, observe: L18 · 열 12}</code> | — |
| [fixture.mjs:4](../../../../../provider-sdk/conformance-tests/fixture.mjs#L4) · 열 16 <code>node(extra={})</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>{isConnected: true, getClientRects: L4 · 열 64, getAttribute: L4 · 열 86, ...extra}</code> | — | — |
| [fixture.mjs:4](../../../../../provider-sdk/conformance-tests/fixture.mjs#L4) · 열 64 <code>getClientRects()</code><br>↳ <code>node L4 · 열 16</code> | — | <code>&#91;{}&#93;</code> | — | — |
| [fixture.mjs:4](../../../../../provider-sdk/conformance-tests/fixture.mjs#L4) · 열 86 <code>getAttribute()</code><br>↳ <code>node L4 · 열 16</code> | — | <code>null</code> | — | — |
| [fixture.mjs:5](../../../../../provider-sdk/conformance-tests/fixture.mjs#L5) · 열 45 <code>dispatchEvent()</code><br>↳ <code>fixture L2 · 열 8</code> | <code>5 state.onInput?.()</code> | — | — | — |
| [fixture.mjs:6](../../../../../provider-sdk/conformance-tests/fixture.mjs#L6) · 열 27 <code>click()</code><br>↳ <code>fixture L2 · 열 8</code><br><code>input.value</code> | <code>10 state.messages.push(node({innerText, getAttribute: L10 · 열 56}))</code><br><code>10 node({innerText, getAttribute: L10 · 열 56})</code> | — | <code>7 state.clicks++</code><br><code>8 doc.location.href = ((new URL(spec.rootUrl).origin + spec.conversationPrefix) + "conv_1")</code><br><code>11 input.value = ""</code> | <code>9 ForOf const &#91;role,innerText&#93; of &#91;&#91;"user", input.value&#93;, &#91;"assistant", "fixture answer"&#93;&#93;</code> |
| [fixture.mjs:10](../../../../../provider-sdk/conformance-tests/fixture.mjs#L10) · 열 56 <code>getAttribute(k)</code><br>↳ <code>click L6 · 열 27</code> | — | <code>((k === "data-role") ? role : null)</code> | — | — |
| [fixture.mjs:15](../../../../../provider-sdk/conformance-tests/fixture.mjs#L15) · 열 35 <code>getComputedStyle()</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>{display: "block", visibility: "visible"}</code> | — | — |
| [fixture.mjs:16](../../../../../provider-sdk/conformance-tests/fixture.mjs#L16) · 열 19 <code>querySelector()</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>null</code> | — | — |
| [fixture.mjs:16](../../../../../provider-sdk/conformance-tests/fixture.mjs#L16) · 열 45 <code>querySelectorAll(s)</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>(nodes&#91;s&#93; ?? &#91;&#93;)</code> | — | — |
| [fixture.mjs:17](../../../../../provider-sdk/conformance-tests/fixture.mjs#L17) · 열 63 <code>assertCanMutate()</code><br>↳ <code>fixture L2 · 열 8</code> | — | — | <code>17 state.guards++</code> | — |
| [fixture.mjs:18](../../../../../provider-sdk/conformance-tests/fixture.mjs#L18) · 열 12 <code>observe(event)</code><br>↳ <code>fixture L2 · 열 8</code> | — | — | <code>18 state.attempts++</code> | <code>18 if (event === "SEND_ATTEMPTED")</code> |
| [fixture.mjs:21](../../../../../provider-sdk/conformance-tests/fixture.mjs#L21) · 열 22 <code>duplicateComposer()</code><br>↳ <code>fixture L2 · 열 8</code> | <code>21 nodes.textarea.push(node({value: ""}))</code><br><code>21 node({value: ""})</code> | — | — | — |
| [fixture.mjs:22](../../../../../provider-sdk/conformance-tests/fixture.mjs#L22) · 열 18 <code>setGenerating(on)</code><br>↳ <code>fixture L2 · 열 8</code> | <code>22 node()</code> | — | <code>22 nodes&#91;"button.stop"&#93; = (on ? &#91;node()&#93; : &#91;&#93;)</code> | — |
| [fixture.mjs:23](../../../../../provider-sdk/conformance-tests/fixture.mjs#L23) · 열 16 <code>seedHistory()</code><br>↳ <code>fixture L2 · 열 8</code> | <code>23 state.messages.push(node({innerText: "fixture answer", getAttribute: L23 · 열 85}))</code><br><code>23 node({innerText: "fixture answer", getAttribute: L23 · 열 85})</code> | — | — | — |
| [fixture.mjs:23](../../../../../provider-sdk/conformance-tests/fixture.mjs#L23) · 열 85 <code>getAttribute(k)</code><br>↳ <code>seedHistory L23 · 열 16</code> | — | <code>((k === "data-role") ? "assistant" : null)</code> | — | — |
| [fixture.mjs:24](../../../../../provider-sdk/conformance-tests/fixture.mjs#L24) · 열 17 <code>documentKey()</code><br>↳ <code>fixture L2 · 열 8</code> | — | <code>doc</code> | — | — |
