---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/worker-approval-authority.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/worker-approval-authority.js)


[구현](../../../../../src/orchestration/worker-approval-authority.js) · <code>SHA-256 8b20d04ad8ba4ee53a71a33f2249cc0b49a745ebc4e9c8ebb3f20844d4351f71</code>

**외부 공개 이름** <code>createWorkerApprovalAuthority</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:path</code> | <code>import path</code> | <code>path → insideWorkspace L7 · 열 1, createWorkerApprovalAuthority L21 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](code-change-service.js.md) | 22 | <code>import { createWorkerApprovalAuthority }</code> |
| [src/orchestration/selector-repair.js](selector-repair.js.md) | 9 | <code>import { createWorkerApprovalAuthority }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [worker-approval-authority.js:1](../../../../../src/orchestration/worker-approval-authority.js#L1) · 열 1 <code>module</code> | <code>5 APPROVAL_METHODS ← new Set(&#91;COMMAND_APPROVAL, FILE_APPROVAL&#93;)</code> | — | <code>COMMAND_APPROVAL = "item/commandExecution/requestApproval"</code><br><code>FILE_APPROVAL = "item/fileChange/requestApproval"</code><br><code>APPROVAL_METHODS = new Set(&#91;COMMAND_APPROVAL, FILE_APPROVAL&#93;)</code> | — |
| [worker-approval-authority.js:7](../../../../../src/orchestration/worker-approval-authority.js#L7) · 열 1 <code>insideWorkspace(workspaceRoot, candidate)</code> | <code>10 root ← path.resolve(workspaceRoot)</code><br><code>11 path.isAbsolute(candidate)</code><br><code>11 path.resolve(candidate)</code><br><code>11 path.resolve(root, candidate)</code><br><code>12 target.startsWith(&#96;${root}${path.sep}&#96;)</code> | <code>9 false</code><br><code>12 ((target === root) &#124;&#124; target.startsWith(&#96;${root}${path.sep}&#96;))</code> | <code>11 target = (path.isAbsolute(candidate) ? path.resolve(candidate) : path.resolve(root, candidate))</code> | <code>8 if ((((typeof workspaceRoot !== "string") &#124;&#124; !workspaceRoot) &#124;&#124; (typeof candidate !== "string")) &#124;&#124; !candidate) → Return</code> |
| [worker-approval-authority.js:15](../../../../../src/orchestration/worker-approval-authority.js#L15) · 열 1 <code>rejectDecision(offered)</code> | <code>16 offered.has("decline")</code><br><code>17 offered.has("cancel")</code> | <code>16 "decline"</code><br><code>17 "cancel"</code><br><code>18 null</code> | — | <code>16 if offered.has("decline") → Return</code><br><code>17 if offered.has("cancel") → Return</code> |
| [worker-approval-authority.js:21](../../../../../src/orchestration/worker-approval-authority.js#L21) · 열 8 <code>createWorkerApprovalAuthority(workspaceRoot)</code> | <code>22 path.isAbsolute(workspaceRoot)</code><br><code>23 new TypeError("Worker approval authority requires an absolute workspace root.")</code><br><code>26 fileChangesByItem ← new Map()</code><br><code>28 Object.freeze({observe: L29 · 열 12, decide: L38 · 열 11, clear: L59 · 열 10})</code> | <code>28 Object.freeze({observe: L29 · 열 12, decide: L38 · 열 11, clear: L59 · 열 10})</code><br><code>throw 23 new TypeError("Worker approval authority requires an absolute workspace root.")</code> | — | <code>22 if ((typeof workspaceRoot !== "string") &#124;&#124; !path.isAbsolute(workspaceRoot)) → Throw</code> |
| [worker-approval-authority.js:29](../../../../../src/orchestration/worker-approval-authority.js#L29) · 열 12 <code>observe(event)</code><br>↳ <code>createWorkerApprovalAuthority L21 · 열 8</code><br><code>event?.itemId</code><br><code>event.toolType</code><br><code>event.type</code><br><code>event.itemId</code><br><code>event.changes</code> | <code>32 fileChangesByItem.set(event.itemId, (Array.isArray(event.changes) ? event.changes : &#91;&#93;))</code><br><code>32 Array.isArray(event.changes)</code><br><code>34 fileChangesByItem.delete(event.itemId)</code> | <code>30 undefined</code> | — | <code>30 if (!event?.itemId &#124;&#124; (event.toolType !== "fileChange")) → Return</code><br><code>31 if (event.type === "TOOL_STARTED")</code><br><code>33 if (event.type === "TOOL_COMPLETED")</code> |
| [worker-approval-authority.js:38](../../../../../src/orchestration/worker-approval-authority.js#L38) · 열 11 <code>decide(event)</code><br>↳ <code>createWorkerApprovalAuthority L21 · 열 8</code><br><code>event?.availableDecisions</code><br><code>event.availableDecisions</code><br><code>event.type</code><br><code>event.sourceMethod</code><br><code>event.networkApprovalContext</code><br><code>event.cwd</code><br><code>event.grantRoot</code><br><code>event.itemId</code> | <code>39 offered ← new Set((Array.isArray(event?.availableDecisions) ? event.availableDecisions : &#91;&#93;))</code><br><code>39 Array.isArray(event?.availableDecisions)</code><br><code>43 APPROVAL_METHODS.has(event.sourceMethod)</code><br><code>43 reject()</code><br><code>44 reject()</code><br><code>47 insideWorkspace(workspaceRoot, event.cwd)</code><br><code>47 reject()</code><br><code>49 insideWorkspace(workspaceRoot, event.grantRoot)</code><br><code>49 reject()</code><br><code>51 changes ← fileChangesByItem.get(event.itemId)</code><br><code>52 Array.isArray(changes)</code><br><code>52 reject()</code><br><code>53 changes.some(L53 · 열 26)</code><br><code>53 reject()</code><br><code>56 offered.has("accept")</code><br><code>56 reject()</code> | <code>42 null</code><br><code>43 reject()</code><br><code>44 reject()</code><br><code>47 reject()</code><br><code>49 reject()</code><br><code>52 reject()</code><br><code>53 reject()</code><br><code>56 (offered.has("accept") ? "accept" : reject())</code> | — | <code>42 if (!event &#124;&#124; (event.type !== "APPROVAL_REQUESTED")) → Return</code><br><code>43 if !APPROVAL_METHODS.has(event.sourceMethod) → Return</code><br><code>44 if (event.networkApprovalContext != null) → Return</code><br><code>46 if (event.sourceMethod === COMMAND_APPROVAL)</code><br><code>47 if !insideWorkspace(workspaceRoot, event.cwd) → Return</code><br><code>49 if ((event.grantRoot != null) &amp;&amp; !insideWorkspace(workspaceRoot, event.grantRoot)) → Return</code><br><code>52 if (!Array.isArray(changes) &#124;&#124; (changes.length === 0)) → Return</code><br><code>53 if changes.some(L53 · 열 26) → Return</code> |
| [worker-approval-authority.js:40](../../../../../src/orchestration/worker-approval-authority.js#L40) · 열 22 <code>reject()</code><br>↳ <code>decide L38 · 열 11</code> | <code>40 rejectDecision(offered)</code> | <code>rejectDecision(offered)</code> | — | — |
| [worker-approval-authority.js:53](../../../../../src/orchestration/worker-approval-authority.js#L53) · 열 26 <code>changes.some&#91;0&#93;(change)</code><br>↳ <code>decide L38 · 열 11</code> | <code>53 insideWorkspace(workspaceRoot, change?.path)</code> | <code>!insideWorkspace(workspaceRoot, change?.path)</code> | — | — |
| [worker-approval-authority.js:59](../../../../../src/orchestration/worker-approval-authority.js#L59) · 열 10 <code>clear()</code><br>↳ <code>createWorkerApprovalAuthority L21 · 열 8</code> | <code>60 fileChangesByItem.clear()</code> | — | — | — |
