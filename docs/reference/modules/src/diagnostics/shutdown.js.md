---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/shutdown.js

[모듈 색인](../../README.md) · [소스](../../../../../src/diagnostics/shutdown.js)


[구현](../../../../../src/diagnostics/shutdown.js) · <code>SHA-256 36101240584e59093ea519e0521e941e17920f80372fcd538cd01ea2117bbd09</code>

**외부 공개 이름** <code>closeSteps</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → closeSteps L8 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 6 | <code>import { closeSteps }</code> |
| [src/runtime/live-discussion-runtime.js](../runtime/live-discussion-runtime.js.md) | 4 | <code>import { closeSteps }</code> |
| [src/server.js](../server.js.md) | 19 | <code>import { closeSteps }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [shutdown.js:1](../../../../../src/diagnostics/shutdown.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [shutdown.js:8](../../../../../src/diagnostics/shutdown.js#L8) · 열 8 <code>async closeSteps(steps, emit = (_type, _detail) =&gt; {})</code> | <code>12 started ← performance.now()</code><br><code>13 report('shutdown.stage.start', {stage})</code><br><code>15 await close()</code><br><code>16 report('shutdown.stage.done', {stage, elapsedMs: (performance.now() - started)})</code><br><code>16 performance.now()</code><br><code>18 errors.push(new Error(&#96;Shutdown failed at ${stage}&#96;, {cause}))</code><br><code>18 new Error(&#96;Shutdown failed at ${stage}&#96;, {cause})</code><br><code>20 report('shutdown.stage.error', {stage, elapsedMs: (performance.now() - started), errorCode: (((typeof label === 'string') &amp;&amp; /^&#91;A-Za-z0-9_&#93;{1,64}$/u.test(label)) ? label : 'ERROR')})</code><br><code>20 performance.now()</code><br><code>21 /^&#91;A-Za-z0-9_&#93;{1,64}$/u.test(label)</code><br><code>24 new AggregateError(errors, errors.map(L24 · 열 66).join('; '))</code><br><code>24 errors.map(L24 · 열 66).join('; ')</code> | <code>throw 24 new AggregateError(errors, errors.map(L24 · 열 66).join('; '))</code> | <code>9 errors = &#91;&#93;</code><br><code>19 label = (cause?.code ?? cause?.name)</code> | <code>11 ForOf const &#91;stage, close&#93; of steps</code><br><code>17 Catch cause</code><br><code>24 if errors.length → Throw</code> |
| [shutdown.js:8](../../../../../src/diagnostics/shutdown.js#L8) · 열 48 <code>λ(_type, _detail)</code><br>↳ <code>closeSteps L8 · 열 8</code> | — | — | — | — |
| [shutdown.js:10](../../../../../src/diagnostics/shutdown.js#L10) · 열 18 <code>report(type, detail)</code><br>↳ <code>closeSteps L8 · 열 8</code> | <code>10 emit(type, detail)</code> | — | — | <code>10 Catch </code> |
| [shutdown.js:24](../../../../../src/diagnostics/shutdown.js#L24) · 열 66 <code>errors.map&#91;0&#93;(e)</code><br>↳ <code>closeSteps L8 · 열 8</code> | — | <code>e.message</code> | — | — |
