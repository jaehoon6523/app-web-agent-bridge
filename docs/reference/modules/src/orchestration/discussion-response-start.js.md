---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/discussion-response-start.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/discussion-response-start.js)


[구현](../../../../../src/orchestration/discussion-response-start.js) · <code>SHA-256 d0d390f650a9be59f615ad4ac41298e8e984340a9d9f201db18c5eab2580e2de</code>

**외부 공개 이름** <code>DiscussionResponseStartError</code><br><code>markDiscussionResponseStarted</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 12 | <code>DiscussionResponseStartError</code> | <code>Error</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/agent-messages.js](../domain/agent-messages.js.md) | <code>import { validateAgentTurnInput }</code> | <code>validateAgentTurnInput → store.withTransaction&#91;0&#93;@55.32</code> |
| 2 | [src/domain/contracts.js](../domain/contracts.js.md) | <code>import { validateAgentRun }</code> | <code>validateAgentRun → store.withTransaction&#91;0&#93;@55.32</code> |
| 3 | [src/domain/vocabulary.js](../domain/vocabulary.js.md) | <code>import { AgentActor, RunPhase }</code> | <code>AgentActor → module L1 · 열 1</code><br><code>RunPhase → module L1 · 열 1</code> |
| 4 | [src/persistence/schema.js](../persistence/schema.js.md) | <code>import { DeliveryState }</code> | <code>DeliveryState → store.withTransaction&#91;0&#93;@55.32</code> |
| 5 | [src/orchestration/discussion-session-binding.js](discussion-session-binding.js.md) | <code>import { requireSubmittedDiscussionSession }</code> | <code>requireSubmittedDiscussionSession → store.withTransaction&#91;0&#93;@55.32</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](discussion-controller.js.md) | 57 | <code>import { markDiscussionResponseStarted }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [discussion-response-start.js:1](../../../../../src/orchestration/discussion-response-start.js#L1) · 열 1 <code>module</code> | <code>7 RUNNING_PHASE_BY_ACTOR ← Object.freeze({&#91;AgentActor.CODEX_AGENT&#93;: RunPhase.CODEX_TURN_RUNNING, &#91;AgentActor.CHATGPT_WEB_AGENT&#93;: RunPhase.WEB_TURN_RUNNING})</code> | — | <code>RUNNING_PHASE_BY_ACTOR = Object.freeze({&#91;AgentActor.CODEX_AGENT&#93;: RunPhase.CODEX_TURN_RUNNING, &#91;AgentActor.CHATGPT_WEB_AGENT&#93;: RunPhase.WEB_TURN_RUNNING})</code> | — |
| [discussion-response-start.js:13](../../../../../src/orchestration/discussion-response-start.js#L13) · 열 14 <code>DiscussionResponseStartError.constructor(message, code = "DISCUSSION_RESPONSE_START_ERROR")</code> | <code>14 super(message)</code> | — | <code>15 this.name = "DiscussionResponseStartError"</code><br><code>16 this.code = code</code> | — |
| [discussion-response-start.js:20](../../../../../src/orchestration/discussion-response-start.js#L20) · 열 1 <code>requireString(value, name)</code> | <code>22 new TypeError(&#96;${name} must be a non-empty string.&#96;)</code> | <code>24 value</code><br><code>throw 22 new TypeError(&#96;${name} must be a non-empty string.&#96;)</code> | — | <code>21 if ((typeof value !== "string") &#124;&#124; (value.length === 0)) → Throw</code> |
| [discussion-response-start.js:27](../../../../../src/orchestration/discussion-response-start.js#L27) · 열 1 <code>requireVersion(value, name)</code> | <code>28 Number.isSafeInteger(value)</code><br><code>29 new TypeError(&#96;${name} must be a positive safe integer.&#96;)</code> | <code>31 value</code><br><code>throw 29 new TypeError(&#96;${name} must be a positive safe integer.&#96;)</code> | — | <code>28 if (!Number.isSafeInteger(value) &#124;&#124; (value &lt; 1)) → Throw</code> |
| [discussion-response-start.js:34](../../../../../src/orchestration/discussion-response-start.js#L34) · 열 8 <code>markDiscussionResponseStarted({ store, clock, runId, expectedRunVersion, deliveryId, expectedDeliveryVersion, sessionId, turnId, })</code> | <code>45 new TypeError("markDiscussionResponseStarted requires a transactional store.")</code><br><code>47 new TypeError("clock must be a function.")</code><br><code>48 requireString(runId, "runId")</code><br><code>49 requireVersion(expectedRunVersion, "expectedRunVersion")</code><br><code>50 requireString(deliveryId, "deliveryId")</code><br><code>51 requireVersion(expectedDeliveryVersion, "expectedDeliveryVersion")</code><br><code>52 requireString(sessionId, "sessionId")</code><br><code>53 requireString(turnId, "turnId")</code><br><code>55 store.withTransaction(L55 · 열 32)</code> | <code>55 store.withTransaction(L55 · 열 32)</code><br><code>throw 45 new TypeError("markDiscussionResponseStarted requires a transactional store.")</code><br><code>throw 47 new TypeError("clock must be a function.")</code> | — | <code>44 if (typeof store?.withTransaction !== "function") → Throw</code><br><code>47 if (typeof clock !== "function") → Throw</code> |
| [discussion-response-start.js:55](../../../../../src/orchestration/discussion-response-start.js#L55) · 열 32 <code>store.withTransaction&#91;0&#93;()</code><br>↳ <code>markDiscussionResponseStarted L34 · 열 8</code> | <code>56 run ← store.getRun(runId)</code><br><code>58 new DiscussionResponseStartError(&#96;Run ${runId} does not exist.&#96;, "RUN_NOT_FOUND")</code><br><code>60 validateAgentRun(run)</code><br><code>62 new DiscussionResponseStartError(&#96;Run ${runId} changed before response-start persistence.&#96;, "RUN_VERSION_CONFLICT")</code><br><code>67 delivery ← store.getDelivery(deliveryId)</code><br><code>69 new DiscussionResponseStartError(&#96;Delivery ${deliveryId} does not exist.&#96;, "DELIVERY_NOT_FOUND")</code><br><code>75 new DiscussionResponseStartError(&#96;Delivery ${deliveryId} changed before response-start persistence.&#96;, "DELIVERY_VERSION_CONFLICT")</code><br><code>81 new DiscussionResponseStartError("Only this run's SUBMITTED delivery can start a response.", "DELIVERY_RESPONSE_START_STATE_MISMATCH")</code><br><code>86 turnInput ← store.getAgentTurnInput(delivery.inputId)</code><br><code>87 validateAgentTurnInput(turnInput)</code><br><code>92 new DiscussionResponseStartError("The response-start input does not match the active run actor.", "RUN_RESPONSE_ROUTE_MISMATCH")</code><br><code>97 session ← requireSubmittedDiscussionSession({store, run, turnInput, delivery, sessionId, turnId})</code><br><code>105 started ← store.transitionDelivery({deliveryId, expectedState: DeliveryState.SUBMITTED, expectedVersion: delivery.version, nextState: DeliveryState.RESPONSE_STARTED, updatedAt: clock()})</code><br><code>110 clock()</code><br><code>112 Object.freeze({run, delivery: started, turnInput, session})</code> | <code>112 Object.freeze({run, delivery: started, turnInput, session})</code><br><code>throw 58 new DiscussionResponseStartError(&#96;Run ${runId} does not exist.&#96;, "RUN_NOT_FOUND")</code><br><code>throw 62 new DiscussionResponseStartError(&#96;Run ${runId} changed before response-start persistence.&#96;, "RUN_VERSION_CONFLICT")</code><br><code>throw 69 new DiscussionResponseStartError(&#96;Delivery ${deliveryId} does not exist.&#96;, "DELIVERY_NOT_FOUND")</code><br><code>throw 75 new DiscussionResponseStartError(&#96;Delivery ${deliveryId} changed before response-start persistence.&#96;, "DELIVERY_VERSION_CONFLICT")</code><br><code>throw 81 new DiscussionResponseStartError("Only this run's SUBMITTED delivery can start a response.", "DELIVERY_RESPONSE_START_STATE_MISMATCH")</code><br><code>throw 92 new DiscussionResponseStartError("The response-start input does not match the active run actor.", "RUN_RESPONSE_ROUTE_MISMATCH")</code> | — | <code>57 if (run === null) → Throw</code><br><code>61 if (run.version !== expectedRunVersion) → Throw</code><br><code>68 if (delivery === null) → Throw</code><br><code>74 if (delivery.version !== expectedDeliveryVersion) → Throw</code><br><code>80 if ((delivery.runId !== runId) &#124;&#124; (delivery.state !== DeliveryState.SUBMITTED)) → Throw</code><br><code>88 if ((run.phase !== RUNNING_PHASE_BY_ACTOR&#91;turnInput.targetActor&#93;) &#124;&#124; (run.activeActor !== turnInput.targetActor)) → Throw</code> |
