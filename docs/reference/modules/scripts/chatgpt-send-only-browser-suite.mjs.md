---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/chatgpt-send-only-browser-suite.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/chatgpt-send-only-browser-suite.mjs)


[구현](../../../../scripts/chatgpt-send-only-browser-suite.mjs) · <code>SHA-256 664c17ce27e42a677cc201d31f37d572cb2f3c3229270a9e45f4de151d1badab</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → test&#91;1&#93;@6.76</code> |
| 2 | <code>node:test</code> | <code>import test</code> | <code>test → module L1 · 열 1</code> |
| 3 | [tests/helpers/extension-browser.mjs](../tests/helpers/extension-browser.mjs.md) | <code>import { extensionBrowser }</code> | <code>extensionBrowser → test&#91;1&#93;@6.76</code> |
| 4 | [scripts/chatgpt-send-only.mjs](chatgpt-send-only.mjs.md) | <code>import { buildSendOnlyCommand }</code> | <code>buildSendOnlyCommand → test&#91;1&#93;@6.76</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [chatgpt-send-only-browser-suite.mjs:1](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L1) · 열 1 <code>module</code> | <code>6 test('send-only uses the provider and returns before the assistant reply', L6 · 열 76)</code> | — | — | — |
| [chatgpt-send-only-browser-suite.mjs:6](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L6) · 열 76 <code>async test&#91;1&#93;(t)</code> | <code>7 reply ← Promise.withResolvers()</code><br><code>8 fixture ← await extensionBrowser(t, {autoConnect: false, reply: L8 · 열 74})</code><br><code>22 execute ← new Function('chrome', ('return ' + buildSendOnlyCommand(7, text)))</code><br><code>22 buildSendOnlyCommand(7, text)</code><br><code>24 await assert.rejects(execute(chrome), /active delivery/)</code><br><code>24 execute(chrome)</code><br><code>26 await page.locator('textarea').fill('Existing draft')</code><br><code>27 await assert.rejects(execute(chrome), /empty, idle/)</code><br><code>27 execute(chrome)</code><br><code>28 assert.equal(await page.locator('textarea').inputValue(), 'Existing draft')</code><br><code>28 await page.locator('textarea').inputValue()</code><br><code>29 await page.locator('textarea').fill('')</code><br><code>30 assert.deepEqual(await execute(chrome), {status: 'SEND_CLICK_RETURNED'})</code><br><code>30 await execute(chrome)</code><br><code>31 assert.deepEqual(await page.evaluate(L31 · 열 42), &#91;'1', text&#93;)</code><br><code>31 await page.evaluate(L31 · 열 42)</code><br><code>34 assert.equal(await page.locator('#a1').count(), 0)</code><br><code>34 await page.locator('#a1').count()</code><br><code>35 assert.deepEqual(fixture.frames, &#91;&#93;)</code><br><code>36 assert.equal(fixture.readStorage().completedDelivery, undefined)</code><br><code>37 await assert.rejects(execute(chrome), /regular ChatGPT start tab/)</code><br><code>37 execute(chrome)</code><br><code>38 reply.resolve('Delayed fixture reply')</code><br><code>39 await page.locator('#a1').waitFor()</code><br><code>40 assert.deepEqual(fixture.frames, &#91;&#93;)</code><br><code>41 assert.equal(fixture.readStorage().completedDelivery, undefined)</code><br><code>43 reply.resolve('')</code> | — | <code>9 { page } = fixture</code><br><code>10 text = 'Send-only fixture\nSecond line'</code><br><code>11 state = {currentDeliveryId: 'active-delivery', tabId: 7}</code><br><code>12 chrome = {tabs: {get: L13 · 열 18}, storage: {local: {get: L14 · 열 30}}, scripting: {executeScript: L16 · 열 22}}</code><br><code>25 state = {}</code> | — |
| [chatgpt-send-only-browser-suite.mjs:8](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L8) · 열 74 <code>reply()</code><br>↳ <code>test&#91;1&#93;@6.76</code> | — | <code>reply.promise</code> | — | — |
| [chatgpt-send-only-browser-suite.mjs:13](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L13) · 열 18 <code>async get()</code><br>↳ <code>test&#91;1&#93;@6.76</code> | <code>13 page.url()</code> | <code>{url: page.url()}</code> | — | — |
| [chatgpt-send-only-browser-suite.mjs:14](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L14) · 열 30 <code>async get()</code><br>↳ <code>test&#91;1&#93;@6.76</code> | — | <code>state</code> | — | — |
| [chatgpt-send-only-browser-suite.mjs:16](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L16) · 열 22 <code>async executeScript({ func, args })</code><br>↳ <code>test&#91;1&#93;@6.76</code> | <code>16 await page.evaluate(L17 · 열 9, {source: func.toString(), args})</code><br><code>18 func.toString()</code> | <code>&#91;{result: await page.evaluate(L17 · 열 9, {source: func.toString(), args})}&#93;</code> | — | — |
| [chatgpt-send-only-browser-suite.mjs:17](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L17) · 열 9 <code>page.evaluate&#91;0&#93;({ source, args })</code><br>↳ <code>executeScript L16 · 열 22</code> | <code>17 0, eval((('(' + source) + ')'))(...args)</code><br><code>17 0, eval((('(' + source) + ')'))</code> | <code>0, eval((('(' + source) + ')'))(...args)</code> | — | — |
| [chatgpt-send-only-browser-suite.mjs:31](../../../../scripts/chatgpt-send-only-browser-suite.mjs#L31) · 열 42 <code>page.evaluate&#91;0&#93;()</code><br>↳ <code>test&#91;1&#93;@6.76</code> | <code>32 sessionStorage.getItem('clicks')</code><br><code>32 sessionStorage.getItem('submitted')</code> | <code>&#91;sessionStorage.getItem('clicks'), sessionStorage.getItem('submitted')&#93;</code> | — | — |
