---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/preparation-persistence.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/preparation-persistence.js)


[구현](../../../../../src/orchestration/preparation-persistence.js) · <code>SHA-256 e250b84413a39ccaed54f413482aa7566b7dde85c41d5b94ebe520d693159b8c</code>

**외부 공개 이름** <code>PREPARATION_WRITE_WAIT_MS</code><br><code>persistPreparation</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → persistPreparation L9 · 열 8</code> |
| 2 | <code>node:timers/promises</code> | <code>import { setTimeout as wait }</code> | <code>wait → persistPreparation L9 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/invalid-preparation-abandonment.js](invalid-preparation-abandonment.js.md) | 3 | <code>import { persistPreparation }</code> |
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 7 | <code>import { persistPreparation }</code> |
| [src/orchestration/preparation-web-command.js](preparation-web-command.js.md) | 3 | <code>import { persistPreparation }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preparation-persistence.js:1](../../../../../src/orchestration/preparation-persistence.js#L1) · 열 1 <code>module</code> | — | — | <code>PREPARATION_WRITE_WAIT_MS = 5000</code><br><code>RETRY_INTERVAL_MS = 25</code> | — |
| [preparation-persistence.js:9](../../../../../src/orchestration/preparation-persistence.js#L9) · 열 8 <code>async persistPreparation(db, json, committed, closed)</code> | <code>10 performance.now()</code><br><code>13 performance.now()</code><br><code>14 closed()</code><br><code>14 Object.assign(new Error('Preparation persistence is closed.'), {code: 'PREPARATION_CLOSED'})</code><br><code>14 new Error('Preparation persistence is closed.')</code><br><code>17 db.exec('BEGIN IMMEDIATE')</code><br><code>19 db.prepare('INSERT INTO preparation_state VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').run(json())</code><br><code>19 json()</code><br><code>20 db.exec('COMMIT')</code><br><code>21 committed()</code><br><code>25 db.exec('ROLLBACK')</code><br><code>27 new AggregateError(&#91;error, cleanup&#93;, 'Preparation persistence and rollback failed.', {cause: error})</code><br><code>30 performance.now()</code><br><code>32 await wait(Math.min(RETRY_INTERVAL_MS, Math.max(1, (deadline - performance.now()))))</code><br><code>32 Math.min(RETRY_INTERVAL_MS, Math.max(1, (deadline - performance.now())))</code><br><code>32 Math.max(1, (deadline - performance.now()))</code><br><code>32 performance.now()</code> | <code>22 undefined</code><br><code>throw 13 lastBusy</code><br><code>throw 14 Object.assign(new Error('Preparation persistence is closed.'), {code: 'PREPARATION_CLOSED'})</code><br><code>throw 27 new AggregateError(&#91;error, cleanup&#93;, 'Preparation persistence and rollback failed.', {cause: error})</code><br><code>throw 30 error</code> | <code>10 deadline = (performance.now() + PREPARATION_WRITE_WAIT_MS)</code><br><code>15 began = false</code><br><code>18 began = true</code><br><code>31 lastBusy = error</code> | <code>12 For </code><br><code>13 if (lastBusy &amp;&amp; (performance.now() &gt;= deadline)) → Throw</code><br><code>14 if closed() → Throw</code><br><code>23 Catch error</code><br><code>24 if began</code><br><code>26 Catch cleanup</code><br><code>30 if (((error?.code !== 'ERR_SQLITE_ERROR') &#124;&#124; (error.errcode !== 5)) &#124;&#124; (performance.now() &gt;= deadline)) → Throw</code> |
