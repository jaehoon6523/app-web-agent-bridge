---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/errors.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/errors.js)


[구현](../../../../../src/persistence/errors.js) · <code>SHA-256 2a04175f0a765fa35542e4bda7ec445cee0bbd8e39d82d845009bd0c9ccbf108</code>

**외부 공개 이름** <code>PersistenceError</code><br><code>OptimisticConcurrencyError</code><br><code>EventChainIntegrityError</code><br><code>DeliveryTransitionError</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 1 | <code>PersistenceError</code> | <code>Error</code> | <code>constructor</code> |
| 9 | <code>OptimisticConcurrencyError</code> | <code>PersistenceError</code> | <code>constructor</code> |
| 16 | <code>EventChainIntegrityError</code> | <code>PersistenceError</code> | <code>constructor</code> |
| 23 | <code>DeliveryTransitionError</code> | <code>PersistenceError</code> | <code>constructor</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/canonical-record.js](canonical-record.js.md) | 2 | <code>import { EventChainIntegrityError }</code> |
| [src/persistence/run-limits.js](run-limits.js.md) | 5 | <code>import { OptimisticConcurrencyError, PersistenceError }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 22 | <code>import { DeliveryTransitionError, EventChainIntegrityError, OptimisticConcurrencyError, PersistenceError, }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 990 | <code>export { DeliveryTransitionError, EventChainIntegrityError, OptimisticConcurrencyError, PersistenceError, }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [errors.js:1](../../../../../src/persistence/errors.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [errors.js:2](../../../../../src/persistence/errors.js#L2) · 열 14 <code>PersistenceError.constructor(message, code = "PERSISTENCE_ERROR", options = undefined)</code> | <code>3 super(message, options)</code> | — | <code>4 this.name = "PersistenceError"</code><br><code>5 this.code = code</code> | — |
| [errors.js:10](../../../../../src/persistence/errors.js#L10) · 열 14 <code>OptimisticConcurrencyError.constructor(message)</code> | <code>11 super(message, "VERSION_CONFLICT")</code> | — | <code>12 this.name = "OptimisticConcurrencyError"</code> | — |
| [errors.js:17](../../../../../src/persistence/errors.js#L17) · 열 14 <code>EventChainIntegrityError.constructor(message, options = undefined)</code> | <code>18 super(message, "EVENT_CHAIN_INTEGRITY_FAILURE", options)</code> | — | <code>19 this.name = "EventChainIntegrityError"</code> | — |
| [errors.js:24](../../../../../src/persistence/errors.js#L24) · 열 14 <code>DeliveryTransitionError.constructor(message, code = "INVALID_DELIVERY_TRANSITION")</code> | <code>25 super(message, code)</code> | — | <code>26 this.name = "DeliveryTransitionError"</code> | — |
