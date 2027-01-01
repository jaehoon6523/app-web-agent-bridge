---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/sqlite-initialization.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/sqlite-initialization.js)


[구현](../../../../../src/persistence/sqlite-initialization.js) · <code>SHA-256 e6af4d960474608bb13ed719faaaf3035e4a20b2e622e4418a9f5da9e8d60a63</code>

**외부 공개 이름** <code>DEFAULT_SQLITE_BUSY_TIMEOUT_MS</code><br><code>setSqliteBusyTimeout</code><br><code>initializeSqlite</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → initializeSqlite L22 · 열 8</code> |
| 2 | <code>node:timers/promises</code> | <code>import { setTimeout as wait }</code> | <code>wait → initializeSqlite L22 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/code-change-store.js](code-change-store.js.md) | 5 | <code>import { setSqliteBusyTimeout }</code> |
| [src/persistence/schema.js](schema.js.md) | 2 | <code>import { setSqliteBusyTimeout }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 5 | <code>import { setSqliteBusyTimeout }</code> |
| [src/runtime/live-discussion-runtime.js](../runtime/live-discussion-runtime.js.md) | 10 | <code>import { initializeSqlite, DEFAULT_SQLITE_BUSY_TIMEOUT_MS }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [sqlite-initialization.js:1](../../../../../src/persistence/sqlite-initialization.js#L1) · 열 1 <code>module</code> | — | — | <code>DEFAULT_SQLITE_BUSY_TIMEOUT_MS = 5000</code><br><code>RETRY_INTERVAL_MS = 25</code> | — |
| [sqlite-initialization.js:7](../../../../../src/persistence/sqlite-initialization.js#L7) · 열 8 <code>setSqliteBusyTimeout(database, milliseconds = DEFAULT_SQLITE_BUSY_TIMEOUT_MS)</code> | <code>8 Number.isSafeInteger(milliseconds)</code><br><code>9 new RangeError("SQLite busy timeout must be a non-negative 32-bit integer.")</code><br><code>11 database.exec(&#96;PRAGMA busy_timeout=${milliseconds}&#96;)</code> | <code>throw 9 new RangeError("SQLite busy timeout must be a non-negative 32-bit integer.")</code> | — | <code>8 if ((!Number.isSafeInteger(milliseconds) &#124;&#124; (milliseconds &lt; 0)) &#124;&#124; (milliseconds &gt; 2147483647)) → Throw</code> |
| [sqlite-initialization.js:22](../../../../../src/persistence/sqlite-initialization.js#L22) · 열 8 <code>async initializeSqlite(initializer, {signal, onBusy} = {})</code> | <code>23 performance.now()</code><br><code>26 signal?.throwIfAborted()</code><br><code>27 performance.now()</code><br><code>28 initializer()</code><br><code>30 Number.isInteger(error.errcode)</code><br><code>31 performance.now()</code><br><code>33 onBusy?.(error)</code><br><code>34 await wait(Math.min(RETRY_INTERVAL_MS, Math.max(1, (deadline - performance.now()))), undefined, {signal})</code><br><code>34 Math.min(RETRY_INTERVAL_MS, Math.max(1, (deadline - performance.now())))</code><br><code>34 Math.max(1, (deadline - performance.now()))</code><br><code>34 performance.now()</code><br><code>35 signal?.throwIfAborted()</code> | <code>28 initializer()</code><br><code>throw 27 lastBusy</code><br><code>throw 31 error</code><br><code>throw 35 error</code> | <code>23 deadline = (performance.now() + DEFAULT_SQLITE_BUSY_TIMEOUT_MS)</code><br><code>32 lastBusy = error</code> | <code>25 For </code><br><code>27 if (lastBusy &amp;&amp; (performance.now() &gt;= deadline)) → Throw</code><br><code>29 Catch error</code><br><code>30 if ((((error?.code !== "ERR_SQLITE_ERROR") &#124;&#124; !Number.isInteger(error.errcode)) &#124;&#124; ((error.errcode &amp; 255) !== 5)) &#124;&#124; (performance.now() &gt;= deadline)) → Throw</code><br><code>33 Catch </code><br><code>35 Catch error</code> |
