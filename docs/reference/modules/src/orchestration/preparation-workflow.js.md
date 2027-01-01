---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/preparation-workflow.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/preparation-workflow.js)


[구현](../../../../../src/orchestration/preparation-workflow.js) · <code>SHA-256 650833caa4f0995cfdb15664a1cee966d8785761881466ac47aed4bbb264359e</code>

**외부 공개 이름** <code>workflowForRun</code><br><code>filterPreparationCapabilitiesForRuntimeContext</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 20 | <code>import { workflowForRun, filterPreparationCapabilitiesForRuntimeContext }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preparation-workflow.js:1](../../../../../src/orchestration/preparation-workflow.js#L1) · 열 1 <code>module</code> | <code>1 RESULT_STATES ← new Set(&#91;"AWAITING_APPLY", "APPLIED", "COMPLETE", "CANCELLED", "INCONCLUSIVE", "FAILED"&#93;)</code> | — | <code>RESULT_STATES = new Set(&#91;"AWAITING_APPLY", "APPLIED", "COMPLETE", "CANCELLED", "INCONCLUSIVE", "FAILED"&#93;)</code> | — |
| [preparation-workflow.js:2](../../../../../src/orchestration/preparation-workflow.js#L2) · 열 8 <code>workflowForRun(run)</code> | <code>5 RESULT_STATES.has(result)</code><br><code>8 &#91;"RUN_CREATED", "PROVISIONING", "WORKER_RUNNING", "VERIFYING", "REVIEW_RUNNING", "REWORK", "APPLYING", "STOPPING", "HOLD", "RECOVERY_REQUIRED"&#93;.includes(phase)</code><br><code>9 RESULT_STATES.has(state)</code> | <code>9 {stage: (RESULT_STATES.has(state) ? "RESULT" : "WORK"), state, runId: run.runId, runVersion: run.version}</code> | <code>3 phase = (run.phase ?? run.stage)</code><br><code>4 result = phase</code><br><code>5 state = (RESULT_STATES.has(result) ? result : (({CREATED: "RUN_CREATED", CANDIDATE_CAPTURE: "VERIFYING", REPORT_REPAIR: "REVIEW_RUNNING", EVIDENCE_SUPPLEMENT: "REVIEW_RUNNING"})&#91;phase&#93; ?? (&#91;"RUN_CREATED", "PROVISIONING", "WORKER_RUNNING", "VERIFYING", "REVIEW_RUNNING", "REWORK", "APPLYING", "STOPPING", "HOLD", "RECOVERY_REQUIRED"&#93;.includes(phase) ? phase : "RECOVERY_REQUIRED")))</code> | — |
| [preparation-workflow.js:13](../../../../../src/orchestration/preparation-workflow.js#L13) · 열 8 <code>filterPreparationCapabilitiesForRuntimeContext({ capabilities, runtimeAvailable, showingRun, canStart, canApprove = true, })</code> | <code>20 Array.isArray(capabilities)</code><br><code>20 new TypeError("capabilities must be an array.")</code><br><code>21 capabilities.filter(L21 · 열 30)</code> | <code>21 capabilities.filter(L21 · 열 30)</code><br><code>throw 20 new TypeError("capabilities must be an array.")</code> | — | <code>20 if !Array.isArray(capabilities) → Throw</code> |
| [preparation-workflow.js:21](../../../../../src/orchestration/preparation-workflow.js#L21) · 열 30 <code>capabilities.filter&#91;0&#93;(capability)</code><br>↳ <code>filterPreparationCapabilitiesForRuntimeContext L13 · 열 8</code> | — | <code>22 ((!showingRun &amp;&amp; canStart) &amp;&amp; runtimeAvailable)</code><br><code>23 ((!showingRun &amp;&amp; canApprove) &amp;&amp; runtimeAvailable)</code><br><code>24 !showingRun</code> | — | <code>22 if (capability === "preparation.start") → Return</code><br><code>23 if (capability === "preparation.approve") → Return</code> |
