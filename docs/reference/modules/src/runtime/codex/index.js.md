---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/codex/index.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/codex/index.js)


[구현](../../../../../../src/runtime/codex/index.js) · <code>SHA-256 2e5ff647d35a1a6fb829f516dfc74f35601f977a2dfb470523612a92f3eeeee4</code>

**외부 공개 이름** <code>export * from "./approval-bridge.js";</code><br><code>export * from "./configuration.js";</code><br><code>export * from "./environment.js";</code><br><code>export * from "./errors.js";</code><br><code>export * from "./event-normalizer.js";</code><br><code>export * from "./executable.js";</code><br><code>export * from "./jsonl-rpc-peer.js";</code><br><code>export * from "./process-manager.js";</code><br><code>export * from "./session-adapter.js";</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/codex/approval-bridge.js](approval-bridge.js.md) | <code>export *</code> | — |
| 2 | [src/runtime/codex/configuration.js](configuration.js.md) | <code>export *</code> | — |
| 3 | [src/runtime/codex/environment.js](environment.js.md) | <code>export *</code> | — |
| 4 | [src/runtime/codex/errors.js](errors.js.md) | <code>export *</code> | — |
| 5 | [src/runtime/codex/event-normalizer.js](event-normalizer.js.md) | <code>export *</code> | — |
| 6 | [src/runtime/codex/executable.js](executable.js.md) | <code>export *</code> | — |
| 7 | [src/runtime/codex/jsonl-rpc-peer.js](jsonl-rpc-peer.js.md) | <code>export *</code> | — |
| 8 | [src/runtime/codex/process-manager.js](process-manager.js.md) | <code>export *</code> | — |
| 9 | [src/runtime/codex/session-adapter.js](session-adapter.js.md) | <code>export *</code> | — |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/code-change-worker.js](../code-change-worker.js.md) | 1 | <code>import { CodexProcessManager, createCodexAgentSessionAdapter }</code> |
| [src/runtime/live-discussion-runtime.js](../live-discussion-runtime.js.md) | 13 | <code>import { CodexProcessManager, createCodexAgentSessionAdapter, }</code> |
| [tests/helpers/codex-worker-fixture.js](../../../tests/helpers/codex-worker-fixture.js.md) | 2 | <code>import { CodexProcessManager, CodexSessionAdapter }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [index.js:1](../../../../../../src/runtime/codex/index.js#L1) · 열 1 <code>module</code> | — | — | — | — |
