---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# public/dashboard-run-list-knowledge.js

[모듈 색인](../README.md) · [소스](../../../../public/dashboard-run-list-knowledge.js)


[구현](../../../../public/dashboard-run-list-knowledge.js) · <code>SHA-256 2360054b61174b8f4dfd57a1842268c62b481659b545d5dd610219af8990211c</code>

**외부 공개 이름** <code>RunListKnowledgeStatus</code><br><code>projectRunListKnowledge</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [public/app.js](app.js.md) | 14 | <code>import { projectRunListKnowledge }</code> |
| [public/dashboard-render.js](dashboard-render.js.md) | 6 | <code>import { projectRunListKnowledge }</code> |
| [public/dashboard-start-actions.js](dashboard-start-actions.js.md) | 1 | <code>import { RunListKnowledgeStatus }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-run-list-knowledge.js:1](../../../../public/dashboard-run-list-knowledge.js#L1) · 열 1 <code>module</code> | <code>1 RunListKnowledgeStatus ← Object.freeze({AVAILABLE_EMPTY: "AVAILABLE_EMPTY", AVAILABLE_NONEMPTY: "AVAILABLE_NONEMPTY", UNAVAILABLE: "UNAVAILABLE"})</code> | — | <code>RunListKnowledgeStatus = Object.freeze({AVAILABLE_EMPTY: "AVAILABLE_EMPTY", AVAILABLE_NONEMPTY: "AVAILABLE_NONEMPTY", UNAVAILABLE: "UNAVAILABLE"})</code> | — |
| [dashboard-run-list-knowledge.js:7](../../../../public/dashboard-run-list-knowledge.js#L7) · 열 1 <code>invalidRunListKnowledge(message)</code> | <code>8 Object.assign(new TypeError(message), {code: "DASHBOARD_STATE_INVALID", status: 200, responseReceived: true})</code><br><code>8 new TypeError(message)</code> | <code>8 Object.assign(new TypeError(message), {code: "DASHBOARD_STATE_INVALID", status: 200, responseReceived: true})</code> | — | — |
| [dashboard-run-list-knowledge.js:15](../../../../public/dashboard-run-list-knowledge.js#L15) · 열 8 <code>projectRunListKnowledge(snapshot)</code> | <code>16 Array.isArray(snapshot?.runs)</code><br><code>17 invalidRunListKnowledge("runs must be an array before run-list knowledge can be projected.")</code><br><code>23 invalidRunListKnowledge("dataKnowledge.runs.status is required.")</code><br><code>27 invalidRunListKnowledge("UNAVAILABLE run knowledge cannot contain current runs.")</code><br><code>29 Object.freeze({status: RunListKnowledgeStatus.UNAVAILABLE, count: null, runs: null})</code><br><code>37 invalidRunListKnowledge("AVAILABLE_EMPTY run knowledge cannot contain runs.")</code><br><code>39 Object.freeze({status: RunListKnowledgeStatus.AVAILABLE_EMPTY, count: 0, runs: Object.freeze(&#91;&#93;)})</code><br><code>42 Object.freeze(&#91;&#93;)</code><br><code>47 invalidRunListKnowledge("AVAILABLE_NONEMPTY run knowledge requires at least one run.")</code><br><code>49 Object.freeze({status: RunListKnowledgeStatus.AVAILABLE_NONEMPTY, count: runs.length, runs: Object.freeze(&#91;...runs&#93;)})</code><br><code>52 Object.freeze(&#91;...runs&#93;)</code><br><code>55 invalidRunListKnowledge(&#96;Unknown run-list knowledge status: ${declared}&#96;)</code> | <code>29 Object.freeze({status: RunListKnowledgeStatus.UNAVAILABLE, count: null, runs: null})</code><br><code>39 Object.freeze({status: RunListKnowledgeStatus.AVAILABLE_EMPTY, count: 0, runs: Object.freeze(&#91;&#93;)})</code><br><code>49 Object.freeze({status: RunListKnowledgeStatus.AVAILABLE_NONEMPTY, count: runs.length, runs: Object.freeze(&#91;...runs&#93;)})</code><br><code>throw 17 invalidRunListKnowledge("runs must be an array before run-list knowledge can be projected.")</code><br><code>throw 23 invalidRunListKnowledge("dataKnowledge.runs.status is required.")</code><br><code>throw 27 invalidRunListKnowledge("UNAVAILABLE run knowledge cannot contain current runs.")</code><br><code>throw 37 invalidRunListKnowledge("AVAILABLE_EMPTY run knowledge cannot contain runs.")</code><br><code>throw 47 invalidRunListKnowledge("AVAILABLE_NONEMPTY run knowledge requires at least one run.")</code><br><code>throw 55 invalidRunListKnowledge(&#96;Unknown run-list knowledge status: ${declared}&#96;)</code> | <code>19 declared = snapshot?.dataKnowledge?.runs?.status</code><br><code>20 runs = snapshot.runs</code> | <code>16 if !Array.isArray(snapshot?.runs) → Throw</code><br><code>22 if ((typeof declared !== "string") &#124;&#124; !declared) → Throw</code><br><code>25 if (declared === RunListKnowledgeStatus.UNAVAILABLE)</code><br><code>26 if (runs.length !== 0) → Throw</code><br><code>35 if (declared === RunListKnowledgeStatus.AVAILABLE_EMPTY)</code><br><code>36 if (runs.length !== 0) → Throw</code><br><code>45 if (declared === RunListKnowledgeStatus.AVAILABLE_NONEMPTY)</code><br><code>46 if (runs.length === 0) → Throw</code> |
