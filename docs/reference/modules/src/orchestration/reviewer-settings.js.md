---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/reviewer-settings.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/reviewer-settings.js)


[구현](../../../../../src/orchestration/reviewer-settings.js) · <code>SHA-256 f63cb0e3868b2f6fb336745daf23a679111c08fc502efc3f9e7aabbd8d499dea</code>

**외부 공개 이름** <code>REVIEWER_ROLES</code><br><code>supportedWebReviewerProviders</code><br><code>SUPPORTED_WEB_REVIEWER_PROVIDERS</code><br><code>defaultReviewerConfiguration</code><br><code>validateReviewerConfiguration</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/provider-registry.js](../runtime/web/provider-registry.js.md) | <code>import { CHATGPT_WEB_PROVIDER, webProvidersForWorkflow }</code> | <code>CHATGPT_WEB_PROVIDER → module L1 · 열 1</code><br><code>webProvidersForWorkflow → supportedWebReviewerProviders L5 · 열 8</code> |
| 2 | [src/domain/audit-contract.js](../domain/audit-contract.js.md) | <code>import { exactObject }</code> | <code>exactObject → validateReviewerConfiguration L20 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/audit-project.js](audit-project.js.md) | 5 | <code>import { validateReviewerConfiguration }</code> |
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 13 | <code>import { validateReviewerConfiguration }</code> |
| [src/orchestration/reviewer-provider-router.js](reviewer-provider-router.js.md) | 1 | <code>import { REVIEWER_ROLES, supportedWebReviewerProviders, }</code> |
| [src/server.js](../server.js.md) | 31 | <code>import { defaultReviewerConfiguration, supportedWebReviewerProviders }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [reviewer-settings.js:1](../../../../../src/orchestration/reviewer-settings.js#L1) · 열 1 <code>module</code> | <code>4 REVIEWER_ROLES ← Object.freeze(&#91;"JUDGE", "CRITIC"&#93;)</code><br><code>9 SUPPORTED_WEB_REVIEWER_PROVIDERS ← supportedWebReviewerProviders()</code><br><code>11 DEFAULT_REVIEWER_CONFIGURATION ← Object.freeze({JUDGE: Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider}), CRITIC: Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider})})</code><br><code>12 Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider})</code><br><code>13 Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider})</code> | — | <code>REVIEWER_ROLES = Object.freeze(&#91;"JUDGE", "CRITIC"&#93;)</code><br><code>SUPPORTED_WEB_REVIEWER_PROVIDERS = supportedWebReviewerProviders()</code><br><code>DEFAULT_REVIEWER_CONFIGURATION = Object.freeze({JUDGE: Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider}), CRITIC: Object.freeze({provider: CHATGPT_WEB_PROVIDER.provider})})</code> | — |
| [reviewer-settings.js:5](../../../../../src/orchestration/reviewer-settings.js#L5) · 열 8 <code>supportedWebReviewerProviders()</code> | <code>6 Object.freeze(webProvidersForWorkflow("review").map(L6 · 열 62))</code><br><code>6 webProvidersForWorkflow("review").map(L6 · 열 62)</code> | <code>6 Object.freeze(webProvidersForWorkflow("review").map(L6 · 열 62))</code> | — | — |
| [reviewer-settings.js:6](../../../../../src/orchestration/reviewer-settings.js#L6) · 열 62 <code>webProvidersForWorkflow&#91;0&#93;(spec)</code><br>↳ <code>supportedWebReviewerProviders L5 · 열 8</code> | — | <code>spec.provider</code> | — | — |
| [reviewer-settings.js:16](../../../../../src/orchestration/reviewer-settings.js#L16) · 열 8 <code>defaultReviewerConfiguration()</code> | <code>17 structuredClone(DEFAULT_REVIEWER_CONFIGURATION)</code> | <code>17 structuredClone(DEFAULT_REVIEWER_CONFIGURATION)</code> | — | — |
| [reviewer-settings.js:20](../../../../../src/orchestration/reviewer-settings.js#L20) · 열 8 <code>validateReviewerConfiguration(value, { supportedProviders = supportedWebReviewerProviders(), } = {})</code> | <code>21 supportedWebReviewerProviders()</code><br><code>23 defaultReviewerConfiguration()</code><br><code>24 exactObject(reviewers, REVIEWER_ROLES)</code><br><code>25 supported ← new Set(supportedProviders)</code><br><code>28 exactObject(reviewers&#91;role&#93;, &#91;"provider"&#93;)</code><br><code>30 provider.trim()</code><br><code>31 new TypeError(&#96;reviewers.${role}.provider must be a non-empty string.&#96;)</code><br><code>33 supported.has(provider)</code><br><code>34 new TypeError(&#96;reviewers.${role}.provider ${provider} is not available in this runtime.&#96;)</code> | <code>38 normalized</code><br><code>throw 31 new TypeError(&#96;reviewers.${role}.provider must be a non-empty string.&#96;)</code><br><code>throw 34 new TypeError(&#96;reviewers.${role}.provider ${provider} is not available in this runtime.&#96;)</code> | <code>23 reviewers = ((value == null) ? defaultReviewerConfiguration() : value)</code><br><code>26 normalized = {}</code><br><code>29 provider = reviewers&#91;role&#93;.provider</code><br><code>36 normalized&#91;role&#93; = {provider}</code> | <code>27 ForOf const role of REVIEWER_ROLES</code><br><code>30 if ((typeof provider !== "string") &#124;&#124; !provider.trim()) → Throw</code><br><code>33 if !supported.has(provider) → Throw</code> |
