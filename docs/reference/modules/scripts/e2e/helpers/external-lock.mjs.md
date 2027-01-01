---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/external-lock.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/external-lock.mjs)


[구현](../../../../../../scripts/e2e/helpers/external-lock.mjs) · <code>SHA-256 77f24b0f8c11bc6de13a1e64f61f5a46f96b3aac8fbc25cc45ba64b88289b447</code>

**외부 공개 이름** <code>commitExternalLock</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:timers/promises</code> | <code>import { setTimeout as wait }</code> | <code>wait → commitExternalLock L7 · 열 8</code> |
| 2 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → commitExternalLock L7 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/operations.mjs](operations.mjs.md) | 6 | <code>import { commitExternalLock }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [external-lock.mjs:1](../../../../../../scripts/e2e/helpers/external-lock.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [external-lock.mjs:7](../../../../../../scripts/e2e/helpers/external-lock.mjs#L7) · 열 8 <code>async commitExternalLock(db, { timeout = 5000, onBusy = () =&gt; {} } = {})</code> | <code>8 performance.now()</code><br><code>10 db.exec('COMMIT')</code><br><code>12 &#91;5, 6&#93;.includes((error.errcode &amp; 255))</code><br><code>12 performance.now()</code><br><code>13 onBusy(error)</code><br><code>13 await wait(25)</code> | <code>10 undefined</code><br><code>throw 12 error</code> | <code>8 deadline = (performance.now() + timeout)</code> | <code>9 For </code><br><code>11 Catch error</code><br><code>12 if (((error.code !== 'ERR_SQLITE_ERROR') &#124;&#124; !&#91;5, 6&#93;.includes(error.errcode &amp; 255)) &#124;&#124; (performance.now() &gt;= deadline)) → Throw</code> |
| [external-lock.mjs:7](../../../../../../scripts/e2e/helpers/external-lock.mjs#L7) · 열 73 <code>λ()</code><br>↳ <code>commitExternalLock L7 · 열 8</code> | — | — | — | — |
