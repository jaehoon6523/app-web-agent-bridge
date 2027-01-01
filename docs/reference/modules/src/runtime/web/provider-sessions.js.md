---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/provider-sessions.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/provider-sessions.js)


[구현](../../../../../../src/runtime/web/provider-sessions.js) · <code>SHA-256 2bab7073e8704ceb9fcd173b23c45f25e64e9ef1bdfbd7eef25359913b88ba1a</code>

**외부 공개 이름** <code>createReviewerWebProviderSessions</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/session-adapter.js](session-adapter.js.md) | <code>import { WebSessionAdapter }</code> | <code>WebSessionAdapter → createReviewerWebProviderSessions L9 · 열 8</code> |
| 2 | [src/runtime/web/provider-registry.js](provider-registry.js.md) | <code>import { CHATGPT_WEB_PROVIDER, webProvidersForWorkflow }</code> | <code>CHATGPT_WEB_PROVIDER → createReviewerWebProviderSessions L9 · 열 8</code><br><code>webProvidersForWorkflow → createReviewerWebProviderSessions L9 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/web/index.js](index.js.md) | 8 | <code>export *</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [provider-sessions.js:1](../../../../../../src/runtime/web/provider-sessions.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [provider-sessions.js:9](../../../../../../src/runtime/web/provider-sessions.js#L9) · 열 8 <code>createReviewerWebProviderSessions({ transport, chatGptSession = null, responseTimeoutMs = 300_000, } = {})</code> | <code>16 Object.assign(new Error("The shared preparation session must match the primary provider."), {code: "REVIEWER_PROVIDER_MISMATCH"})</code><br><code>17 new Error("The shared preparation session must match the primary provider.")</code><br><code>21 sessions ← Object.create(null)</code><br><code>22 webProvidersForWorkflow("plain")</code><br><code>25 new WebSessionAdapter({transport, provider, responseTimeoutMs})</code><br><code>27 Object.freeze(sessions)</code> | <code>27 Object.freeze(sessions)</code><br><code>throw 16 Object.assign(new Error("The shared preparation session must match the primary provider."), {code: "REVIEWER_PROVIDER_MISMATCH"})</code> | <code>14 primaryId = CHATGPT_WEB_PROVIDER.provider</code><br><code>23 sessions&#91;provider&#93; = (((provider === primaryId) &amp;&amp; (chatGptSession != null)) ? chatGptSession : new WebSessionAdapter({transport, provider, responseTimeoutMs}))</code> | <code>15 if ((chatGptSession != null) &amp;&amp; (chatGptSession.runtimeIdentity?.provider !== primaryId)) → Throw</code><br><code>22 ForOf const {provider} of webProvidersForWorkflow("plain")</code> |
