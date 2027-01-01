---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/reviewer-provider-router.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/reviewer-provider-router.js)


[구현](../../../../../src/orchestration/reviewer-provider-router.js) · <code>SHA-256 855a1a9a91372062fb2d992febfdc12f10b953eec5abf369b99098c5532571a5</code>

**외부 공개 이름** <code>createReviewerProviderRouter</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/orchestration/reviewer-settings.js](reviewer-settings.js.md) | <code>import { REVIEWER_ROLES, supportedWebReviewerProviders, }</code> | <code>REVIEWER_ROLES → requireRole L10 · 열 1</code><br><code>supportedWebReviewerProviders → createReviewerProviderRouter L36 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/reviewer-web-runtime.js](reviewer-web-runtime.js.md) | 1 | <code>import { createReviewerProviderRouter }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [reviewer-provider-router.js:1](../../../../../src/orchestration/reviewer-provider-router.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [reviewer-provider-router.js:6](../../../../../src/orchestration/reviewer-provider-router.js#L6) · 열 1 <code>reviewerError(message, code)</code> | <code>7 Object.assign(new Error(message), {code})</code><br><code>7 new Error(message)</code> | <code>7 Object.assign(new Error(message), {code})</code> | — | — |
| [reviewer-provider-router.js:10](../../../../../src/orchestration/reviewer-provider-router.js#L10) · 열 1 <code>requireRole(role)</code> | <code>11 REVIEWER_ROLES.includes(role)</code><br><code>12 new TypeError("Reviewer role must be JUDGE or CRITIC.")</code> | <code>14 role</code><br><code>throw 12 new TypeError("Reviewer role must be JUDGE or CRITIC.")</code> | — | <code>11 if !REVIEWER_ROLES.includes(role) → Throw</code> |
| [reviewer-provider-router.js:17](../../../../../src/orchestration/reviewer-provider-router.js#L17) · 열 1 <code>requireProvider(provider, supportedProviders)</code> | <code>19 new TypeError("Reviewer provider must be a non-empty string.")</code><br><code>21 supportedProviders.has(provider)</code><br><code>22 reviewerError(&#96;Reviewer provider ${provider} is not available in this runtime.&#96;, "REVIEWER_PROVIDER_UNAVAILABLE")</code> | <code>27 provider</code><br><code>throw 19 new TypeError("Reviewer provider must be a non-empty string.")</code><br><code>throw 22 reviewerError(&#96;Reviewer provider ${provider} is not available in this runtime.&#96;, "REVIEWER_PROVIDER_UNAVAILABLE")</code> | — | <code>18 if ((typeof provider !== "string") &#124;&#124; !provider) → Throw</code><br><code>21 if !supportedProviders.has(provider) → Throw</code> |
| [reviewer-provider-router.js:36](../../../../../src/orchestration/reviewer-provider-router.js#L36) · 열 8 <code>createReviewerProviderRouter({ adapterForProvider, supportedProviders = supportedWebReviewerProviders(), } = {})</code> | <code>38 supportedWebReviewerProviders()</code><br><code>41 new TypeError("adapterForProvider(provider, role) is required.")</code><br><code>43 supported ← new Set(supportedProviders)</code><br><code>44 &#91;...supported&#93;.some(L44 · 열 51)</code><br><code>45 new TypeError("supportedProviders must contain provider IDs.")</code><br><code>69 Object.freeze({resolve, supports: L71 · 열 14, supportedProviders: Object.freeze(&#91;...supported&#93;)})</code><br><code>72 Object.freeze(&#91;...supported&#93;)</code> | <code>69 Object.freeze({resolve, supports: L71 · 열 14, supportedProviders: Object.freeze(&#91;...supported&#93;)})</code><br><code>throw 41 new TypeError("adapterForProvider(provider, role) is required.")</code><br><code>throw 45 new TypeError("supportedProviders must contain provider IDs.")</code> | — | <code>40 if (typeof adapterForProvider !== "function") → Throw</code><br><code>44 if ((supported.size === 0) &#124;&#124; &#91;...supported&#93;.some(L44 · 열 51)) → Throw</code> |
| [reviewer-provider-router.js:44](../../../../../src/orchestration/reviewer-provider-router.js#L44) · 열 51 <code>&#91;...supported&#93;.some&#91;0&#93;(provider)</code><br>↳ <code>createReviewerProviderRouter L36 · 열 8</code> | — | <code>((typeof provider !== "string") &#124;&#124; !provider)</code> | — | — |
| [reviewer-provider-router.js:49](../../../../../src/orchestration/reviewer-provider-router.js#L49) · 열 3 <code>resolve(role, provider)</code><br>↳ <code>createReviewerProviderRouter L36 · 열 8</code> | <code>50 requireRole(role)</code><br><code>51 requireProvider(provider, supported)</code><br><code>52 adapterForProvider(provider, role)</code><br><code>54 reviewerError(&#96;${role} reviewer provider ${provider} has no available Web adapter.&#96;, "REVIEWER_PROVIDER_UNAVAILABLE")</code><br><code>61 reviewerError(&#96;${role} reviewer expected ${provider}, but the adapter reports ${actualProvider ?? "unknown"}.&#96;, "REVIEWER_PROVIDER_MISMATCH")</code> | <code>66 adapter</code><br><code>throw 54 reviewerError(&#96;${role} reviewer provider ${provider} has no available Web adapter.&#96;, "REVIEWER_PROVIDER_UNAVAILABLE")</code><br><code>throw 61 reviewerError(&#96;${role} reviewer expected ${provider}, but the adapter reports ${actualProvider ?? "unknown"}.&#96;, "REVIEWER_PROVIDER_MISMATCH")</code> | <code>52 adapter = (adapterForProvider(provider, role) ?? null)</code><br><code>59 actualProvider = (adapter.runtimeIdentity?.provider ?? null)</code> | <code>53 if !adapter → Throw</code><br><code>60 if (actualProvider !== provider) → Throw</code> |
| [reviewer-provider-router.js:71](../../../../../src/orchestration/reviewer-provider-router.js#L71) · 열 14 <code>supports(provider)</code><br>↳ <code>createReviewerProviderRouter L36 · 열 8</code> | <code>71 supported.has(provider)</code> | <code>supported.has(provider)</code> | — | — |
