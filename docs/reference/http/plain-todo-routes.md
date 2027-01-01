---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# plain-todo-routes HTTP 처리기

[HTTP 색인](../http.md)

<a id="r40"></a>

## GET /api/plain-worker-loop/:runId/todos

[src/orchestration/plain-todo-routes.js](../modules/src/orchestration/plain-todo-routes.js.md) L22 · <code>registerPlainTodoRoutes</code>

등록 인수 <code>/api/plain-worker-loop/:runId/todos</code><br><code>requireDashboardRead</code><br><code>respond(L22 · 열 48)</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-todo-routes.js:22](../../../src/orchestration/plain-todo-routes.js#L22) · 열 48 <code>async respond&#91;0&#93;(req, res)</code><br>↳ <code>registerPlainTodoRoutes L6 · 열 8</code><br><code>req.params.runId</code> | <code>23 res.json(await inspectPlainTodoLedger(root, req.params.runId))</code><br><code>23 await inspectPlainTodoLedger(root, req.params.runId)</code> | <code>res.json(await inspectPlainTodoLedger(root, req.params.runId))</code> | — | — |


<a id="r41"></a>

## POST /api/plain-worker-loop/:runId/todos

[src/orchestration/plain-todo-routes.js](../modules/src/orchestration/plain-todo-routes.js.md) L24 · <code>registerPlainTodoRoutes</code>

등록 인수 <code>/api/plain-worker-loop/:runId/todos</code><br><code>requireDashboardMutation</code><br><code>respond(L24 · 열 53)</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-todo-routes.js:24](../../../src/orchestration/plain-todo-routes.js#L24) · 열 53 <code>async respond&#91;0&#93;(req, res)</code><br>↳ <code>registerPlainTodoRoutes L6 · 열 8</code><br><code>req.params.runId</code> | <code>26 exactTodoKeys(body, &#91;"command", "candidate", "todos"&#93;)</code><br><code>27 ledger ← await seedPlainTodoLedger(root, req.params.runId, body.candidate, body.todos)</code><br><code>28 res.status(201).json({ledger})</code><br><code>30 exactTodoKeys(body, &#91;"command", "todoId", "expectedRevision", "expectedHeadHash"&#93;)</code><br><code>32 ledger ← await assignPlainTodo(root, req.params.runId, {todoId, expectedRevision, expectedHeadHash})</code><br><code>33 res.json({ledger})</code><br><code>35 todoError("TODO_INPUT_INVALID", "Only explicit SEED and ASSIGN commands are supported.")</code> | <code>28 res.status(201).json({ledger})</code><br><code>33 res.json({ledger})</code><br><code>throw 35 todoError("TODO_INPUT_INVALID", "Only explicit SEED and ASSIGN commands are supported.")</code> | <code>25 { body } = req</code><br><code>31 {todoId, expectedRevision, expectedHeadHash} = body</code> | <code>26 if (exactTodoKeys(body, &#91;"command", "candidate", "todos"&#93;) &amp;&amp; (body.command === "SEED"))</code><br><code>30 if (exactTodoKeys(body, &#91;"command", "todoId", "expectedRevision", "expectedHeadHash"&#93;) &amp;&amp; (body.command === "ASSIGN"))</code> |
