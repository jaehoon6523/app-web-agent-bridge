---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/workers/registry.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/workers/registry.js)


[구현](../../../../../../src/runtime/workers/registry.js) · <code>SHA-256 5a90596a30931a27e06bd01432c04fe29d319c7feb706a183efbeb2f49c68679</code>

**외부 공개 이름** <code>createRegisteredCodeWorker</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/code-change-worker.js](../code-change-worker.js.md) | <code>import { createCodeChangeWorker as createCodexWorker }</code> | <code>createCodexWorker → createRegisteredCodeWorker L4 · 열 8</code> |
| 2 | [src/runtime/workers/generic-jsonl-worker.js](generic-jsonl-worker.js.md) | <code>import { createGenericJsonlWorker }</code> | <code>createGenericJsonlWorker → createRegisteredCodeWorker L4 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](../../orchestration/code-change-service.js.md) | 9 | <code>import { createRegisteredCodeWorker }</code> |
| [src/orchestration/selector-repair.js](../../orchestration/selector-repair.js.md) | 8 | <code>import { createRegisteredCodeWorker }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [registry.js:1](../../../../../../src/runtime/workers/registry.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [registry.js:4](../../../../../../src/runtime/workers/registry.js#L4) · 열 8 <code>async createRegisteredCodeWorker({ workerConfig, workspace, codex, persistThreadId, persistCapture, })</code> | <code>13 createCodexWorker({workspace, ...codex, model: (workerConfig?.model ?? null), persistThreadId, persistCapture})</code><br><code>21 worker ← await createGenericJsonlWorker({provider, model: (workerConfig?.model ?? null), executablePath: workerConfig?.executablePath, args: (workerConfig?.args ?? &#91;&#93;), workspaceRoot: workspace.root})</code><br><code>28 Object.freeze({...worker, externalSessionId: L30 · 열 26, submitTurn: L31 · 열 21})</code> | <code>13 createCodexWorker({workspace, ...codex, model: (workerConfig?.model ?? null), persistThreadId, persistCapture})</code><br><code>28 Object.freeze({...worker, externalSessionId: L30 · 열 26, submitTurn: L31 · 열 21})</code> | <code>11 provider = (workerConfig?.provider &#124;&#124; "codex")</code> | <code>12 if (provider === "codex") → Return</code> |
| [registry.js:30](../../../../../../src/runtime/workers/registry.js#L30) · 열 26 <code>externalSessionId()</code><br>↳ <code>createRegisteredCodeWorker L4 · 열 8</code> | — | <code>30 worker.externalSessionId</code> | — | — |
| [registry.js:31](../../../../../../src/runtime/workers/registry.js#L31) · 열 21 <code>async submitTurn(input)</code><br>↳ <code>createRegisteredCodeWorker L4 · 열 8</code> | <code>32 started ← await worker.start()</code><br><code>33 await persistThreadId(started.sessionId)</code><br><code>34 handle ← await worker.submitTurn(input)</code><br><code>35 completion ← Promise.resolve(handle.completion).then(L35 · 열 66)</code><br><code>40 Object.freeze({...handle, completion})</code> | <code>40 Object.freeze({...handle, completion})</code> | — | — |
| [registry.js:35](../../../../../../src/runtime/workers/registry.js#L35) · 열 66 <code>async Promise.resolve&#91;0&#93;(result)</code><br>↳ <code>submitTurn L31 · 열 21</code> | <code>36 capture ← workspace.capture({allowUnchanged: true})</code><br><code>37 await persistCapture({threadId: result.sessionId, turnId: result.turnId, capture})</code><br><code>38 Object.freeze({...result, threadId: result.sessionId, capture})</code> | <code>38 Object.freeze({...result, threadId: result.sessionId, capture})</code> | — | — |
