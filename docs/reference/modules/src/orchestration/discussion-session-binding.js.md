---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/discussion-session-binding.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/discussion-session-binding.js)


[구현](../../../../../src/orchestration/discussion-session-binding.js) · <code>SHA-256 647709a8086173005fc883188bd6e62b5e825980d9d812e240a871b1129de531</code>

**외부 공개 이름** <code>DiscussionSessionBindingError</code><br><code>bindDiscussionProviderReceipt</code><br><code>sessionForDiscussionSubmission</code><br><code>markDiscussionSessionRunning</code><br><code>requireSubmittedDiscussionSession</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 11 | <code>DiscussionSessionBindingError</code> | <code>Error</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/contracts.js](../domain/contracts.js.md) | <code>import { validateAgentSessionRecord }</code> | <code>validateAgentSessionRecord → bindDiscussionProviderReceipt L19 · 열 8</code> |
| 2 | [src/domain/agent-attribution.js](../domain/agent-attribution.js.md) | <code>import { matchesSessionBinding, matchesSessionTurnIdentity }</code> | <code>matchesSessionBinding → sessionForDiscussionSubmission L37 · 열 8, requireSubmittedDiscussionSession L71 · 열 8</code><br><code>matchesSessionTurnIdentity → requireSubmittedDiscussionSession L71 · 열 8</code> |
| 3 | [src/domain/vocabulary.js](../domain/vocabulary.js.md) | <code>import { AgentSessionStatus }</code> | <code>AgentSessionStatus → module L1 · 열 1, markDiscussionSessionRunning L57 · 열 8, requireSubmittedDiscussionSession L71 · 열 8</code> |
| 4 | [src/persistence/delivery-transition-input.js](../persistence/delivery-transition-input.js.md) | <code>import { validateSubmittedProviderReceipt }</code> | <code>validateSubmittedProviderReceipt → bindDiscussionProviderReceipt L19 · 열 8, sessionForDiscussionSubmission L37 · 열 8, requireSubmittedDiscussionSession L71 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](discussion-controller.js.md) | 63 | <code>import { markDiscussionSessionRunning, requireSubmittedDiscussionSession, sessionForDiscussionSubmission, }</code> |
| [src/orchestration/discussion-dispatcher.js](discussion-dispatcher.js.md) | 20 | <code>import { bindDiscussionProviderReceipt }</code> |
| [src/orchestration/discussion-response-start.js](discussion-response-start.js.md) | 5 | <code>import { requireSubmittedDiscussionSession }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [discussion-session-binding.js:1](../../../../../src/orchestration/discussion-session-binding.js#L1) · 열 1 <code>module</code> | <code>6 READY_SESSION_STATES ← new Set(&#91;AgentSessionStatus.READY, AgentSessionStatus.WAITING&#93;)</code> | — | <code>READY_SESSION_STATES = new Set(&#91;AgentSessionStatus.READY, AgentSessionStatus.WAITING&#93;)</code> | — |
| [discussion-session-binding.js:12](../../../../../src/orchestration/discussion-session-binding.js#L12) · 열 14 <code>DiscussionSessionBindingError.constructor(message, code = "DISCUSSION_SESSION_BINDING_ERROR")</code> | <code>13 super(message)</code> | — | <code>14 this.name = "DiscussionSessionBindingError"</code><br><code>15 this.code = code</code> | — |
| [discussion-session-binding.js:19](../../../../../src/orchestration/discussion-session-binding.js#L19) · 열 8 <code>bindDiscussionProviderReceipt(providerReceipt, session)</code> | <code>20 validateAgentSessionRecord(session)</code><br><code>30 validateSubmittedProviderReceipt({providerReceipt: receipt})</code><br><code>31 Object.freeze({...receipt, sessionBinding: Object.freeze({...receipt.sessionBinding})})</code><br><code>33 Object.freeze({...receipt.sessionBinding})</code> | <code>31 Object.freeze({...receipt, sessionBinding: Object.freeze({...receipt.sessionBinding})})</code> | <code>21 receipt = {...providerReceipt, sessionBinding: {sessionId: session.sessionId, version: session.version, externalSessionId: session.externalSessionId, externalLocator: session.externalLocator}}</code> | — |
| [discussion-session-binding.js:37](../../../../../src/orchestration/discussion-session-binding.js#L37) · 열 8 <code>sessionForDiscussionSubmission(store, run, turnInput, providerReceipt)</code> | <code>38 receipt ← validateSubmittedProviderReceipt({providerReceipt})</code><br><code>39 matches ← store.listAgentSessions(run.runId).filter(L39 · 열 61)</code><br><code>42 READY_SESSION_STATES.has(matches&#91;0&#93;.status)</code><br><code>43 new DiscussionSessionBindingError(&#96;Input ${turnInput.inputId} requires one ready ${turnInput.targetActor} session.&#96;, "DISCUSSION_SESSION_NOT_READY")</code><br><code>48 matchesSessionBinding(matches&#91;0&#93;, receipt.sessionBinding)</code><br><code>49 new DiscussionSessionBindingError(&#96;Input ${turnInput.inputId} no longer has its preflighted runtime session binding.&#96;, "AGENT_SESSION_BINDING_CHANGED")</code> | <code>54 matches&#91;0&#93;</code><br><code>throw 43 new DiscussionSessionBindingError(&#96;Input ${turnInput.inputId} requires one ready ${turnInput.targetActor} session.&#96;, "DISCUSSION_SESSION_NOT_READY")</code><br><code>throw 49 new DiscussionSessionBindingError(&#96;Input ${turnInput.inputId} no longer has its preflighted runtime session binding.&#96;, "AGENT_SESSION_BINDING_CHANGED")</code> | — | <code>42 if ((matches.length !== 1) &#124;&#124; !READY_SESSION_STATES.has(matches&#91;0&#93;.status)) → Throw</code><br><code>48 if !matchesSessionBinding(matches&#91;0&#93;, receipt.sessionBinding) → Throw</code> |
| [discussion-session-binding.js:39](../../../../../src/orchestration/discussion-session-binding.js#L39) · 열 61 <code>store.listAgentSessions&#91;0&#93;(session)</code><br>↳ <code>sessionForDiscussionSubmission L37 · 열 8</code> | — | <code>(session.actor === turnInput.targetActor)</code> | — | — |
| [discussion-session-binding.js:57](../../../../../src/orchestration/discussion-session-binding.js#L57) · 열 8 <code>markDiscussionSessionRunning(store, session, turnId, updatedAt)</code> | <code>58 store.upsertAgentSession({session: {...session, status: AgentSessionStatus.RUNNING, activeTurnId: turnId, lastObservedAt: updatedAt, version: (session.version + 1)}, expectedVersion: session.version, updatedAt})</code> | <code>58 store.upsertAgentSession({session: {...session, status: AgentSessionStatus.RUNNING, activeTurnId: turnId, lastObservedAt: updatedAt, version: (session.version + 1)}, expectedVersion: session.version, updatedAt})</code> | — | — |
| [discussion-session-binding.js:71](../../../../../src/orchestration/discussion-session-binding.js#L71) · 열 8 <code>requireSubmittedDiscussionSession({ store, run, turnInput, delivery, sessionId, turnId, })</code> | <code>79 receipt ← validateSubmittedProviderReceipt({providerReceipt: delivery.providerReceipt})</code><br><code>82 session ← store.getAgentSession(sessionId)</code><br><code>88 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} does not own input ${turnInput.inputId}.&#96;, "AGENT_SESSION_INPUT_MISMATCH")</code><br><code>94 matchesSessionTurnIdentity({sessionId, turnId}, {sessionId: receipt.sessionBinding.sessionId, turnId: receipt.externalTurnId})</code><br><code>101 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} is not running attributed turn ${turnId}.&#96;, "AGENT_SESSION_TURN_MISMATCH")</code><br><code>106 matchesSessionBinding(session, receipt.sessionBinding, {versionOffset: 1})</code><br><code>107 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} changed after turn ${turnId} was submitted.&#96;, "AGENT_SESSION_BINDING_CHANGED")</code> | <code>112 session</code><br><code>throw 88 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} does not own input ${turnInput.inputId}.&#96;, "AGENT_SESSION_INPUT_MISMATCH")</code><br><code>throw 101 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} is not running attributed turn ${turnId}.&#96;, "AGENT_SESSION_TURN_MISMATCH")</code><br><code>throw 107 new DiscussionSessionBindingError(&#96;Agent session ${sessionId} changed after turn ${turnId} was submitted.&#96;, "AGENT_SESSION_BINDING_CHANGED")</code> | — | <code>83 if (((session === null) &#124;&#124; (session.runId !== run.runId)) &#124;&#124; (session.actor !== turnInput.targetActor)) → Throw</code><br><code>93 if ((!matchesSessionTurnIdentity( { sessionId, turnId }, { sessionId: receipt.sessionBinding.sessionId, turnId: receipt.externalTurnId }, ) &#124;&#124; (session.status !== AgentSessionStatus.RUNNING)) &#124;&#124; (session.activeTurnId !== turnId)) → Throw</code><br><code>106 if !matchesSessionBinding(session, receipt.sessionBinding, { versionOffset: 1 }) → Throw</code> |
