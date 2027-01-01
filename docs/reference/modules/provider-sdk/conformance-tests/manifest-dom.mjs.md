---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/manifest-dom.mjs

[모듈 색인](../../README.md) · [소스](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs)


[구현](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs) · <code>SHA-256 7dfe8f943ea4282e48daaf2db2fa5f262206af1a27adb38f0740c8223aa76cbc</code>

**외부 공개 이름** <code>samples</code><br><code>manifestDOM</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 20 | <code>Control</code> | <code>Element</code> | <code>isConnected</code><br><code>disabled</code><br><code>getBoundingClientRect</code><br><code>compareDocumentPosition</code><br><code>focus</code> |
| 66 | <code>HTMLTextAreaElement</code> | <code>—</code> | — |
| 66 | <code>HTMLInputElement</code> | <code>—</code> | — |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [tests/helpers/aud14-dom.js](../../tests/helpers/aud14-dom.js.md) | <code>import {Element,fixtureMessage}</code> | <code>Element → module L1 · 열 1</code><br><code>fixtureMessage → message L7 · 열 12</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/builtins.mjs](builtins.mjs.md) | 10 | <code>import {manifestDOM,samples}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [manifest-dom.mjs:1](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L1) · 열 1 <code>module</code> | — | — | <code>samples = &#91;{root: "https://chatgpt.com/", prefix: "/c/", extra: &#91;"/uc/item", "/g/example/c/item", "/c/WEB:temporary", "/c/local-chatgpt%3Atest"&#93;, invalidURLs: &#91;"/c/a%2Fb", "/uc/%ZZ"&#93;, editor: "#prompt-textarea", send: "button&#91;data-testid='send-button'&#93;", stop: "button&#91;data-testid='stop-button'&#93;", message: L7 · 열 12}, {root: "https://claude.ai/new", prefix: "/chat/", extra: &#91;"/new/", "/settings", "/chat/a%20b", "/new/x"&#93;, editor: '&#91;data-testid="chat-input"&#93;&#91;contenteditable="true"&#93;', send: 'button&#91;data-testid="chat-input-send"&#93;', stop: 'button&#91;data-testid="stop-button"&#93;', message: L15 · 열 12}&#93;</code> | — |
| [manifest-dom.mjs:7](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L7) · 열 12 <code>message(role, text, id)</code> | <code>8 {node,content,parent} ← fixtureMessage(role, text, {id})</code> | <code>11 node</code> | <code>9 element.isConnected = true</code><br><code>10 parent.attrs&#91;"data-talvt-turn-state"&#93; = "complete"</code> | <code>9 ForOf const element of &#91;node, content, parent&#93;</code><br><code>10 if (role === "assistant")</code> |
| [manifest-dom.mjs:15](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L15) · 열 12 <code>message(role, text, id)</code> | <code>16 new Control("DIV", {"data-testid": (role + "-message"), "data-message-id": id, "aria-busy": "false"}, text)</code> | <code>16 new Control("DIV", {"data-testid": (role + "-message"), "data-message-id": id, "aria-busy": "false"}, text)</code> | — | — |
| [manifest-dom.mjs:23](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L23) · 열 24 <code>Control.getBoundingClientRect()</code> | — | <code>23 {width: 240, height: 34}</code> | — | — |
| [manifest-dom.mjs:24](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L24) · 열 26 <code>Control.compareDocumentPosition(other)</code> | — | <code>24 ((this.order &lt; other.order) ? 4 : 2)</code> | — | — |
| [manifest-dom.mjs:25](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L25) · 열 8 <code>Control.focus()</code> | — | — | — | — |
| [manifest-dom.mjs:28](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L28) · 열 8 <code>manifestDOM(spec)</code><br><code>input.focus</code><br><code>input.closest</code> | <code>32 buttons ← new Control("FORM")</code><br><code>32 send ← new Control("BUTTON")</code><br><code>32 stop ← new Control("BUTTON")</code><br><code>33 input ← new Control("DIV", {contenteditable: "true", role: "textbox"})</code><br><code>35 new Control("BODY")</code><br><code>69 sample.invalidURLs?.map(L69 · 열 47)</code> | <code>69 {invalidURLs: sample.invalidURLs?.map(path=&gt;spec.origin+path), globals, doc, state, expected, input, documentKey: L69 · 열 116, context: {assertCanMutate: L70 · 열 29, observe: L70 · 열 55}, seedHistory: L71 · 열 17, setGenerating: L71 · 열 68, duplicateComposer: L72 · 열 23}</code> | <code>29 {sample} = spec</code><br><code>30 state = {clicks: 0, attempts: 0, guards: 0}</code><br><code>31 location = {href: spec.rootUrl}</code><br><code>32 messages = &#91;&#93;</code><br><code>34 fields = &#91;input&#93;</code><br><code>35 doc = {title: "", body: new Control("BODY"), location, visibilityState: "visible", hasFocus: L35 · 열 92, querySelector: L36 · 열 19, querySelectorAll: L37 · 열 21, createRange: L43 · 열 17, execCommand: L44 · 열 16}</code><br><code>50 input.focus = L50 · 열 15</code><br><code>51 input.closest = L51 · 열 17</code><br><code>52 buttons.querySelectorAll = L52 · 열 28</code><br><code>58 expected = {conversationId: spec.id, prompt: "shared send 42", answer: "answer 42"}</code><br><code>59 send.click = L59 · 열 14</code><br><code>66 globals = {document: doc, location, HTMLElement: Control, HTMLTextAreaElement: class {}, HTMLInputElement: class {}, getComputedStyle: L67 · 열 22, window: {getSelection: L68 · 열 26}}</code> | — |
| [manifest-dom.mjs:35](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L35) · 열 92 <code>hasFocus()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>true</code> | — | — |
| [manifest-dom.mjs:36](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L36) · 열 19 <code>querySelector(q)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>(doc.querySelectorAll(q)&#91;0&#93; ?? null)</code> | — | — |
| [manifest-dom.mjs:37](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L37) · 열 21 <code>querySelectorAll(q)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | <code>41 messages.filter(L41 · 열 30)</code> | <code>38 fields</code><br><code>39 &#91;send&#93;</code><br><code>40 &#91;stop&#93;</code><br><code>41 messages.filter(L41 · 열 30)</code> | — | <code>38 if (q === sample.editor) → Return</code><br><code>39 if (q === sample.send) → Return</code><br><code>40 if ((q === sample.stop) &amp;&amp; state.generating) → Return</code> |
| [manifest-dom.mjs:41](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L41) · 열 30 <code>messages.filter&#91;0&#93;(node)</code><br>↳ <code>querySelectorAll L37 · 열 21</code> | <code>41 node.matches(q)</code> | <code>node.matches(q)</code> | — | — |
| [manifest-dom.mjs:43](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L43) · 열 17 <code>createRange()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>{selectNodeContents: L43 · 열 41}</code> | — | — |
| [manifest-dom.mjs:43](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L43) · 열 41 <code>selectNodeContents()</code><br>↳ <code>createRange L43 · 열 17</code> | — | — | — | — |
| [manifest-dom.mjs:44](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L44) · 열 16 <code>execCommand(command, _, text)</code><br>↳ <code>manifestDOM L28 · 열 8</code><br><code>input.text</code> | <code>47 state.onInput?.()</code> | <code>45 false</code><br><code>48 true</code> | <code>46 input.text = text</code> | <code>45 if (command !== "insertText") → Return</code> |
| [manifest-dom.mjs:50](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L50) · 열 15 <code>input.focus()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | — | <code>50 doc.activeElement = input</code> | — |
| [manifest-dom.mjs:51](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L51) · 열 17 <code>input.closest(q)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>((q === "form") ? buttons : null)</code> | — | — |
| [manifest-dom.mjs:52](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L52) · 열 28 <code>buttons.querySelectorAll(q)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | <code>52 q.split(", ").includes(sample.send)</code> | <code>(q.split(", ").includes(sample.send) ? &#91;send&#93; : &#91;&#93;)</code> | — | — |
| [manifest-dom.mjs:53](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L53) · 열 3 <code>append(role, text)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | <code>54 node ← sample.message(role, text, ("message-" + messages.length))</code><br><code>56 messages.push(node)</code> | — | <code>55 node.order = messages.length</code> | — |
| [manifest-dom.mjs:59](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L59) · 열 14 <code>send.click()</code><br>↳ <code>manifestDOM L28 · 열 8</code><br><code>input.innerText</code><br><code>input.text</code> | <code>61 append("user", input.innerText)</code><br><code>64 append("assistant", expected.answer)</code> | — | <code>60 state.clicks++</code><br><code>62 input.text = ""</code><br><code>63 location.href = spec.url</code> | — |
| [manifest-dom.mjs:67](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L67) · 열 22 <code>getComputedStyle()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>{visibility: "visible", display: "block"}</code> | — | — |
| [manifest-dom.mjs:68](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L68) · 열 26 <code>getSelection()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>{removeAllRanges: L68 · 열 47, addRange: L68 · 열 60}</code> | — | — |
| [manifest-dom.mjs:68](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L68) · 열 47 <code>removeAllRanges()</code><br>↳ <code>getSelection L68 · 열 26</code> | — | — | — | — |
| [manifest-dom.mjs:68](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L68) · 열 60 <code>addRange()</code><br>↳ <code>getSelection L68 · 열 26</code> | — | — | — | — |
| [manifest-dom.mjs:69](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L69) · 열 47 <code>sample.invalidURLs?.map&#91;0&#93;(path)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>(spec.origin + path)</code> | — | — |
| [manifest-dom.mjs:69](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L69) · 열 116 <code>documentKey()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | <code>doc</code> | — | — |
| [manifest-dom.mjs:70](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L70) · 열 29 <code>assertCanMutate()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | — | <code>70 state.guards++</code> | — |
| [manifest-dom.mjs:70](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L70) · 열 55 <code>observe(stage)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | — | <code>70 state.attempts++</code> | <code>70 if (stage === "SEND_ATTEMPTED")</code> |
| [manifest-dom.mjs:71](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L71) · 열 17 <code>seedHistory()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | <code>71 append("assistant", "old answer")</code> | <code>append("assistant", "old answer")</code> | — | — |
| [manifest-dom.mjs:71](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L71) · 열 68 <code>setGenerating(value)</code><br>↳ <code>manifestDOM L28 · 열 8</code> | — | — | <code>71 state.generating = value</code> | — |
| [manifest-dom.mjs:72](../../../../../provider-sdk/conformance-tests/manifest-dom.mjs#L72) · 열 23 <code>duplicateComposer()</code><br>↳ <code>manifestDOM L28 · 열 8</code> | <code>72 fields.push(new Control("DIV"))</code><br><code>72 new Control("DIV")</code> | <code>fields.push(new Control("DIV"))</code> | — | — |
