---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/selectors/send-button-selectors.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/selectors/send-button-selectors.js)


[구현](../../../../../extension/selectors/send-button-selectors.js) · <code>SHA-256 5b04be9dbee7f451f1f88c303152e978083c0a2aee38700a4855762a48ead53d</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [send-button-selectors.js:1](../../../../../extension/selectors/send-button-selectors.js#L1) · 열 1 <code>module</code> | <code>1 L1 · 열 2()</code> | — | — | — |
| [send-button-selectors.js:1](../../../../../extension/selectors/send-button-selectors.js#L1) · 열 2 <code>&#91;-1&#93;()</code> | <code>3 new Error("Selector registry was not initialized")</code><br><code>4 Object.freeze(&#91;"button&#91;data-testid='send-button'&#93;", "button&#91;aria-label='Send prompt'&#93;", "button&#91;aria-label='Send message'&#93;", "button&#91;aria-label='보내기'&#93;", "form button&#91;type='submit'&#93;"&#93;)</code><br><code>13 Object.freeze(&#91;"button&#91;aria-label='음성 입력'&#93;", "button&#91;aria-label='받아쓰기 시작'&#93;", "button&#91;aria-label='Voice 시작'&#93;", "button&#91;aria-label='Start voice input'&#93;", "button&#91;aria-label*='Voice'&#93;"&#93;)</code> | <code>throw 3 new Error("Selector registry was not initialized")</code> | <code>2 registry = globalThis.ChatGptBridgeSelectors</code><br><code>4 registry.groups.sendButton = Object.freeze(&#91;"button&#91;data-testid='send-button'&#93;", "button&#91;aria-label='Send prompt'&#93;", "button&#91;aria-label='Send message'&#93;", "button&#91;aria-label='보내기'&#93;", "form button&#91;type='submit'&#93;"&#93;)</code><br><code>13 registry.groups.dictationButton = Object.freeze(&#91;"button&#91;aria-label='음성 입력'&#93;", "button&#91;aria-label='받아쓰기 시작'&#93;", "button&#91;aria-label='Voice 시작'&#93;", "button&#91;aria-label='Start voice input'&#93;", "button&#91;aria-label*='Voice'&#93;"&#93;)</code><br><code>37 registry.resolveSendButtonState = L37 · 열 37</code> | <code>3 if !registry?.groups → Throw</code> |
| [send-button-selectors.js:21](../../../../../extension/selectors/send-button-selectors.js#L21) · 열 3 <code>isVisible(element)</code><br>↳ <code>&#91;-1&#93;@1.2</code> | <code>23 style ← getComputedStyle(element)</code><br><code>24 rect ← element.getBoundingClientRect()</code> | <code>22 false</code><br><code>25 ((((style.visibility !== "hidden") &amp;&amp; (style.display !== "none")) &amp;&amp; (rect.width &gt; 0)) &amp;&amp; (rect.height &gt; 0))</code> | — | <code>22 if !(element instanceof HTMLElement) → Return</code> |
| [send-button-selectors.js:28](../../../../../extension/selectors/send-button-selectors.js#L28) · 열 3 <code>firstVisibleSendButton()</code><br>↳ <code>&#91;-1&#93;@1.2</code> | <code>29 registry.resolveFirst("sendButton", L31 · 열 7, isVisible)</code> | <code>29 registry.resolveFirst("sendButton", L31 · 열 7, isVisible)</code> | — | — |
| [send-button-selectors.js:31](../../../../../extension/selectors/send-button-selectors.js#L31) · 열 7 <code>registry.resolveFirst&#91;1&#93;(selector)</code><br>↳ <code>firstVisibleSendButton L28 · 열 3</code> | <code>31 document.querySelectorAll(selector)</code> | <code>document.querySelectorAll(selector)</code> | — | — |
| [send-button-selectors.js:37](../../../../../extension/selectors/send-button-selectors.js#L37) · 열 37 <code>resolveSendButtonState({ isComposerEmpty } = {})</code><br>↳ <code>&#91;-1&#93;@1.2</code> | <code>38 match ← firstVisibleSendButton()</code><br><code>41 el.getAttribute("aria-disabled")</code><br><code>44 isComposerEmpty()</code><br><code>47 console.warn(("&#91;Bridge&#93; sendButton selector matched nothing while the composer is not confirmed empty — " + "selectors may be stale (UI_CONTRACT drift)."))</code> | <code>42 {state: (disabled ? "DISABLED" : "ENABLED"), selector: match.selector}</code><br><code>45 {state: "CONFIRMED_EMPTY_COMPOSER"}</code><br><code>51 {state: "UNKNOWN"}</code> | <code>40 el = match.element</code><br><code>41 disabled = ((el.disabled === true) &#124;&#124; (el.getAttribute("aria-disabled") === "true"))</code> | <code>39 if match</code><br><code>44 if ((typeof isComposerEmpty === "function") &amp;&amp; isComposerEmpty()) → Return</code> |
