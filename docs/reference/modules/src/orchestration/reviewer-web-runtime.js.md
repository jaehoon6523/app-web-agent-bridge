---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/reviewer-web-runtime.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/reviewer-web-runtime.js)


[구현](../../../../../src/orchestration/reviewer-web-runtime.js) · <code>SHA-256 82498ef5b2db438bd51d3cd1d887eb1fec83795c4748a2ec266fc5f6d04c4543</code>

**외부 공개 이름** <code>createReviewerWebRuntime</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/orchestration/reviewer-provider-router.js](reviewer-provider-router.js.md) | <code>import { createReviewerProviderRouter }</code> | <code>createReviewerProviderRouter → createReviewerWebRuntime L11 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](code-change-service.js.md) | 24 | <code>import { createReviewerWebRuntime }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [reviewer-web-runtime.js:1](../../../../../src/orchestration/reviewer-web-runtime.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [reviewer-web-runtime.js:11](../../../../../src/orchestration/reviewer-web-runtime.js#L11) · 열 8 <code>createReviewerWebRuntime({ webSession, reviewerWebSessions = null, reviewerWebProviders = null, configuredProvider = () =&gt; null, } = {})</code> | <code>18 new TypeError("configuredProvider(role) must be a function.")</code><br><code>20 sessions ← Object.freeze({JUDGE: (reviewerWebSessions?.JUDGE ?? webSession), CRITIC: (reviewerWebSessions?.CRITIC ?? webSession)})</code><br><code>25 providers ← Object.freeze({...(reviewerWebProviders ?? {})})</code><br><code>27 router ← createReviewerProviderRouter({adapterForProvider: L28 · 열 24})</code><br><code>56 Object.freeze({adapter, adapters, sessions, providers})</code> | <code>56 Object.freeze({adapter, adapters, sessions, providers})</code><br><code>throw 18 new TypeError("configuredProvider(role) must be a function.")</code> | — | <code>17 if (typeof configuredProvider !== "function") → Throw</code> |
| [reviewer-web-runtime.js:15](../../../../../src/orchestration/reviewer-web-runtime.js#L15) · 열 24 <code>λ()</code><br>↳ <code>createReviewerWebRuntime L11 · 열 8</code> | — | <code>null</code> | — | — |
| [reviewer-web-runtime.js:28](../../../../../src/orchestration/reviewer-web-runtime.js#L28) · 열 24 <code>adapterForProvider(provider, role)</code><br>↳ <code>createReviewerWebRuntime L11 · 열 8</code> | — | <code>30 roleAdapter</code><br><code>31 (providers&#91;provider&#93; ?? null)</code> | <code>29 roleAdapter = (sessions&#91;role&#93; ?? null)</code> | <code>30 if (roleAdapter?.runtimeIdentity?.provider === provider) → Return</code> |
| [reviewer-web-runtime.js:36](../../../../../src/orchestration/reviewer-web-runtime.js#L36) · 열 3 <code>adapter(role, expectedProvider = null)</code><br>↳ <code>createReviewerWebRuntime L11 · 열 8</code> | <code>38 configuredProvider(role)</code><br><code>42 Object.assign(new Error(&#96;${role} Web reviewer provider is unavailable.&#96;), {code: "REVIEWER_PROVIDER_UNAVAILABLE"})</code><br><code>42 new Error(&#96;${role} Web reviewer provider is unavailable.&#96;)</code><br><code>46 router.resolve(role, provider)</code> | <code>46 router.resolve(role, provider)</code><br><code>throw 42 Object.assign(new Error(&#96;${role} Web reviewer provider is unavailable.&#96;), {code: "REVIEWER_PROVIDER_UNAVAILABLE"})</code> | <code>37 provider = (((expectedProvider ?? configuredProvider(role)) ?? sessions&#91;role&#93;?.runtimeIdentity?.provider) ?? null)</code> | <code>41 if !provider → Throw</code> |
| [reviewer-web-runtime.js:49](../../../../../src/orchestration/reviewer-web-runtime.js#L49) · 열 3 <code>adapters()</code><br>↳ <code>createReviewerWebRuntime L11 · 열 8</code> | <code>50 new Set(&#91;...Object.values(sessions), ...Object.values(providers)&#93;.filter(Boolean))</code><br><code>50 &#91;...Object.values(sessions), ...Object.values(providers)&#93;.filter(Boolean)</code><br><code>51 Object.values(sessions)</code><br><code>52 Object.values(providers)</code> | <code>50 &#91;...new Set(&#91; ...Object.values(sessions), ...Object.values(providers), &#93;.filter(Boolean))&#93;</code> | — | — |
