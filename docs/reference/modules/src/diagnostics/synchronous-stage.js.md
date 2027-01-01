---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/synchronous-stage.js

[모듈 색인](../../README.md) · [소스](../../../../../src/diagnostics/synchronous-stage.js)


[구현](../../../../../src/diagnostics/synchronous-stage.js) · <code>SHA-256 30e09178b91bf3ebb2b34dba14b513d08b3b1de30f4494dc723ee73f10369191</code>

**외부 공개 이름** <code>observeSynchronousStage</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → observeSynchronousStage L5 · 열 8, emit L7 · 열 16</code> |
| 2 | [src/diagnostics/server-observer.js](server-observer.js.md) | <code>import { diagnosticErrorCode }</code> | <code>diagnosticErrorCode → emit L7 · 열 16</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 2 | <code>import { observeSynchronousStage }</code> |
| [src/persistence/code-change-store.js](../persistence/code-change-store.js.md) | 3 | <code>import { observeSynchronousStage }</code> |
| [src/persistence/sqlite-store.js](../persistence/sqlite-store.js.md) | 2 | <code>import { observeSynchronousStage }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [synchronous-stage.js:1](../../../../../src/diagnostics/synchronous-stage.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [synchronous-stage.js:5](../../../../../src/diagnostics/synchronous-stage.js#L5) · 열 8 <code>observeSynchronousStage(onDiagnostic, stage, operation)</code> | <code>6 started ← performance.now()</code><br><code>13 emit("started")</code><br><code>15 result ← operation()</code><br><code>16 emit("completed")</code><br><code>18 emit("failed", error)</code> | <code>17 result</code><br><code>throw 18 error</code> | — | <code>18 Catch error</code> |
| [synchronous-stage.js:7](../../../../../src/diagnostics/synchronous-stage.js#L7) · 열 16 <code>emit(status, error = undefined)</code><br>↳ <code>observeSynchronousStage L5 · 열 8</code> | <code>8 onDiagnostic?.({type: &#96;${stage}.${status}&#96;, ...((status === "started") ? {} : {elapsedMs: (performance.now() - started)}), ...((status === "failed") ? {errorCode: diagnosticErrorCode(error)} : {})})</code><br><code>9 performance.now()</code><br><code>10 diagnosticErrorCode(error)</code> | — | — | <code>11 Catch </code> |
