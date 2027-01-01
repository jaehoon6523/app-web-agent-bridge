---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/nova/mutations.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs)


[구현](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs) · <code>SHA-256 c45a6cd9090bb621e797fe14f12dc06de04e8129ddaa8c2e57d4c13e92a52d4a</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [provider-sdk/conformance-tests/run.mjs](../run.mjs.md) | <code>import {validate}</code> | <code>validate → module L1 · 열 1</code> |
| 2 | [provider-sdk/conformance-tests/nova/scenario.mjs](scenario.mjs.md) | <code>import {fixture}</code> | <code>fixture → module L1 · 열 1</code> |
| 3 | <code>node:url</code> | <code>import {fileURLToPath}</code> | <code>fileURLToPath → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [mutations.mjs:1](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L1) · 열 1 <code>module</code> | <code>4 dir ← fileURLToPath(new URL("./nova-web/", import.meta.url))</code><br><code>4 new URL("./nova-web/", import.meta.url)</code><br><code>48 await validate(dir, fixture, mutate)</code><br><code>49 results.push({id, expected, actual, pass: (actual === expected)})</code><br><code>51 console.log(JSON.stringify(results, null, 2))</code><br><code>51 JSON.stringify(results, null, 2)</code><br><code>52 results.some(L52 · 열 17)</code> | — | <code>dir = fileURLToPath(new URL("./nova-web/", import.meta.url))</code><br><code>cases = &#91;&#91;"control", "PASS", L6 · 열 20&#93;, &#91;"M01", "SUBMIT_GUARD", L7 · 열 24&#93;, &#91;"M02", "STALE_PAIR", L8 · 열 22&#93;, &#91;"M03", "EXTRACTION", L12 · 열 22&#93;, &#91;"M04", "CONVERSATION", L13 · 열 24&#93;, &#91;"root identity", "ROOT_IDENTITY", L20 · 열 35&#93;, &#91;"M05", "DOCUMENT_CHANGED", L24 · 열 28&#93;, &#91;"M06", "GENERATION_ACTIVE", L28 · 열 29&#93;, &#91;"M07", "MESSAGE_PROVIDER", L29 · 열 28&#93;, &#91;"M08", "ATTACHMENT_MISMATCH", L33 · 열 31&#93;, &#91;"M09", "IDENTITY_STRATEGY", L34 · 열 29&#93;, &#91;"M10", "UTILITY_MISSING_receivedDiff", L35 · 열 40&#93;, &#91;"M11", "SUBMIT_GUARD", L36 · 열 24&#93;, &#91;"M12", "UNSAFE_lateAbort", L40 · 열 28&#93;&#93;</code><br><code>results = &#91;&#93;</code><br><code>actual = "PASS"</code><br><code>48 actual = (e.code ?? e.message)</code><br><code>52 process.exitCode = 1</code> | <code>46 ForOf const &#91;id,expected,mutate&#93; of cases</code><br><code>48 Catch e</code><br><code>52 if results.some(L52 · 열 17)</code> |
| [mutations.mjs:6](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L6) · 열 20 <code>λ()</code> | — | — | — | — |
| [mutations.mjs:7](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L7) · 열 24 <code>λ(p)</code> | — | <code>p.submitPrompt=async()=&gt;{}</code> | <code>7 p.submitPrompt = L7 · 열 42</code> | — |
| [mutations.mjs:7](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L7) · 열 42 <code>async p.submitPrompt()</code><br>↳ <code>λ@7.24</code> | — | — | — | — |
| [mutations.mjs:8](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L8) · 열 22 <code>λ(p)</code> | — | — | <code>9 read = p.readMessages</code><br><code>10 p.readMessages = L10 · 열 19</code> | — |
| [mutations.mjs:10](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L10) · 열 19 <code>p.readMessages()</code><br>↳ <code>λ@8.22</code> | <code>10 m ← read()</code> | <code>10 ((m.length === 3) ? &#91;m&#91;0&#93;, m&#91;1&#93;, m&#91;0&#93;&#93; : m)</code> | — | — |
| [mutations.mjs:12](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L12) · 열 22 <code>λ(p)</code> | — | <code>p.extractAssistantResponse=e=&gt;e.querySelector("div&#91;data-nova-body&#93;").innerText+" copy sent"</code> | <code>12 p.extractAssistantResponse = L12 · 열 52</code> | — |
| [mutations.mjs:12](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L12) · 열 52 <code>p.extractAssistantResponse(e)</code><br>↳ <code>λ@12.22</code> | — | <code>(e.querySelector("div&#91;data-nova-body&#93;").innerText + " copy sent")</code> | — | — |
| [mutations.mjs:13](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L13) · 열 24 <code>λ(p)</code> | — | — | <code>14 read = p.readConversationIdentity</code><br><code>15 p.readConversationIdentity = L15 · 열 31</code> | — |
| [mutations.mjs:15](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L15) · 열 31 <code>p.readConversationIdentity()</code><br>↳ <code>λ@13.24</code> | <code>16 identity ← read()</code> | <code>17 (identity.conversationId ? {...identity, conversationId: "wrong"} : identity)</code> | — | — |
| [mutations.mjs:20](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L20) · 열 35 <code>λ(p)</code> | — | — | <code>21 read = p.readConversationIdentity</code><br><code>22 p.readConversationIdentity = L22 · 열 31</code> | — |
| [mutations.mjs:22](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L22) · 열 31 <code>p.readConversationIdentity()</code><br>↳ <code>λ@20.35</code> | <code>22 read()</code> | <code>{...read(), conversationId: "wrong"}</code> | — | — |
| [mutations.mjs:24](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L24) · 열 28 <code>λ(p, u, s, env)</code> | — | — | <code>25 s.capabilities.responseAccess = "custom-or-dom-fallback"</code><br><code>26 p.readResponseAccess = L26 · 열 25</code> | — |
| [mutations.mjs:26](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L26) · 열 25 <code>async p.readResponseAccess(m)</code><br>↳ <code>λ@24.28</code><br><code>env.replaceDocument</code> | <code>26 await Promise.resolve()</code><br><code>26 env.replaceDocument()</code> | <code>26 {text: m.text, accessMethod: "dom"}</code> | — | — |
| [mutations.mjs:28](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L28) · 열 29 <code>λ(p)</code> | — | <code>p.detectGeneration=()=&gt;false</code> | <code>28 p.detectGeneration = L28 · 열 51</code> | — |
| [mutations.mjs:28](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L28) · 열 51 <code>p.detectGeneration()</code><br>↳ <code>λ@28.29</code> | — | <code>false</code> | — | — |
| [mutations.mjs:29](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L29) · 열 28 <code>λ(p)</code> | — | — | <code>30 read = p.readMessages</code><br><code>31 p.readMessages = L31 · 열 19</code> | — |
| [mutations.mjs:31](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L31) · 열 19 <code>p.readMessages()</code><br>↳ <code>λ@29.28</code> | <code>31 read().map(L31 · 열 34)</code> | <code>read().map(L31 · 열 34)</code> | — | — |
| [mutations.mjs:31](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L31) · 열 34 <code>read&#91;0&#93;(m)</code><br>↳ <code>p.readMessages L31 · 열 19</code> | — | <code>((m.role === "assistant") ? {...m, provider: "OTHER_WEB"} : m)</code> | — | — |
| [mutations.mjs:33](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L33) · 열 31 <code>λ(p)</code> | — | <code>p.supportsReviewAttachments=true</code> | <code>33 p.supportsReviewAttachments = true</code> | — |
| [mutations.mjs:34](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L34) · 열 29 <code>λ(p, u, s)</code> | — | <code>s.capabilities.messageIdentity="provider-stable"</code> | <code>34 s.capabilities.messageIdentity = "provider-stable"</code> | — |
| [mutations.mjs:35](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L35) · 열 40 <code>λ(p, u)</code> | — | <code>delete u.receivedDiff</code> | — | — |
| [mutations.mjs:36](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L36) · 열 24 <code>λ(p, u, s, env)</code> | — | — | <code>37 send = p.submitPrompt</code><br><code>38 p.submitPrompt = L38 · 열 19</code> | — |
| [mutations.mjs:38](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L38) · 열 19 <code>async p.submitPrompt(...args)</code><br>↳ <code>λ@36.24</code><br><code>env.send.click</code> | <code>38 await send(...args)</code><br><code>38 env.send.click()</code> | — | — | — |
| [mutations.mjs:40](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L40) · 열 28 <code>λ(p)</code> | — | — | <code>41 send = p.submitPrompt</code><br><code>42 p.submitPrompt = L42 · 열 19</code> | — |
| [mutations.mjs:42](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L42) · 열 19 <code>p.submitPrompt(text, signal, ctx)</code><br>↳ <code>λ@40.28</code> | <code>42 send(text, (signal?.aborted ? signal : undefined), ctx)</code> | <code>send(text, (signal?.aborted ? signal : undefined), ctx)</code> | — | — |
| [mutations.mjs:52](../../../../../../provider-sdk/conformance-tests/nova/mutations.mjs#L52) · 열 17 <code>results.some&#91;0&#93;(r)</code> | — | <code>!r.pass</code> | — | — |
