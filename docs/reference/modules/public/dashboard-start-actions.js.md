---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# public/dashboard-start-actions.js

[모듈 색인](../README.md) · [소스](../../../../public/dashboard-start-actions.js)


[구현](../../../../public/dashboard-start-actions.js) · <code>SHA-256 00c28537b8c6b99717390641293f50422aca85bc6d6c281da9ae1e6a0da62736</code>

**외부 공개 이름** <code>projectDashboardStartActions</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [public/dashboard-run-list-knowledge.js](dashboard-run-list-knowledge.js.md) | <code>import { RunListKnowledgeStatus }</code> | <code>RunListKnowledgeStatus → projectDashboardStartActions L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [public/app.js](app.js.md) | 15 | <code>import { projectDashboardStartActions }</code> |
| [public/dashboard-render.js](dashboard-render.js.md) | 7 | <code>import { projectDashboardStartActions }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-start-actions.js:1](../../../../public/dashboard-start-actions.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [dashboard-start-actions.js:3](../../../../public/dashboard-start-actions.js#L3) · 열 8 <code>projectDashboardStartActions({ stateAvailable, runListKnowledge, runtimeAvailable, extensionAuthenticated, preparationStartCapability, hasUnfinishedRun, workflowStage, preparationActive, } = {})</code> | <code>13 runListKnown ← &#91;RunListKnowledgeStatus.AVAILABLE_EMPTY, RunListKnowledgeStatus.AVAILABLE_NONEMPTY&#93;.includes(runListKnowledge?.status)</code><br><code>30 Object.freeze({canOpenNewRun, canStartPreparation})</code> | <code>30 Object.freeze({canOpenNewRun, canStartPreparation})</code> | <code>18 canOpenNewRun = (((((stateAvailable === true) &amp;&amp; runListKnown) &amp;&amp; (hasUnfinishedRun !== true)) &amp;&amp; (preparationActive === false)) &amp;&amp; (workflowStage !== "PREPARE"))</code><br><code>24 canStartPreparation = ((((canOpenNewRun &amp;&amp; (workflowStage === "START")) &amp;&amp; (runtimeAvailable === true)) &amp;&amp; (extensionAuthenticated === true)) &amp;&amp; (preparationStartCapability === true))</code> | — |
