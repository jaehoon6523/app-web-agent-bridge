---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# HTTP 등록 색인

[HTTP 계약](../reference/http.md)

| 등록식 | 상세 계약 |
|---|---|
| <a id="r0"></a>POST /api/conversations/search | [처리기](../reference/http/conversation-store.md#r0) |
| <a id="r1"></a>POST /api/conversations/project | [처리기](../reference/http/conversation-store.md#r1) |
| <a id="r2"></a>GET /api/conversations | [처리기](../reference/http/conversation-store.md#r2) |
| <a id="r3"></a>GET /api/agent-diagnostics | [처리기](../reference/http/dashboard-routes.md#r3) |
| <a id="r4"></a>GET /api/message-dom-inspection | [처리기](../reference/http/dashboard-routes.md#r4) |
| <a id="r5"></a>POST /api/message-dom-inspection/open-plain-tab | [처리기](../reference/http/dashboard-routes.md#r5) |
| <a id="r6"></a>POST /api/message-dom-inspection/copy-plain-prompt | [처리기](../reference/http/dashboard-routes.md#r6) |
| <a id="r7"></a>POST /api/message-dom-inspection/download-plain-attachment | [처리기](../reference/http/dashboard-routes.md#r7) |
| <a id="r8"></a>POST /api/message-dom-inspection/recover-plain-diff | [처리기](../reference/http/dashboard-routes.md#r8) |
| <a id="r9"></a>POST /api/message-dom-inspection/recover-plain-instructions | [처리기](../reference/http/dashboard-routes.md#r9) |
| <a id="r10"></a>POST /api/message-dom-inspection/edit-plain-prompt-probe | [처리기](../reference/http/dashboard-routes.md#r10) |
| <a id="r11"></a>GET /api/selector-diagnostics | [처리기](../reference/http/dashboard-routes.md#r11) |
| <a id="r12"></a>POST /api/plain-worker-loop/tab-preflight | [처리기](../reference/http/dashboard-routes.md#r12) |
| <a id="r13"></a>POST /api/plain-worker-loop/prepare-review-tab | [처리기](../reference/http/dashboard-routes.md#r13) |
| <a id="r14"></a>POST /api/selector-diagnostics/restore-receiver | [처리기](../reference/http/dashboard-routes.md#r14) |
| <a id="r15"></a>POST /api/selector-diagnostics/restore-review-tab-receiver | [처리기](../reference/http/dashboard-routes.md#r15) |
| <a id="r16"></a>POST /api/selector-diagnostics/cleanup-eligible-tabs | [처리기](../reference/http/dashboard-routes.md#r16) |
| <a id="r17"></a>POST /api/selector-diagnostics/close-unowned-tab | [처리기](../reference/http/dashboard-routes.md#r17) |
| <a id="r18"></a>POST /api/composer/clear | [처리기](../reference/http/dashboard-routes.md#r18) |
| <a id="r19"></a>POST /api/composer/clear-verified-unsent | [처리기](../reference/http/dashboard-routes.md#r19) |
| <a id="r20"></a>POST /api/composer/clear-verified-review-copy | [처리기](../reference/http/dashboard-routes.md#r20) |
| <a id="r21"></a>GET /api/delivery-review | [처리기](../reference/http/dashboard-routes.md#r21) |
| <a id="r22"></a>POST /api/delivery-review/discard | [처리기](../reference/http/dashboard-routes.md#r22) |
| <a id="r23"></a>POST /api/delivery-review/ack | [처리기](../reference/http/dashboard-routes.md#r23) |
| <a id="r24"></a>POST /api/delivery/promote-unconfirmed | [처리기](../reference/http/dashboard-routes.md#r24) |
| <a id="r25"></a>POST /api/project/folder | [처리기](../reference/http/dashboard-routes.md#r25) |
| <a id="r26"></a>ALL /api/project/{prepare,proposal,proposal/session} | [처리기](../reference/http/dashboard-routes.md#r26) |
| <a id="r27"></a>POST 격리 모드 ["/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"] | [처리기](../reference/http/dashboard-routes.md#r27) |
| <a id="r28"></a>POST /api/preparations | [처리기](../reference/http/dashboard-routes.md#r28) |
| <a id="r29"></a>POST /api/preparations/tab-focus | [처리기](../reference/http/dashboard-routes.md#r29) |
| <a id="r30"></a>POST /api/preparations/web | [처리기](../reference/http/dashboard-routes.md#r30) |
| <a id="r31"></a>POST /api/preparations/:id/{reply,approve,cancel,discard} | [처리기](../reference/http/dashboard-routes.md#r31) |
| <a id="r32"></a>GET /api/project | [처리기](../reference/http/dashboard-routes.md#r32) |
| <a id="r33"></a>PUT /api/project | [처리기](../reference/http/dashboard-routes.md#r33) |
| <a id="r34"></a>POST /api/commands | [처리기](../reference/http/dashboard-routes.md#r34) |
| <a id="r35"></a>GET /api/health | [처리기](../reference/http/dashboard-routes.md#r35) |
| <a id="r36"></a>GET /api/preflight | [처리기](../reference/http/dashboard-routes.md#r36) |
| <a id="r37"></a>POST /api/runs/start | [처리기](../reference/http/dashboard-routes.md#r37) |
| <a id="r38"></a>GET /api/review-assessments | [처리기](../reference/http/dashboard-routes.md#r38) |
| <a id="r39"></a>GET /api/state | [처리기](../reference/http/dashboard-routes.md#r39) |
| <a id="r40"></a>GET /api/plain-worker-loop/:runId/todos | [처리기](../reference/http/plain-todo-routes.md#r40) |
| <a id="r41"></a>POST /api/plain-worker-loop/:runId/todos | [처리기](../reference/http/plain-todo-routes.md#r41) |
| <a id="r42"></a>GET /api/plain-sequential-query | [처리기](../reference/http/plain-routes.md#r42) |
| <a id="r43"></a>POST /api/plain-sequential-query | [처리기](../reference/http/plain-routes.md#r43) |
| <a id="r44"></a>POST /api/plain-sequential-query/:runId/inspect-prompt | [처리기](../reference/http/plain-routes.md#r44) |
| <a id="r45"></a>POST /api/plain-sequential-query/:runId/approve-prompt | [처리기](../reference/http/plain-routes.md#r45) |
| <a id="r46"></a>POST /api/plain-sequential-query/:runId/resume | [처리기](../reference/http/plain-routes.md#r46) |
| <a id="r47"></a>GET /api/plain-worker-loop | [처리기](../reference/http/plain-routes.md#r47) |
| <a id="r48"></a>POST /api/plain-worker-loop | [처리기](../reference/http/plain-routes.md#r48) |
| <a id="r49"></a>POST /api/plain-worker-loop/:runId/retry-seed-only-todo | [처리기](../reference/http/plain-routes.md#r49) |
| <a id="r50"></a>POST /api/plain-worker-loop/:runId/cross-review | [처리기](../reference/http/plain-routes.md#r50) |
| <a id="r51"></a>POST /api/plain-worker-loop/:runId/critic-continuation | [처리기](../reference/http/plain-routes.md#r51) |
| <a id="r52"></a>POST /api/plain-worker-loop/:runId/initial-judge-recovery | [처리기](../reference/http/plain-routes.md#r52) |
| <a id="r53"></a>POST /api/plain-worker-loop/:runId/judge-continuation | [처리기](../reference/http/plain-routes.md#r53) |
| <a id="r54"></a>USE diagnostics.middleware | [처리기](../reference/http/server.md#r54) |
| <a id="r55"></a>USE express.json({limit: "1mb"}) | [처리기](../reference/http/server.md#r55) |
| <a id="r56"></a>USE L273 · 열 11 | [처리기](../reference/http/server.md#r56) |
| <a id="r57"></a>GET /api/extension-pairing | [처리기](../reference/http/server.md#r57) |
| <a id="r58"></a>POST /api/extension-pairing | [처리기](../reference/http/server.md#r58) |
| <a id="r59"></a>POST /api/dashboard/copy-extension-secret | [처리기](../reference/http/server.md#r59) |
| <a id="r60"></a>POST /api/dashboard/session | [처리기](../reference/http/server.md#r60) |
| <a id="r61"></a>USE /api | [처리기](../reference/http/server.md#r61) |
| <a id="r62"></a>USE 격리 모드 ["/runs", "/approvals"] | [처리기](../reference/http/server.md#r62) |
| <a id="r63"></a>GET /favicon.ico | [처리기](../reference/http/server.md#r63) |
| <a id="r64"></a>USE express.static(publicDir) | [처리기](../reference/http/server.md#r64) |
| <a id="r65"></a>USE L761 · 열 11 | [처리기](../reference/http/server.md#r65) |
