---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/builtins.mjs

[모듈 색인](../../README.md) · [소스](../../../../../provider-sdk/conformance-tests/builtins.mjs)


[구현](../../../../../provider-sdk/conformance-tests/builtins.mjs) · <code>SHA-256 a9172b58f9a2ad0eddf57309aad036ce25160918320133afe31cfb3c78375757</code>

**외부 공개 이름** <code>casesFor</code><br><code>loadPage</code><br><code>compareRoutes</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/approved-web-providers.js](../../src/domain/approved-web-providers.js.md) | <code>import {approved}</code> | <code>approved → samples.map&#91;0&#93;@12.22, loadPage L21 · 열 8</code> |
| 2 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → loadPage L21 · 열 8, compareRoutes L51 · 열 8</code> |
| 3 | <code>node:fs</code> | <code>import {readFileSync}</code> | <code>readFileSync → read L8 · 열 12</code> |
| 4 | <code>node:vm</code> | <code>import vm</code> | <code>vm → loadPage L21 · 열 8, assert.throws&#91;0&#93;@33.23</code> |
| 5 | [src/runtime/web/provider-registry.js](../../src/runtime/web/provider-registry.js.md) | <code>import {webConversationProvider}</code> | <code>webConversationProvider → compareRoutes L51 · 열 8</code> |
| 6 | [extension/runtime/provider-target.js](../../extension/runtime/provider-target.js.md) | <code>import {defaultWebTargetProviderRegistry}</code> | <code>defaultWebTargetProviderRegistry → compareRoutes L51 · 열 8</code> |
| 10 | [provider-sdk/conformance-tests/manifest-dom.mjs](manifest-dom.mjs.md) | <code>import {manifestDOM,samples}</code> | <code>manifestDOM → loadPage L21 · 열 8</code><br><code>samples → casesFor L11 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [provider-sdk/conformance-tests/run.mjs](run.mjs.md) | 44 | <code>import()</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [builtins.mjs:1](../../../../../provider-sdk/conformance-tests/builtins.mjs#L1) · 열 1 <code>module</code> | <code>9 read("manifest.json")</code> | — | <code>groups = JSON.parse(read("manifest.json")).content_scripts</code> | — |
| [builtins.mjs:8](../../../../../provider-sdk/conformance-tests/builtins.mjs#L8) · 열 12 <code>read(name)</code> | <code>8 readFileSync(new URL(("../../extension/" + name), import.meta.url), "utf8")</code><br><code>8 new URL(("../../extension/" + name), import.meta.url)</code> | <code>readFileSync(new URL(("../../extension/" + name), import.meta.url), "utf8")</code> | — | — |
| [builtins.mjs:11](../../../../../provider-sdk/conformance-tests/builtins.mjs#L11) · 열 8 <code>casesFor()</code> | <code>12 samples.map(L12 · 열 22)</code> | <code>12 samples.map(L12 · 열 22)</code> | — | — |
| [builtins.mjs:12](../../../../../provider-sdk/conformance-tests/builtins.mjs#L12) · 열 22 <code>samples.map&#91;0&#93;(sample)</code><br>↳ <code>casesFor L11 · 열 8</code> | <code>14 {provider,capabilities} ← approved.find(L14 · 열 49)</code> | <code>16 {provider, rootUrl, origin, prefix, extra, id: "item", url: ((origin + prefix) + "item"), sample, capabilities, conversationPrefix: prefix}</code> | <code>13 {root:rootUrl,prefix,extra} = sample</code><br><code>15 origin = new URL(rootUrl).origin</code> | — |
| [builtins.mjs:14](../../../../../provider-sdk/conformance-tests/builtins.mjs#L14) · 열 49 <code>approved.find&#91;0&#93;(entry)</code><br>↳ <code>samples.map&#91;0&#93;@12.22</code> | — | <code>(entry.rootUrl === rootUrl)</code> | — | — |
| [builtins.mjs:21](../../../../../provider-sdk/conformance-tests/builtins.mjs#L21) · 열 8 <code>loadPage(spec, mutate, omitSDK=false)</code><br><code>env.globals</code><br><code>env.doc.location</code> | <code>22 env ← manifestDOM(spec)</code><br><code>23 ctx ← vm.createContext({...env.globals, URL, TextEncoder, crypto: globalThis.crypto, DOMException, setTimeout, clearTimeout})</code><br><code>25 groupsForPage ← groups.filter(L25 · 열 37)</code><br><code>26 assert.equal(groupsForPage.length, 1, ("Expected one manifest group for " + spec.provider))</code><br><code>29 file.startsWith("runtime/providers/")</code><br><code>31 approved.find(L31 · 열 35).scripts.includes(file)</code><br><code>33 assert.throws(L33 · 열 23, /register/)</code><br><code>34 assert.equal(ctx.WebBridgePageProviders.provider(spec.provider), null)</code><br><code>34 ctx.WebBridgePageProviders.provider(spec.provider)</code><br><code>35 Object.assign(new Error("SDK_REQUIRED"), {code: "SDK_REQUIRED"})</code><br><code>35 new Error("SDK_REQUIRED")</code><br><code>43 vm.runInContext(read(file), ctx, {filename: file})</code><br><code>43 read(file)</code><br><code>45 vm.runInContext(read(file), ctx, {filename: file})</code><br><code>45 read(file)</code><br><code>48 reg.provider(spec.provider)</code> | <code>48 {...env, declared: spec, location: env.doc.location, page: reg.provider(spec.provider), reg, methods: ctx.ProviderSDK.methods}</code><br><code>throw 35 Object.assign(new Error("SDK_REQUIRED"), {code: "SDK_REQUIRED"})</code> | <code>30 sdk = ctx.ProviderSDK</code><br><code>32 ctx.ProviderSDK = undefined</code><br><code>37 ctx.ProviderSDK = {...sdk, register: L37 · 열 49}</code><br><code>44 ctx.ProviderSDK = sdk</code><br><code>47 reg = ctx.WebBridgePageProviders</code> | <code>27 ForOf const file of groupsForPage&#91;0&#93;.js</code><br><code>28 if (file === "runtime/assistant-response.js") → Break</code><br><code>29 if file.startsWith("runtime/providers/")</code><br><code>31 if (omitSDK &amp;&amp; approved.find(L31 · 열 35).scripts.includes(file))</code><br><code>37 if mutate</code> |
| [builtins.mjs:25](../../../../../provider-sdk/conformance-tests/builtins.mjs#L25) · 열 37 <code>groups.filter&#91;0&#93;(group)</code><br>↳ <code>loadPage L21 · 열 8</code> | <code>25 group.matches.includes((spec.origin + "/*"))</code> | <code>group.matches.includes((spec.origin + "/*"))</code> | — | — |
| [builtins.mjs:31](../../../../../provider-sdk/conformance-tests/builtins.mjs#L31) · 열 35 <code>approved.find&#91;0&#93;(item)</code><br>↳ <code>loadPage L21 · 열 8</code> | — | <code>(item.provider === spec.provider)</code> | — | — |
| [builtins.mjs:33](../../../../../provider-sdk/conformance-tests/builtins.mjs#L33) · 열 23 <code>assert.throws&#91;0&#93;()</code><br>↳ <code>loadPage L21 · 열 8</code> | <code>33 vm.runInContext(read(file), ctx)</code><br><code>33 read(file)</code> | <code>vm.runInContext(read(file), ctx)</code> | — | — |
| [builtins.mjs:37](../../../../../provider-sdk/conformance-tests/builtins.mjs#L37) · 열 49 <code>register(def, page, utils, reg)</code><br>↳ <code>loadPage L21 · 열 8</code> | <code>38 sdk.register(def, page, utils, reg)</code><br><code>40 mutate(candidate, tools)</code><br><code>41 sdk.register(def, candidate, tools, reg)</code> | <code>38 sdk.register(def, page, utils, reg)</code><br><code>41 sdk.register(def, candidate, tools, reg)</code> | <code>39 candidate = {...page}</code><br><code>39 tools = {...utils}</code> | <code>38 if (def.provider !== spec.provider) → Return</code> |
| [builtins.mjs:51](../../../../../provider-sdk/conformance-tests/builtins.mjs#L51) · 열 8 <code>compareRoutes({page,location}, spec)</code> | <code>53 server ← webConversationProvider(provider)</code><br><code>54 target ← defaultWebTargetProviderRegistry.provider(provider)</code><br><code>56 origin.replace("//", "//user@")</code><br><code>56 url.replace("https:", "http:")</code><br><code>58 extra.map(L58 · 열 18)</code><br><code>59 page.canonicalizeUrl(value)</code><br><code>59 page.conversationIdFromUrl(value)</code><br><code>61 assert.deepEqual(pair, &#91;layer.canonicalize(value), layer.conversationIdFromUrl(value)&#93;, String(value))</code><br><code>61 layer.canonicalize(value)</code><br><code>61 layer.conversationIdFromUrl(value)</code><br><code>61 String(value)</code><br><code>62 invalid.includes(value)</code><br><code>62 assert.deepEqual(pair, &#91;null, null&#93;)</code><br><code>65 read ← page.readConversationIdentity()</code><br><code>66 assert.deepEqual(&#91;read.conversationUrl, read.conversationId&#93;, pair)</code> | — | <code>52 {provider,origin,prefix,url,rootUrl,extra} = spec</code><br><code>55 invalid = &#91;null, {}, (((origin + ".invalid") + prefix) + "x"), (((origin + ":8443") + prefix) + "x"), ((origin.replace("//", "//user@") + prefix) + "x"), (url + "%2Fbar"), (url + "%ZZ"), url.replace("https:", "http:")&#93;</code><br><code>59 pair = &#91;page.canonicalizeUrl(value), page.conversationIdFromUrl(value)&#93;</code><br><code>64 location.href = value</code> | <code>57 ForOf const value of &#91;rootUrl, url, (url + "/"), (url + "?q=x#fragment"), (origin + prefix), (origin + "/"), ...extra.map(p=&gt;origin+p), ...invalid&#93;</code><br><code>60 ForOf const layer of &#91;server, target&#93;</code><br><code>62 if invalid.includes(value)</code><br><code>63 if (typeof value === "string")</code> |
| [builtins.mjs:58](../../../../../provider-sdk/conformance-tests/builtins.mjs#L58) · 열 18 <code>extra.map&#91;0&#93;(p)</code><br>↳ <code>compareRoutes L51 · 열 8</code> | — | <code>(origin + p)</code> | — | — |
