---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/transaction-cleanup.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/transaction-cleanup.js)


[구현](../../../../../src/persistence/transaction-cleanup.js) · <code>SHA-256 ba9f5337978aa83a971bfb5883cafdd63d2d9b11dc3f30c72a7f52334177fd0d</code>

**외부 공개 이름** <code>rollbackAfterFailure</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/projection-rebuilder.js](projection-rebuilder.js.md) | 2 | <code>import { rollbackAfterFailure }</code> |
| [src/persistence/schema.js](schema.js.md) | 3 | <code>import { rollbackAfterFailure }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 4 | <code>import { rollbackAfterFailure }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [transaction-cleanup.js:1](../../../../../src/persistence/transaction-cleanup.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [transaction-cleanup.js:2](../../../../../src/persistence/transaction-cleanup.js#L2) · 열 8 <code>rollbackAfterFailure(database, primary, message)</code> | <code>3 database.exec("ROLLBACK")</code><br><code>4 new AggregateError(&#91;primary, cleanup&#93;, message, {cause: primary})</code> | <code>throw 4 new AggregateError(&#91;primary, cleanup&#93;, message, {cause: primary})</code><br><code>throw 5 primary</code> | — | <code>4 Catch cleanup</code> |
