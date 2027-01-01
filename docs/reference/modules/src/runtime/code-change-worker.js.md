---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/code-change-worker.js

[모듈 색인](../../README.md) · [소스](../../../../../src/runtime/code-change-worker.js)


[구현](../../../../../src/runtime/code-change-worker.js) · <code>SHA-256 412070bf71f3ad2edcaa150cb4ae4035fcd3c19b4f285c02e28a05f5dfc572c8</code>

**외부 공개 이름** <code>createCodeChangeWorker</code><br><code>bindCodeChangeCapture</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/codex/index.js](codex/index.js.md) | <code>import { CodexProcessManager, createCodexAgentSessionAdapter }</code> | <code>CodexProcessManager → createCodeChangeWorker L8 · 열 8</code><br><code>createCodexAgentSessionAdapter → createCodeChangeWorker L8 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/plain-role-loop.mjs](../../scripts/plain-role-loop.mjs.md) | 9 | <code>import { createCodeChangeWorker }</code> |
| [src/orchestration/plain-worker-loop.js](../orchestration/plain-worker-loop.js.md) | 6 | <code>import { createCodeChangeWorker }</code> |
| [src/runtime/workers/registry.js](workers/registry.js.md) | 1 | <code>import { createCodeChangeWorker as createCodexWorker }</code> |
| [tests/helpers/codex-worker-fixture.js](../../tests/helpers/codex-worker-fixture.js.md) | 3 | <code>import { bindCodeChangeCapture }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [code-change-worker.js:1](../../../../../src/runtime/code-change-worker.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [code-change-worker.js:8](../../../../../src/runtime/code-change-worker.js#L8) · 열 8 <code>async createCodeChangeWorker({ workspace, executablePath, authPathKeys = &#91;&#93;, approvalPolicy, model = null, persistThreadId, persistCapture, })</code> | <code>13 new TypeError("Controller thread and capture persistence callbacks are required.")</code><br><code>15 new TypeError("An explicit approval policy is required.")</code><br><code>16 manager ← await CodexProcessManager.create({executablePath, workspaceRoot: workspace.root, authPathKeys})</code><br><code>20 session ← createCodexAgentSessionAdapter({manager, workspaceRoot: workspace.root, mode: "CODE_CHANGE", approvalPolicy, model, persistThreadId})</code><br><code>23 bindCodeChangeCapture({session, workspace, persistCapture, close: L25 · 열 14})</code><br><code>28 await manager.close()</code> | <code>23 bindCodeChangeCapture({session, workspace, persistCapture, close: L25 · 열 14})</code><br><code>throw 13 new TypeError("Controller thread and capture persistence callbacks are required.")</code><br><code>throw 15 new TypeError("An explicit approval policy is required.")</code><br><code>throw 29 error</code> | — | <code>12 if ((typeof persistThreadId !== "function") &#124;&#124; (typeof persistCapture !== "function")) → Throw</code><br><code>15 if (approvalPolicy === undefined) → Throw</code><br><code>27 Catch error</code> |
| [code-change-worker.js:25](../../../../../src/runtime/code-change-worker.js#L25) · 열 14 <code>async close()</code><br>↳ <code>createCodeChangeWorker L8 · 열 8</code> | <code>25 await session.close()</code><br><code>25 await manager.close()</code> | — | — | — |
| [code-change-worker.js:33](../../../../../src/runtime/code-change-worker.js#L33) · 열 8 <code>bindCodeChangeCapture({ session, workspace, persistCapture, close })</code> | <code>36 Object.freeze({start: L37 · 열 12, resume: L38 · 열 13, inspect: L39 · 열 14, steer: L40 · 열 12, interrupt: L41 · 열 16, respondToApproval: L42 · 열 24, onEvent: L43 · 열 14, close: L44 · 열 12, submitTurn: L45 · 열 21})</code> | <code>36 Object.freeze({start: L37 · 열 12, resume: L38 · 열 13, inspect: L39 · 열 14, steer: L40 · 열 12, interrupt: L41 · 열 16, respondToApproval: L42 · 열 24, onEvent: L43 · 열 14, close: L44 · 열 12, submitTurn: L45 · 열 21})</code> | <code>34 busy = false</code><br><code>35 unavailable = false</code> | — |
| [code-change-worker.js:37](../../../../../src/runtime/code-change-worker.js#L37) · 열 12 <code>start()</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>37 session.start()</code> | <code>session.start()</code> | — | — |
| [code-change-worker.js:38](../../../../../src/runtime/code-change-worker.js#L38) · 열 13 <code>resume(input)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>38 session.resume(input)</code> | <code>session.resume(input)</code> | — | — |
| [code-change-worker.js:39](../../../../../src/runtime/code-change-worker.js#L39) · 열 14 <code>inspect()</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>39 session.inspect()</code> | <code>session.inspect()</code> | — | — |
| [code-change-worker.js:40](../../../../../src/runtime/code-change-worker.js#L40) · 열 12 <code>steer(input)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>40 session.steer(input)</code> | <code>session.steer(input)</code> | — | — |
| [code-change-worker.js:41](../../../../../src/runtime/code-change-worker.js#L41) · 열 16 <code>interrupt(input)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>41 session.interrupt(input)</code> | <code>session.interrupt(input)</code> | — | — |
| [code-change-worker.js:42](../../../../../src/runtime/code-change-worker.js#L42) · 열 24 <code>respondToApproval(input)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>42 session.respondToApproval(input)</code> | <code>session.respondToApproval(input)</code> | — | — |
| [code-change-worker.js:43](../../../../../src/runtime/code-change-worker.js#L43) · 열 14 <code>onEvent(listener)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>43 session.onEvent(listener)</code> | <code>session.onEvent(listener)</code> | — | — |
| [code-change-worker.js:44](../../../../../src/runtime/code-change-worker.js#L44) · 열 12 <code>async close()</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>44 await close()</code> | — | <code>44 unavailable = true</code> | — |
| [code-change-worker.js:45](../../../../../src/runtime/code-change-worker.js#L45) · 열 21 <code>async submitTurn(input)</code><br>↳ <code>bindCodeChangeCapture L33 · 열 8</code> | <code>46 new Error("Worker is active or requires recovery.")</code><br><code>50 new Error("Worker has no persisted thread binding.")</code><br><code>51 handle ← await session.submitTurn(input)</code><br><code>52 new Error("Worker returned no turn binding.")</code><br><code>54 completion ← Promise.resolve(handle.completion).then(L54 · 열 68).catch(L66 · 열 18).finally(L70 · 열 20)</code><br><code>71 Object.freeze({...handle, completion})</code> | <code>71 Object.freeze({...handle, completion})</code><br><code>throw 46 new Error("Worker is active or requires recovery.")</code><br><code>throw 50 new Error("Worker has no persisted thread binding.")</code><br><code>throw 52 new Error("Worker returned no turn binding.")</code><br><code>throw 75 error</code> | <code>47 busy = true</code><br><code>49 threadId = session.externalSessionId</code><br><code>53 stage = "WORKER_COMPLETION"</code><br><code>73 busy = false</code><br><code>74 unavailable = true</code> | <code>46 if (busy &#124;&#124; unavailable) → Throw</code><br><code>50 if ((typeof threadId !== "string") &#124;&#124; !threadId) → Throw</code><br><code>52 if ((typeof handle?.turnId !== "string") &#124;&#124; !handle.turnId) → Throw</code><br><code>72 Catch error</code> |
| [code-change-worker.js:54](../../../../../src/runtime/code-change-worker.js#L54) · 열 68 <code>async Promise.resolve&#91;0&#93;(result)</code><br>↳ <code>submitTurn L45 · 열 21</code> | <code>58 new Error("Worker completion does not match its submitted thread and turn.")</code><br><code>60 new Error("Worker was stopped before capture.")</code><br><code>62 capture ← workspace.capture({allowUnchanged: true})</code><br><code>64 await persistCapture({threadId, turnId: handle.turnId, capture})</code><br><code>65 Object.freeze({...result, capture})</code> | <code>65 Object.freeze({...result, capture})</code><br><code>throw 58 new Error("Worker completion does not match its submitted thread and turn.")</code><br><code>throw 60 new Error("Worker was stopped before capture.")</code> | <code>55 stage = "WORKER_TURN_IDENTITY"</code><br><code>61 stage = "WORKER_GIT_CAPTURE"</code><br><code>63 stage = "WORKER_DIFF_PERSIST"</code> | <code>56 if ((((result?.threadId !== threadId) &#124;&#124; (result.turnId !== handle.turnId)) &#124;&#124; (result.status !== "completed")) &#124;&#124; (session.externalSessionId !== threadId)) → Throw</code><br><code>60 if unavailable → Throw</code> |
| [code-change-worker.js:66](../../../../../src/runtime/code-change-worker.js#L66) · 열 18 <code>Promise.resolve&#91;0&#93;(error)</code><br>↳ <code>submitTurn L45 · 열 21</code> | <code>68 Object.isExtensible(error)</code><br><code>68 Object.assign(error, {workerStage: stage})</code> | <code>throw 69 error</code> | <code>67 unavailable = true</code> | <code>68 if ((error instanceof Error) &amp;&amp; Object.isExtensible(error))</code> |
| [code-change-worker.js:70](../../../../../src/runtime/code-change-worker.js#L70) · 열 20 <code>Promise.resolve&#91;0&#93;()</code><br>↳ <code>submitTurn L45 · 열 21</code> | — | — | <code>70 busy = false</code> | — |
