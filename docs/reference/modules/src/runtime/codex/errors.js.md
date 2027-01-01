---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/codex/errors.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/codex/errors.js)


[구현](../../../../../../src/runtime/codex/errors.js) · <code>SHA-256 1c1b36a883708507a46dde9d510dd97097e4a847f3013684d14ddfc514b5e075</code>

**외부 공개 이름** <code>CodexRuntimeError</code><br><code>CodexConfigurationError</code><br><code>ExecutableIntegrityError</code><br><code>CodexProtocolError</code><br><code>CodexRpcError</code><br><code>CodexTransportClosedError</code><br><code>CodexRpcTimeoutError</code><br><code>CodexSessionStateError</code><br><code>CodexThreadPersistenceError</code><br><code>CodexTurnFailedError</code><br><code>CodexTurnInterruptedError</code><br><code>CodexTurnAmbiguousError</code><br><code>CodexAuthoritativeOutputMissingError</code><br><code>CodexAuthoritativeOutputInvalidError</code><br><code>CodexApprovalError</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 1 | <code>CodexRuntimeError</code> | <code>Error</code> | <code>constructor</code> |
| 14 | <code>CodexConfigurationError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 20 | <code>ExecutableIntegrityError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 26 | <code>CodexProtocolError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 32 | <code>CodexRpcError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 42 | <code>CodexTransportClosedError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 48 | <code>CodexRpcTimeoutError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 58 | <code>CodexSessionStateError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 64 | <code>CodexThreadPersistenceError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 74 | <code>CodexTurnFailedError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 84 | <code>CodexTurnInterruptedError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 93 | <code>CodexTurnAmbiguousError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 103 | <code>CodexAuthoritativeOutputMissingError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 113 | <code>CodexAuthoritativeOutputInvalidError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |
| 126 | <code>CodexApprovalError</code> | <code>CodexRuntimeError</code> | <code>constructor</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/codex/approval-bridge.js](approval-bridge.js.md) | 2 | <code>import { CodexApprovalError }</code> |
| [src/runtime/codex/configuration.js](configuration.js.md) | 3 | <code>import { CodexConfigurationError }</code> |
| [src/runtime/codex/environment.js](environment.js.md) | 3 | <code>import { CodexConfigurationError }</code> |
| [src/runtime/codex/executable.js](executable.js.md) | 4 | <code>import { CodexConfigurationError, ExecutableIntegrityError, }</code> |
| [src/runtime/codex/index.js](index.js.md) | 4 | <code>export *</code> |
| [src/runtime/codex/jsonl-rpc-peer.js](jsonl-rpc-peer.js.md) | 3 | <code>import { CodexProtocolError, CodexRpcError, CodexRpcTimeoutError, CodexTransportClosedError, }</code> |
| [src/runtime/codex/process-manager.js](process-manager.js.md) | 4 | <code>import { CodexProtocolError, CodexTransportClosedError, }</code> |
| [src/runtime/codex/session-adapter.js](session-adapter.js.md) | 12 | <code>import { CodexAuthoritativeOutputInvalidError, CodexAuthoritativeOutputMissingError, CodexApprovalError, CodexConfigurationError, CodexProtocolError, CodexSessionStateError, CodexThreadPersistenceError, CodexTransportClosedError, CodexTurnAmbiguousError, CodexTurnFailedError, CodexTurnInterruptedError, }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [errors.js:1](../../../../../../src/runtime/codex/errors.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [errors.js:2](../../../../../../src/runtime/codex/errors.js#L2) · 열 14 <code>CodexRuntimeError.constructor(message, code, details = {})</code> | <code>3 super(message)</code><br><code>6 Object.entries(details)</code><br><code>7 &#91;"name", "message", "code", "stack"&#93;.includes(key)</code> | — | <code>4 this.name = new.target.name</code><br><code>5 this.code = code</code><br><code>8 this&#91;key&#93; = value</code><br><code>10 this.details = details</code> | <code>6 ForOf const &#91;key, value&#93; of Object.entries(details)</code><br><code>7 if &#91;"name", "message", "code", "stack"&#93;.includes(key) → Continue</code> |
| [errors.js:15](../../../../../../src/runtime/codex/errors.js#L15) · 열 14 <code>CodexConfigurationError.constructor(message, code = "CODEX_CONFIGURATION_INVALID", details = {})</code> | <code>16 super(message, code, details)</code> | — | — | — |
| [errors.js:21](../../../../../../src/runtime/codex/errors.js#L21) · 열 14 <code>ExecutableIntegrityError.constructor(message, code = "CODEX_EXECUTABLE_INTEGRITY_FAILED", details = {})</code> | <code>22 super(message, code, details)</code> | — | — | — |
| [errors.js:27](../../../../../../src/runtime/codex/errors.js#L27) · 열 14 <code>CodexProtocolError.constructor(message, code = "CODEX_PROTOCOL_ERROR", details = {})</code> | <code>28 super(message, code, details)</code> | — | — | — |
| [errors.js:33](../../../../../../src/runtime/codex/errors.js#L33) · 열 14 <code>CodexRpcError.constructor(method, rpcError, requestId)</code> | <code>34 super(&#96;Codex RPC ${method} failed: ${rpcError?.message &#124;&#124; "unknown RPC error"}&#96;, "CODEX_RPC_FAILED", {method, rpcError, requestId})</code> | — | — | — |
| [errors.js:43](../../../../../../src/runtime/codex/errors.js#L43) · 열 14 <code>CodexTransportClosedError.constructor(message = "Codex app-server transport closed", details = {})</code> | <code>44 super(message, "CODEX_TRANSPORT_CLOSED", details)</code> | — | — | — |
| [errors.js:49](../../../../../../src/runtime/codex/errors.js#L49) · 열 14 <code>CodexRpcTimeoutError.constructor(method, requestId, timeoutMs)</code> | <code>50 super(&#96;Codex RPC ${method} timed out after ${timeoutMs} ms&#96;, "CODEX_RPC_TIMEOUT", {method, requestId, timeoutMs})</code> | — | — | — |
| [errors.js:59](../../../../../../src/runtime/codex/errors.js#L59) · 열 14 <code>CodexSessionStateError.constructor(message, code = "CODEX_SESSION_STATE_INVALID", details = {})</code> | <code>60 super(message, code, details)</code> | — | — | — |
| [errors.js:65](../../../../../../src/runtime/codex/errors.js#L65) · 열 14 <code>CodexThreadPersistenceError.constructor(threadId, cause)</code> | <code>66 super(&#96;Codex created thread ${threadId}, but its binding could not be persisted&#96;, "CODEX_THREAD_PERSISTENCE_FAILED", {threadId, cause})</code> | — | — | — |
| [errors.js:75](../../../../../../src/runtime/codex/errors.js#L75) · 열 14 <code>CodexTurnFailedError.constructor(threadId, turnId, detail, rawTurn = null)</code> | <code>76 super((detail &#124;&#124; &#96;Codex turn ${turnId} failed&#96;), "CODEX_TURN_FAILED", {threadId, turnId, rawTurn})</code> | — | — | — |
| [errors.js:85](../../../../../../src/runtime/codex/errors.js#L85) · 열 14 <code>CodexTurnInterruptedError.constructor(threadId, turnId)</code> | <code>86 super(&#96;Codex turn ${turnId} was interrupted&#96;, "CODEX_TURN_INTERRUPTED", {threadId, turnId})</code> | — | — | — |
| [errors.js:94](../../../../../../src/runtime/codex/errors.js#L94) · 열 14 <code>CodexTurnAmbiguousError.constructor(threadId, turnId, cause = null)</code> | <code>95 super(&#96;Codex process disconnected while turn ${turnId &#124;&#124; "(unknown)"} was active; its outcome is ambiguous&#96;, "CODEX_TURN_AMBIGUOUS", {threadId, turnId, cause})</code> | — | — | — |
| [errors.js:104](../../../../../../src/runtime/codex/errors.js#L104) · 열 14 <code>CodexAuthoritativeOutputMissingError.constructor(threadId, turnId)</code> | <code>105 super(&#96;Codex turn ${turnId} completed without an authoritative completed agentMessage&#96;, "CODEX_AUTHORITATIVE_OUTPUT_MISSING", {threadId, turnId})</code> | — | — | — |
| [errors.js:114](../../../../../../src/runtime/codex/errors.js#L114) · 열 14 <code>CodexAuthoritativeOutputInvalidError.constructor(threadId, turnId, reason, details = {})</code> | <code>118 super(&#96;Codex turn ${turnId} authoritative output ${description}&#96;, "CODEX_AUTHORITATIVE_OUTPUT_INVALID", {threadId, turnId, reason, ...details})</code> | — | <code>115 description = ((reason === "SCHEMA_VALIDATION_FAILED") ? "does not satisfy the caller-supplied output schema" : "is not valid JSON")</code> | — |
| [errors.js:127](../../../../../../src/runtime/codex/errors.js#L127) · 열 14 <code>CodexApprovalError.constructor(message, code = "CODEX_APPROVAL_INVALID", details = {})</code> | <code>128 super(message, code, details)</code> | — | — | — |
