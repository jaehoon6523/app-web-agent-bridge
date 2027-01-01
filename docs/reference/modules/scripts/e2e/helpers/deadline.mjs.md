---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/deadline.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/deadline.mjs)


[구현](../../../../../../scripts/e2e/helpers/deadline.mjs) · <code>SHA-256 0decffffcb47a23c574a2156f1104e9781cb9845977e2ade13605f21ede6db96</code>

**외부 공개 이름** <code>bounded</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/flow-runner.mjs](../flow-runner.mjs.md) | 11 | <code>import { bounded }</code> |
| [scripts/e2e/helpers/dashboard.mjs](dashboard.mjs.md) | 6 | <code>import { bounded }</code> |
| [scripts/e2e/helpers/resources.mjs](resources.mjs.md) | 1 | <code>import { bounded }</code> |
| [scripts/e2e/startup.mjs](../startup.mjs.md) | 7 | <code>import { bounded }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [deadline.mjs:1](../../../../../../scripts/e2e/helpers/deadline.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [deadline.mjs:1](../../../../../../scripts/e2e/helpers/deadline.mjs#L1) · 열 8 <code>async bounded(promise, milliseconds = 10000)</code> | <code>4 await Promise.race(&#91;promise, new Promise(L4 · 열 53)&#93;)</code><br><code>4 new Promise(L4 · 열 53)</code><br><code>7 clearTimeout(timer)</code> | <code>4 await Promise.race(&#91;promise, new Promise(L4 · 열 53)&#93;)</code> | — | — |
| [deadline.mjs:4](../../../../../../scripts/e2e/helpers/deadline.mjs#L4) · 열 53 <code>λ(_, reject)</code><br>↳ <code>bounded L1 · 열 8</code> | <code>5 setTimeout(L5 · 열 26, milliseconds)</code> | — | <code>5 timer = setTimeout(L5 · 열 26, milliseconds)</code> | — |
| [deadline.mjs:5](../../../../../../scripts/e2e/helpers/deadline.mjs#L5) · 열 26 <code>setTimeout&#91;0&#93;()</code><br>↳ <code>λ@4.53</code> | <code>5 reject(new Error('E2E operation exceeded external deadline'))</code><br><code>5 new Error('E2E operation exceeded external deadline')</code> | <code>reject(new Error('E2E operation exceeded external deadline'))</code> | — | — |
