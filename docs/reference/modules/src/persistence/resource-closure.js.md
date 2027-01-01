---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/resource-closure.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/resource-closure.js)


[구현](../../../../../src/persistence/resource-closure.js) · <code>SHA-256 737ba201e0167cf33ea046672ae61c27905f5b361247839197bef639a7ebaf00</code>

**외부 공개 이름** <code>ResourceClosureError</code><br><code>isResourceClosureFailure</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 5 | <code>ResourceClosureError</code> | <code>AggregateError</code> | <code>constructor</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/code-change-store.js](code-change-store.js.md) | 1 | <code>import { ResourceClosureError }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 1 | <code>import { ResourceClosureError }</code> |
| [src/runtime/live-discussion-runtime.js](../runtime/live-discussion-runtime.js.md) | 1 | <code>import { ResourceClosureError, isResourceClosureFailure }</code> |
| [src/server.js](../server.js.md) | 8 | <code>import { ResourceClosureError, isResourceClosureFailure }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [resource-closure.js:1](../../../../../src/persistence/resource-closure.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [resource-closure.js:10](../../../../../src/persistence/resource-closure.js#L10) · 열 14 <code>ResourceClosureError.constructor({resourceOwner, failureStage, operationError, cleanupErrors, cause = operationError, errors = &#91;operationError, ...cleanupErrors&#93;, resourceFailures, code = "RESOURCE_CLOSURE_FAILED"})</code> | <code>13 super(errors, "Resource operation and closure failed.", {cause})</code><br><code>21 cleanupErrors.map(L21 · 열 67)</code> | — | <code>14 this.name = "ResourceClosureError"</code><br><code>15 this.code = code</code><br><code>16 this.resourceClosureFailed = true</code><br><code>17 this.resourceOwner = resourceOwner</code><br><code>18 this.failureStage = failureStage</code><br><code>19 this.operationError = operationError</code><br><code>20 this.cleanupErrors = cleanupErrors</code><br><code>21 this.resourceFailures = (resourceFailures ?? cleanupErrors.map(L21 · 열 67))</code> | — |
| [resource-closure.js:21](../../../../../src/persistence/resource-closure.js#L21) · 열 67 <code>cleanupErrors.map&#91;0&#93;(error)</code><br>↳ <code>ResourceClosureError.constructor L10 · 열 14</code> | — | <code>{resourceOwner, failureStage, error}</code> | — | — |
| [resource-closure.js:25](../../../../../src/persistence/resource-closure.js#L25) · 열 8 <code>isResourceClosureFailure(error)</code> | — | <code>26 ((error instanceof ResourceClosureError) &amp;&amp; (error.resourceClosureFailed === true))</code> | — | — |
