---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/build.mjs

[모듈 색인](../README.md) · [소스](../../../../provider-sdk/build.mjs)


[구현](../../../../provider-sdk/build.mjs) · <code>SHA-256 63478f92e21010349072a77e15def0dd7b9c25aaa1a27a34a527bbd7ef584883</code>

**외부 공개 이름** <code>bundle</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs/promises</code> | <code>import {readFile,writeFile}</code> | <code>readFile → load L6 · 열 16, bundle L5 · 열 8</code><br><code>writeFile → module L1 · 열 1</code> |
| 2 | <code>node:path</code> | <code>import {resolve}</code> | <code>resolve → load L6 · 열 16, module L1 · 열 1</code> |
| 3 | <code>node:url</code> | <code>import {fileURLToPath}</code> | <code>fileURLToPath → module L1 · 열 1</code> |
| 4 | <code>node:vm</code> | <code>import vm</code> | <code>vm → bundle L5 · 열 8</code> |
| 14 | [src/domain/web-provider-catalog.js](../src/domain/web-provider-catalog.js.md) | <code>import()</code> | — |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/run.mjs](conformance-tests/run.mjs.md) | 6 | <code>import {bundle}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [build.mjs:1](../../../../provider-sdk/build.mjs#L1) · 열 1 <code>module</code> | <code>28 resolve(process.argv&#91;1&#93;)</code><br><code>28 fileURLToPath(import.meta.url)</code><br><code>29 Error("node build.mjs &lt;provider-dir&gt; &lt;output.js&gt;")</code><br><code>30 {source} ← await bundle(process.argv&#91;2&#93;)</code><br><code>31 await writeFile(process.argv&#91;3&#93;, source, {flag: "wx"})</code> | <code>throw 29 Error("node build.mjs &lt;provider-dir&gt; &lt;output.js&gt;")</code> | <code>{source} = await bundle(process.argv&#91;2&#93;)</code> | <code>28 if (process.argv&#91;1&#93; &amp;&amp; (resolve(process.argv&#91;1&#93;) === fileURLToPath(import.meta.url)))</code><br><code>29 if (!process.argv&#91;2&#93; &#124;&#124; !process.argv&#91;3&#93;) → Throw</code> |
| [build.mjs:5](../../../../provider-sdk/build.mjs#L5) · 열 8 <code>async bundle(dir)</code> | <code>7 spec ← JSON.parse(await load("provider.spec.json"))</code><br><code>7 await load("provider.spec.json")</code><br><code>8 index ← await load("index.js")</code><br><code>10 Error("Missing unique spec placeholder")</code><br><code>11 sdk ← await readFile(new URL("page-sdk.js", import.meta.url), "utf8")</code><br><code>11 new URL("page-sdk.js", import.meta.url)</code><br><code>15 createConversationRoute(spec.rootUrl, spec.conversationPrefix, spec.idGrammar)</code><br><code>17 Error("Missing unique route factory placeholder")</code><br><code>18 sdk.replace(marker, L18 · 열 31)</code><br><code>20 JSON.stringify({provider, rootUrl, route, idGrammar})</code><br><code>23 vm.runInNewContext(sdk, sandbox)</code><br><code>24 sandbox.ProviderSDK.validateDefinition(spec)</code><br><code>25 page ← await load("page-provider.js")</code><br><code>26 &#91;sdk, page, index.replace(token, L26 · 열 60)&#93;.join("\n;\n")</code><br><code>26 index.replace(token, L26 · 열 60)</code> | <code>26 {spec, source: (header + &#91;sdk, page, index.replace(token, L26 · 열 60)&#93;.join("\n;\n"))}</code><br><code>throw 10 Error("Missing unique spec placeholder")</code><br><code>throw 17 Error("Missing unique route factory placeholder")</code> | <code>9 token = "/* PROVIDER_SPEC */ null"</code><br><code>12 header = ""</code><br><code>14 {createConversationRoute} = await import("../src/domain/web-provider-catalog.js")</code><br><code>16 marker = "/* ROUTE_FACTORY */ null"</code><br><code>18 sdk = sdk.replace(marker, L18 · 열 31)</code><br><code>19 {provider,rootUrl,conversationPrefix:route,idGrammar} = spec</code><br><code>20 header = (("// BridgeRoute " + JSON.stringify({provider, rootUrl, route, idGrammar})) + "\n")</code><br><code>22 sandbox = {URL}</code> | <code>10 if (index.split(token).length !== 2) → Throw</code><br><code>13 if (spec.idGrammar !== undefined)</code><br><code>17 if (sdk.split(marker).length !== 2) → Throw</code> |
| [build.mjs:6](../../../../provider-sdk/build.mjs#L6) · 열 16 <code>load(name)</code><br>↳ <code>bundle L5 · 열 8</code> | <code>6 readFile(resolve(dir, name), "utf8")</code><br><code>6 resolve(dir, name)</code> | <code>readFile(resolve(dir, name), "utf8")</code> | — | — |
| [build.mjs:18](../../../../provider-sdk/build.mjs#L18) · 열 31 <code>sdk.replace&#91;1&#93;()</code><br>↳ <code>bundle L5 · 열 8</code> | <code>18 createConversationRoute.toString()</code> | <code>createConversationRoute.toString()</code> | — | — |
| [build.mjs:26](../../../../provider-sdk/build.mjs#L26) · 열 60 <code>index.replace&#91;1&#93;()</code><br>↳ <code>bundle L5 · 열 8</code> | <code>26 JSON.stringify(spec)</code> | <code>JSON.stringify(spec)</code> | — | — |
