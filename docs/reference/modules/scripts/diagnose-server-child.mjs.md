---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/diagnose-server-child.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/diagnose-server-child.mjs)


[구현](../../../../scripts/diagnose-server-child.mjs) · <code>SHA-256 94faa10e908cfa76bb785d4bbbd6c7347f3fb6196a18e06d067f173af7567073</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → module L1 · 열 1, setInterval&#91;0&#93;@10.31</code> |
| 2 | [src/server.js](../src/server.js.md) | <code>import { main }</code> | <code>main → process.once&#91;1&#93;@16.25</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [diagnose-server-child.mjs:1](../../../../scripts/diagnose-server-child.mjs#L1) · 열 1 <code>module</code> | <code>7 previous ← performance.now()</code><br><code>9 send({type: "heartbeat", at: new Date().toISOString(), monotonicMs: (performance.timeOrigin + previous), loopDelayMs: 0})</code><br><code>9 new Date().toISOString()</code><br><code>10 heartbeat ← setInterval(L10 · 열 31, 250)</code><br><code>15 heartbeat.unref()</code><br><code>16 process.once("message", L16 · 열 25)</code> | — | <code>previous = performance.now()</code><br><code>heartbeat = setInterval(L10 · 열 31, 250)</code> | — |
| [diagnose-server-child.mjs:4](../../../../scripts/diagnose-server-child.mjs#L4) · 열 1 <code>send(event)</code> | <code>5 process.send(event, L5 · 열 46)</code> | — | — | <code>5 if process.connected</code> |
| [diagnose-server-child.mjs:5](../../../../scripts/diagnose-server-child.mjs#L5) · 열 46 <code>process.send&#91;1&#93;()</code><br>↳ <code>send L4 · 열 1</code> | — | — | — | — |
| [diagnose-server-child.mjs:10](../../../../scripts/diagnose-server-child.mjs#L10) · 열 31 <code>setInterval&#91;0&#93;()</code> | <code>11 now ← performance.now()</code><br><code>12 send({type: "heartbeat", at: new Date().toISOString(), monotonicMs: (performance.timeOrigin + now), loopDelayMs: Math.max(0, ((now - previous) - 250))})</code><br><code>12 new Date().toISOString()</code><br><code>12 Math.max(0, ((now - previous) - 250))</code> | — | <code>13 previous = now</code> | — |
| [diagnose-server-child.mjs:16](../../../../scripts/diagnose-server-child.mjs#L16) · 열 25 <code>async process.once&#91;1&#93;({ runtimeConfig })</code> | <code>17 await main(runtimeConfig, {onDiagnostic: send})</code><br><code>19 send({type: "startup.failed"})</code><br><code>21 process.disconnect()</code> | — | <code>20 process.exitCode = 1</code> | <code>18 Catch </code> |
