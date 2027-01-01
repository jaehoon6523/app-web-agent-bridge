---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/sqlite-database.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/sqlite-database.js)


[구현](../../../../../src/persistence/sqlite-database.js) · <code>SHA-256 92242fd52be95ff8c2334855c3dbcc15de04970a6ecf4925bd2671a8261b4dfe</code>

**외부 공개 이름** <code>DatabaseSync</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 8 | <code>DatabaseSync</code> | <code>NativeDatabaseSync</code> | <code>prepare</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:sqlite</code> | <code>import { DatabaseSync as NativeDatabaseSync }</code> | <code>NativeDatabaseSync → module L1 · 열 1</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/diagnostics/persisted-delivery.js](../diagnostics/persisted-delivery.js.md) | 11 | <code>import()</code> |
| [src/orchestration/preparation-service.js](../orchestration/preparation-service.js.md) | 6 | <code>import { DatabaseSync }</code> |
| [src/persistence/abandonment-safety.js](abandonment-safety.js.md) | 4 | <code>import { DatabaseSync }</code> |
| [src/persistence/code-change-history-worker.js](code-change-history-worker.js.md) | 2 | <code>import { DatabaseSync }</code> |
| [src/persistence/code-change-store.js](code-change-store.js.md) | 4 | <code>import { DatabaseSync }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 3 | <code>import { DatabaseSync }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [sqlite-database.js:1](../../../../../src/persistence/sqlite-database.js#L1) · 열 1 <code>module</code> | <code>6 needsEmptyRowCompatibility ← /^22\.5\./u.test(process.versions.node)</code> | — | <code>needsEmptyRowCompatibility = /^22\.5\./u.test(process.versions.node)</code> | — |
| [sqlite-database.js:9](../../../../../src/persistence/sqlite-database.js#L9) · 열 10 <code>DatabaseSync.prepare(sql)</code> | <code>10 statement ← super.prepare(sql)</code> | <code>14 statement</code> | <code>12 statement.get = L12 · 열 23</code> | <code>11 if needsEmptyRowCompatibility</code> |
| [sqlite-database.js:12](../../../../../src/persistence/sqlite-database.js#L12) · 열 23 <code>statement.get(...parameters)</code><br>↳ <code>DatabaseSync.prepare L9 · 열 10</code> | — | <code>statement.all(...parameters)&#91;0&#93;</code> | — | — |
