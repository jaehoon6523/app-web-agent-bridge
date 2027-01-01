---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/fixtures/command-observer-server.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/fixtures/command-observer-server.mjs)


[구현](../../../../../../scripts/e2e/fixtures/command-observer-server.mjs) · <code>SHA-256 1ca65fa3465175acefa023ed3bdac4b0c4e2c7953410f0da32aa09809f22c4ce</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/server.js](../../../src/server.js.md) | <code>import { main }</code> | <code>main → module L1 · 열 1</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1</code> |
| 3 | <code>node:fs</code> | <code>import fs</code> | <code>fs → module L1 · 열 1</code> |
| 4 | [src/config.js](../../../src/config.js.md) | <code>import { loadConfig }</code> | <code>loadConfig → module L1 · 열 1</code> |
| 5 | [src/persistence/sqlite-store.js](../../../src/persistence/sqlite-store.js.md) | <code>import { SqliteStore }</code> | <code>SqliteStore → module L1 · 열 1</code> |
| 6 | [src/orchestration/run-service.js](../../../src/orchestration/run-service.js.md) | <code>import { RunService }</code> | <code>RunService → module L1 · 열 1</code> |
| 7 | [src/domain/run-policy.js](../../../src/domain/run-policy.js.md) | <code>import { createDiscussionRunPolicy }</code> | <code>createDiscussionRunPolicy → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [command-observer-server.mjs:1](../../../../../../scripts/e2e/fixtures/command-observer-server.mjs#L1) · 열 1 <code>module</code><br><code>config.persistence.databasePath</code> | <code>9 config ← loadConfig()</code><br><code>10 fs.mkdirSync(path.dirname(config.persistence.databasePath), {recursive: true})</code><br><code>10 path.dirname(config.persistence.databasePath)</code><br><code>11 store ← new SqliteStore(config.persistence.databasePath)</code><br><code>13 runs ← new RunService({store})</code><br><code>14 history ← runs.createRun({runId: 'receipt-history', objective: 'Receipt navigation fixture', policy: createDiscussionRunPolicy()})</code><br><code>14 createDiscussionRunPolicy()</code><br><code>15 runs.stop({runId: history.runId, expectedVersion: history.version})</code><br><code>16 store.close()</code><br><code>18 await main(config, {onDiagnostic: L18 · 열 33})</code> | — | <code>config = loadConfig()</code><br><code>store = new SqliteStore(config.persistence.databasePath)</code><br><code>runs = new RunService({store})</code><br><code>history = runs.createRun({runId: 'receipt-history', objective: 'Receipt navigation fixture', policy: createDiscussionRunPolicy()})</code> | — |
| [command-observer-server.mjs:18](../../../../../../scripts/e2e/fixtures/command-observer-server.mjs#L18) · 열 33 <code>onDiagnostic(event)</code><br><code>event.type</code><br><code>event.requestId</code><br><code>event.commandRequestId</code> | <code>19 console.log(('&#91;fixture:command&#93; ' + JSON.stringify({httpRequestId: event.requestId, commandRequestId: event.commandRequestId})))</code><br><code>19 JSON.stringify({httpRequestId: event.requestId, commandRequestId: event.commandRequestId})</code> | — | — | <code>19 if (event.type === 'command.request.correlated')</code> |
