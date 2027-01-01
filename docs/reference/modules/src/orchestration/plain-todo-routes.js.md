---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/plain-todo-routes.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/plain-todo-routes.js)


[구현](../../../../../src/orchestration/plain-todo-routes.js) · <code>SHA-256 e20c836746c14fc0161b784e4312adca52bbfe8d0211dbaa4daa7aa05b0abc42</code>

**외부 공개 이름** <code>registerPlainTodoRoutes</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/plain-todo-ledger.js](../domain/plain-todo-ledger.js.md) | <code>import { exactTodoKeys, isTodoRunId, todoError }</code> | <code>exactTodoKeys → respond&#91;0&#93;@24.53</code><br><code>isTodoRunId → λ@8.30</code><br><code>todoError → λ@8.30, respond&#91;0&#93;@24.53</code> |
| 2 | [src/persistence/plain-todo-ledger.js](../persistence/plain-todo-ledger.js.md) | <code>import { assignPlainTodo, inspectPlainTodoLedger, seedPlainTodoLedger }</code> | <code>assignPlainTodo → respond&#91;0&#93;@24.53</code><br><code>inspectPlainTodoLedger → respond&#91;0&#93;@22.48</code><br><code>seedPlainTodoLedger → respond&#91;0&#93;@24.53</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/plain-routes.js](../plain-routes.js.md) | 18 | <code>import { registerPlainTodoRoutes }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-todo-routes.js:1](../../../../../src/orchestration/plain-todo-routes.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [plain-todo-routes.js:6](../../../../../src/orchestration/plain-todo-routes.js#L6) · 열 8 <code>registerPlainTodoRoutes({ app, root, requireDashboardRead, requireDashboardMutation })</code> | <code>22 app.get(route, requireDashboardRead, respond(L22 · 열 48))</code><br><code>22 respond(L22 · 열 48)</code><br><code>24 app.post(route, requireDashboardMutation, respond(L24 · 열 53))</code><br><code>24 respond(L24 · 열 53)</code> | — | <code>7 route = "/api/plain-worker-loop/:runId/todos"</code> | — |
| [plain-todo-routes.js:8](../../../../../src/orchestration/plain-todo-routes.js#L8) · 열 19 <code>respond(handler)</code><br>↳ <code>registerPlainTodoRoutes L6 · 열 8</code> | — | [plain-todo-routes.js:8](../../../../../src/orchestration/plain-todo-routes.js#L8) · 열 30 | — | — |
| [plain-todo-routes.js:8](../../../../../src/orchestration/plain-todo-routes.js#L8) · 열 30 <code>async λ(req, res)</code><br>↳ <code>respond L8 · 열 19</code><br><code>req.params.runId</code> | <code>10 isTodoRunId(req.params.runId)</code><br><code>10 todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.")</code><br><code>11 await handler(req, res)</code><br><code>13 res.status(400).json({code: error.code})</code><br><code>14 &#91;"TODO_REVISION_CONFLICT", "TODO_CANDIDATE_UNAVAILABLE", "TODO_ASSIGNMENT_CONFLICT"&#93;.includes(error.code)</code><br><code>15 res.status(409).json({code: error.code})</code><br><code>17 res.status(409).json({code: error.code, readOnly: true})</code><br><code>18 console.error("&#91;bridge:plain-todo-ledger&#93;", error)</code><br><code>19 res.status(500).json({code: "TODO_LEDGER_IO_FAILED"})</code> | <code>11 await handler(req, res)</code><br><code>13 res.status(400).json({code: error.code})</code><br><code>15 res.status(409).json({code: error.code})</code><br><code>17 res.status(409).json({code: error.code, readOnly: true})</code><br><code>19 res.status(500).json({code: "TODO_LEDGER_IO_FAILED"})</code><br><code>throw 10 todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.")</code> | — | <code>10 if !isTodoRunId(req.params.runId) → Throw</code><br><code>12 Catch error</code><br><code>13 if (error.code === "TODO_INPUT_INVALID") → Return</code><br><code>14 if &#91;"TODO_REVISION_CONFLICT", "TODO_CANDIDATE_UNAVAILABLE", "TODO_ASSIGNMENT_CONFLICT"&#93;.includes(error.code) → Return</code><br><code>17 if (error.code === "TODO_LEDGER_INVALID") → Return</code> |
| [plain-todo-routes.js:22](../../../../../src/orchestration/plain-todo-routes.js#L22) · 열 48 <code>async respond&#91;0&#93;(req, res)</code><br>↳ <code>registerPlainTodoRoutes L6 · 열 8</code><br><code>req.params.runId</code> | <code>23 res.json(await inspectPlainTodoLedger(root, req.params.runId))</code><br><code>23 await inspectPlainTodoLedger(root, req.params.runId)</code> | <code>res.json(await inspectPlainTodoLedger(root, req.params.runId))</code> | — | — |
| [plain-todo-routes.js:24](../../../../../src/orchestration/plain-todo-routes.js#L24) · 열 53 <code>async respond&#91;0&#93;(req, res)</code><br>↳ <code>registerPlainTodoRoutes L6 · 열 8</code><br><code>req.params.runId</code> | <code>26 exactTodoKeys(body, &#91;"command", "candidate", "todos"&#93;)</code><br><code>27 ledger ← await seedPlainTodoLedger(root, req.params.runId, body.candidate, body.todos)</code><br><code>28 res.status(201).json({ledger})</code><br><code>30 exactTodoKeys(body, &#91;"command", "todoId", "expectedRevision", "expectedHeadHash"&#93;)</code><br><code>32 ledger ← await assignPlainTodo(root, req.params.runId, {todoId, expectedRevision, expectedHeadHash})</code><br><code>33 res.json({ledger})</code><br><code>35 todoError("TODO_INPUT_INVALID", "Only explicit SEED and ASSIGN commands are supported.")</code> | <code>28 res.status(201).json({ledger})</code><br><code>33 res.json({ledger})</code><br><code>throw 35 todoError("TODO_INPUT_INVALID", "Only explicit SEED and ASSIGN commands are supported.")</code> | <code>25 { body } = req</code><br><code>31 {todoId, expectedRevision, expectedHeadHash} = body</code> | <code>26 if (exactTodoKeys(body, &#91;"command", "candidate", "todos"&#93;) &amp;&amp; (body.command === "SEED"))</code><br><code>30 if (exactTodoKeys(body, &#91;"command", "todoId", "expectedRevision", "expectedHeadHash"&#93;) &amp;&amp; (body.command === "ASSIGN"))</code> |
