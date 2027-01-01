---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/outcome/state.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/diagnostics/outcome/state.js)


[구현](../../../../../../src/diagnostics/outcome/state.js) · <code>SHA-256 2dfb8c31fb2c71ec5015c8d876bd6cf12b0ec62bb489352b17ae4b476051c251</code>

**외부 공개 이름** <code>aggregate</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/diagnostics/outcome/context.js](context.js.md) | 3 | <code>import { aggregate }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [state.js:1](../../../../../../src/diagnostics/outcome/state.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [state.js:1](../../../../../../src/diagnostics/outcome/state.js#L1) · 열 8 <code>aggregate(self, failureKind, children, code)</code> | <code>3 children.some(L3 · 열 43)</code><br><code>4 failed ← children.filter(L4 · 열 34)</code><br><code>5 failed.find(L5 · 열 29)</code><br><code>7 children.some(L7 · 열 33)</code> | <code>2 {state: "FAIL", failureKind, failure: code}</code><br><code>3 {state: "PENDING"}</code><br><code>6 {state: "FAIL", failureKind: cause.failureKind, failure: cause.failure, causeStepId: cause.stepId}</code><br><code>7 {state: (children.some(L7 · 열 33) ? "PARTIAL" : "SUCCESS")}</code> | <code>5 cause = (failed.find(L5 · 열 29) ?? failed&#91;0&#93;)</code> | <code>2 if (self === "FAIL") → Return</code><br><code>3 if ((self === "PENDING") &#124;&#124; children.some(L3 · 열 43)) → Return</code><br><code>6 if cause → Return</code> |
| [state.js:3](../../../../../../src/diagnostics/outcome/state.js#L3) · 열 43 <code>children.some&#91;0&#93;(c)</code><br>↳ <code>aggregate L1 · 열 8</code> | — | <code>(c.state === "PENDING")</code> | — | — |
| [state.js:4](../../../../../../src/diagnostics/outcome/state.js#L4) · 열 34 <code>children.filter&#91;0&#93;(c)</code><br>↳ <code>aggregate L1 · 열 8</code> | — | <code>((c.state === "FAIL") &amp;&amp; (c.critical !== false))</code> | — | — |
| [state.js:5](../../../../../../src/diagnostics/outcome/state.js#L5) · 열 29 <code>failed.find&#91;0&#93;(c)</code><br>↳ <code>aggregate L1 · 열 8</code> | — | <code>(c.failureKind === "DEFECT")</code> | — | — |
| [state.js:7](../../../../../../src/diagnostics/outcome/state.js#L7) · 열 33 <code>children.some&#91;0&#93;(c)</code><br>↳ <code>aggregate L1 · 열 8</code> | — | <code>(c.state !== "SUCCESS")</code> | — | — |
