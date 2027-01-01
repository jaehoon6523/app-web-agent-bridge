---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/wave-suite.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/wave-suite.mjs)


[구현](../../../../../scripts/e2e/wave-suite.mjs) · <code>SHA-256 ced95ceb26accd0310afd8e414dd3671c642a591da4746e07cf7b4ee337d7441</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 2 | [scripts/e2e/flow-runner.mjs](flow-runner.mjs.md) | <code>import { flows, registerFlow }</code> | <code>flows → module L1 · 열 1</code><br><code>registerFlow → module L1 · 열 1</code> |
| 3 | [scripts/e2e/diagnostics.mjs](diagnostics.mjs.md) | <code>import { recordProcess }</code> | <code>recordProcess → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [wave-suite.mjs:1](../../../../../scripts/e2e/wave-suite.mjs#L1) · 열 1 <code>module</code><br><code>process.env.E2E_FLOW_IDS?.split</code> | <code>4 recordProcess('wave-test-worker', process.pid, process.ppid)</code><br><code>5 process.env.E2E_FLOW_IDS?.split(',')</code><br><code>6 selected.includes(flow.id)</code><br><code>6 registerFlow(flow.id)</code> | — | <code>selected = process.env.E2E_FLOW_IDS?.split(',')</code> | <code>6 ForOf const flow of flows</code><br><code>6 if ((flow.id !== 'UF-01A') &amp;&amp; (!selected &#124;&#124; selected.includes(flow.id)))</code> |
