---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/projection-rebuild.js

[모듈 색인](../README.md) · [소스](../../../../scripts/projection-rebuild.js)


[구현](../../../../scripts/projection-rebuild.js) · <code>SHA-256 3c4464034704a214015be1af556dc49a035ae90d401aa816a2dcbdfbe8fbfea1</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 2 | <code>node:process</code> | <code>import process</code> | <code>process → main L9 · 열 1, main&#91;0&#93;@19.14</code> |
| 3 | [src/repository/projection-rebuild-command.js](../src/repository/projection-rebuild-command.js.md) | <code>import { executeProjectionRebuild, parseProjectionRebuildArguments, PROJECTION_REBUILD_USAGE, }</code> | <code>executeProjectionRebuild → main L9 · 열 1</code><br><code>parseProjectionRebuildArguments → main L9 · 열 1</code><br><code>PROJECTION_REBUILD_USAGE → main L9 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [projection-rebuild.js:1](../../../../scripts/projection-rebuild.js#L1) · 열 1 <code>module</code> | <code>19 main().catch(L19 · 열 14)</code> | — | — | — |
| [projection-rebuild.js:9](../../../../scripts/projection-rebuild.js#L9) · 열 1 <code>async main()</code><br><code>options.help</code> | <code>10 options ← parseProjectionRebuildArguments(process.argv.slice(2))</code><br><code>10 process.argv.slice(2)</code><br><code>12 process.stdout.write(&#96;${PROJECTION_REBUILD_USAGE}\n&#96;)</code><br><code>15 result ← await executeProjectionRebuild(options)</code><br><code>16 process.stdout.write(&#96;${JSON.stringify(result)}\n&#96;)</code><br><code>16 JSON.stringify(result)</code> | <code>13 undefined</code> | — | <code>11 if options.help</code> |
| [projection-rebuild.js:19](../../../../scripts/projection-rebuild.js#L19) · 열 14 <code>main&#91;0&#93;(error)</code> | <code>22 process.stderr.write(&#96;${JSON.stringify({ ok: false, code, message })}\n&#96;)</code><br><code>22 JSON.stringify({ok: false, code, message})</code> | — | <code>20 code = ((typeof error?.code === "string") ? error.code : "PROJECTION_REBUILD_FAILED")</code><br><code>21 message = ((error instanceof Error) ? error.message : "Projection rebuild failed")</code><br><code>23 process.exitCode = ((code === "CLI_USAGE_ERROR") ? 2 : 1)</code> | — |
