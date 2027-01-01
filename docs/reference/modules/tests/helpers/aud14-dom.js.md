---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# tests/helpers/aud14-dom.js

[모듈 색인](../../README.md) · [소스](../../../../../tests/helpers/aud14-dom.js)


[구현](../../../../../tests/helpers/aud14-dom.js) · <code>SHA-256 082418c228f8fcf153834342e38efd136ca9f7e4aa29b4528158bae7e678fb1e</code>

**외부 공개 이름** <code>Element</code><br><code>fixtureMessage</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 2 | <code>Element</code> | <code>—</code> | <code>constructor</code><br><code>append</code><br><code>getAttribute</code><br><code>classList</code><br><code>className</code><br><code>textContent</code><br><code>innerText</code><br><code>contains</code><br><code>matches</code><br><code>querySelectorAll</code><br><code>querySelector</code><br><code>closest</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/manifest-dom.mjs](../../provider-sdk/conformance-tests/manifest-dom.mjs.md) | 1 | <code>import {Element,fixtureMessage}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [aud14-dom.js:1](../../../../../tests/helpers/aud14-dom.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [aud14-dom.js:3](../../../../../tests/helpers/aud14-dom.js#L3) · 열 14 <code>Element.constructor(tagName = "DIV", attrs = {}, text = "")</code> | — | — | <code>3 this.tagName = tagName</code><br><code>3 this.attrs = attrs</code><br><code>3 this.text = text</code><br><code>3 this.children = &#91;&#93;</code><br><code>3 this.parentElement = null</code> | — |
| [aud14-dom.js:4](../../../../../tests/helpers/aud14-dom.js#L4) · 열 9 <code>Element.append(...children)</code> | <code>4 this.children.push(child)</code> | <code>4 this</code> | <code>4 child.parentElement = this</code> | <code>4 ForOf const child of children</code> |
| [aud14-dom.js:5](../../../../../tests/helpers/aud14-dom.js#L5) · 열 15 <code>Element.getAttribute(key)</code> | — | <code>5 (this.attrs&#91;key&#93; ?? null)</code> | — | — |
| [aud14-dom.js:6](../../../../../tests/helpers/aud14-dom.js#L6) · 열 16 <code>Element.classList()</code> | — | <code>6 {contains: L6 · 열 38}</code> | — | — |
| [aud14-dom.js:6](../../../../../tests/helpers/aud14-dom.js#L6) · 열 38 <code>contains(name)</code><br>↳ <code>Element.classList L6 · 열 16</code> | <code>6 (this.attrs.class ?? "").split(/\s+/u).includes(name)</code> | <code>(this.attrs.class ?? "").split(/\s+/u).includes(name)</code> | — | — |
| [aud14-dom.js:7](../../../../../tests/helpers/aud14-dom.js#L7) · 열 16 <code>Element.className()</code> | — | <code>7 (this.attrs.class ?? "")</code> | — | — |
| [aud14-dom.js:8](../../../../../tests/helpers/aud14-dom.js#L8) · 열 18 <code>Element.textContent()</code> | <code>8 this.children.map(L8 · 열 58).join("")</code> | <code>8 (this.text + this.children.map(L8 · 열 58).join(""))</code> | — | — |
| [aud14-dom.js:8](../../../../../tests/helpers/aud14-dom.js#L8) · 열 58 <code>this.children.map&#91;0&#93;(n)</code><br>↳ <code>Element.textContent L8 · 열 18</code> | — | <code>n.textContent</code> | — | — |
| [aud14-dom.js:9](../../../../../tests/helpers/aud14-dom.js#L9) · 열 16 <code>Element.innerText()</code> | — | <code>9 this.textContent</code> | — | — |
| [aud14-dom.js:10](../../../../../tests/helpers/aud14-dom.js#L10) · 열 11 <code>Element.contains(other)</code> | <code>10 this.children.some(L10 · 열 63)</code> | <code>10 ((this === other) &#124;&#124; this.children.some(L10 · 열 63))</code> | — | — |
| [aud14-dom.js:10](../../../../../tests/helpers/aud14-dom.js#L10) · 열 63 <code>this.children.some&#91;0&#93;(n)</code><br>↳ <code>Element.contains L10 · 열 11</code> | <code>10 n.contains(other)</code> | <code>n.contains(other)</code> | — | — |
| [aud14-dom.js:11](../../../../../tests/helpers/aud14-dom.js#L11) · 열 10 <code>Element.matches(selector)</code> | <code>11 selector.split(",").some(L11 · 열 55)</code> | <code>11 selector.split(",").some(L11 · 열 55)</code> | — | — |
| [aud14-dom.js:11](../../../../../tests/helpers/aud14-dom.js#L11) · 열 55 <code>selector.split&#91;0&#93;(s)</code><br>↳ <code>Element.matches L11 · 열 10</code> | <code>11 s.trim()</code><br><code>12 this.classList.contains("sr-only")</code><br><code>13 this.classList.contains("markdown")</code><br><code>14 s.startsWith("article")</code><br><code>14 s.slice(7)</code><br><code>15 m ← s.match(/^\&#91;(&#91;^=\&#93;^&#93;+)(\^?=)?(?:&#91;'"&#93;?(&#91;^'"\&#93;&#93;*)&#91;'"&#93;?)?\&#93;$/u)</code><br><code>16 value ← this.getAttribute(m&#91;1&#93;)</code><br><code>16 value.startsWith(m&#91;3&#93;)</code> | <code>12 ((this.tagName === "H4") &amp;&amp; this.classList.contains("sr-only"))</code><br><code>13 this.classList.contains("markdown")</code><br><code>14 false</code><br><code>16 false</code><br><code>16 ((value !== null) &amp;&amp; (!m&#91;2&#93; &#124;&#124; ((m&#91;2&#93; === "^=") ? value.startsWith(m&#91;3&#93;) : (value === m&#91;3&#93;))))</code> | <code>11 s = s.trim()</code><br><code>14 s = s.slice(7)</code> | <code>12 if (s === "h4.sr-only") → Return</code><br><code>13 if (s === ".markdown") → Return</code><br><code>14 if s.startsWith("article")</code><br><code>14 if (this.tagName !== "ARTICLE") → Return</code><br><code>16 if !m → Return</code> |
| [aud14-dom.js:18](../../../../../tests/helpers/aud14-dom.js#L18) · 열 19 <code>Element.querySelectorAll(selector)</code> | <code>18 this.children.flatMap(L18 · 열 61)</code> | <code>18 this.children.flatMap(L18 · 열 61)</code> | — | — |
| [aud14-dom.js:18](../../../../../tests/helpers/aud14-dom.js#L18) · 열 61 <code>this.children.flatMap&#91;0&#93;(n)</code><br>↳ <code>Element.querySelectorAll L18 · 열 19</code> | <code>18 n.matches(selector)</code><br><code>18 n.querySelectorAll(selector)</code> | <code>&#91;...(n.matches(selector)?&#91;n&#93;:&#91;&#93;), ...n.querySelectorAll(selector)&#93;</code> | — | — |
| [aud14-dom.js:19](../../../../../tests/helpers/aud14-dom.js#L19) · 열 16 <code>Element.querySelector(selector)</code> | — | <code>19 (this.querySelectorAll(selector)&#91;0&#93; ?? null)</code> | — | — |
| [aud14-dom.js:20](../../../../../tests/helpers/aud14-dom.js#L20) · 열 10 <code>Element.closest(selector)</code> | <code>20 n.matches(selector)</code> | <code>20 n</code><br><code>20 null</code> | <code>20 n = this</code><br><code>20 n = n.parentElement</code> | <code>20 For n</code><br><code>20 if n.matches(selector) → Return</code> |
| [aud14-dom.js:22](../../../../../tests/helpers/aud14-dom.js#L22) · 열 8 <code>fixtureMessage(role, text, {heading=true,search=false,explicit=true,id="m1"}={})</code> | <code>24 node ← new Element("DIV", attrs)</code><br><code>24 content ← new Element("DIV", {"data-message-content": "", ...((role === "user") ? {"data-markdown-text-tone": "user-message"} : {"data-markdown-text-style": "assistant-message"})}, text)</code><br><code>25 node.append(content)</code><br><code>25 parent ← new Element()</code><br><code>25 title ← new Element("H4", {class: "sr-only"}, ((role === "user") ? "You said:" : "ChatGPT said:"))</code><br><code>26 parent.append(title)</code><br><code>26 parent.append(node)</code> | <code>26 {node, content, parent, title}</code> | <code>23 attrs = {...(explicit ? {"data-message-author-role": role} : {}), ...(search ? {"data-chatgpt-search-unit-key": &#96;turn:${role}&#96;, "data-chatgpt-search-message-ids": id} : {}), "data-message-id": id}</code> | <code>26 if heading</code> |
