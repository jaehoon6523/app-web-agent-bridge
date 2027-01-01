---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/project-activity.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/project-activity.js)


[구현](../../../../../src/orchestration/project-activity.js) · <code>SHA-256 66a8b4cd1fe24d944fcf444a58609da3fdf3c7ed0c1c671d9ef35260f423302c</code>

**외부 공개 이름** <code>projectRunActivity</code><br><code>PROJECT_ACTIVITY_LIMIT_PER_RUN</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/dashboard-controller.js](dashboard-controller.js.md) | 10 | <code>import { projectRunActivity }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [project-activity.js:1](../../../../../src/orchestration/project-activity.js#L1) · 열 1 <code>module</code> | — | — | <code>MAX_ACTIVITY_PER_RUN = 40</code><br><code>MAX_DETAIL_CHARS = 700</code><br><code>PROJECT_ACTIVITY_LIMIT_PER_RUN = MAX_ACTIVITY_PER_RUN</code> | — |
| [project-activity.js:4](../../../../../src/orchestration/project-activity.js#L4) · 열 1 <code>clipped(value, max = MAX_DETAIL_CHARS)</code> | <code>6 text ← value.trim()</code><br><code>7 text.slice(0, (max - 1))</code> | <code>5 ""</code><br><code>7 ((text.length &gt; max) ? &#96;${text.slice(0, max - 1)}…&#96; : text)</code> | — | <code>5 if (typeof value !== "string") → Return</code> |
| [project-activity.js:10](../../../../../src/orchestration/project-activity.js#L10) · 열 1 <code>push(records, run, at, kind, summary, detail = "", extra = {})</code> | <code>12 records.push({at, kind, summary, detail: clipped(detail), phase: (extra.phase ?? null), status: (extra.status ?? null), role: (extra.role ?? null), candidateId: (extra.candidateId ?? null), runId: ((run.runId ?? run.id) ?? null)})</code><br><code>16 clipped(detail)</code> | <code>11 undefined</code> | — | <code>11 if ((typeof at !== "string") &#124;&#124; !at) → Return</code> |
| [project-activity.js:25](../../../../../src/orchestration/project-activity.js#L25) · 열 8 <code>projectRunActivity(run)</code><br><code>event?.type</code><br><code>event.payload?.stage</code><br><code>event.payload?.previous</code><br><code>event.createdAt</code><br><code>event.payload?.reason</code><br><code>event.type</code> | <code>28 objective ← clipped((run.objective ?? "작업"))</code><br><code>31 push(records, run, run.createdAt, (parentRunId ? "FOLLOW_UP_STARTED" : "RUN_STARTED"), (parentRunId ? &#96;후속 작업 시작 · ${objective}&#96; : &#96;작업 시작 · ${objective}&#96;), (parentRunId ? &#96;이전 작업 ${parentRunId}에서 이어짐&#96; : ""))</code><br><code>40 push(records, run, event.createdAt, "STAGE_CHANGED", &#96;${previous ?? "UNKNOWN"} → ${stage ?? "UNKNOWN"}&#96;, clipped((event.payload?.reason ?? "")), {phase: stage})</code><br><code>42 clipped((event.payload?.reason ?? ""))</code><br><code>44 push(records, run, event.createdAt, event.type, ((event.type === "RUN_ARCHIVED") ? "작업 기록 보관" : "작업 기록 보관 해제"))</code><br><code>50 push(records, run, note.createdAt, ((note.kind === "DECISION") ? "USER_DECISION_NOTE" : "USER_NOTE"), ((note.kind === "DECISION") ? "사용자 결정 기록" : "사용자 작업 메모"), note.text, {phase: note.phase, candidateId: note.candidateId})</code><br><code>57 push(records, run, (intervention.updatedAt ?? intervention.createdAt), "WORKER_INTERVENTION", &#96;Worker ${intervention.kind === "QUESTION" ? "질문" : "방향 전달"} · ${intervention.status ?? "UNKNOWN"}&#96;, intervention.text, {status: intervention.status})</code><br><code>63 push(records, run, (discussion.updatedAt ?? discussion.createdAt), "REVIEW_DISCUSSION", &#96;${discussion.role ?? "REVIEWER"} 대화 · ${discussion.status ?? "UNKNOWN"}&#96;, discussion.text, {role: discussion.role, status: discussion.status, candidateId: discussion.candidateId})</code><br><code>69 Array.isArray(decision.responses)</code><br><code>70 push(records, run, (decision.at ?? decision.createdAt), "REVIEW_QUESTION_ANSWERED", &#96;감사 확인 질문 ${responses.length}건 답변&#96;, responses.map(L72 · 열 21).join("\n"), {candidateId: decision.candidateId})</code><br><code>72 responses.map(L72 · 열 21).join("\n")</code><br><code>76 records.sort(L76 · 열 16)</code><br><code>81 records.slice(-MAX_ACTIVITY_PER_RUN)</code> | <code>26 &#91;&#93;</code><br><code>81 records.slice(-MAX_ACTIVITY_PER_RUN)</code> | <code>27 records = &#91;&#93;</code><br><code>29 parentRunId = ((run.followUp?.runId ?? run.parentRunId) ?? null)</code><br><code>38 stage = (event.payload?.stage ?? null)</code><br><code>39 previous = (event.payload?.previous ?? null)</code><br><code>69 responses = (Array.isArray(decision.responses) ? decision.responses : &#91;&#93;)</code> | <code>26 if (!run &#124;&#124; (typeof run !== "object")) → Return</code><br><code>36 ForOf const event of (run.events ?? &#91;&#93;)</code><br><code>37 if (event?.type === "STAGE_CHANGED")</code><br><code>43 if ((event?.type === "RUN_ARCHIVED") &#124;&#124; (event?.type === "RUN_UNARCHIVED"))</code><br><code>49 ForOf const note of (run.operatorNotes ?? &#91;&#93;)</code><br><code>56 ForOf const intervention of (run.userInterventions ?? &#91;&#93;)</code><br><code>62 ForOf const discussion of (run.reviewDiscussions ?? &#91;&#93;)</code><br><code>68 ForOf const decision of (run.userDecisions ?? &#91;&#93;)</code> |
| [project-activity.js:72](../../../../../src/orchestration/project-activity.js#L72) · 열 21 <code>responses.map&#91;0&#93;(item)</code><br>↳ <code>projectRunActivity L25 · 열 8</code> | — | <code>&#96;${item.requestItemId ?? "질문"}: ${item.answer ?? ""}&#96;</code> | — | — |
| [project-activity.js:76](../../../../../src/orchestration/project-activity.js#L76) · 열 16 <code>records.sort&#91;0&#93;(left, right)</code><br>↳ <code>projectRunActivity L25 · 열 8</code> | <code>77 byTime ← String(left.at).localeCompare(String(right.at))</code><br><code>77 String(right.at)</code><br><code>79 String(left.kind).localeCompare(String(right.kind))</code><br><code>79 String(right.kind)</code> | <code>78 byTime</code><br><code>79 String(left.kind).localeCompare(String(right.kind))</code> | — | <code>78 if (byTime !== 0) → Return</code> |
