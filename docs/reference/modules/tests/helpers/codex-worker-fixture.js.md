---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# tests/helpers/codex-worker-fixture.js

[모듈 색인](../../README.md) · [소스](../../../../../tests/helpers/codex-worker-fixture.js)


[구현](../../../../../tests/helpers/codex-worker-fixture.js) · <code>SHA-256 b686a3b433ad2a3a09f3e9fc7f9d458357255688d6531d4455de19d97fdf455b</code>

**외부 공개 이름** <code>createFixtureCodexWorker</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:url</code> | <code>import { fileURLToPath }</code> | <code>fileURLToPath → createFixtureCodexWorker L5 · 열 8</code> |
| 2 | [src/runtime/codex/index.js](../../src/runtime/codex/index.js.md) | <code>import { CodexProcessManager, CodexSessionAdapter }</code> | <code>CodexProcessManager → createFixtureCodexWorker L5 · 열 8</code><br><code>CodexSessionAdapter → createFixtureCodexWorker L5 · 열 8</code> |
| 3 | [src/runtime/code-change-worker.js](../../src/runtime/code-change-worker.js.md) | <code>import { bindCodeChangeCapture }</code> | <code>bindCodeChangeCapture → createFixtureCodexWorker L5 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/browser-extension-suite.mjs](../../scripts/browser-extension-suite.mjs.md) | 7 | <code>import { createFixtureCodexWorker }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [codex-worker-fixture.js:1](../../../../../tests/helpers/codex-worker-fixture.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [codex-worker-fixture.js:5](../../../../../tests/helpers/codex-worker-fixture.js#L5) · 열 8 <code>async createFixtureCodexWorker({ workspace, persistThreadId, persistCapture })</code> | <code>6 manager ← await CodexProcessManager.create({executablePath: process.execPath, workspaceRoot: workspace.root, appServerArgs: &#91;fileURLToPath(new URL('../fixtures/code-change-app-server.mjs', import.meta.url))&#93;})</code><br><code>8 fileURLToPath(new URL('../fixtures/code-change-app-server.mjs', import.meta.url))</code><br><code>8 new URL('../fixtures/code-change-app-server.mjs', import.meta.url)</code><br><code>10 session ← new CodexSessionAdapter({manager, workspaceRoot: workspace.root, mode: 'CODE_CHANGE', approvalPolicy: 'never', persistThreadId})</code><br><code>12 bindCodeChangeCapture({session, workspace, persistCapture, close: L13 · 열 12})</code> | <code>12 bindCodeChangeCapture({session, workspace, persistCapture, close: L13 · 열 12})</code> | — | — |
| [codex-worker-fixture.js:13](../../../../../tests/helpers/codex-worker-fixture.js#L13) · 열 12 <code>async close()</code><br>↳ <code>createFixtureCodexWorker L5 · 열 8</code> | <code>13 await session.close()</code><br><code>13 await manager.close()</code> | — | — | — |
