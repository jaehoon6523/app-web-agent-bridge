---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/discussion-blocked.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/discussion-blocked.js)


[구현](../../../../../src/orchestration/discussion-blocked.js) · <code>SHA-256 08059a7491a20022826497d119c9ab5e5d6e9fdc2c5c83f157a2cae416338041</code>

**외부 공개 이름** <code>planBlockedDiscussionTransition</code><br><code>holdDiscussionForExistingBlocker</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/agent-blocked.js](../domain/agent-blocked.js.md) | <code>import { deriveAgentBlockedDecisionIds }</code> | <code>deriveAgentBlockedDecisionIds → planBlockedDiscussionTransition L8 · 열 8</code> |
| 2 | [src/domain/run-state-machine.js](../domain/run-state-machine.js.md) | <code>import { transitionRunState }</code> | <code>transitionRunState → planBlockedDiscussionTransition L8 · 열 8, holdDiscussionForExistingBlocker L23 · 열 8</code> |
| 3 | [src/domain/vocabulary.js](../domain/vocabulary.js.md) | <code>import { RunBlockerType, RunPhase, }</code> | <code>RunBlockerType → planBlockedDiscussionTransition L8 · 열 8, holdDiscussionForExistingBlocker L23 · 열 8</code><br><code>RunPhase → planBlockedDiscussionTransition L8 · 열 8, holdDiscussionForExistingBlocker L23 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](discussion-controller.js.md) | 58 | <code>import { holdDiscussionForExistingBlocker, planBlockedDiscussionTransition, }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [discussion-blocked.js:1](../../../../../src/orchestration/discussion-blocked.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [discussion-blocked.js:8](../../../../../src/orchestration/discussion-blocked.js#L8) · 열 8 <code>planBlockedDiscussionTransition({ run, message, updatedAt })</code> | <code>10 transitionRunState(run, {to: RunPhase.HUMAN_GATE, blocker: {type: RunBlockerType.USER_DECISION, decisionIds: deriveAgentBlockedDecisionIds(message)}, expectedVersion: run.version, updatedAt})</code><br><code>14 deriveAgentBlockedDecisionIds(message)</code> | <code>9 {state: transitionRunState(run, {to: RunPhase.HUMAN_GATE, blocker: {type: RunBlockerType.USER_DECISION, decisionIds: deriveAgentBlockedDecisionIds(message)}, expectedVersion: run.version, updatedAt}), outcome: null}</code> | — | — |
| [discussion-blocked.js:23](../../../../../src/orchestration/discussion-blocked.js#L23) · 열 8 <code>holdDiscussionForExistingBlocker({ run, updatedAt })</code> | <code>25 new TypeError("A held discussion response requires an existing blocker.")</code><br><code>30 transitionRunState(run, {to: phase, blocker: run.blocker, expectedVersion: run.version, updatedAt})</code> | <code>30 transitionRunState(run, {to: phase, blocker: run.blocker, expectedVersion: run.version, updatedAt})</code><br><code>throw 25 new TypeError("A held discussion response requires an existing blocker.")</code> | <code>27 phase = ((run.blocker.type === RunBlockerType.RECOVERY_CONFIRMATION) ? RunPhase.RECOVERY_REQUIRED : RunPhase.HUMAN_GATE)</code> | <code>24 if (run.blocker === null) → Throw</code> |
