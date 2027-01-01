---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# conversation-store HTTP 처리기

[HTTP 색인](../http.md)

<a id="r0"></a>

## POST /api/conversations/search

[src/conversation-store.js](../modules/src/conversation-store.js.md) L74 · <code>registerConversationRoutes</code>

등록 인수 <code>/api/conversations/search</code><br><code>requireDashboardRead</code><br>[conversation-store.js:74](../../../src/conversation-store.js#L74) · 열 61


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [conversation-store.js:74](../../../src/conversation-store.js#L74) · 열 61 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerConversationRoutes L73 · 열 8</code><br><code>req.body?.query</code> | <code>75 res.set('Cache-Control', 'no-store')</code><br><code>77 res.status(400).json({code: 'INVALID_SEARCH'})</code><br><code>78 res.json(await conversationLibrary(root, await folders(root), readEntry, query))</code><br><code>78 await conversationLibrary(root, await folders(root), readEntry, query)</code><br><code>78 await folders(root)</code><br><code>79 res.status(503).json({code: 'CONVERSATION_SEARCH_FAILED'})</code> | <code>77 res.status(400).json({code: 'INVALID_SEARCH'})</code><br><code>78 res.json(await conversationLibrary(root, await folders(root), readEntry, query))</code><br><code>79 res.status(503).json({code: 'CONVERSATION_SEARCH_FAILED'})</code> | <code>76 query = (req.body?.query ?? '')</code> | <code>77 if ((typeof query !== 'string') &#124;&#124; (query.length &gt; 500)) → Return</code><br><code>79 Catch </code> |


<a id="r1"></a>

## POST /api/conversations/project

[src/conversation-store.js](../modules/src/conversation-store.js.md) L81 · <code>registerConversationRoutes</code>

등록 인수 <code>/api/conversations/project</code><br><code>requireMutation</code><br>[conversation-store.js:81](../../../src/conversation-store.js#L81) · 열 78


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [conversation-store.js:81](../../../src/conversation-store.js#L81) · 열 78 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerConversationRoutes L73 · 열 8</code><br><code>req.body</code> | <code>82 res.set('Cache-Control', 'no-store')</code><br><code>84 /&#91;\x00-\x1f&#93;/u.test(project)</code><br><code>85 res.status(400).json({code: 'INVALID_PROJECT'})</code><br><code>87 (await folders(root)).has(runId)</code><br><code>87 await folders(root)</code><br><code>87 res.status(404).json({code: 'CONVERSATION_NOT_FOUND'})</code><br><code>88 await assignProject(root, runId, project.trim())</code><br><code>88 project.trim()</code><br><code>89 res.json({runId, project: project.trim()})</code><br><code>89 project.trim()</code><br><code>90 res.status(503).json({code: 'PROJECT_SAVE_FAILED'})</code> | <code>85 res.status(400).json({code: 'INVALID_PROJECT'})</code><br><code>87 res.status(404).json({code: 'CONVERSATION_NOT_FOUND'})</code><br><code>89 res.json({runId, project: project.trim()})</code><br><code>90 res.status(503).json({code: 'PROJECT_SAVE_FAILED'})</code> | <code>83 {runId,project} = (req.body ?? {})</code> | <code>84 if (((typeof project !== 'string') &#124;&#124; (project.length &gt; 1024)) &#124;&#124; /&#91;\x00-\x1f&#93;/u.test(project)) → Return</code><br><code>87 if !(await folders(root)).has(runId) → Return</code><br><code>90 Catch </code> |


<a id="r2"></a>

## GET /api/conversations

[src/conversation-store.js](../modules/src/conversation-store.js.md) L92 · <code>registerConversationRoutes</code>

등록 인수 <code>/api/conversations</code><br><code>requireDashboardRead</code><br>[conversation-store.js:92](../../../src/conversation-store.js#L92) · 열 53


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [conversation-store.js:92](../../../src/conversation-store.js#L92) · 열 53 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerConversationRoutes L73 · 열 8</code><br><code>req.query.runId</code><br><code>req.query.view</code> | <code>93 res.set('Cache-Control', 'no-store')</code><br><code>95 result ← await readConversation(root, req.query.runId)</code><br><code>96 res.status(404).json({code: 'CONVERSATION_NOT_FOUND'})</code><br><code>97 res.json((((req.query.view === 'reader') &amp;&amp; ('runId' in result)) ? conversationView(result) : result))</code><br><code>97 conversationView(result)</code><br><code>98 res.status(503).json({code: 'CONVERSATION_READ_FAILED'})</code> | <code>96 res.status(404).json({code: 'CONVERSATION_NOT_FOUND'})</code><br><code>97 res.json((((req.query.view === 'reader') &amp;&amp; ('runId' in result)) ? conversationView(result) : result))</code><br><code>98 res.status(503).json({code: 'CONVERSATION_READ_FAILED'})</code> | — | <code>96 if !result → Return</code><br><code>98 Catch </code> |
