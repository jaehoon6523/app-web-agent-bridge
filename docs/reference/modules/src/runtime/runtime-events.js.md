---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/runtime-events.js

[모듈 색인](../../README.md) · [소스](../../../../../src/runtime/runtime-events.js)


[구현](../../../../../src/runtime/runtime-events.js) · <code>SHA-256 52a80739e13762f5a9a6a27ecbbfc70621b76d49b443e057a160d866bf851e41</code>

**외부 공개 이름** <code>RuntimeEventType</code><br><code>RUNTIME_EVENT_TYPES</code><br><code>RuntimeEventContractError</code><br><code>validateRuntimeEventType</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 21 | <code>RuntimeEventContractError</code> | <code>TypeError</code> | <code>constructor</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-runtime-events.js](../orchestration/discussion-runtime-events.js.md) | 1 | <code>import { RuntimeEventType, validateRuntimeEventType, }</code> |
| [src/runtime/codex/event-normalizer.js](codex/event-normalizer.js.md) | 1 | <code>import { RuntimeEventType, validateRuntimeEventType, }</code> |
| [src/runtime/web/session-adapter.js](web/session-adapter.js.md) | 6 | <code>import { validateRuntimeEventType }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [runtime-events.js:1](../../../../../src/runtime/runtime-events.js#L1) · 열 1 <code>module</code> | <code>5 RuntimeEventType ← enumObject(&#91;"SESSION_READY", "TURN_STARTED", "TURN_STAGE", "TEXT_DELTA", "TOOL_STARTED", "TOOL_COMPLETED", "APPROVAL_REQUESTED", "TURN_COMPLETED", "TURN_INTERRUPTED", "TURN_FAILED", "SESSION_DISCONNECTED"&#93;)</code><br><code>19 RUNTIME_EVENT_TYPES ← Object.freeze(Object.values(RuntimeEventType))</code><br><code>19 Object.values(RuntimeEventType)</code> | — | <code>RuntimeEventType = enumObject(&#91;"SESSION_READY", "TURN_STARTED", "TURN_STAGE", "TEXT_DELTA", "TOOL_STARTED", "TOOL_COMPLETED", "APPROVAL_REQUESTED", "TURN_COMPLETED", "TURN_INTERRUPTED", "TURN_FAILED", "SESSION_DISCONNECTED"&#93;)</code><br><code>RUNTIME_EVENT_TYPES = Object.freeze(Object.values(RuntimeEventType))</code> | — |
| [runtime-events.js:1](../../../../../src/runtime/runtime-events.js#L1) · 열 1 <code>enumObject(values)</code> | <code>2 Object.freeze(Object.fromEntries(values.map(L2 · 열 54)))</code><br><code>2 Object.fromEntries(values.map(L2 · 열 54))</code><br><code>2 values.map(L2 · 열 54)</code> | <code>2 Object.freeze(Object.fromEntries(values.map(L2 · 열 54)))</code> | — | — |
| [runtime-events.js:2](../../../../../src/runtime/runtime-events.js#L2) · 열 54 <code>values.map&#91;0&#93;(value)</code><br>↳ <code>enumObject L1 · 열 1</code> | — | <code>&#91;value, value&#93;</code> | — | — |
| [runtime-events.js:22](../../../../../src/runtime/runtime-events.js#L22) · 열 14 <code>RuntimeEventContractError.constructor(message, value)</code> | <code>23 super(message)</code> | — | <code>24 this.name = "RuntimeEventContractError"</code><br><code>25 this.code = "INVALID_RUNTIME_EVENT_TYPE"</code><br><code>26 this.value = value</code> | — |
| [runtime-events.js:30](../../../../../src/runtime/runtime-events.js#L30) · 열 8 <code>validateRuntimeEventType(value)</code> | <code>31 Object.hasOwn(RuntimeEventType, value)</code><br><code>32 new RuntimeEventContractError(&#96;Unsupported canonical runtime event type: ${JSON.stringify(value)}&#96;, value)</code><br><code>33 JSON.stringify(value)</code> | <code>37 value</code><br><code>throw 32 new RuntimeEventContractError(&#96;Unsupported canonical runtime event type: ${JSON.stringify(value)}&#96;, value)</code> | — | <code>31 if ((typeof value !== "string") &#124;&#124; !Object.hasOwn(RuntimeEventType, value)) → Throw</code> |
