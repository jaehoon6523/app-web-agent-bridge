---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/chatgpt-send-only.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/chatgpt-send-only.mjs)


[구현](../../../../scripts/chatgpt-send-only.mjs) · <code>SHA-256 54ada7366d51a9570bedda18ca6ea8e854ff5598e2ffcbfb4ecabdef85442733</code>

**외부 공개 이름** <code>sendOnlyInPage</code><br><code>buildSendOnlyCommand</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs/promises</code> | <code>import { readFile }</code> | <code>readFile → module L1 · 열 1</code> |
| 2 | <code>node:url</code> | <code>import { pathToFileURL }</code> | <code>pathToFileURL → module L1 · 열 1</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/chatgpt-send-only-browser-suite.mjs](chatgpt-send-only-browser-suite.mjs.md) | 4 | <code>import { buildSendOnlyCommand }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [chatgpt-send-only.mjs:1](../../../../scripts/chatgpt-send-only.mjs#L1) · 열 1 <code>module</code> | <code>53 new Error('Usage: node scripts/chatgpt-send-only.mjs &lt;tab-id&gt; &lt;prompt-file&gt;')</code><br><code>55 process.stdout.write((buildSendOnlyCommand(Number(tabId), await readFile(promptFile, 'utf8')) + '\n'))</code><br><code>55 buildSendOnlyCommand(Number(tabId), await readFile(promptFile, 'utf8'))</code><br><code>55 Number(tabId)</code><br><code>55 await readFile(promptFile, 'utf8')</code> | <code>throw 53 new Error('Usage: node scripts/chatgpt-send-only.mjs &lt;tab-id&gt; &lt;prompt-file&gt;')</code> | <code>&#91;, , tabId, promptFile&#93; = process.argv</code> | <code>51 if (process.argv&#91;1&#93; &amp;&amp; (import.meta.url === pathToFileURL(process.argv&#91;1&#93;).href))</code><br><code>53 if (!tabId &#124;&#124; !promptFile) → Throw</code> |
| [chatgpt-send-only.mjs:5](../../../../scripts/chatgpt-send-only.mjs#L5) · 열 8 <code>async sendOnlyInPage(text, rootUrl)</code> | <code>6 globalThis.WebBridgePageProviders?.provider('CHATGPT_WEB')</code><br><code>13 assertTarget()</code><br><code>14 provider?.assertContract()</code><br><code>15 provider.detectGeneration()</code><br><code>16 new Error('Expected an empty, idle ChatGPT composer.')</code><br><code>18 text.trim()</code><br><code>19 new Error('Expected a nonempty prompt and no prior send-only attempt in this document.')</code><br><code>22 await provider.submitPrompt(text, AbortSignal.timeout(50_000), {assertCanMutate: assertTarget})</code><br><code>22 AbortSignal.timeout(50_000)</code> | <code>23 {status: 'SEND_CLICK_RETURNED'}</code><br><code>throw 16 new Error('Expected an empty, idle ChatGPT composer.')</code><br><code>throw 19 new Error('Expected a nonempty prompt and no prior send-only attempt in this document.')</code> | <code>6 provider = globalThis.WebBridgePageProviders?.provider('CHATGPT_WEB')</code><br><code>7 originalDocument = document</code><br><code>21 globalThis.bridgeSendOnlyAttempted = true</code> | <code>15 if ((provider?.detectComposer().empty !== true) &#124;&#124; provider.detectGeneration()) → Throw</code><br><code>18 if (!text.trim() &#124;&#124; globalThis.bridgeSendOnlyAttempted) → Throw</code> |
| [chatgpt-send-only.mjs:8](../../../../scripts/chatgpt-send-only.mjs#L8) · 열 24 <code>assertTarget()</code><br>↳ <code>sendOnlyInPage L5 · 열 8</code> | <code>10 new Error('Expected the original top-level regular ChatGPT start page.')</code> | <code>throw 10 new Error('Expected the original top-level regular ChatGPT start page.')</code> | — | <code>9 if (((document !== originalDocument) &#124;&#124; (location.href !== rootUrl)) &#124;&#124; (window !== window.top)) → Throw</code> |
| [chatgpt-send-only.mjs:26](../../../../scripts/chatgpt-send-only.mjs#L26) · 열 8 <code>buildSendOnlyCommand(tabId, text)</code> | <code>27 Number.isSafeInteger(tabId)</code><br><code>27 text.trim()</code><br><code>28 new Error('Expected a positive Chrome tab ID and a nonempty prompt file.')</code><br><code>43 sendOnlyInPage.toString()</code><br><code>44 JSON.stringify(text)</code> | <code>30 TemplateLiteral@30(tabId, sendOnlyInPage.toString(), JSON.stringify(text))</code><br><code>throw 28 new Error('Expected a positive Chrome tab ID and a nonempty prompt file.')</code> | — | <code>27 if ((!Number.isSafeInteger(tabId) &#124;&#124; (tabId &lt; 1)) &#124;&#124; !text.trim()) → Throw</code> |
