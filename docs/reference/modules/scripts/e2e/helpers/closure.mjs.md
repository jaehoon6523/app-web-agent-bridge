---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/closure.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/closure.mjs)


[구현](../../../../../../scripts/e2e/helpers/closure.mjs) · <code>SHA-256 c5efd9142aff665d770c24f3fbe7fe813b99969e7f5bfb454b5a3cc40b217691</code>

**외부 공개 이름** <code>closureFlow</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [scripts/e2e/helpers/lifecycle.mjs](lifecycle.mjs.md) | <code>import { reviewedRun, applyRun }</code> | <code>reviewedRun → closureFlow L3 · 열 8</code><br><code>applyRun → closureFlow L3 · 열 8</code> |
| 2 | [scripts/e2e/helpers/operations.mjs](operations.mjs.md) | <code>import { notes, discussion, archive, followup, lock, auth, intervention, binding, restart, discard, providerFault, changedTarget, settledRunRestart }</code> | <code>notes → closureFlow L3 · 열 8</code><br><code>discussion → closureFlow L3 · 열 8</code><br><code>archive → closureFlow L3 · 열 8</code><br><code>followup → closureFlow L3 · 열 8</code><br><code>lock → closureFlow L3 · 열 8</code><br><code>auth → closureFlow L3 · 열 8</code><br><code>intervention → closureFlow L3 · 열 8</code><br><code>binding → closureFlow L3 · 열 8</code><br><code>restart → closureFlow L3 · 열 8</code><br><code>discard → closureFlow L3 · 열 8</code><br><code>providerFault → closureFlow L3 · 열 8</code><br><code>changedTarget → closureFlow L3 · 열 8</code><br><code>settledRunRestart → closureFlow L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/flow-runner.mjs](../flow-runner.mjs.md) | 8 | <code>import { closureFlow }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [closure.mjs:1](../../../../../../scripts/e2e/helpers/closure.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [closure.mjs:3](../../../../../../scripts/e2e/helpers/closure.mjs#L3) · 열 8 <code>async closureFlow(t, f, id)</code> | <code>4 providerFault(t, f)</code><br><code>5 await restart(t, f)</code><br><code>5 settledRunRestart(t)</code><br><code>6 binding(t, f)</code><br><code>7 discard(t, f)</code><br><code>8 intervention(t, f)</code><br><code>9 lock(t, f)</code><br><code>10 auth(f)</code><br><code>11 await f.page.locator('#newRun').click()</code><br><code>12 setup ← await reviewedRun(t, f, {rework: &#91;'UF-09', 'UF-10'&#93;.includes(id)})</code><br><code>12 &#91;'UF-09', 'UF-10'&#93;.includes(id)</code><br><code>13 await applyRun(t, f, setup)</code><br><code>13 await changedTarget(t)</code><br><code>14 await discussion(f, setup)</code><br><code>15 await notes(f, setup)</code><br><code>16 &#91;'UF-20', 'UF-21'&#93;.includes(id)</code><br><code>16 applied ← await applyRun(t, f, setup)</code><br><code>17 await followup(f, applied)</code><br><code>17 await archive(f, applied)</code> | <code>4 providerFault(t, f)</code><br><code>5 settledRunRestart(t)</code><br><code>6 binding(t, f)</code><br><code>7 discard(t, f)</code><br><code>8 intervention(t, f)</code><br><code>9 lock(t, f)</code><br><code>10 auth(f)</code> | — | <code>4 if (id === 'UF-16') → Return</code><br><code>5 if (id === 'UF-11')</code><br><code>6 if (id === 'UF-12') → Return</code><br><code>7 if (id === 'UF-22') → Return</code><br><code>8 if (id === 'UF-23') → Return</code><br><code>9 if (id === 'UF-15') → Return</code><br><code>10 if (id === 'UF-17') → Return</code><br><code>11 if (id === 'UF-19')</code><br><code>13 if (id === 'UF-10')</code><br><code>14 if (id === 'UF-18')</code><br><code>15 if (id === 'UF-19')</code><br><code>16 if &#91;'UF-20', 'UF-21'&#93;.includes(id)</code><br><code>17 if (id === 'UF-20')</code> |
